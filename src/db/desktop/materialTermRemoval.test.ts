import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';

function setup() {
  const f = fixture();
  f.db.exec(`INSERT INTO participant_terms(id,kind,label,name_key,is_builtin) VALUES
 ('story-id','genre','Story','story',0),('helper-id','role','Helper','helper',0),
 ('keyword-id','keyword','River','river',0)`);
  const remove = (id: string, expectedRevision = 0, operationId = 'remove-' + id) =>
    f.call('materialTerms.remove', { id, expectedRevision, operationId });
  const row = (id = 'story-id') =>
    f.db.prepare('SELECT label,revision FROM participant_terms WHERE id=?').get(id);
  const replay = (direction: 'undo' | 'redo', key: string) =>
    f.call('history.' + direction, f.request(f.projectScope, direction, key));
  return { f, remove, row, replay };
}

it('removes only unused custom terms, checks operation receipts and preserves monotone revisions', () => {
  const { f, remove, row, replay } = setup();
  expect(remove('story-id')).toEqual({ id: 'story-id' });
  expect(row()).toBeUndefined();
  expect(
    f.call('units.inspectEdit', {
      operationId: 'remove-story-id',
      kind: 'materialTermUpdate',
      payload: { id: 'story-id', expectedRevision: 0 },
    }),
  ).toMatchObject({ status: 'committed', result: { id: 'story-id' } });
  expect(() => remove('story-id', 1)).toThrow('operation id conflict');
  replay('undo', 'first-undo');
  expect(row()).toEqual({ label: 'Story', revision: 1 });
  expect(remove('story-id')).toEqual({ id: 'story-id' });
  expect(row()).toEqual({ label: 'Story', revision: 1 });
  expect(() => remove('story-id', 1, 'held')).toThrow('material term history is in use');
  replay('redo', 'first-redo');
  replay('undo', 'second-undo');
  expect(row()).toEqual({ label: 'Story', revision: 2 });
  replay('redo', 'second-redo');
  remove('helper-id');
  remove('keyword-id');
  f.reopen();
  for (const id of ['story-id', 'helper-id', 'keyword-id']) expect(row(id)).toBeUndefined();
});

it('checks active and recycled owner bindings, revision, presets and invalid payloads before deleting', () => {
  const { f, remove, row } = setup();
  const state = f.histories();
  expect(() => remove('helper-id', 1)).toThrow('material term conflict');
  f.db.exec(
    "INSERT INTO participant_terms (id,kind,label,name_key,is_builtin) VALUES ('protected-id','role','Protected','protected',1)",
  );
  expect(() => remove('protected-id')).toThrow('material term conflict');
  expect(() =>
    f.call('materialTerms.remove', { id: 'story-id', operationId: 'missing' }),
  ).toThrow();
  const id = f.a.scope.slice('manuscript/'.length);
  f.db
    .prepare("INSERT INTO manuscript_terms(owner_id,term_id,kind) VALUES (?,'story-id','genre')")
    .run(id);
  expect(() => remove('story-id')).toThrow('material term in use');
  f.db
    .prepare("UPDATE manuscripts SET deleted_at='2026-12-21',retain_until='2027-01-21' WHERE id=?")
    .run(id);
  expect(() => remove('story-id')).toThrow('material term in use');
  expect(row()).toMatchObject({ revision: 0 });
  expect(f.histories()).toEqual(state);
});

it('refuses occupied name on undo and later revisions on redo without consuming the step', () => {
  const { f, remove, row, replay } = setup();
  remove('story-id');
  f.db.exec(
    "INSERT INTO participant_terms(id,kind,label,name_key) VALUES ('other-id','genre','Story','story')",
  );
  const deleted = f.histories();
  expect(() => replay('undo', 'undo')).toThrow();
  expect(row()).toBeUndefined();
  expect(f.histories()).toEqual(deleted);
  f.db.exec("DELETE FROM participant_terms WHERE id='other-id'");
  replay('undo', 'undo');
  f.db.exec("UPDATE participant_terms SET revision=revision+1 WHERE id='story-id'");
  const restored = f.histories();
  expect(() => replay('redo', 'redo')).toThrow('material term conflict');
  expect(row()).toMatchObject({ revision: 2 });
  expect(f.histories()).toEqual(restored);
});

it('protects the last custom project-role binding and its retained history until reopen', () => {
  const { f, remove, row } = setup();
  function save(id: string | null, projectRoles: string[], operationId: string) {
    const { data, basis } = f.call<import('./participantTypes').ParticipantDetail>(
      'participants.detail',
      { id },
    );
    return f.call<{ id: string }>('participants.save', {
      id,
      action: 'save',
      operationId,
      basis,
      data: { ...data, projectRoles },
    }).id;
  }
  const id = save(null, ['helper-id'], 'create');
  expect(() => remove('helper-id')).toThrow('material term in use');
  save(id, [], 'unlink');
  expect(() => remove('helper-id')).toThrow('material term history is in use');
  f.reopen();
  remove('helper-id');
  expect(row('helper-id')).toBeUndefined();
});
