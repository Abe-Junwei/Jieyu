import { assertProjectAssetIntegrity } from './projectAssetIntegrity';
import type Database from 'better-sqlite3';

/** Public open/package boundary only: private staging databases may still be incomplete. */
export function assertProjectBusinessIntegrity(db: InstanceType<typeof Database>): void {
  assertProjectAssetIntegrity(db);
  const rows = db.prepare('SELECT id,title_json FROM project').all() as {
    id: string;
    title_json: string;
  }[];
  const project = rows[0];
  if (rows.length !== 1 || project === undefined || project.id.trim() === '')
    throw new Error('project identity is missing');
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
  if (!named(project.title_json)) throw new Error('project title is missing');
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
  if (
    db
      .prepare(
        `
      SELECT 1 FROM project_languages, json_each(dialects_json)
      WHERE json_each.type <> 'text' OR trim(json_each.value) = ''
      UNION ALL
      SELECT 1 FROM project_languages, json_each(vernaculars_json)
      WHERE json_each.type <> 'text' OR trim(json_each.value) = ''
      LIMIT 1
    `,
      )
      .get() !== undefined
  )
    throw new Error('project language variety names are invalid');
  const manuscripts = db.prepare('SELECT title_json FROM manuscripts').all() as {
    title_json: string;
  }[];
  if (manuscripts.some((row) => !named(row.title_json)))
    throw new Error('manuscript title is missing');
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
