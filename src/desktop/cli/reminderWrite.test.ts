import { it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync, renameSync, realpathSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { image, png } from '../../db/desktop/historyCoverage.assets';
import { getProjectAsset } from '../../db/desktop/projectAssets';
import { closeDesktopSession, sweepCurrentAttachments } from '../../db/desktop/projectSession';
import { receiptOf } from '../../db/desktop/editReceipts';
import { runCli } from './runCli';

async function setup(days = 32) {
  const f = fixture(),
    assetId = await image(f),
    projectId = f.call<{ id: string }>('project.get').id;
  const read = () => getProjectAsset(f.db, assetId).asset;
  const lifecycle = () => ({
    assetId,
    assetExpectedRevision: read().metadata_revision,
    assetExpectedGeneration: read().lifecycle_generation,
  });
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(Date.now() - days * 86400000);
    f.call('assets.delete', { operationId: 'synthetic-trash', ...lifecycle() });
  } finally {
    vi.useRealTimers();
  }
  const request = { projectId, operationId: 'ack', ...lifecycle(), acknowledged: true };
  const retainUntil = read().retain_until;
  const userData = tempFolder('reminder-'),
    file = join(userData, 'input.json');
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  const run = (code: number, ...args: string[]) => {
    const result = runCli([...args, '--json'], {
      userData,
      logs: userData,
      version: '1',
      systemLocale: 'en-US',
    });
    expect(result.exitCode, result.stdout).toBe(code);
    expect(result.stdout).not.toContain('test.png');
    return JSON.parse(result.stdout);
  };
  const list = () => run(0, 'assets.reminders', f.folder).items;
  const call = (code: number, input: object, ...args: string[]) => {
    writeFileSync(file, JSON.stringify(input));
    return run(code, 'assets.reminder', f.folder, '--input', file, ...args);
  };
  closeDesktopSession(f.sessionId);
  return { f, assetId, request, state, read, retainUntil, list, call };
}
it('acknowledges once, preserves retention and reads the same timestamp after desktop reopen', async () => {
  const { f, assetId, request, state, read, retainUntil, list, call } = await setup();
  const initial = state();
  expect(list()).toEqual([
    {
      id: assetId,
      retainUntil,
      reminderShownAt: null,
      revision: request.assetExpectedRevision,
      generation: request.assetExpectedGeneration,
    },
  ]);
  const preview = call(0, request);
  expect(preview).toMatchObject({
    assetId,
    retainUntil,
    startsWaitingPeriod: true,
    waitDays: 7,
    reminderShownAt: null,
  });
  call(2, request, '--confirm', preview.confirmation + '0');
  call(2, { ...request, acknowledged: false });
  call(2, { ...request, assetExpectedGeneration: 0 });
  call(2, { ...request, assetExpectedRevision: 99 });
  expect(state()).toBe(initial);
  const result = call(0, request, '--confirm', preview.confirmation);
  expect(result).toMatchObject({ status: 'committed', assetId, undo: 'none' });
  expect(call(0, request, '--verify')).toEqual(result);
  const shown = list()[0].reminderShownAt;
  expect(Date.parse(shown)).toBeGreaterThan(Date.parse(retainUntil!));
  const again = { ...request, operationId: 'again' };
  const next = call(0, again);
  expect(next).toMatchObject({ startsWaitingPeriod: false, reminderShownAt: shown });
  call(0, again, '--confirm', next.confirmation);
  f.reopen();
  try {
    expect(read()).toMatchObject({ reminder_shown_at: shown, retain_until: retainUntil });
    expect(receiptOf(f.db, 'ack')?.kind).toBe('assets.reminder');
  } finally {
    closeDesktopSession(f.sessionId);
  }
});
it('refuses early, sensitive and restored reminders without starting a timer', async () => {
  const early = await setup(2);
  expect(early.list()).toEqual([]);
  early.call(2, early.request);
  const { f, assetId, request, state, call, list } = await setup();
  const preview = call(0, request);
  f.reopen();
  f.call('assets.restore', {
    assetId,
    assetExpectedRevision: request.assetExpectedRevision,
    assetExpectedGeneration: request.assetExpectedGeneration,
    operationId: 'restore',
  });
  closeDesktopSession(f.sessionId);
  const initial = state();
  call(2, request, '--confirm', preview.confirmation);
  call(2, request);
  expect(list()).toEqual([]);
  expect(state()).toBe(initial);
  const sensitive = await setup();
  sensitive.f.reopen();
  sensitive.f.db
    .prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')")
    .run(sensitive.assetId);
  closeDesktopSession(sensitive.f.sessionId);
  expect(sensitive.list()).toEqual([]);
  sensitive.call(2, sensitive.request);
});
it('rolls back the timer if the reminder receipt fails', async () => {
  const { assetId, request, state, call } = await setup();
  const initial = state(),
    { confirmation } = call(0, request);
  const stringify = JSON.stringify;
  let interrupted = false;
  const fault = vi.spyOn(JSON, 'stringify').mockImplementation((value) => {
    if (value?.asset?.id === assetId && value.asset.reminder_shown_at !== null) {
      interrupted = true;
      throw Error('synthetic receipt fault');
    }
    return stringify(value);
  });
  try {
    call(1, request, '--confirm', confirmation);
  } finally {
    fault.mockRestore();
  }
  expect(interrupted).toBe(true);
  expect(state()).toBe(initial);
  expect(call(0, request, '--verify').status).toBe('not-submitted');
});

it('keeps expired bytes until exactly seven days after CLI acknowledgement across desktop reopens', async () => {
  const { f, request, list, read, call } = await setup();
  const { confirmation } = call(0, request);
  call(0, request, '--confirm', confirmation);
  const shown = Date.parse(list()[0].reminderShownAt);
  const quarantine = join(tempFolder('reminder-trash-'), 'moved.png');
  const moved: string[] = [];
  const sweep = () =>
    sweepCurrentAttachments(async (file) => {
      if (!realpathSync(file).startsWith(realpathSync(f.folder) + sep))
        throw Error('outside fixture');
      renameSync(file, quarantine);
      moved.push(file);
      return 'moved';
    });
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    const deadline = shown + 7 * 86400000;
    vi.setSystemTime(deadline - 1);
    f.reopen();
    await sweep();
    expect(moved).toHaveLength(0);
    expect(read().id).toBe(request.assetId);
    vi.setSystemTime(deadline);
    f.reopen();
    await sweep();
    expect(moved).toHaveLength(1);
    f.reopen();
    expect(() => read()).toThrow('missing');
    expect(readFileSync(quarantine)).toEqual(png);
  } finally {
    vi.useRealTimers();
    closeDesktopSession(f.sessionId);
  }
});
