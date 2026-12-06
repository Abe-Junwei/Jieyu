import type Database from 'better-sqlite3';
import { assertAssetFileReady } from './projectAssetReferences';
import { hashAssetFileSync, managedAssetPath } from './projectAssetFiles';
import { readHistory, manuscriptScope } from './sessionHistory';
type Db = InstanceType<typeof Database>;

/** Only the selected record is authoritative; mediaId is a playback projection. */
export function manuscriptSource(db: Db, assetId: string, folder?: string) {
  const source = db
    .prepare(
      `SELECT a.id AS assetId,m.id AS mediaId,m.duration,m.sha256,m.relpath,a.metadata_revision AS revision,a.lifecycle_generation AS generation
    FROM project_assets a JOIN media m ON m.id=a.media_id
    WHERE a.id=? AND a.deleted_at IS NULL AND a.media_qualification_status='ready'
      AND m.deleted_at IS NULL AND m.duration>0`,
    )
    .get(assetId) as
    | {
        assetId: string;
        mediaId: string;
        duration: number;
        revision: number;
        generation: number;
        sha256: string;
        relpath: string;
      }
    | undefined;
  if (!source || !Number.isFinite(source.duration))
    throw new Error('transcription asset is unavailable');
  assertAssetFileReady(db, { kind: 'media', id: source.mediaId });
  if (
    folder !== undefined &&
    hashAssetFileSync(managedAssetPath(folder, source.relpath)) !== source.sha256
  )
    throw new Error('transcription asset is corrupt');
  return source;
}

/** Legacy internal callers may identify a media only when its source record is unambiguous. */
export function resolveManuscriptSource(
  db: Db,
  input: { assetId?: string | null; mediaId?: string | null },
): string | null {
  if (input.assetId !== undefined) {
    if (input.mediaId !== undefined) throw new Error('select one transcription asset');
    if (input.assetId !== null) manuscriptSource(db, input.assetId);
    return input.assetId;
  }
  if (input.mediaId == null) return null;
  const rows = db
    .prepare('SELECT id FROM project_assets WHERE media_id=? AND deleted_at IS NULL')
    .all(input.mediaId) as { id: string }[];
  if (rows.length !== 1) throw new Error('transcription asset selection is ambiguous');
  return manuscriptSource(db, rows[0]!.id).assetId;
}

function containsTime(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false;
  return Object.entries(value).some(
    ([key, item]) =>
      ([
        'startMs',
        'endMs',
        'timeMs',
        'start_ms',
        'end_ms',
        'time_ms',
        'time',
        'from',
        'to',
      ].includes(key) &&
        typeof item === 'number') ||
      containsTime(item),
  );
}
/** Recoverable soft-deleted layers are included; display placement is never a time. */
export function manuscriptSourceLocked(db: Db, id: string): boolean {
  if (
    db
      .prepare(
        `SELECT 1 FROM units u JOIN layers l ON l.id=u.layer_id
      WHERE l.manuscript_id=? AND u.start_ms IS NOT NULL
      UNION ALL SELECT 1 FROM points p JOIN layers l ON l.id=p.layer_id WHERE l.manuscript_id=? LIMIT 1`,
      )
      .get(id, id) !== undefined
  )
    return true;
  for (const books of readHistory().books.values()) {
    const book = books.get(manuscriptScope(id));
    if (
      book &&
      [...book.undo, ...book.redo].some(
        (frame) =>
          [
            'clearAlignment',
            'assignTime',
            'create',
            'delete',
            'deleteMany',
            'createUntimed',
            'saveAndNext',
            'split',
            'merge',
            'autoSegment',
            'retime',
            'edge',
            'boundary',
            'span',
            'pointCreate',
            'pointDelete',
            'pointMove',
          ].includes(frame.edit.kind) && containsTime(frame.edit.undo),
      )
    )
      return true;
  }
  return false;
}
