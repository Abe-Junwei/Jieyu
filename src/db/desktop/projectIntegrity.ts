import { assertNamingIntegrity } from './namingPresetSchema';
import { assertConversionIntegrity } from './conversionSource';
import { assertBridgeIntegrity } from './bridgeStore';
import { assertLanguageDisplayIntegrity } from './languageDisplay';
import { assertPeopleIntegrity } from './peopleIntegrity';
import type { PackageFiles } from './assetOrthography';
import { readCapturePeriod } from './capturePeriod';
import { readTextLanguageRangesBatch, languageMembers } from './textLanguageWrite';
import { validateLanguageRanges } from './textLanguageRanges';
import { assertProjectAssetIntegrity } from './projectAssetIntegrity';
import type Database from 'better-sqlite3';
import { assertFormRanges, readFormRanges } from './segmentFormRanges';

/** Public open/package boundary only: private staging databases may still be incomplete. */
export function assertProjectBusinessIntegrity(
  db: InstanceType<typeof Database>,
  files?: PackageFiles,
): void {
  assertProjectAssetIntegrity(db, files);
  assertPeopleIntegrity(db);
  assertBridgeIntegrity(db);
  assertConversionIntegrity(db);
  assertNamingIntegrity(db);
  assertLanguageDisplayIntegrity(db);
  if (
    db
      .prepare(
        `SELECT 1 FROM orthography_bridges b
 JOIN orthographies s ON s.id=b.source_orthography_id JOIN orthographies t ON t.id=b.target_orthography_id
 WHERE s.id=t.id OR s.language_id<>t.language_id
 UNION ALL SELECT 1 FROM layers l JOIN orthography_bridges b ON l.bridge_id=b.id
 LEFT JOIN layer_languages m ON m.layer_id=l.id AND m.language_id=l.language_id
 WHERE coalesce(b.status,'active')<>'active' OR b.source_orthography_id IS NOT m.orthography_id LIMIT 1`,
      )
      .get() !== undefined
  )
    throw Error('invalid bridge references');
  if (
    db
      .prepare(
        `WITH RECURSIVE ancestors(node,ancestor) AS (
 SELECT id,parent_id FROM languages WHERE parent_id IS NOT NULL
 UNION SELECT node,l.parent_id FROM ancestors a JOIN languages l ON l.id=a.ancestor WHERE l.parent_id IS NOT NULL)
 SELECT 1 FROM ancestors WHERE node=ancestor OR NOT EXISTS(SELECT 1 FROM languages WHERE id=ancestor)
 UNION ALL SELECT 1 FROM fieldwork_asset_languages a WHERE NOT EXISTS(SELECT 1 FROM languages l WHERE l.id=a.language_id) LIMIT 1`,
      )
      .get() !== undefined
  )
    throw Error('invalid project language references');
  if (
    db
      .prepare(
        `WITH RECURSIVE ancestors(node,ancestor) AS (
 SELECT id,parent_id FROM languages WHERE parent_id IS NOT NULL
 UNION SELECT node,l.parent_id FROM ancestors a JOIN languages l ON l.id=a.ancestor WHERE l.parent_id IS NOT NULL)
 SELECT 1 FROM project_languages d JOIN ancestors a ON a.node=d.language_id
 JOIN project_languages p ON p.project_id=d.project_id AND p.role=d.role AND p.language_id=a.ancestor WHERE d.role='object' LIMIT 1`,
      )
      .get() !== undefined
  )
    throw Error('project object language role includes an ancestor of another object language');
  if (
    db
      .prepare(
        `SELECT 1 FROM project_languages d
 JOIN languages c ON c.parent_id=d.language_id WHERE d.role='object' LIMIT 1`,
      )
      .get() !== undefined
  )
    throw Error('project object language still has a child language');
  for (const row of db
    .prepare(
      'SELECT description FROM project UNION ALL SELECT description FROM manuscripts UNION ALL SELECT location_text AS description FROM fieldwork_metadata',
    )
    .all() as Array<{ description: string | null }>) {
    if (row.description !== null && row.description.trim() === '')
      throw new Error('invalid metadata text');
  }
  for (const row of db
    .prepare(
      'SELECT capture_period_json FROM fieldwork_metadata WHERE capture_period_json IS NOT NULL',
    )
    .all() as Array<{ capture_period_json: string }>)
    readCapturePeriod(row.capture_period_json);
  const counter = db.prepare('SELECT form_revision AS revision FROM project').get() as
    { revision: number } | undefined;
  const languageTexts = db
    .prepare(
      `SELECT t.id,t.body,t.layer_id,t.form_revision,l.modality,l.content_type
    FROM unit_texts t JOIN layers l ON l.id=t.layer_id`,
    )
    .all() as {
    id: string;
    body: string;
    layer_id: string;
    form_revision: number;
    modality: string;
    content_type: string;
  }[];
  if (!counter || !Number.isSafeInteger(counter.revision) || counter.revision < 0)
    throw new Error('invalid project revision');
  const languageRanges = readTextLanguageRangesBatch(
    db,
    languageTexts.map((t) => t.id),
  );
  const membersByLayer = new Map<string, Set<string>>();
  for (const text of languageTexts) {
    if (
      !Number.isSafeInteger(text.form_revision) ||
      text.form_revision < 0 ||
      text.form_revision > counter.revision
    )
      throw new Error('invalid text revision');
    const ranges = languageRanges.get(text.id) ?? [];
    if (ranges.length > 0 && (text.modality === 'audio' || text.content_type === 'point'))
      throw new Error('layer does not accept text languages');
    const members = membersByLayer.get(text.layer_id) ?? languageMembers(db, text.layer_id);
    membersByLayer.set(text.layer_id, members);
    validateLanguageRanges(text.body, ranges, members);
  }
  const forms = db
    .prepare(
      "SELECT body, form_ranges_json AS ranges FROM unit_texts WHERE form_ranges_json <> '[]'",
    )
    .all() as { body: string; ranges: string }[];
  for (const { body, ranges } of forms) assertFormRanges(body, readFormRanges(ranges));
  const rows = db.prepare('SELECT id FROM project').all() as { id: string }[];
  const project = rows[0];
  if (rows.length !== 1 || project === undefined || project.id.trim() === '')
    throw new Error('project identity is missing');
  // Count before JSON.parse collapses duplicate und keys.
  const titles = db
    .prepare(
      `
    SELECT title_json, (SELECT count(*) FROM json_each(title_json)) AS keys
    FROM (SELECT title_json FROM project UNION ALL SELECT title_json FROM manuscripts)
  `,
    )
    .all() as { title_json: string; keys: number }[];
  for (const row of titles) {
    const title = (JSON.parse(row.title_json) as { und?: unknown } | null)?.und;
    if (row.keys !== 1 || typeof title !== 'string' || title.trim() === '' || title.includes('\0'))
      throw new Error('invalid project or manuscript title');
  }
  const named = (json: string) => {
    const map: unknown = JSON.parse(json);
    return (
      map !== null &&
      typeof map === 'object' &&
      !Array.isArray(map) &&
      Object.values(map).every((v) => typeof v === 'string') &&
      Object.values(map).some((v) => typeof v === 'string' && v.trim() !== '')
    );
  };
  const missingRoles = db
    .prepare(
      `
    SELECT id FROM project p WHERE
      NOT EXISTS (SELECT 1 FROM project_languages l WHERE l.project_id=p.id AND l.role='object') OR
      NOT EXISTS (SELECT 1 FROM project_languages l WHERE l.project_id=p.id AND l.role='working')
    UNION ALL
    SELECT id FROM manuscripts m WHERE
      NOT EXISTS (SELECT 1 FROM manuscript_languages l WHERE l.manuscript_id=m.id AND l.role='object') OR
      NOT EXISTS (SELECT 1 FROM manuscript_languages l WHERE l.manuscript_id=m.id AND l.role='working')
    LIMIT 1`,
    )
    .get();
  if (missingRoles !== undefined)
    throw new Error('project or manuscript language roles are incomplete');
  const layers = db.prepare('SELECT name_json FROM layers').all() as { name_json: string }[];
  if (layers.some((row) => !named(row.name_json))) throw new Error('layer name is missing');
  if (db.prepare('PRAGMA foreign_key_check').all().length !== 0)
    throw new Error('project references are invalid');
  const pending = db
    .prepare(
      `SELECT a.original_asset_id AS originalAssetId, m.asset_id AS assetId
       FROM manuscript_source_alignments a
       JOIN manuscripts m ON m.id = a.manuscript_id`,
    )
    .all() as { originalAssetId: string | null; assetId: string | null }[];
  for (const row of pending) {
    if (row.assetId === null || row.assetId === row.originalAssetId)
      throw new Error('pending source alignment target is unresolved');
    const media = db
      .prepare(
        `SELECT media.id AS id
         FROM project_assets JOIN media ON media.id = project_assets.media_id
         WHERE project_assets.id = ?`,
      )
      .get(row.assetId) as { id: string } | undefined;
    if (media === undefined) throw new Error('pending source alignment target is unresolved');
  }
  if (
    db.prepare('SELECT 1 FROM edit_receipts WHERE project_id <> ? LIMIT 1').get(project.id) !==
    undefined
  )
    throw new Error('project receipt identity is invalid');
}
