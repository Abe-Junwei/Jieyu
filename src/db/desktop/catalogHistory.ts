import { assertBridgeIntegrity } from './bridgeStore';
import { schemeReferences } from './orthographyProfile';
import { catalogReferenceDefinitions, hasLanguageReference } from './customFields';
import type Database from 'better-sqlite3';
import { editDigest, withEditReceipt } from './editReceipts';
import { readHistory, editHistory, historyHoldsIds, rememberHistoryFrame } from './sessionHistory';
import { getProjectIdentity } from './projectIdentity';

type Db = InstanceType<typeof Database>;
const tables = {
  'material-term': 'participant_terms',
  language: 'languages',
  orthography: 'orthographies',
  'orthography-bridge': 'orthography_bridges',
} as const;
const details = [
  'language_display_names',
  'language_aliases',
  'language_catalog_history',
  'language_distribution_places',
  'language_observations',
] as const;
export { details as catalogDetailTables };
type Target = keyof typeof tables;
type Row = Record<string, string | number | null>;
type Snapshot = { row: Row; details: Row[][]; fields: Row[] };
export interface CatalogUndo {
  sessionId?: string;
  id: string;
  target: Target;
  before: Snapshot | null;
  after: Snapshot | null;
}
function snapshot(db: Db, target: Target, id: string): Snapshot | null {
  const row = db.prepare(`SELECT * FROM ${tables[target]} WHERE id=?`).get(id) as Row | undefined;
  if (!row) return null;
  return {
    row,
    details:
      target === 'language'
        ? details.map(
            (table) =>
              db.prepare(`SELECT * FROM ${table} WHERE language_id=? ORDER BY id`).all(id) as Row[],
          )
        : [],
    fields:
      target === 'material-term'
        ? []
        : (db
            .prepare(
              'SELECT * FROM custom_field_values WHERE target_type=? AND target_id=? ORDER BY definition_id',
            )
            .all(target, id) as Row[]),
  };
}
export function registrationSnapshot(
  db: Db,
  target: 'language' | 'orthography',
  id: string,
): CatalogUndo {
  const after = snapshot(db, target, id);
  if (!after) throw Error('registration is missing');
  return { id, target, before: null, after };
}
type CatalogKind =
  | 'materialTermUpdate'
  | 'languageEnsure'
  | 'languageUpdate'
  | 'orthographyCreate'
  | 'orthographyUpdate'
  | 'bridgeCreate'
  | 'bridgeUpdate';
export function editCatalog<T extends { id: string }>(
  db: Db,
  sessionId: string,
  kind: CatalogKind,
  target: Target,
  input: { operationId?: string; id?: string; remove?: true },
  write: (created: () => void) => T,
): T {
  const { operationId, ...payload } = input;
  return withEditReceipt(db, { operationId, kind, payload, manuscriptId: () => null }, () => {
    const before = kind.endsWith('Update') ? snapshot(db, target, input.id!) : null;
    if (input.remove === true && target === 'orthography' && input.id !== undefined) {
      const scopes = editHistory().books.get(sessionId);
      for (const scope of scopes?.keys() ?? [])
        if (historyHoldsIds(sessionId, scope, new Set([input.id])))
          throw Error('scheme history is in use');
    }
    let inserted = false;
    const result = write(() => {
      inserted = true;
    });
    if (kind === 'languageEnsure' && !inserted) return result;
    const after = snapshot(db, target, result.id);
    if ((after === null) !== (input.remove === true || kind === 'materialTermUpdate'))
      throw new Error('catalog readback failed');
    if (editDigest('catalog', { value: before }) !== editDigest('catalog', { value: after })) {
      const project = getProjectIdentity(db);
      if (!project) throw new Error('project is missing');
      rememberHistoryFrame(
        sessionId,
        {
          kind: 'catalog',
          undo: {
            id: result.id,
            target,
            before,
            after,
            ...(target === 'material-term' ? { sessionId } : {}),
          },
        },
        [`project/${project.id}`],
      );
    }
    return result;
  });
}
// Include recycled owners: they retain their roster and tags until permanent purge.
function deleteUnusedTerm(
  db: Db,
  id: string,
  sessionId: string,
  expectedRevision: number,
  own?: CatalogUndo,
) {
  if (
    db
      .prepare(
        `SELECT 1 FROM project_roles WHERE role=@id
    UNION ALL SELECT 1 FROM asset_roles WHERE role=@id
    UNION ALL SELECT 1 FROM manuscript_roles WHERE role=@id
    UNION ALL SELECT 1 FROM asset_terms WHERE term_id=@id
    UNION ALL SELECT 1 FROM manuscript_terms WHERE term_id=@id LIMIT 1`,
      )
      .get({ id }) !== undefined
  )
    throw Error('material term in use');
  for (const scope of readHistory().books.get(sessionId)?.keys() ?? [])
    if (historyHoldsIds(sessionId, scope, new Set([id]), own))
      throw Error('material term history is in use');
  if (
    db
      .prepare('DELETE FROM participant_terms WHERE id=? AND revision=? AND is_builtin=0')
      .run(id, expectedRevision).changes !== 1
  )
    throw Error('material term conflict');
}

export function removeMaterialTerm(
  db: Db,
  sessionId: string,
  input: { operationId: string; id: string; expectedRevision: number },
) {
  const { id, expectedRevision } = input;
  return editCatalog(db, sessionId, 'materialTermUpdate', 'material-term', input, () => {
    deleteUnusedTerm(db, id, sessionId, expectedRevision);
    return { id };
  });
}
function insert(
  db: Db,
  table: (typeof tables)[Target] | (typeof details)[number] | 'custom_field_values',
  row: Row,
) {
  const columns = Object.keys(row);
  db.prepare(
    `INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`,
  ).run(...Object.values(row));
}
// Compare business values. Revision counters must advance even when replaying an older state.
function fingerprint(value: Snapshot | null) {
  if (!value) return null;
  const { catalog_revision: _catalog, revision: _revision, ...row } = value.row;
  return editDigest('catalog', { value: { ...value, row } });
}
export function replayCatalog(db: Db, undo: CatalogUndo, forward: boolean) {
  const { id, target } = undo,
    table = tables[target];
  const expected = forward ? undo.before : undo.after,
    next = forward ? undo.after : undo.before;
  if (target === 'material-term') {
    const row = undo.before?.row;
    if (!row || row.is_builtin !== 0 || typeof row.revision !== 'number')
      throw Error('material term conflict');
    if (forward) {
      const current = snapshot(db, target, id);
      if (fingerprint(current) !== fingerprint(expected) || current?.row.revision !== row.revision)
        throw Error('material term conflict');
      if (undo.sessionId === undefined) throw Error('material term conflict');
      deleteUnusedTerm(db, id, undo.sessionId, row.revision, undo);
    } else {
      row.revision++;
      insert(db, table, row);
    }
    if (
      editDigest('catalog', { value: snapshot(db, target, id) }) !==
      editDigest('catalog', { value: next })
    )
      throw Error('catalog replay readback failed');
    return;
  }
  const live = snapshot(db, target, id);
  if (fingerprint(live) !== fingerprint(expected)) throw new Error('catalog history is stale');
  if (
    target === 'language' &&
    !next &&
    (db.prepare('SELECT 1 FROM person_languages WHERE language_id=? LIMIT 1').get(id) !==
      undefined ||
      hasLanguageReference(db, id))
  )
    throw Error('metadata language is in use: ' + id);
  if (target === 'orthography' && !next && schemeReferences(db, id).length > 0)
    throw Error('scheme in use or stale');
  if (
    target === 'orthography-bridge' &&
    !next &&
    catalogReferenceDefinitions(db, id, target).length > 0
  )
    throw Error('bridge is in use');
  // Remove changed rows first so a preferred-record switch never hits a transient duplicate.
  const changed = details.map((_, i) => {
    const old = new Map(expected?.details[i]?.map((row) => [row.id, JSON.stringify(row)]));
    const fresh = new Map(next?.details[i]?.map((row) => [row.id, JSON.stringify(row)]));
    return new Set(
      [...old.keys(), ...fresh.keys()].filter((key) => old.get(key) !== fresh.get(key)),
    );
  });
  if (target === 'language' && expected)
    details.forEach((detail, i) => {
      for (const key of changed[i]!)
        db.prepare(`DELETE FROM ${detail} WHERE language_id=? AND id=?`).run(id, key);
    });
  if (!next) {
    // Never reuse a revision observed on an abandoned edit branch.
    if ((target === 'orthography-bridge' || target === 'orthography') && expected && live)
      expected.row.revision = Number(live.row.revision) + 1;
    db.prepare('DELETE FROM custom_field_values WHERE target_type=? AND target_id=?').run(
      target,
      id,
    );
    db.prepare(`DELETE FROM ${table} WHERE id=?`).run(id);
  } else {
    if (!expected) {
      insert(db, table, next.row);
      for (const field of next.fields) insert(db, 'custom_field_values', field);
    } else {
      if (
        target === 'orthography-bridge' &&
        JSON.stringify(expected.fields) !== JSON.stringify(next.fields)
      ) {
        db.prepare('DELETE FROM custom_field_values WHERE target_type=? AND target_id=?').run(
          target,
          id,
        );
        for (const field of next.fields) insert(db, 'custom_field_values', field);
      }
      const counter =
        target === 'language'
          ? 'catalog_revision'
          : target === 'orthography' || target === 'orthography-bridge'
            ? 'revision'
            : null;
      const columns = Object.keys(next.row).filter(
        (key) => key !== 'id' && key !== counter && next.row[key] !== expected.row[key],
      );
      const updates = columns.map((key) => key + '=?');
      if (counter !== null) updates.push(counter + '=' + counter + '+1');
      if (updates.length > 0)
        db.prepare(`UPDATE ${table} SET ${updates.join(',')} WHERE id=?`).run(
          ...columns.map((key) => next.row[key]),
          id,
        );
    }
    next.details.forEach((rows, index) => {
      for (const row of rows) if (changed[index]!.has(row.id)) insert(db, details[index]!, row);
    });
  }
  if (target === 'orthography' || target === 'orthography-bridge')
    assertBridgeIntegrity(db, target === 'orthography' ? id : undefined);
  if (fingerprint(snapshot(db, target, id)) !== fingerprint(next))
    throw new Error('catalog replay readback failed');
}
