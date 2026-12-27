import { assertChangedNameFree } from './namingPresetImport';
import type { MaterialRelations } from './materialTypes';
import { readRelations } from './materialRelations';
import { visibleMedia } from './mediaDisplayName';
import type Database from 'better-sqlite3';
import type { LanguageDisplay } from '../../desktop/languageDisplay';
import { readLanguageDisplays, writeLanguageDisplays } from './languageDisplay';
import { readStringMap } from './stringMap';
import { listDefinitions, writeRequiredFieldValues } from './customFields';
import {
  insertProjectLanguages,
  insertManuscriptLanguages,
  type LanguageSelection,
} from './projectLanguages';

type SqliteDatabase = InstanceType<typeof Database>;
export type MetadataKind = 'project' | 'manuscript';
export interface MetadataSnapshot {
  materialReceipt?: import('./materialTypes').MaterialReceipt;
  relations?: MaterialRelations;
  kind: MetadataKind;
  id: string;
  title: Record<string, string>;
  revision: number;
  lifecycleGeneration: number | null;
  description: string | null;
  readonly createdAt?: string;
  readonly source?: { assetId: string; displayName: string } | null;
  objectLanguages: LanguageSelection[];
  workingLanguages: LanguageSelection[];
  /** Project snapshots only. A language without a row is shown by its root language name. */
  languageDisplays?: LanguageDisplay[];
  fieldValues: Record<string, unknown>;
  definitionRevisions: Record<string, number>;
}
// Session history and fieldwork digests still need the binding when the
// label is protected. Public reads and edit receipts omit the whole source.
export function publicMetadata(snapshot: MetadataSnapshot): MetadataSnapshot {
  return snapshot.source?.displayName === '' ? { ...snapshot, source: null } : snapshot;
}
export function readMetadata(db: SqliteDatabase, kind: MetadataKind, id: string): MetadataSnapshot {
  const table = kind === 'project' ? 'project' : 'manuscripts';
  const sourceColumns =
    kind === 'manuscript'
      ? `asset_id,(SELECT a.display_name FROM project_assets a JOIN media ON media.id=a.media_id
        WHERE a.id=manuscripts.asset_id AND a.deleted_at IS NULL AND ${visibleMedia}) AS sourceName,`
      : '';
  const row = db
    .prepare(
      `SELECT title_json,description,metadata_revision,created_at,
      ${sourceColumns}${kind === 'project' ? 'NULL' : 'lifecycle_generation'} AS lifecycleGeneration FROM ${table} WHERE id=?${kind === 'manuscript' ? ' AND deleted_at IS NULL' : ''}`,
    )
    .get(id) as
    | {
        created_at: string;
        asset_id: string | null;
        sourceName: string | null;
        title_json: string;
        description: string | null;
        metadata_revision: number;
        lifecycleGeneration: number | null;
      }
    | undefined;
  if (!row) throw new Error('metadata object is missing');
  const members = db
    .prepare(
      `SELECT role,language_id AS languageId,orthography_id AS orthographyId FROM ${kind === 'project' ? 'project_languages WHERE project_id' : 'manuscript_languages WHERE manuscript_id'}=? ORDER BY role,sort_order`,
    )
    .all(id) as (LanguageSelection & {
    role: string;
  })[];
  const role = (name: string) =>
    members.filter((member) => member.role === name).map(({ role: _role, ...member }) => member);
  const values = db
    .prepare(
      'SELECT definition_id,value_json FROM custom_field_values WHERE target_type=? AND target_id=?',
    )
    .all(kind, id) as { definition_id: string; value_json: string }[];
  return {
    kind,
    id,
    ...(kind === 'manuscript'
      ? {
          relations: readRelations(db, { kind: 'manuscript', id }),
          createdAt: row.created_at,
          source:
            row.asset_id === null
              ? null
              : { assetId: row.asset_id, displayName: row.sourceName ?? '' },
        }
      : {}),
    title: readStringMap(row.title_json),
    revision: row.metadata_revision,
    lifecycleGeneration: row.lifecycleGeneration,
    description: row.description,
    objectLanguages: role('object'),
    workingLanguages: role('working'),
    ...(kind === 'project' ? { languageDisplays: readLanguageDisplays(db, id) } : {}),
    fieldValues: Object.fromEntries(
      values.map((value) => [value.definition_id, JSON.parse(value.value_json) as unknown]),
    ),
    definitionRevisions: Object.fromEntries(
      listDefinitions(db)
        .filter((definition) => definition.targetType === kind)
        .map((definition) => [definition.id, definition.revision]),
    ),
  };
}
export interface MetadataLanguageUse {
  role: 'object' | 'working';
  languageId: string;
  manuscriptTitle: Record<string, string>;
  manuscriptCount?: number;
  manuscriptId?: string;
  layerId?: string;
  layerName: Record<string, string> | null;
}
/** Project roles report affected transcripts; manuscript roles report a blocking layer. */
export function metadataLanguageRemovalUses(
  db: SqliteDatabase,
  before: MetadataSnapshot,
  after: Pick<MetadataSnapshot, 'objectLanguages' | 'workingLanguages'>,
  includeLocation = false,
): MetadataLanguageUse[] {
  const uses: MetadataLanguageUse[] = [];
  for (const role of ['object', 'working'] as const) {
    const kept = new Set(after[`${role}Languages`].map((member) => member.languageId));
    for (const removed of before[`${role}Languages`].filter(
      (member) => !kept.has(member.languageId),
    )) {
      const used =
        before.kind === 'project'
          ? db
              .prepare(
                'SELECT CASE WHEN m.deleted_at IS NULL THEN m.id END AS manuscriptId, m.title_json AS manuscriptTitle, NULL AS layerName, COUNT(*) OVER () AS manuscriptCount FROM manuscript_languages ml JOIN manuscripts m ON m.id=ml.manuscript_id WHERE ml.role=? AND ml.language_id=? ORDER BY m.id LIMIT 1',
              )
              .get(role, removed.languageId)
          : db
              .prepare(
                // Creation/import bind transcription to object, translation/note to working.
                // Unclassified layer kinds retain the existing protection for either role.
                `SELECT CASE WHEN l.deleted_at IS NULL THEN l.id END AS layerId, m.id AS manuscriptId,
                 m.title_json AS manuscriptTitle,l.name_json AS layerName
                 FROM layer_languages ll JOIN layers l ON l.id=ll.layer_id
                 JOIN manuscripts m ON m.id=l.manuscript_id
                 WHERE l.manuscript_id=? AND ll.language_id=?
                 AND CASE l.content_type
                   WHEN 'transcription' THEN 'object'
                   WHEN 'translation' THEN 'working'
                   WHEN 'note' THEN 'working'
                   ELSE ? END = ?
                 ORDER BY l.id LIMIT 1`,
              )
              .get(before.id, removed.languageId, role, role);
      const row = used as
        | {
            manuscriptTitle: string;
            layerName: string | null;
            manuscriptCount?: number;
            manuscriptId: string | null;
            layerId?: string | null;
          }
        | undefined;
      if (row !== undefined)
        uses.push({
          role,
          languageId: removed.languageId,
          manuscriptTitle: readStringMap(row.manuscriptTitle),
          ...(includeLocation && row.manuscriptId !== null
            ? { manuscriptId: row.manuscriptId }
            : {}),
          ...(includeLocation && row.layerId !== undefined && row.layerId !== null
            ? { layerId: row.layerId }
            : {}),
          ...(row.manuscriptCount !== undefined ? { manuscriptCount: row.manuscriptCount } : {}),
          layerName: row.layerName === null ? null : readStringMap(row.layerName),
        });
    }
  }
  return uses;
}
export function assertLanguageRemoval(
  db: SqliteDatabase,
  before: MetadataSnapshot,
  after: MetadataSnapshot,
  retiringRegistrations?: ReadonlySet<string>,
): void {
  if (before.kind === 'project') {
    // Role changes keep directory nodes and corpus citations. Only retiring a registration checks references.
    const retiring = JSON.stringify([...(retiringRegistrations ?? [])]);
    for (const languageId of retiringRegistrations ?? []) {
      if (
        db
          .prepare(
            `SELECT 1 WHERE EXISTS(SELECT 1 FROM fieldwork_asset_languages WHERE language_id=?1)
 OR EXISTS(SELECT 1 FROM languages WHERE parent_id=?1 AND id NOT IN (SELECT value FROM json_each(?2)))
 OR EXISTS(SELECT 1 FROM layer_languages WHERE language_id=?1)
 OR EXISTS(SELECT 1 FROM manuscript_languages WHERE language_id=?1)
 OR EXISTS(SELECT 1 FROM orthographies o JOIN orthography_bridges b ON o.id IN (b.source_orthography_id,b.target_orthography_id) WHERE o.language_id=?1)`,
          )
          .get({
            1: languageId,
            2: retiring,
          }) !== undefined
      )
        throw Error('metadata language is in use');
    }
    // Project defaults seed new transcripts. Existing transcripts own their roles and layers.
    return;
  }
  if (metadataLanguageRemovalUses(db, before, after).length > 0)
    throw new Error('metadata language is in use');
}
export function writeMetadataSnapshot(
  db: SqliteDatabase,
  target: MetadataSnapshot,
  current: MetadataSnapshot,
  retiringRegistrations?: ReadonlySet<string>,
): MetadataSnapshot {
  if (current.revision >= Number.MAX_SAFE_INTEGER)
    throw new Error('metadata revision is exhausted');
  assertLanguageRemoval(db, current, target, retiringRegistrations);
  if (target.kind === 'manuscript' && target.title.und !== undefined)
    assertChangedNameFree(db, current.title.und ?? '', target.title.und);
  const table = target.kind === 'project' ? 'project' : 'manuscripts';
  db.prepare(
    `UPDATE ${table} SET title_json=?,description=?,metadata_revision=?,updated_at=? WHERE id=?`,
  ).run(
    JSON.stringify(target.title),
    target.description,
    current.revision + 1,
    new Date().toISOString(),
    target.id,
  );
  db.prepare(
    `DELETE FROM ${target.kind === 'project' ? 'project_languages WHERE project_id' : 'manuscript_languages WHERE manuscript_id'}=?`,
  ).run(target.id);
  (target.kind === 'project' ? insertProjectLanguages : insertManuscriptLanguages)(
    db,
    target.id,
    target,
  );
  if (target.kind === 'project')
    writeLanguageDisplays(db, target.id, target.languageDisplays ?? []);
  db.prepare('DELETE FROM custom_field_values WHERE target_type=? AND target_id=?').run(
    target.kind,
    target.id,
  );
  writeRequiredFieldValues(db, target.kind, target.id, target.fieldValues);
  return readMetadata(db, target.kind, target.id);
}
