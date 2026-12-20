import type Database from 'better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import { withEditReceipt } from './editReceipts';
import { hostScopes } from './historyInvalidation';
import { getProjectIdentity } from './projectIdentity';
import { editHistory, rememberHistoryFrame, type HistoryScope } from './sessionHistory';
import {
  locateCustomFieldValues,
  readLocatedValue,
  setFieldValue,
  requireDefinition,
  type CustomFieldDefinition,
} from './customFields';
import { writeGraphValues, type FieldConversion } from './customFieldMigration';

type Db = InstanceType<typeof Database>;
type Row = Record<string, string | number | null>;
type Snapshot = { definition: Row; options: Row[]; values: FieldConversion[] };
export interface FieldDefinitionUndo {
  sessionId: string;
  id: string;
  before: Snapshot | null;
  after: Snapshot;
  semantic: boolean;
}
function snapshot(db: Db, id: string): Snapshot | null {
  const definition = db.prepare('SELECT * FROM custom_field_definitions WHERE id=?').get(id) as
    Row | undefined;
  if (!definition) return null;
  const options = db
    .prepare('SELECT * FROM custom_field_options WHERE definition_id=? ORDER BY id')
    .all(id) as Row[];
  const values = locateCustomFieldValues(db, id).map(
    (location) =>
      ({
        ...location,
        definitionId: id,
        value: readLocatedValue(db, id, location),
      }) as FieldConversion,
  );
  return { definition, options, values };
}
function content(value: Snapshot | null) {
  if (!value) return null;
  const { revision: _revision, updated_at: _time, ...definition } = value.definition;
  return { definition, options: value.options, values: value.values };
}
export function editFieldDefinition(
  db: Db,
  sessionId: string,
  kind: string,
  input: Record<string, unknown>,
  write: (db: Db, input: unknown) => CustomFieldDefinition,
) {
  const { operationId, ...payload } = input;
  return withEditReceipt(
    db,
    { operationId: operationId as string | undefined, kind, payload, manuscriptId: () => null },
    () => {
      const key = payload.definitionId ?? payload.id;
      const before = typeof key === 'string' ? snapshot(db, key) : null;
      const existing =
        kind === 'customFields.importDefinition' && payload.mode === 'reuse'
          ? new Set(
              (db.prepare('SELECT id FROM custom_field_definitions').all() as { id: string }[]).map(
                (row) => row.id,
              ),
            )
          : null;
      const result = write(db, payload),
        id = result.id;
      if (existing?.has(id) === true) return result;
      const after = snapshot(db, id);
      if (!after) throw new Error('field definition readback failed');
      if (isDeepStrictEqual(content(before), content(after))) return result;
      const project = getProjectIdentity(db);
      if (!project) throw new Error('project is missing');
      const scopes = new Set<HistoryScope>([`project/${project.id}`]);
      for (const value of after.values) {
        for (const scope of hostScopes(
          db,
          value.unitId === undefined ? value.targetType : 'unit',
          value.unitId ?? value.targetId,
        ))
          scopes.add(scope);
      }
      rememberHistoryFrame(
        sessionId,
        {
          kind: 'fieldDefinition',
          undo: {
            sessionId,
            id,
            before,
            after,
            semantic: before !== null && before.definition.revision !== after.definition.revision,
          },
        },
        [...scopes],
      );
      return result;
    },
  );
}
function insert(db: Db, table: 'custom_field_definitions' | 'custom_field_options', row: Row) {
  const columns = Object.keys(row);
  db.prepare(
    `INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`,
  ).run(...Object.values(row));
}
// A definition can be used by several participant frames. Walk just this
// version interval, stopping at the next edit of the same definition.
function advanceSpeakerDefinition(
  db: Db,
  undo: FieldDefinitionUndo,
  forward: boolean,
  from: number,
  to: number,
) {
  const stack = editHistory()
    .books.get(undo.sessionId)
    ?.get(`project/${getProjectIdentity(db)!.id}`)?.[forward ? 'redo' : 'undo'];
  if (!stack) throw Error('field definition is stale');
  for (let i = stack.length - 2; i >= 0; i--) {
    const edit = stack[i]!.edit;
    if (edit.kind === 'fieldDefinition' && edit.undo.id === undo.id) {
      const adjacent = forward ? edit.undo.before : edit.undo.after;
      if (adjacent && adjacent.definition.revision === from) adjacent.definition.revision = to;
      break;
    }
    if (edit.kind !== 'participant') continue;
    for (const dependency of edit.undo.dependencies.definitions)
      if (dependency.id === undo.id && dependency.revision === from) dependency.revision = to;
  }
}

export function replayFieldDefinition(db: Db, undo: FieldDefinitionUndo, forward: boolean) {
  const { id } = undo,
    current = snapshot(db, id),
    expected = forward ? undo.before : undo.after,
    next = forward ? undo.after : undo.before;
  const speaker = undo.after.definition.target_type === 'speaker';
  if (
    (speaker && current?.definition.revision !== expected?.definition.revision) ||
    !isDeepStrictEqual(content(current), content(expected))
  )
    throw new Error('field definition is stale');
  if (current) db.prepare('DELETE FROM custom_field_options WHERE definition_id=?').run(id);
  if (!next) {
    if (current?.values.length !== 0) throw new Error('field definition is stale');
    db.prepare('DELETE FROM custom_field_definitions WHERE id=?').run(id);
  } else {
    if (!current) insert(db, 'custom_field_definitions', next.definition);
    else {
      const revision = Number(current.definition.revision) + (undo.semantic ? 1 : 0);
      const row = { ...next.definition, revision, updated_at: new Date().toISOString() };
      db.prepare(
        `UPDATE custom_field_definitions SET ${Object.keys(row)
          .map((key) => key + '=?')
          .join(',')} WHERE id=?`,
      ).run(...Object.values(row), id);
    }
    for (const option of next.options) insert(db, 'custom_field_options', option);
    if (current && !isDeepStrictEqual(current.values, next.values)) {
      const { revision } = requireDefinition(db, id);
      const graphs = new Map<string, FieldConversion[]>();
      for (const item of next.values) {
        if (item.unitId !== undefined) {
          const group = graphs.get(item.unitId) ?? [];
          group.push(item);
          graphs.set(item.unitId, group);
        } else setFieldValue(db, { ...item, expectedRevision: revision });
      }
      for (const [unitId, values] of graphs) writeGraphValues(db, id, unitId, values);
    }
  }
  const saved = snapshot(db, id);
  if (!isDeepStrictEqual(content(saved), content(next)))
    throw new Error('field definition readback failed');
  if (speaker && next) {
    const from = Number(next.definition.revision);
    const to = current ? Number(current.definition.revision) + Number(undo.semantic) : from;
    if (!Number.isSafeInteger(to) || saved?.definition.revision !== to)
      throw Error('field definition readback failed');
    if (from !== to) {
      advanceSpeakerDefinition(db, undo, forward, from, to);
      next.definition.revision = to;
    }
  }
}
