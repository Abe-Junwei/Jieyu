import { it, expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { callDesktopSession } from './desktopCall';
import { readSpeakerAssignmentBasis } from './speakerAssign';
import type { Unit } from './units';
import type { MergePreview } from './unitMerge';
import type { SplitTextPreview } from './unitSplitTextPlan';

function setup() {
  const f = fixture(),
    root = f.a.unit;
  const create = (operationId: string) =>
    f.call<{ id: string }>('speakers.create', { name: 'Same', operationId }).id;
  const first = create('one'),
    second = create('two'),
    third = create('three');
  const read = (id = root.id) => f.call<Unit>('units.get', { id });
  const move = (direction: 'undo' | 'redo', operation: string) =>
    f.call('history.' + direction, f.request(f.a.scope, direction, operation));
  const target = { unitIds: [root.id], audience: null };
  const select = (ids: string[]) => f.call('speakers.assign', { ...target, recipientIds: ids });
  return { f, root, first, second, third, read, move, target, select };
}

it('keeps a single inherited set through two-way reassignment and redo, and rejects child and stale writes', () => {
  const { f, root, first, second, read, move, target, select } = setup();
  const manuscriptId = f.a.scope.slice('manuscript/'.length);
  const childLayer = f.call<{ id: string }>('layers.create', {
    manuscriptId,
    key: 'child',
    name: { und: 'Children' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: root.layerId }],
  });
  const child = f.call<Unit>('units.create', {
    layerId: childLayer.id,
    parentUnitId: root.id,
    startMs: 100,
    endMs: 900,
    text: 'child',
  });
  const people = [first, second].sort();
  const intent = { ...target, recipientIds: people };
  const old = {
    ...intent,
    operationId: 'late',
    assignmentBasis: readSpeakerAssignmentBasis(f.db, intent),
  };
  select([second, first]);
  expect(read(child.id).recipientIds).toEqual(people);
  expect(f.db.prepare('SELECT unit_id FROM unit_recipients').all()).toEqual([
    { unit_id: root.id },
    { unit_id: root.id },
  ]);
  expect(() => f.call('speakers.assign', { ...intent, unitIds: [child.id] })).toThrow(/parent/);
  const speaker = { unitIds: target.unitIds, speakerId: first };
  expect(() => f.call('speakers.assign', speaker)).toThrow(/conflict/);
  f.call('speakers.assign', { ...speaker, confirm: true });
  for (const id of [root.id, child.id])
    expect(read(id)).toMatchObject({
      speakerId: first,
      recipientIds: [second],
      interlocutorRevision: 2,
    });
  expect(() => select(people)).toThrow(/conflict/);
  f.call('speakers.assign', { ...intent, confirm: true });
  expect(read()).toMatchObject({ speakerId: null, recipientIds: people });
  move('undo', 'undo-replacement');
  expect(read(child.id)).toMatchObject({ speakerId: first, recipientIds: [second] });
  move('undo', 'undo-speaker');
  expect(read(child.id)).toMatchObject({ speakerId: null, recipientIds: people });
  move('redo', 'redo-speaker');
  move('redo', 'redo-replacement');
  expect(() => callDesktopSession(f.sessionId, 'speakers.assign', old)).toThrow(/stale/);
  f.reopen();
  for (const id of [root.id, child.id])
    expect(read(id)).toMatchObject({
      speakerId: null,
      recipientIds: people,
      interlocutorRevision: 7,
    });
  expect(f.call<Unit[]>('units.list', { layerId: childLayer.id })[0]?.recipientIds).toEqual(people);
});

it('adds and removes across mixed sets and never commits a conflicting batch or a missing write', () => {
  const { f, root, first, second, third, read, select } = setup();
  const next = f.call<Unit>('units.create', {
    layerId: root.layerId,
    startMs: 1000,
    endMs: 1800,
    text: 'B',
    speakerId: third,
  });
  select([first]);
  const ids = [root.id, next.id];
  const both = () => ids.map(read);
  const edit = { unitIds: ids, audience: null, recipientIds: [second], recipientAction: 'add' };
  const prior = both(),
    history = f.histories();
  expect(() => f.call('speakers.assign', { ...edit, recipientIds: [third] })).toThrow(/conflict/);
  f.db.exec(
    'CREATE TEMP TRIGGER skip BEFORE INSERT ON unit_recipients WHEN NEW.unit_id<> (SELECT unit_id FROM unit_recipients LIMIT 1) BEGIN SELECT RAISE(IGNORE); END',
  );
  const request = {
    ...edit,
    operationId: 'retry',
    assignmentBasis: readSpeakerAssignmentBasis(f.db, edit),
  };
  expect(() => callDesktopSession(f.sessionId, 'speakers.assign', request)).toThrow(/readback/);
  expect(f.histories()).toEqual(history);
  expect(both()).toEqual(prior);
  expect(
    f.db.prepare("SELECT 1 FROM edit_receipts WHERE operation_id='retry'").get(),
  ).toBeUndefined();
  f.db.exec('DROP TRIGGER skip');
  const result = callDesktopSession(f.sessionId, 'speakers.assign', request);
  expect(both().map((r) => r.recipientIds)).toEqual([[first, second].sort(), [second]]);
  f.call('speakers.assign', { ...edit, recipientAction: 'remove' });
  expect(both().map((r) => r.recipientIds)).toEqual([[first], []]);
  f.reopen();
  expect(callDesktopSession(f.sessionId, 'speakers.assign', request)).toEqual(result);
  expect(both().map((r) => r.recipientIds)).toEqual([[first], []]);
});

it.each(['both', 'left', 'right'])(
  'uses the confirmed %s destination, requires a merge choice and restores the same recipients',
  (side) => {
    const { f, root, first, second, read, move, select } = setup();
    const ids = [first, second].sort();
    select(ids);
    const args = { unitId: root.id, time: 500 },
      preview = f.call<SplitTextPreview>('units.splitPreview', args);
    expect(preview.recipientSelection).toEqual({ recipientIds: ids, audience: null });
    expect(() => f.call('units.split', { ...args, baseline: 'stale' })).toThrow(
      'split base changed',
    );
    const { left, right } = f.call<{ left: Unit; right: Unit }>('units.split', {
      ...args,
      ...(side === 'both' ? {} : { recipientSide: side }),
      baseline: preview.baseline,
    });
    const check = () => {
      expect(read(left.id).recipientIds).toEqual(side === 'right' ? [] : ids);
      expect(read(right.id).recipientIds).toEqual(side === 'left' ? [] : ids);
    };
    check();
    move('undo', 'undo-split');
    expect(read().recipientIds).toEqual(ids);
    move('redo', 'redo-split');
    check();
    const pair = { keepId: left.id, removeId: right.id };
    const merge = f.call<MergePreview>('units.mergePreview', pair);
    if (side !== 'both') {
      expect(merge.recipientConflict).toHaveLength(2);
      expect(() => f.call('units.merge', { ...pair, baseline: merge.baseline })).toThrow(
        /recipient choice/,
      );
    }
    const merged = f.call<Unit>('units.merge', {
      ...pair,
      baseline: merge.baseline,
      ...(side === 'both' ? {} : { recipientSource: side === 'left' ? left.id : right.id }),
    });
    expect(merged.recipientIds).toEqual(ids);
    move('undo', 'undo-merge');
    check();
    move('redo', 'redo-merge');
    f.call('units.delete', { unitId: merged.id });
    expect(read(merged.id)).toBeNull();
    move('undo', 'restore');
    f.reopen();
    expect(read(merged.id).recipientIds).toEqual(ids);
  },
);

it('rejects obsolete fields and invalid combinations, and does not invent a person for special scopes', () => {
  const { f, first, target, root, select, move, read } = setup();
  const loc = { unitId: root.id, textLayerId: root.layerId };
  expect(() =>
    f.call('units.record.update', {
      ...loc,
      operationId: 'old',
      baseline: f.call('units.record.get', loc),
      patch: { addressee: 'old' },
    }),
  ).toThrow(/not supported/);
  expect(() => select([first, first])).toThrow();
  expect(() =>
    f.call('speakers.assign', { ...target, audience: 'everyone', recipientIds: [first] }),
  ).toThrow();
  select([first]);
  for (const audience of ['unknown', 'everyone']) {
    f.call('speakers.assign', { ...target, audience, recipientIds: [] });
    expect(read()).toMatchObject({ audience, recipientIds: [] });
  }
  select([]);
  expect(read()).toMatchObject({ audience: null, recipientIds: [] });
  move('undo', 'undo-clear');
  f.reopen();
  expect(read()).toMatchObject({ audience: 'everyone', recipientIds: [] });
});

it('resolves a retried create-and-assign through the current identity after reopen', () => {
  const f = fixture();
  const target = { unitIds: [f.a.unit.id] };
  const payload = {
    ...target,
    name: 'Retired name',
    assignmentBasis: readSpeakerAssignmentBasis(f.db, target),
  };
  const operationId = 'create-and-assign';
  const send = () =>
    callDesktopSession(f.sessionId, 'speakers.createAndAssign', { ...payload, operationId });
  const { speaker } = send() as { speaker: { id: string } };
  f.call('speakers.patch', {
    id: speaker.id,
    operationId: 'use-alias',
    pseudonym: { value: 'Alias', expectedRevision: 0 },
  });
  f.reopen();
  const history = f.histories();
  const current = send();
  expect(current).toMatchObject({ speaker: { id: speaker.id, name: 'Alias' } });
  expect(f.call('units.inspectEdit', { operationId, kind: 'createAndAssign', payload })).toEqual({
    status: 'committed',
    result: current,
  });
  expect(f.histories()).toEqual(history);
  const receipt = f.db
    .prepare('SELECT result_json FROM edit_receipts WHERE operation_id=?')
    .get(operationId) as { result_json: string };
  expect(receipt.result_json).not.toContain('Retired name');
  expect(receipt.result_json).not.toContain('Alias');
});

it('only fills missing recipients and refuses a filtered replay over hidden targets', () => {
  const { f, root, read, select, first, second, move } = setup();
  const next = f.call<Unit>('units.create', {
    layerId: root.layerId,
    startMs: 1000,
    endMs: 1500,
    text: 'Private',
  });
  select([first]);
  const held = read();
  const unitIds = [root.id, next.id];
  const operationId = 'fill';
  const edit = {
    unitIds,
    recipientIds: [first],
    recipientAction: 'add',
    audience: null,
    operationId,
  };
  expect(f.call('speakers.assign', edit)).toMatchObject([{ id: next.id, recipientIds: [first] }]);
  const receipt = f.db
    .prepare("SELECT result_json FROM edit_receipts WHERE operation_id='fill'")
    .get() as { result_json: string };
  expect(receipt.result_json).not.toMatch(/Private|draftText|"text"/);
  expect(read()).toEqual(held);
  const manuscriptId = f.a.scope.slice('manuscript/'.length);
  const visible = { manuscriptId, viewScope: { manuscriptId, kind: 'units', unitIds: [root.id] } };
  for (const direction of ['undo', 'redo'] as const) {
    const state = f.histories();
    expect(() =>
      f.call('units.' + direction, { ...visible, operationId: 'filtered-' + direction }),
    ).toThrow(/hidden unit/);
    expect(f.histories()).toEqual(state);
    move(direction, 'full-' + direction);
    expect(read()).toEqual(held);
    expect(read(next.id).recipientIds).toEqual(direction === 'undo' ? [] : [first]);
  }
  f.call('speakers.assign', { ...edit, operationId: 'both', recipientIds: [second] });
  expect(() => f.call('units.undo', visible)).toThrow(/hidden unit/);
  const scopeId = f.a.scope;
  const summary = f.call<{ epoch: number; revisions: Record<string, number> }>(
    'history.readSummary',
    { scopeId },
  );
  const prior = f.state(scopeId).undo.at(-2)!;
  const jump = {
    epoch: summary.epoch,
    scopeId,
    revisions: { [scopeId]: summary.revisions[scopeId] },
    target: { kind: 'after', frameId: prior.frameId },
    operationId: 'jump',
    viewScope: visible.viewScope,
  };
  const before = f.histories();
  expect(() => f.call('history.jump', jump)).toThrow(/hidden unit/);
  expect(() =>
    f.call('history.undo', {
      ...f.request(scopeId, 'undo', 'hidden-step'),
      viewScope: visible.viewScope,
    }),
  ).toThrow(/hidden unit/);
  expect(f.histories()).toEqual(before);
  f.reopen();
  for (const id of unitIds) expect(read(id).recipientIds).toEqual([first, second].sort());
});
it('binds the current speaker before confirming a switch and preserves unselected recipients', () => {
  const { f, root, first, second, read, select } = setup();
  select([second]);
  const unitIds = [root.id];
  f.call('speakers.assign', { unitIds, speakerId: first });
  const change = {
    unitIds,
    recipientIds: [first],
    audience: null,
    confirm: true,
    operationId: 'change',
  };
  const request = () => ({ ...change, assignmentBasis: readSpeakerAssignmentBasis(f.db, change) });
  const old = request();
  const switchSpeaker = { unitIds, speakerId: second };
  const prior = readSpeakerAssignmentBasis(f.db, switchSpeaker);
  f.call('speakers.patch', {
    id: first,
    operationId: 'access',
    accessRights: { value: 'restricted', expectedRevision: 0 },
  });
  expect(() =>
    callDesktopSession(f.sessionId, 'speakers.assign', {
      ...switchSpeaker,
      confirm: true,
      operationId: 'stale',
      assignmentBasis: prior,
    }),
  ).toThrow(/stale/);
  expect(() => callDesktopSession(f.sessionId, 'speakers.assign', old)).toThrow(/stale/);
  callDesktopSession(f.sessionId, 'speakers.assign', request());
  f.reopen();
  expect(read()).toMatchObject({ speakerId: null, recipientIds: [first, second].sort() });
});
