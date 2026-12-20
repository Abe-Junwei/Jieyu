import { recoverProofCopy } from './participantProofJournal';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import path from 'node:path';
import { managedAssetPath, publishManagedBytes } from './projectAssetFiles';
import { withEditReceipt } from './editReceipts';
import { registerProjectAsset, readAssetSnapshot } from './projectAssets';
import { rememberAssetChange } from './projectAssetHistory';
import { assetFileProtected, assetFileHeld, attachmentReferenced } from './projectAssetReferences';
import type Database from 'better-sqlite3';

type SqliteDatabase = InstanceType<typeof Database>;

export type AttachmentKind = 'image' | 'audio' | 'document' | 'other';
export type AttachmentState = 'ready' | 'cleanup_pending' | 'cleanup_unknown';
export type AttachmentTrash = (absolutePath: string) => Promise<'moved' | 'unknown'>;

export interface AttachmentPublish {
  lexemeId: string;
  displayName: string;
  kind: AttachmentKind;
  mimeType: string;
  bytes: Uint8Array;
  operationId: string;
}

export interface AttachmentPublication {
  fileId: string;
  linkId: string;
  sha256: string;
  relpath: string;
  state: 'ready';
}

export interface AttachmentLinkRemoval {
  fileId: string;
  state: AttachmentState;
}

export interface AttachmentCleanup {
  fileId: string;
  state: AttachmentState | 'removed';
}

interface FileRow {
  id: string;
  sha256: string;
  relpath: string;
  state: string;
}

const ESCAPE = 'attachment path escapes the project folder';

export function sweepAttachmentTmp(
  folder: string,
  db: SqliteDatabase,
  held?: ReadonlySet<string>,
): void {
  const root = realpathSync(folder);
  const tmp = path.join(root, 'attachments', 'tmp');
  let stat;
  try {
    stat = lstatSync(tmp);
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return;
    throw error;
  }
  if (!stat.isDirectory() || stat.isSymbolicLink()) return;
  const real = realpathSync(tmp);
  if (!isInside(root, real)) return;
  const pending: string[] = [];
  for (const name of readdirSync(real)) {
    if (held?.has('attachments/tmp/' + name) === true) continue;
    const child = path.join(real, name);
    const childStat = lstatSync(child);
    if (!childStat.isFile() || childStat.isSymbolicLink()) continue;
    if (!isInside(real, realpathSync(child))) continue;
    if (/^proof-[a-f0-9-]{36}\.pending$/.test(name)) pending.push(child);
    else rmSync(child);
  }
  for (const marker of pending) {
    recoverProofCopy(db, folder, marker);
    rmSync(marker);
  }
}

export interface AttachmentLinkView {
  assetExpectedRevision: number;
  linkExpectedRevision: number;
  id: string;
  displayName: string;
  kind: AttachmentKind;
  mimeType: string;
}

export interface AttachmentBytes {
  mimeType: string;
  bytes: Uint8Array;
}

export function listAttachmentLinks(db: SqliteDatabase, lexemeId: string): AttachmentLinkView[] {
  return db
    .prepare(
      `SELECT assets.metadata_revision AS assetExpectedRevision, links.revision AS linkExpectedRevision, links.id AS id, assets.display_name AS displayName, files.kind AS kind,
              files.mime_type AS mimeType
       FROM project_asset_links links
       JOIN project_assets assets ON assets.id = links.asset_id
       JOIN attachment_files files ON files.id = assets.file_id
       WHERE links.lexeme_id = ? AND files.state = 'ready' AND assets.deleted_at IS NULL
       ORDER BY links.created_at, links.id`,
    )
    .all(lexemeId) as AttachmentLinkView[];
}

export function readAttachmentLink(
  db: SqliteDatabase,
  folder: string,
  linkId: string,
): AttachmentBytes {
  const row = db
    .prepare(
      `SELECT files.sha256 AS sha256, files.relpath AS relpath, files.state AS state,
              files.mime_type AS mimeType
       FROM project_asset_links links
       JOIN project_assets assets ON assets.id = links.asset_id
       JOIN attachment_files files ON files.id = assets.file_id
       WHERE links.id = ? AND links.lexeme_id IS NOT NULL AND assets.deleted_at IS NULL`,
    )
    .get(linkId) as
    { sha256: string; relpath: string; state: string; mimeType: string } | undefined;
  if (row === undefined) throw new Error('attachment link is missing');
  if (row.state !== 'ready') throw new Error('attachment file is missing');
  const absolute = objectFile(folder, {
    id: linkId,
    sha256: row.sha256,
    relpath: row.relpath,
    state: row.state,
  });
  if (absolute === undefined) throw new Error('attachment file is missing');
  const bytes = readFileSync(absolute);
  if (sha256(bytes) !== row.sha256) throw new Error('attachment hash does not match');
  return { mimeType: row.mimeType, bytes };
}

function assertAttachmentBytesReady(db: SqliteDatabase, digest: string): void {
  const unresolved = db
    .prepare('SELECT state FROM attachment_files WHERE sha256 = ?')
    .get(digest) as { state: string } | undefined;
  if (unresolved?.state === 'cleanup_unknown') throw new Error('attachment file is unresolved');
}

function placeAttachmentBytes(folder: string, bytes: Uint8Array, digest: string): void {
  publishManagedBytes(folder, `attachments/objects/${digest}`, bytes);
}

export function publishAttachment(
  db: SqliteDatabase,
  folder: string,
  input: AttachmentPublish,
  sessionId?: string,
): AttachmentPublication {
  return withEditReceipt(
    db,
    {
      operationId: sessionId === undefined ? undefined : input.operationId,
      kind: 'assets.import',
      payload: { ...input },
      manuscriptId: () => null,
    },
    () => {
      if (input.displayName.trim() === '' || input.displayName.includes('\0'))
        throw new Error('attachment display name is invalid');
      const lexeme = db.prepare('SELECT kind FROM lexemes WHERE id=?').get(input.lexemeId) as
        { kind: string } | undefined;
      if (lexeme?.kind !== 'entry') throw new Error('lexeme is missing');
      const file = storeAttachmentFile(db, folder, input);
      const existing = db
        .prepare(
          `SELECT links.id, assets.id AS asset_id FROM project_asset_links links
      JOIN project_assets assets ON assets.id=links.asset_id
      WHERE assets.file_id=? AND links.lexeme_id=? AND assets.deleted_at IS NULL ORDER BY links.id LIMIT 1`,
        )
        .get(file.fileId, input.lexemeId) as { id: string; asset_id: string } | undefined;
      if (existing)
        return {
          ...file,
          linkId: existing.id,
          relpath: `attachments/objects/${file.sha256}`,
          state: 'ready' as const,
        };
      const assetId = registerProjectAsset(
        db,
        { kind: 'attachment', id: file.fileId },
        input.displayName,
      );
      const linkId = randomUUID(),
        now = new Date().toISOString();
      db.prepare(
        `INSERT INTO project_asset_links(id,asset_id,lexeme_id,created_at,updated_at) VALUES (?,?,?,?,?)`,
      ).run(linkId, assetId, input.lexemeId, now, now);
      db.prepare('UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=?').run(
        assetId,
      );
      if (sessionId !== undefined) rememberAssetChange(db, sessionId, null, assetId);
      return {
        ...file,
        linkId,
        relpath: `attachments/objects/${file.sha256}`,
        state: 'ready' as const,
      };
    },
  );
}

/** File row only. A lexeme link stays in `publishAttachment`. */
export function storeAttachmentFile(
  db: SqliteDatabase,
  folder: string,
  input: { kind: AttachmentKind; mimeType: string; bytes: Uint8Array; operationId: string },
): { fileId: string; sha256: string } {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(input.operationId)) {
    throw new Error('attachment operation id is invalid');
  }
  if (
    input.kind !== 'image' &&
    input.kind !== 'audio' &&
    input.kind !== 'document' &&
    input.kind !== 'other'
  ) {
    throw new Error('attachment kind is invalid');
  }
  if (input.mimeType.length === 0 || input.mimeType.includes('\0')) {
    throw new Error('attachment mime type is invalid');
  }
  const digest = sha256(input.bytes);
  assertAttachmentBytesReady(db, digest);
  placeAttachmentBytes(folder, input.bytes, digest);
  const relpath = `attachments/objects/${digest}`;
  return db.transaction(() => {
    const existing = db
      .prepare('SELECT id, state FROM attachment_files WHERE sha256 = ?')
      .get(digest) as { id: string; state: string } | undefined;
    const fileId = existing?.id ?? randomUUID();
    if (existing === undefined) {
      db.prepare(
        `INSERT INTO attachment_files (
          id, sha256, relpath, byte_size, kind, mime_type, state, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'ready', ?)`,
      ).run(
        fileId,
        digest,
        relpath,
        input.bytes.byteLength,
        input.kind,
        input.mimeType,
        new Date().toISOString(),
      );
    } else if (existing.state === 'cleanup_pending') {
      db.prepare(`UPDATE attachment_files SET state = 'ready' WHERE id = ?`).run(fileId);
    } else if (existing.state !== 'ready') {
      throw new Error('attachment file is unresolved');
    }
    return { fileId, sha256: digest };
  })();
}

export function readAttachmentFile(
  db: SqliteDatabase,
  folder: string,
  fileId: string,
): AttachmentBytes {
  const row = db
    .prepare(
      `SELECT sha256, relpath, state, mime_type AS mimeType FROM attachment_files WHERE id = ?`,
    )
    .get(fileId) as
    { sha256: string; relpath: string; state: string; mimeType: string } | undefined;
  if (row === undefined || row.state !== 'ready') throw new Error('attachment file is missing');
  const absolute = objectFile(folder, {
    id: fileId,
    sha256: row.sha256,
    relpath: row.relpath,
    state: row.state,
  });
  if (absolute === undefined) throw new Error('attachment file is missing');
  const bytes = readFileSync(absolute);
  if (sha256(bytes) !== row.sha256) throw new Error('attachment hash does not match');
  return { mimeType: row.mimeType, bytes };
}

export { queueUnreferencedAttachment } from './projectAssetReferences';

/** Undo put the citation back. A pending file that is referenced again can be read. */
export function retainReferencedAttachment(db: SqliteDatabase, fileId: string): void {
  if (!attachmentReferenced(db, fileId)) return;
  db.prepare(
    `UPDATE attachment_files SET state = 'ready' WHERE id = ? AND state = 'cleanup_pending'`,
  ).run(fileId);
}

export function removeAttachmentLink(
  db: SqliteDatabase,
  input: {
    linkId: string;
    operationId: string;
    assetExpectedRevision: number;
    linkExpectedRevision: number;
  },
  sessionId: string,
): AttachmentLinkRemoval {
  return withEditReceipt(
    db,
    {
      operationId: input.operationId,
      kind: 'assets.unlink',
      payload: { ...input },
      manuscriptId: () => null,
    },
    () => {
      const link = db
        .prepare(
          `SELECT assets.id AS asset_id,assets.file_id,assets.metadata_revision,links.revision FROM project_asset_links links
      JOIN project_assets assets ON assets.id=links.asset_id WHERE links.id=? AND links.lexeme_id IS NOT NULL`,
        )
        .get(input.linkId) as
        | { asset_id: string; file_id: string; metadata_revision: number; revision: number }
        | undefined;
      if (!link) throw new Error('attachment link is missing');
      if (
        link.metadata_revision !== input.assetExpectedRevision ||
        link.revision !== input.linkExpectedRevision
      )
        throw new Error('asset revision conflict');
      const before = readAssetSnapshot(db, link.asset_id);
      db.prepare('DELETE FROM project_asset_links WHERE id=?').run(input.linkId);
      db.prepare('UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=?').run(
        link.asset_id,
      );
      rememberAssetChange(db, sessionId, before, link.asset_id);
      const row = readFile(db, link.file_id);
      if (!row || !isState(row.state)) throw new Error('attachment file is missing');
      return { fileId: row.id, state: row.state };
    },
  );
}

let sweepTail: Promise<void> = Promise.resolve();
let sweeping = 0;

export function attachmentSweepPending() {
  return sweeping > 0;
}

export function queueAttachmentSweep(work: Promise<void>): void {
  sweeping++;
  const end = () => {
    sweeping--;
  };
  void work.then(end, end);
  sweepTail = sweepTail.catch(() => undefined).then(() => work);
  // A background sweep can fail well before a close request observes its result.
  void sweepTail.catch(() => undefined);
}

export async function attachmentSweepSettled(): Promise<void> {
  let pending = sweepTail;
  for (;;) {
    try {
      await pending;
    } catch (error) {
      // Report once. An explicit retry must be able to sweep the pending rows again.
      if (sweepTail === pending) sweepTail = Promise.resolve();
      throw error;
    }
    if (sweepTail === pending) return;
    pending = sweepTail;
  }
}

export async function sweepUnheldAttachments(
  db: SqliteDatabase,
  folder: string,
  trash: AttachmentTrash,
): Promise<void> {
  const rows = db
    .prepare(`SELECT id FROM attachment_files WHERE state = 'cleanup_pending'`)
    .all() as { id: string }[];
  for (const row of rows) await finishAttachmentCleanup(db, folder, row.id, trash);
}

export async function finishAttachmentCleanup(
  db: SqliteDatabase,
  folder: string,
  fileId: string,
  trash: AttachmentTrash,
): Promise<AttachmentCleanup> {
  const row = readFile(db, fileId);
  if (row === undefined || !isState(row.state)) throw new Error('attachment file is missing');
  if (row.state !== 'cleanup_pending') return { fileId, state: row.state };
  if (attachmentReferenced(db, fileId)) {
    markState(db, fileId, 'ready');
    return { fileId, state: 'ready' };
  }
  if (assetFileHeld(db, { kind: 'attachment', id: fileId }))
    return { fileId, state: 'cleanup_pending' };
  const absolute = objectFile(folder, row);
  if (absolute === undefined || sha256(readFileSync(absolute)) !== row.sha256) {
    markState(db, fileId, 'cleanup_unknown');
    return { fileId, state: 'cleanup_unknown' };
  }
  // Persist uncertainty before the external call: neither reopen nor publish may race the move.
  markState(db, fileId, 'cleanup_unknown');
  let outcome: 'moved' | 'unknown' = 'unknown';
  try {
    const reported = await trash(absolute);
    if (reported === 'moved') outcome = 'moved';
  } catch {
    outcome = 'unknown';
  }
  if (outcome !== 'moved' || fileStillThere(absolute)) {
    markState(db, fileId, 'cleanup_unknown');
    return { fileId, state: 'cleanup_unknown' };
  }
  const deleted = db.transaction(() => {
    const current = readFile(db, fileId);
    if (
      current?.state !== 'cleanup_unknown' ||
      assetFileProtected(db, { kind: 'attachment', id: fileId })
    )
      return false;
    db.prepare('DELETE FROM attachment_files WHERE id = ?').run(fileId);
    return true;
  })();
  if (!deleted) {
    if (readFile(db, fileId) === undefined) return { fileId, state: 'removed' };
    markState(db, fileId, 'cleanup_unknown');
    return { fileId, state: 'cleanup_unknown' };
  }
  return { fileId, state: 'removed' };
}

function objectFile(folder: string, row: FileRow): string | undefined {
  if (row.relpath !== `attachments/objects/${row.sha256}`) throw new Error(ESCAPE);
  const candidate = managedAssetPath(folder, row.relpath, true);
  try {
    return lstatSync(candidate).isFile() ? candidate : undefined;
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return undefined;
    throw error;
  }
}

function readFile(db: SqliteDatabase, fileId: string): FileRow | undefined {
  return db
    .prepare('SELECT id, sha256, relpath, state FROM attachment_files WHERE id = ?')
    .get(fileId) as FileRow | undefined;
}

function markState(db: SqliteDatabase, fileId: string, state: AttachmentState): void {
  db.prepare('UPDATE attachment_files SET state = ? WHERE id = ?').run(state, fileId);
}

function fileStillThere(absolute: string): boolean {
  try {
    return lstatSync(absolute).isFile();
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return false;
    throw error;
  }
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function isState(value: string): value is AttachmentState {
  return value === 'ready' || value === 'cleanup_pending' || value === 'cleanup_unknown';
}

function isInside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return (
    rel.length > 0 && !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${path.sep}`)
  );
}

function errorCode(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('code' in error)) return '';
  const code = error.code;
  return typeof code === 'string' ? code : '';
}
