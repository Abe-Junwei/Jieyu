import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { desktopSessionEpoch } from './projectSession';
import { prepareAssetCandidate } from './projectAssetCandidates';
import type { NamingPreset, PresetChange } from './namingPresets';
import type { previewPresetImport } from './namingPresetImport';
import type { readHistorySummary } from './historyJump';

const create = { action: 'create', name: 'Song', prefix: 'SG', nextNumber: 40 } as const;
function setup() {
  const f = fixture();
  const scopeId = f.projectScope;
  const edit = (change: PresetChange, operationId: string = randomUUID()) =>
    f.call<NamingPreset | null>('naming.edit', { ...change, operationId });
  const read = () => f.call<NamingPreset[]>('naming.list');
  const summary = () =>
    f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', { scopeId });
  const step = (direction: 'undo' | 'redo') =>
    f.call('history.' + direction, f.request(scopeId, direction, randomUUID()));
  const take = async (presetId: string) => {
    const source = join(f.folder, 'PRIVATE.txt');
    writeFileSync(source, 'synthetic');
    const candidateId = await prepareAssetCandidate(
      { sessionId: f.sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder: f.folder },
      source,
      () => true,
    );
    const { displayName, ...naming } = f.call<ReturnType<typeof previewPresetImport>>(
      'naming.preview',
      { candidateId, presetId, description: '' },
    );
    f.call('assets.import', {
      candidateId,
      operationId: randomUUID(),
      naming,
      choice: { kind: 'new', information: { displayName } },
      association: null,
    });
    return displayName;
  };
  return { f, edit, read, summary, step, take };
}

function target(preset: NamingPreset) {
  return { id: preset.id, expectedRevision: preset.revision };
}

it('normalizes project preset names and preserves branch, receipt and revision guards across deletion and reopen', () => {
  const { f, edit, read, step, summary } = setup();
  const prior = f.state(f.b.scope);
  const input = { ...create, name: '  Cafe\u0301  ' };
  const a = edit(input, 'operation')!;
  expect(a).toMatchObject({
    name: 'Café',
    prefix: 'sg',
    revision: 1,
    nextNumber: 40,
    usedHigh: 0,
    active: true,
  });
  expect(edit(input, 'operation')).toEqual(a);
  expect(() => edit(create, 'operation')).toThrow('conflict');
  expect(() => edit({ ...create, name: 'CAFÉ', prefix: 'new' })).toThrow('name conflict');
  expect(() => edit({ ...create, name: 'More' })).toThrow('prefix conflict');
  expect(() => edit({ ...create, prefix: 'bad#' })).toThrow();
  expect(() => edit({ ...create, name: '文'.repeat(41) })).toThrow();
  for (const nextNumber of [0, 1.1, 1000000000])
    expect(() => edit({ ...create, nextNumber })).toThrow();
  const state = summary();
  expect(state.rows.at(-1)).toMatchObject({ kind: 'namingPreset', change: 'presetCreated' });
  expect(JSON.stringify(state)).not.toContain(a.name);
  expect(edit({ action: 'update', ...target(a), name: a.name, prefix: 'SG' })).toEqual(a);
  expect(summary()).toEqual(state);
  const b = edit({ action: 'disable', ...target(a) })!;
  expect(b.active).toBe(false);
  expect(() => edit({ action: 'delete', ...target(a) })).toThrow('stale');
  const c = edit({ action: 'enable', ...target(b) })!;
  expect(c.active).toBe(true);
  expect(edit({ action: 'delete', ...target(c) }, 'deleted')).toBeNull();
  expect(read()).toEqual([]);
  step('undo');
  expect(read()[0]).toMatchObject({ id: a.id, active: true });
  expect(read()[0]!.revision).toBeGreaterThan(c.revision);
  expect(edit({ action: 'delete', ...target(c) }, 'deleted')).toBeNull();
  expect(read()).toHaveLength(1);
  step('undo');
  expect(read()[0]!.active).toBe(false);
  step('undo');
  step('undo');
  expect(read()).toEqual([]);
  step('redo');
  expect(read()[0]).toMatchObject({ id: a.id, active: true });
  expect(f.state(f.b.scope)).toEqual(prior);
  const saved = edit({ action: 'disable', ...target(read()[0]!) });
  expect(f.state(f.projectScope).redo).toEqual([]);
  f.reopen();
  expect(read()).toEqual([saved]);
  expect(edit(input, 'operation')).toEqual(a);
  expect(read()).toEqual([saved]);
});

it.each([false, true])(
  'restores unused numbers but keeps the used floor and prefix after undo, compound=%s',
  async (compound) => {
    const { edit, read, step, summary, take, f } = setup();
    const a = edit(create)!;
    const change = {
      action: 'update',
      ...target(a),
      nextNumber: 80,
      name: compound ? 'Long' : 'Song',
      prefix: compound ? 'long' : 'sg',
    } as const;
    expect(() => edit({ ...change, nextNumber: 0 })).toThrow('number');
    edit(change);
    step('undo');
    expect(read()[0]).toMatchObject({ nextNumber: 40, name: 'Song', prefix: 'sg' });
    step('redo');
    expect(read()[0]).toMatchObject({ nextNumber: 80, name: change.name, prefix: change.prefix });
    expect(await take(a.id)).toBe(change.prefix + '0080.txt');
    expect(summary().rows.at(-2)?.change).toBe('presetFloor');
    step('undo');
    step('undo');
    expect(read()[0]).toMatchObject({ name: 'Song', prefix: 'sg', nextNumber: 81, usedHigh: 80 });
    expect(() => edit({ action: 'delete', ...target(read()[0]!) })).toThrow('used');
    expect(() => edit({ ...create, name: 'Other', prefix: change.prefix.toUpperCase() })).toThrow(
      'prefix',
    );
    step('undo');
    expect(read()[0]).toMatchObject({ id: a.id, active: false, nextNumber: 81 });
    step('redo');
    step('redo');
    step('redo');
    expect(read()[0]).toMatchObject({
      id: a.id,
      name: change.name,
      prefix: change.prefix,
      active: true,
      nextNumber: 81,
      usedHigh: 80,
    });
    f.reopen();
    expect(read()[0]).toMatchObject({ id: a.id, nextNumber: 81, usedHigh: 80 });
  },
);

it('rejects stale history and rolls back receipt failures in both directions', () => {
  const { edit, read, step, summary, f } = setup();
  const a = edit(create)!;
  const prior = summary();
  const change = { action: 'disable', ...target(a) } as const;
  f.db.exec(
    "CREATE TRIGGER fail_receipt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'forced'); END",
  );
  expect(() => edit(change)).toThrow('forced');
  expect(() => step('undo')).toThrow('forced');
  expect(summary()).toEqual(prior);
  expect(read()).toEqual([a]);
  f.db.exec('DROP TRIGGER fail_receipt');
  edit(change);
  step('undo');
  const before = summary();
  f.db.exec('UPDATE naming_presets SET revision=revision+1');
  expect(() => step('redo')).toThrow(/stale/i);
  expect(summary()).toEqual(before);
  expect(read()[0]!.active).toBe(true);
});

it('allows metadata edits on exhausted presets without accepting a ten-digit counter', async () => {
  const { edit, read, take, step } = setup();
  const a = edit({ ...create, nextNumber: 999999999 })!;
  await take(a.id);
  const update = { action: 'update', ...target(read()[0]!), name: 'New', prefix: 'z' } as const;
  expect(() => edit({ ...update, nextNumber: 1000000000 })).toThrow();
  expect(edit(update)).toMatchObject({ nextNumber: 1000000000, usedHigh: 999999999, prefix: 'z' });
  step('undo');
  expect(read()[0]).toMatchObject({ nextNumber: 1000000000, prefix: 'sg' });
});

it('jumps over multiple preset edits atomically and leaves a blocked rename untouched', () => {
  const { edit, read, summary, f } = setup();
  const jump = (frameId: string) => {
    const { scopeId, epoch, revisions } = summary();
    return f.call('history.jump', {
      scopeId,
      epoch,
      revisions,
      target: { kind: 'after', frameId },
      operationId: randomUUID(),
    });
  };
  const a = edit(create)!;
  const start = summary().current!;
  const updated = edit({
    action: 'update',
    ...target(a),
    name: 'Other',
    prefix: 'word',
    nextNumber: 80,
  })!;
  edit({ action: 'disable', ...target(updated) });
  const current = summary().current!;
  expect(jump(start)).toMatchObject({ status: 'committed', moved: 2 });
  expect(read()[0]).toMatchObject({ id: a.id, active: true, nextNumber: 40 });
  expect(jump(current)).toMatchObject({ status: 'committed', moved: 2 });
  expect(read()[0]).toMatchObject({ id: a.id, active: false, nextNumber: 80 });
  f.db.exec(
    "INSERT INTO naming_presets(id,name,name_key,prefix,next_number) VALUES('another','Another','another','sg',1)",
  );
  const before = read();
  expect(jump(start)).toMatchObject({ status: 'blocked', reason: 'stale', safeSteps: 1 });
  expect(read()).toEqual(before);
  expect(summary().current).toBe(current);
});

it('reports the exact blocked import in a multi-step redo and rolls back earlier steps', async () => {
  const { f, edit, take, summary, step, read } = setup();
  const preset = edit(create)!;
  const updated = edit({
    action: 'update',
    ...target(preset),
    name: 'Song',
    prefix: 'new',
    nextNumber: 80,
  })!;
  const safeFrame = summary().current!;
  const name = await take(updated.id);
  const importFrame = summary().current!;
  step('undo');
  step('undo');
  const other = f.db.prepare('SELECT id,display_name FROM project_assets LIMIT 1').get() as
    { id: string; display_name: string } | undefined;
  if (!other) throw Error('missing fixture asset');
  f.db
    .prepare('UPDATE project_assets SET display_name=? WHERE id=?')
    .run(name.toUpperCase(), other.id);
  const before = summary();
  const jump = () =>
    f.call('history.jump', {
      scopeId: before.scopeId,
      epoch: before.epoch,
      revisions: before.revisions,
      target: { kind: 'after', frameId: importFrame },
      operationId: randomUUID(),
    });
  expect(jump()).toMatchObject({
    status: 'blocked',
    reason: 'filenameConflict',
    frameId: importFrame,
    safeSteps: 1,
    safeTarget: { kind: 'after', frameId: safeFrame },
  });
  expect(summary()).toEqual(before);
  expect(read()[0]).toMatchObject({ prefix: 'sg', nextNumber: 81 });
  f.db
    .prepare('UPDATE project_assets SET display_name=? WHERE id=?')
    .run(other.display_name, other.id);
  expect(jump()).toMatchObject({ status: 'committed', moved: 2 });
  expect(read()[0]).toMatchObject({ prefix: 'new', nextNumber: 81 });
});

it('allows reusing skipped numbers but never issued numbers and lists previous prefix claims', async () => {
  const { edit, take, read, step } = setup();
  const a = edit({ ...create, nextNumber: 3 })!;
  await take(a.id);
  const change = (nextNumber: number) =>
    edit({ action: 'update', ...target(read()[0]!), name: 'Words', prefix: 'lex', nextNumber });
  change(100);
  expect(read()[0]).toMatchObject({ usedHigh: 3, nextNumber: 100, claimedPrefixes: ['sg'] });
  change(4);
  expect(() => change(3)).toThrow('number');
  expect(read()[0]?.nextNumber).toBe(4);
  step('undo');
  expect(read()[0]?.nextNumber).toBe(100);
  step('redo');
  expect(read()[0]?.nextNumber).toBe(4);
});
