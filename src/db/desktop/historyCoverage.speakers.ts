import { readSpeakerAssignmentBasis } from './speakerAssign';
import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { pair } from './historyCoverage.previews';
import { change } from './historyCoverage.layers';
import { readEffect } from './historyCoverage.queries';
import { list } from './historyCoverage.times';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import type { Speaker } from './speakers';
import { patchSpeaker } from './speakerFields';
type Fixture = ReturnType<typeof fixture>;
const create = (f: Fixture) =>
  f.call<Speaker>('speakers.create', { operationId: globalThis.crypto.randomUUID(), name: 'Ada' })
    .id;
const directory = (f: Fixture) => f.call<Speaker[]>('speakers.list');
function step(f: Fixture, direction: 'redo' | 'undo', id: string) {
  return f.call('history.' + direction, f.request(f.projectScope, direction, id));
}
export const coverageScenarios = {
  'speakers.patch|fields|desktop:call': (verify) => {
    const f = fixture(),
      id = create(f);
    const input = {
      id,
      dialect: { expectedRevision: 0, value: 'North' },
      projectRoles: { expectedRevision: 0, value: ['speaker', 'translator'] },
    };
    const c = change(
      f,
      input,
      () => directory(f).map((s) => [s.id, s.dialect, s.projectRoles]),
      [[id, 'North', ['speaker', 'translator']]],
      'speaker',
    );
    expect(verify(c.effect)).toMatchObject({ id, revisions: { dialect: 1 }, profileRevision: 1 });
    c.replay(() => f.call('speakers.patch', c.effect.input));
    expect(directory(f)[0]!).toMatchObject({
      revisions: { dialect: 3 },
      profileRevision: 3,
      projectRoles: ['speaker', 'translator'],
    });
  },
  'speakers.create|directory|desktop:call': (verify) => {
    const f = fixture();
    const c = change(f, { name: 'Ada' }, () => directory(f).map((s) => s.name), ['Ada'], 'speaker');
    const created = verify(c.effect) as Speaker;
    expect(created.name).toBe('Ada');
    expect(directory(f)).toEqual([created]);
    c.replay(() => f.call('speakers.create', c.effect.input));
    const restored = directory(f)[0]!;
    expect(Date.parse(restored.updatedAt)).toBeGreaterThan(Date.parse(created.updatedAt));
    expect(directory(f)).toEqual([
      { ...created, updatedAt: restored.updatedAt, profileRevision: created.profileRevision + 1 },
    ]);
  },
  'speakers.createAndAssign|retain|desktop:call': (verify) => {
    const { f, left, right } = pair(),
      unitIds = [left.id, right.id];
    const c = change(
      f,
      { name: 'Ada', unitIds, assignmentBasis: readSpeakerAssignmentBasis(f.db, { unitIds }) },
      () => list(f).map((u) => u.speakerId !== null),
      [true, true],
      'assign',
    );
    const { speaker } = verify(c.effect) as { speaker: Speaker };
    expect(list(f).map((u) => u.speakerId)).toEqual([speaker.id, speaker.id]);
    const saved = f.histories();
    f.call('speakers.createAndAssign', c.effect.input);
    expect(f.histories()).toEqual(saved);
    f.call('history.undo', f.request(f.a.scope, 'undo', 'unassign'));
    expect(list(f).map((u) => u.speakerId)).toEqual([null, null]);
    expect(directory(f)).toEqual([speaker]);
    f.call('history.redo', f.request(f.a.scope, 'redo', 'reassign'));
    f.reopen();
    expect(list(f).map((u) => u.speakerId)).toEqual([speaker.id, speaker.id]);
    expect(directory(f)).toEqual([speaker]);
  },
  'speakers.assign|pair|desktop:call': (verify) => {
    const { f, left, right } = pair(),
      speakerId = create(f);
    const c = change(
      f,
      {
        unitIds: [left.id, right.id],
        speakerId,
        assignmentBasis: readSpeakerAssignmentBasis(f.db, {
          unitIds: [left.id, right.id],
          speakerId,
        }),
      },
      () => list(f).map((u) => u.speakerId),
      [speakerId, speakerId],
      'assign',
    );
    expect(verify(c.effect)).toMatchObject([{ speakerId }, { speakerId }]);
    c.replay(() => f.call('speakers.assign', c.effect.input));
  },
  'speakers.assign|recipients|desktop:call': (verify) => {
    const { f, left, right } = pair();
    const recipientIds = [create(f), create(f)].sort();
    const targets = { unitIds: [left.id, right.id], recipientIds };
    const input = {
      ...targets,
      recipientAction: 'add',
      audience: null,
      assignmentBasis: readSpeakerAssignmentBasis(f.db, targets),
    };
    const read = () => list(f).map((u) => u.recipientIds ?? []);
    expect(read()).toEqual([[], []]);
    const c = change(f, input, read, [recipientIds, recipientIds], 'assign');
    expect(verify(c.effect)).toMatchObject([{ recipientIds }, { recipientIds }]);
    const saved = f.histories();
    expect(() => f.call('speakers.assign', { ...input, operationId: 'stale-selection' })).toThrow(
      'stale',
    );
    expect(f.histories()).toEqual(saved);
    c.replay(() => f.call('speakers.assign', c.effect.input));
    expect(read()).toEqual([recipientIds, recipientIds]);
  },
  'speakers.clear|one|desktop:call': (verify) => {
    const { f, left, right } = pair(),
      speakerId = create(f);
    f.call('speakers.assign', { unitIds: [left.id, right.id], speakerId });
    const c = change(
      f,
      {
        unitIds: [left.id],
        assignmentBasis: readSpeakerAssignmentBasis(f.db, { unitIds: [left.id] }),
      },
      () => list(f).map((u) => u.speakerId),
      [null, speakerId],
      'assign',
    );
    expect(verify(c.effect)).toMatchObject([{ id: left.id, speakerId: null }]);
    c.replay(() => f.call('speakers.clear', c.effect.input));
  },
  'speakers.list|directory|desktop:call': (verify) => {
    const f = fixture(),
      id = create(f);
    expect(verify(readEffect(f))).toMatchObject([{ id, name: 'Ada' }]);
    f.call('speakers.assign', { speakerId: id, unitIds: [f.a.unit.id] });
    expect(directory(f)).toMatchObject([{ id, name: 'Ada' }]);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;

it('does not remove a speaker held by another manuscript or its redo', () => {
  const f = fixture(),
    speakerId = create(f);
  f.call('speakers.assign', { unitIds: [f.b.unit.id], speakerId });
  expect(() => step(f, 'undo', 'held')).toThrow(/stale/);
  f.call('history.undo', f.request(f.b.scope, 'undo', 'release'));
  expect(() => step(f, 'undo', 'held-redo')).toThrow(/stale/);
  expect(directory(f)[0]!.id).toBe(speakerId);
});

it('keeps revision chains through consecutive speaker undos and redos', () => {
  const f = fixture(),
    id = create(f);
  for (const [expectedRevision, value] of ['B', 'C', 'D'].entries())
    f.call('speakers.patch', { id, operationId: value, name: { expectedRevision, value } });
  for (const [index, name] of ['C', 'B', 'Ada', null, 'Ada', 'B', 'C', 'D'].entries()) {
    step(f, index < 4 ? 'undo' : 'redo', 'step' + index);
    expect(directory(f)[0]?.name ?? null).toBe(name);
  }
  expect(directory(f)[0]!.revisions.name).toBe(9);
});
it('merges independent fields but refuses a changed-back external revision', () => {
  const f = fixture(),
    id = create(f);
  f.call('speakers.patch', {
    id,
    operationId: 'rename',
    name: { expectedRevision: 0, value: 'B' },
  });
  patchSpeaker(f.db, { id, operationId: 'other', dialect: { expectedRevision: 0, value: 'West' } });
  step(f, 'undo', 'undo-name');
  expect(directory(f)[0]).toMatchObject({ name: 'Ada', dialect: 'West' });
  for (const [i, value] of ['Other', 'Ada'].entries())
    patchSpeaker(f.db, {
      id,
      operationId: 'external' + i,
      name: { expectedRevision: i + 2, value },
    });
  expect(() => step(f, 'redo', 'redo-name')).toThrow(/stale/);
  expect(directory(f)[0]).toMatchObject({ name: 'Ada', dialect: 'West' });
});
