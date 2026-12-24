import { mediaStorageLabel } from './mediaStorageLabel';
import type Database from 'better-sqlite3';
import { getStoredMedia, type Media } from './media';
import { writeRequiredFieldValues } from './customFields';
import { registrationHeld, assertAssetFileReady } from './projectAssetReferences';
import { assertAssetFileDigest, managedAssetPath } from './projectAssetFiles';
import { projectFolder } from './manuscriptSourceAlignment';

type Db = InstanceType<typeof Database>;
export type Registration = { media: Media; fields: Record<string, unknown> };
export function registration(db: Db, id: string): Registration {
  const media = getStoredMedia(db, id);
  if (!media) throw new Error('media is missing');
  const values = db
    .prepare(
      "SELECT definition_id,value_json FROM custom_field_values WHERE target_type='media' AND target_id=? ORDER BY definition_id",
    )
    .all(id) as { definition_id: string; value_json: string }[];
  return {
    media,
    fields: Object.fromEntries(
      values.map((row) => [row.definition_id, JSON.parse(row.value_json) as unknown]),
    ),
  };
}
export function restoreRegistration(db: Db, { media, fields }: Registration) {
  const folder = projectFolder(db);
  if (folder === undefined) throw new Error('media folder missing');
  assertAssetFileDigest(managedAssetPath(folder, media.relpath), media.sha256);
  db.prepare(
    'INSERT INTO media (id,relpath,sha256,filename,duration,created_at) VALUES (?,?,?,?,?,?)',
  ).run(
    media.id,
    media.relpath,
    media.sha256,
    mediaStorageLabel(media.filename, media.relpath),
    media.duration,
    media.createdAt,
  );
  writeRequiredFieldValues(db, 'media', media.id, fields);
}
export function removeRegistration(db: Db, saved: Registration, assetId: string) {
  const id = saved.media.id;
  const file = { kind: 'media', id } as const;
  assertAssetFileReady(db, file);
  if (
    registrationHeld(db, file, assetId) ||
    JSON.stringify(registration(db, id)) !== JSON.stringify(saved) ||
    db
      .prepare(
        "SELECT 1 FROM project_assets WHERE media_id=? UNION ALL SELECT 1 FROM media_cleanups WHERE media_id=? AND state='intent'",
      )
      .get(id, id) !== undefined
  )
    throw new Error('media registration is stale');
  db.prepare("DELETE FROM custom_field_values WHERE target_type='media' AND target_id=?").run(id);
  db.prepare('DELETE FROM media WHERE id=?').run(id);
}
