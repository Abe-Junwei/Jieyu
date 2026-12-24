// @vitest-environment jsdom
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { prepareAssetCandidate } from '../db/desktop/projectAssetCandidates';
import { desktopSessionEpoch } from '../db/desktop/projectSession';
import { beforeAll, afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fixture } from '../db/desktop/historyCoverage.fixture';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import type { NamingPreset } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { NamingPresetManager } from './NamingPresetManager';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);

function setup(importing = false, f = fixture()) {
  let drop = false;
  const edits: unknown[] = [];
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (_, method, input) => {
      if (method === 'naming.edit') edits.push(input);
      const result = f.call(method, input);
      if (drop && method !== 'naming.list') throw Error('dropped');
      return result;
    },
  };
  const onChanged = vi.fn(),
    onClose = vi.fn();
  render(
    <LocaleProvider locale="en-US">
      <NamingPresetManager
        {...{ host, onClose, ...(importing ? { onUse: onChanged, extension: '.wav' } : {}) }}
        sessionId={f.sessionId}
      />
    </LocaleProvider>,
  );
  return {
    f,
    onChanged,
    onClose,
    edits,
    drop: (value: boolean) => {
      drop = value;
    },
    read: () => f.call<NamingPreset[]>('naming.list'),
  };
}
const click = async (name: RegExp | string) =>
  fireEvent.click(await screen.findByRole('button', { name }));
const fill = async (name: string, value: string) =>
  fireEvent.change(await screen.findByRole('textbox', { name }), { target: { value } });

it('creates, validates, edits and removes unused presets without consuming a number', async () => {
  const { f, read } = setup();
  await screen.findByText('No naming presets yet');
  await click('New preset…');
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Preset name' }));
  await fill('Preset name', 'Songs');
  await fill('Prefix', 'S_');
  await screen.findByText(/Enter 1–16/);
  await fill('Prefix', 'SG');
  expect(screen.getByText('sg0001')).toBeTruthy();
  await click('Save');
  await click(/Edit “Songs”/);
  await fill('Next number', '40');
  await click('Save');
  await screen.findByText('sg0040');
  expect(read()[0]).toMatchObject({ nextNumber: 40, usedHigh: 0, prefix: 'sg' });
  await click(/Edit “Songs”/);
  await fill('Next number', '5');
  await click('Save');
  await screen.findByText('sg0005');
  expect(read()[0]).toMatchObject({ nextNumber: 5, usedHigh: 0 });
  await click(/Delete “Songs”/);
  await click('Delete');
  await screen.findByText('No naming presets yet');
  f.reopen();
  expect(read()).toEqual([]);
});
it('checks a lost save without resending the command and reads back the saved preset after reopening', async () => {
  const { f, read, drop, edits, onChanged, onClose } = setup(true);
  await click('New preset…');
  await fill('Preset name', 'Story');
  await fill('Prefix', 'KLY');
  drop(true);
  await click('Save and use');
  await screen.findByText(/save result is unknown/);
  drop(false);
  await click(/Check/);
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(edits).toHaveLength(1);
  f.reopen();
  const saved = read();
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ name: 'Story', prefix: 'kly', nextNumber: 1 });
  expect(onChanged).toHaveBeenCalledWith(saved[0]!.id);
});

it('guards against case-equivalent names and prefixes, discards the draft on explicit cancellation', async () => {
  const { f, read, edits } = setup();
  await screen.findByText('No naming presets yet');
  await click('New preset…');
  await fill('Preset name', 'Cafe\u0301');
  await fill('Prefix', 'KLY');
  await click('Save');
  await screen.findByText('Café');
  await click('New preset…');
  await fill('Preset name', 'CAFÉ');
  await fill('Prefix', 'kly');
  await screen.findByText(/A preset with this name/);
  await screen.findByText(/This prefix is used/);
  await fill('Starting number', '1000000000');
  expect(screen.getByText(/cannot exceed 999999999/)).toBeTruthy();
  expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  await click('Cancel');
  await screen.findByText('Café');
  expect(edits).toHaveLength(1);
  f.reopen();
  expect(read()).toHaveLength(1);
});

async function seedUsed(nextNumber: number) {
  const f = fixture();
  const source = join(f.folder, 'synthetic.txt');
  writeFileSync(source, 'synthetic final name');
  const candidateId = await prepareAssetCandidate(
    { sessionId: f.sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder: f.folder },
    source,
    () => true,
  );
  const preset = f.call<NamingPreset>('naming.edit', {
    operationId: 'seed-final',
    action: 'create',
    prefix: 'sg',
    name: 'Story',
    nextNumber,
  });
  const { displayName, ...naming } = f.call<{ displayName: string }>('naming.preview', {
    candidateId,
    presetId: preset.id,
    description: '',
  });
  f.call('assets.import', {
    candidateId,
    operationId: 'seed-asset',
    naming,
    choice: { kind: 'new', information: { displayName } },
    association: null,
  });
  return f;
}

it('rejects historical prefixes and used numbers while allowing a smaller unused number after reopen', async () => {
  const f = await seedUsed(3);
  const used = f.call<NamingPreset[]>('naming.list')[0]!;
  f.call('naming.edit', {
    action: 'update',
    operationId: 'rename-used',
    id: used.id,
    expectedRevision: used.revision,
    name: 'Story',
    prefix: 'lex',
    nextNumber: 100,
  });
  f.reopen();
  const { read, edits } = setup(false, f);
  await click('New preset…');
  await fill('Preset name', 'Different');
  await fill('Prefix', 'SG');
  expect(await screen.findByText('This prefix is used by “Story”.')).toBeTruthy();
  expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText('—')).toBeTruthy();
  await click('Close');
  expect(edits).toHaveLength(0);
  await click('Edit “Story”');
  await fill('Next number', '3');
  expect(await screen.findByText('The number cannot be less than 4.')).toBeTruthy();
  await fill('Next number', '4');
  await click('Save');
  await screen.findByRole('button', { name: 'Edit “Story”' });
  expect(read()[0]).toMatchObject({ nextNumber: 4, usedHigh: 3, claimedPrefixes: ['sg'] });
});

it('only allows deactivation and reactivation after the final number is consumed', async () => {
  const f = await seedUsed(999999999);
  const { read } = setup(false, f);
  await screen.findByText('No numbers left');
  expect(screen.queryByText(/1000000000/)).toBeNull();
  expect(screen.queryByRole('button', { name: /Delete|Edit/ })).toBeNull();
  await click('Deactivate “Story”');
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
  await click('Deactivate');
  await screen.findByText('Inactive');
  expect(read()[0]?.active).toBe(false);
  await click('Reactivate “Story”');
  await screen.findByRole('button', { name: 'Deactivate “Story”' });
  f.reopen();
  expect(read()[0]).toMatchObject({ active: true, usedHigh: 999999999 });
});
