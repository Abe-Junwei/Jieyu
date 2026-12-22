import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { listDefinitions } from './customFields';
import type { MaterialEdit } from './materialTypes';
import { checkSerials, codeKey, serialOf } from './personSerials';
import { isPersonReferenced } from './personReferences';
import { applyRelations, same } from './participantWriteRelations';
import { draft, readState, storeState, type State } from './participantWriteRows';

type Db = InstanceType<typeof Database>;
function required(db: Db) {
  return listDefinitions(db)
    .filter((d) => d.targetType === 'speaker' && d.required)
    .map(({ id, revision }) => ({ id, revision }))
    .sort((a, b) => a.id.localeCompare(b.id));
}
function values(db: Db, id: string) {
  return db
    .prepare(
      "SELECT definition_id,updated_at FROM custom_field_values WHERE target_type='speaker' AND target_id=? ORDER BY definition_id",
    )
    .all(id);
}
function fail(): never {
  throw Error('material participant conflict');
}
export function createPerson(db: Db, entry: MaterialEdit['newPeople'][number]) {
  const { draftId, pseudonym, fieldValues } = entry;
  const definitions = required(db);
  if (
    Object.keys(entry.definitionRevisions).length !== definitions.length ||
    definitions.some(({ id, revision }) => entry.definitionRevisions[id] !== revision)
  )
    throw Error('material definition changed');
  if (
    typeof pseudonym !== 'string' ||
    fieldValues === null ||
    Array.isArray(fieldValues) ||
    typeof fieldValues !== 'object' ||
    Object.keys(fieldValues).some((key) => !definitions.some((d) => d.id === key))
  )
    fail();
  const name = entry.name?.trim() ?? '';
  const alias = pseudonym.trim();
  const id = randomUUID();
  const data = draft(
    db,
    id,
    null,
    {
      fields: { name: name === '' ? null : name, pseudonym: alias === '' ? null : alias },
      projectRoles: [],
      newRoles: [],
      languages: [],
      evidence: [],
      fieldValues,
    },
    [],
  );
  const state = storeState(db, '', id, null, data) ?? fail();
  return { draftId, id, state, definitions, values: values(db, id) };
}
type Created = ReturnType<typeof createPerson>;
export function replayPeople(db: Db, created: Created[], undo: boolean) {
  return created.map((row) => {
    const { id, state } = row;
    const serial = serialOf(codeKey(state.data.fields.code!));
    if (
      serial === null ||
      !checkSerials(db).used.has(serial) ||
      !same(required(db), row.definitions)
    )
      fail();
    if (undo) {
      if (!same(readState(db, id), state) || !same(values(db, id), row.values)) fail();
      // Current-frame holds have been excluded by the caller. Only remove this
      // creation's own membership and fields before inspecting external references.
      applyRelations(db, id, state.data, null);
      if (isPersonReferenced(db, id)) fail();
      if (db.prepare('DELETE FROM speakers WHERE id=?').run(id).changes !== 1) fail();
      return row;
    }
    if (readState(db, id)) fail();
    const stamp = structuredClone(state.stamp);
    for (const key of Object.keys(stamp.revisions) as (keyof State['stamp']['revisions'])[])
      stamp.revisions[key]++;
    const restored = storeState(db, '', id, null, state.data, stamp) ?? fail();
    return { ...row, state: restored, values: values(db, id) };
  });
}
