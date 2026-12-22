import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import {
  readRelations,
  writeRelations,
  replayRelations,
  type MaterialChange,
} from './materialRelations';
import { createDefinition } from './customFields';
import { createSpeaker, readProfile } from './speakers';
import type { MaterialEdit, MaterialTarget } from './materialTypes';
import { checkSerials } from './personSerials';
import { readState } from './participantWriteRows';
function setup() {
  const f = fixture();
  const target: MaterialTarget = { kind: 'manuscript', id: f.a.scope.slice(11) };
  const other: MaterialTarget = {
    kind: 'asset',
    id: (f.db.prepare('SELECT id FROM project_assets LIMIT 1').get() as { id: string }).id,
  };
  const reused = createSpeaker(f.db, { name: 'Other' });
  const edit: MaterialEdit = {
    people: [
      { personId: reused.id, roles: [] },
      { personId: 'new', roles: ['speaker', 'recordist', 'role'] },
    ],
    newPeople: [{ draftId: 'new', pseudonym: 'Alias', fieldValues: {}, definitionRevisions: {} }],
    newTerms: [
      { draftId: 'g', label: 'Narrative', kind: 'genre' },
      { draftId: 'k', label: 'Narrative', kind: 'keyword' },
      { draftId: 'role', label: 'Guide', kind: 'role' },
    ],
    genres: ['g'],
    keywords: ['k'],
    termRevisions: { speaker: 0, recordist: 0 },
  };
  const write = (e = edit, t = target) => f.db.transaction(() => writeRelations(f.db, t, e))();
  const step = (change: MaterialChange, undo = true) =>
    f.db.transaction(() => replayRelations(f.db, f.sessionId, change, undo, 'test'))();
  return { f, write, step, target, other, edit, reused };
}
it('preserves reused membership, protects required values and restores original IDs and revisions across reopen', () => {
  const { f, write, step, target, edit, reused } = setup();
  const old = readState(f.db, reused.id);
  const field = createDefinition(f.db, {
    targetType: 'speaker',
    name: { und: 'Status' },
    fieldType: 'text',
    required: true,
  });
  expect(() => write()).toThrow();
  expect(checkSerials(f.db).high).toBe(1);
  edit.newPeople[0]!.fieldValues = { [field.id]: 'value' };
  edit.newPeople[0]!.definitionRevisions = { [field.id]: field.revision + 1 };
  expect(() => write()).toThrow();
  expect(checkSerials(f.db).high).toBe(1);
  edit.newPeople[0]!.definitionRevisions = { [field.id]: field.revision };
  const change = write();
  const { id, state } = change.newPeople[0]!;
  expect(state.data).toMatchObject({
    fields: { code: 'P002', pseudonym: 'Alias' },
    projectRoles: [],
    fieldValues: { [field.id]: 'value' },
  });
  expect(change.newTerms).toHaveLength(3);
  expect(change.after.people.find((p) => p.personId === id)?.roles).toHaveLength(3);
  expect(readState(f.db, reused.id)).toEqual(old);
  f.reopen();
  expect(readRelations(f.db, target)).toEqual(change.after);
  const reverse = step(change);
  expect(readProfile(f.db, id)).toBeNull();
  expect(readState(f.db, reused.id)).toEqual(old);
  expect(checkSerials(f.db).high).toBe(2);
  f.reopen();
  const restored = step(reverse, false);
  expect(restored.newPeople[0]!.state.data).toEqual(state.data);
  expect(restored.newPeople[0]!.state.stamp.revisions.code).toBe(1);
  expect(restored.newTerms.every((t) => t.revision === 1)).toBe(true);
  f.reopen();
  expect(readRelations(f.db, target)).toEqual(change.after);
  step(restored);
});
it('rejects duplicates, wrong kinds and orphan creations without allocating codes; protects a later external reference', () => {
  const { f, write, step, target, other, edit } = setup();
  for (const patch of [
    { people: [] },
    { people: [...edit.people, edit.people[0]!] },
    { genres: ['k'] },
    { keywords: [] },
    { newTerms: [] },
  ]) {
    expect(() => write({ ...edit, ...patch })).toThrow();
    expect(checkSerials(f.db).high).toBe(1);
  }
  const first = write();
  const personId = first.newPeople[0]!.id;
  const second = write(
    {
      ...edit,
      people: [{ personId, roles: [] }],
      newPeople: [],
      termRevisions: {},
      newTerms: [{ draftId: 'g', kind: 'genre', label: 'ＮＡＲＲＡＴＩＶＥ' }],
      keywords: [],
    },
    other,
  );
  expect(second.newTerms).toEqual([]);
  expect(second.after.genres).toEqual(first.after.genres);
  expect(() => step(first)).toThrow();
  expect(readRelations(f.db, target)).toEqual(first.after);
  step(second);
  f.db.prepare('UPDATE speakers SET profile_revision=profile_revision+1 WHERE id=?').run(personId);
  expect(() => step(first)).toThrow();
  expect(readRelations(f.db, target)).toEqual(first.after);
});
it('rolls back a late term conflict on redo and refuses stale or cross-category references', () => {
  const { f, write, step, edit, other, target } = setup();
  const first = write();
  const id = first.after.genres[0]!;
  const reuse = {
    ...edit,
    people: [],
    newPeople: [],
    newTerms: [],
    keywords: [],
    genres: [id],
    termRevisions: { [id]: 1 },
  };
  expect(() => write(reuse, other)).toThrow();
  expect(() =>
    write({ ...reuse, termRevisions: { [id]: 0 }, genres: [], keywords: [id] }, other),
  ).toThrow();
  const reverse = step(first);
  f.db
    .prepare(
      "INSERT INTO participant_terms(id,label,kind,name_key) VALUES ('other','Narrative','keyword','NARRATIVE')",
    )
    .run();
  expect(() => step(reverse, false)).toThrow();
  expect(readRelations(f.db, target)).toEqual(first.before);
  expect(readState(f.db, first.newPeople[0]!.id)).toBeNull();
});

it('rejects shadowing a virtual preset and blocks withdrawal when another frame holds a created identity', () => {
  const { f, write, step, edit, target } = setup();
  expect(() =>
    write({
      ...edit,
      newTerms: edit.newTerms.map((t) => (t.kind === 'role' ? { ...t, draftId: 'speaker' } : t)),
      people: [{ personId: 'new', roles: ['speaker'] }],
    }),
  ).toThrow();
  const change = write();
  const id = change.newPeople[0]!.id;
  f.call('speakers.assign', { speakerId: id, unitIds: [f.a.unit.id], operationId: 'other-frame' });
  f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-assignment'));
  expect(() => step(change)).toThrow();
  expect(readRelations(f.db, target)).toEqual(change.after);
});
