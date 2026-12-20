import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import type Database from 'better-sqlite3';
import { hashAssetFileSync, managedAssetPath } from './projectAssetFiles';

// Only in the project-private staging area, never in receipts or archives.
// Publishing by hard link changes ctime but preserves device, inode, size and mtime.
function identity(file: string) {
  const s = lstatSync(file, { bigint: true });
  return [s.dev, s.ino, s.size, s.mtimeNs].join('/');
}
export function markProofCopy(folder: string, source: string, relpath: string, digest: string) {
  const marker = managedAssetPath(
    folder,
    'attachments/tmp/proof-' + randomUUID() + '.pending',
    true,
  );
  writeFileSync(marker, JSON.stringify({ relpath, digest, identity: identity(source) }), {
    mode: 0o600,
    flag: 'wx',
    flush: true,
  });
  return () => unlinkSync(marker);
}

// Run under the project lock, after removing the private staging links. SQLite
// decides which side survived an interrupted save, undo or redo. Never remove
// a registered file, a replacement, or a file outside our content-addressed trees.
export function recoverProofCopy(
  db: InstanceType<typeof Database>,
  folder: string,
  marker: string,
) {
  if (lstatSync(marker).size > 1024) return;
  const raw = readFileSync(marker, 'utf8');
  let record: unknown;
  try {
    record = JSON.parse(raw);
  } catch {
    return;
  }
  if (record === null || typeof record !== 'object') return;
  const { relpath, digest, identity: expected } = record as Record<string, unknown>;
  if (
    typeof digest !== 'string' ||
    !/^[a-f0-9]{64}$/.test(digest) ||
    typeof relpath !== 'string' ||
    !(
      relpath === 'attachments/objects/' + digest ||
      (relpath.startsWith('media/' + digest + '.') &&
        /^media\/[a-f0-9]{64}\.[a-z0-9]+$/.test(relpath))
    )
  )
    return;
  if (
    db
      .prepare(
        'SELECT 1 FROM attachment_files WHERE relpath=? UNION ALL SELECT 1 FROM media WHERE relpath=? UNION ALL SELECT 1 FROM project_source_files WHERE relpath=? LIMIT 1',
      )
      .get(relpath, relpath, relpath) !== undefined
  )
    return;
  let file: string;
  try {
    file = managedAssetPath(folder, relpath);
  } catch {
    return;
  }
  if (
    existsSync(file) &&
    identity(file) === expected &&
    hashAssetFileSync(file) === digest &&
    identity(file) === expected
  )
    unlinkSync(file);
}
