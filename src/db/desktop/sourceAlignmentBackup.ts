import { hasIdentifierLedger, assertIdentifierIntegrity } from './projectIdentifiers';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import {
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  stat,
  writeFile,
} from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import Database from 'better-sqlite3';
import { projectBackupKey } from '../../desktop/skeleton/userDataLayout';
import { managedAssetPath } from './projectAssetFiles';
import { getProjectIdentity } from './projectIdentity';
import { DESKTOP_PROJECT_SCHEMA_SQL, DESKTOP_PROJECT_USER_VERSION } from './schema';
import type { SourceAlignmentBackupResult } from './manuscriptSourceAlignment';

type Db = InstanceType<typeof Database>;

export const SOURCE_ALIGNMENT_BACKUP_CONTRACT_VERSION = 1;
export const SOURCE_ALIGNMENT_BACKUP_RETENTION = 3;

const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/;
const SCHEMA_SHA256 = createHash('sha256').update(DESKTOP_PROJECT_SCHEMA_SQL).digest('hex');

export interface SourceAlignmentBackupFileEntry {
  relpath: string;
  byteSize: number;
  sha256: string;
}

export interface SourceAlignmentBackupManifest {
  contractVersion: 1;
  operationId: string;
  attemptId: string;
  projectId: string;
  backupKey: string;
  alignmentId: string;
  previewDigest: string;
  userVersion: number;
  schemaSha256: string;
  createdAt: string;
  publishedAt: string;
  publishSequence: number;
  files: SourceAlignmentBackupFileEntry[];
}

export interface SourceAlignmentBackupSummary {
  operationId: string;
  attemptId: string;
  projectId: string;
  alignmentId: string;
  previewDigest: string;
  publishedAt: string;
  publishSequence: number;
  fileCount: number;
}

export interface SourceAlignmentBackupFailure {
  operationId: string;
  attemptId: string;
  previewDigest: string;
  failureDigest: string;
  message: string;
}

// Per-session write barrier queues mutating work while a pre-delete backup + commit runs.
const barrierTails = new Map<string, Promise<void>>();
// Active read leases protect backup directories from rotation during restore/inspection.
const readLeases = new Map<string, number>();
// Single-use session-bound failure/waiver records (cleared on project close/reopen).
const failureRecords = new Map<string, SourceAlignmentBackupFailure>();

function assertSafeSegment(value: string, name: string): void {
  if (!SAFE_SEGMENT.test(value) || value === '.' || value === '..') {
    throw new Error(`source alignment backup ${name} is invalid`);
  }
}

export function sourceAlignmentBackupPoolDir(backupDir: string): string {
  return join(backupDir, 'source-alignment', `format-${DESKTOP_PROJECT_USER_VERSION}`);
}

export function acquireBackupReadLease(poolDir: string, operationId: string): () => void {
  const key = resolve(poolDir, operationId);
  readLeases.set(key, (readLeases.get(key) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const next = (readLeases.get(key) ?? 1) - 1;
    if (next <= 0) readLeases.delete(key);
    else readLeases.set(key, next);
  };
}

export function isBackupReadLeased(poolDir: string, operationId: string): boolean {
  return (readLeases.get(resolve(poolDir, operationId)) ?? 0) > 0;
}

export function projectWriteBarrierActive(sessionId: string) {
  return barrierTails.has(sessionId);
}

/** Acquires the project write barrier for one session. Release MUST be called in finally. */
export async function acquireProjectWriteBarrier(sessionId: string): Promise<() => void> {
  const prev = barrierTails.get(sessionId) ?? Promise.resolve();
  let releaseCurrent!: () => void;
  const current = new Promise<void>((res) => {
    releaseCurrent = res;
  });
  const tail = prev.then(() => current);
  barrierTails.set(sessionId, tail);
  await prev;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    releaseCurrent();
    if (barrierTails.get(sessionId) === tail) {
      barrierTails.delete(sessionId);
    }
  };
}

const READ_ONLY_METHOD = /^[a-zA-Z]+\.(list|get|read|inspect|preview|query|overview|search|export)/;

/** Writes issued while a backup+commit holds the barrier wait; reads (and playback) proceed. */
export async function waitForProjectWriteBarrier(sessionId: string, method: string): Promise<void> {
  if (READ_ONLY_METHOD.test(method)) return;
  for (
    let tail = barrierTails.get(sessionId);
    tail !== undefined;
    tail = barrierTails.get(sessionId)
  ) {
    await tail;
    if (barrierTails.get(sessionId) === tail) return;
  }
}

export async function withProjectWriteBarrier<T>(
  sessionId: string,
  fn: () => Promise<T>,
): Promise<T> {
  const release = await acquireProjectWriteBarrier(sessionId);
  try {
    return await fn();
  } finally {
    release();
  }
}

export function resetSourceAlignmentBackupSessionState(sessionId?: string): void {
  if (sessionId === undefined) {
    failureRecords.clear();
    return;
  }
  const prefix = `${sessionId}:`;
  for (const key of failureRecords.keys()) {
    if (key.startsWith(prefix)) failureRecords.delete(key);
  }
}

export function computeBackupFailureDigest(message: string): string {
  return createHash('sha256').update(message).digest('hex');
}

export function recordSourceAlignmentBackupFailure(
  sessionId: string,
  failure: SourceAlignmentBackupFailure,
): void {
  failureRecords.set(`${sessionId}:${failure.operationId}`, failure);
}

export function readSourceAlignmentBackupFailure(
  sessionId: string,
  operationId: string,
): SourceAlignmentBackupFailure | undefined {
  return failureRecords.get(`${sessionId}:${operationId}`);
}

export function validateSessionBackupWaiver(
  sessionId: string,
  waiver: Extract<SourceAlignmentBackupResult, { state: 'waived' }>,
): boolean {
  const recorded = failureRecords.get(`${sessionId}:${waiver.operationId}`);
  if (!recorded) return false;
  return (
    recorded.attemptId === waiver.attemptId &&
    recorded.previewDigest === waiver.previewDigest &&
    recorded.failureDigest === waiver.failureDigest
  );
}

async function copyAndHashFile(
  sourcePath: string,
  destPath: string,
): Promise<{ size: number; sha256: string }> {
  await mkdir(dirname(destPath), { recursive: true });
  const hash = createHash('sha256');
  let size = 0;
  const input = createReadStream(sourcePath);
  const output = createWriteStream(destPath);
  input.on('data', (chunk: Buffer | string) => {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    size += buf.length;
    hash.update(buf);
  });
  await pipeline(input, output);
  return { size, sha256: hash.digest('hex') };
}

async function hashFile(filePath: string): Promise<{ size: number; sha256: string }> {
  const hash = createHash('sha256');
  let size = 0;
  const input = createReadStream(filePath);
  for await (const chunk of input) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer);
    size += buf.length;
    hash.update(buf);
  }
  return { size, sha256: hash.digest('hex') };
}

function collectManagedFileClosure(
  db: Db,
): Array<{ relpath: string; expectedSha256: string | null }> {
  const byRelpath = new Map<string, string | null>();
  const mediaRows = db
    .prepare('SELECT relpath, sha256 FROM media WHERE relpath IS NOT NULL ORDER BY relpath')
    .all() as Array<{ relpath: string; sha256: string | null }>;
  for (const row of mediaRows) {
    byRelpath.set(row.relpath, row.sha256);
  }
  const attachmentRows = db
    .prepare(
      'SELECT relpath, sha256 FROM attachment_files WHERE relpath IS NOT NULL ORDER BY relpath',
    )
    .all() as Array<{ relpath: string; sha256: string | null }>;
  for (const row of attachmentRows) {
    if (!byRelpath.has(row.relpath)) byRelpath.set(row.relpath, row.sha256);
  }
  const sourceRows = db
    .prepare(
      'SELECT relpath, sha256 FROM project_source_files WHERE relpath IS NOT NULL ORDER BY relpath',
    )
    .all() as Array<{ relpath: string; sha256: string | null }>;
  for (const row of sourceRows) {
    if (!byRelpath.has(row.relpath)) byRelpath.set(row.relpath, row.sha256);
  }
  return [...byRelpath.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([relpath, expectedSha256]) => ({ relpath, expectedSha256 }));
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted === true) {
    throw new Error('source alignment backup cancelled');
  }
}

const PROJECT_DB_RELPATH = 'project.sqlite';

function backupFilePath(projectDir: string, relpath: string, createParents = false): string {
  return relpath === PROJECT_DB_RELPATH
    ? join(projectDir, relpath)
    : managedAssetPath(projectDir, relpath, createParents);
}

/** Read-only reopen checks shared by staging, published and restored databases. */
function verifyProjectDatabase<T>(
  sqlitePath: string,
  expected: { userVersion: number; projectId: string },
  inspect?: (db: Db) => T,
): T | undefined {
  const verifyDb = new Database(sqlitePath, { readonly: true, fileMustExist: true });
  try {
    const userVersion = verifyDb.pragma('user_version', { simple: true }) as number;
    if (userVersion !== expected.userVersion) {
      throw new Error(`backup format version mismatch: ${userVersion}`);
    }
    if ((verifyDb.pragma('foreign_key_check') as unknown[]).length > 0) {
      throw new Error('backup foreign key check failed');
    }
    const quick = verifyDb.pragma('quick_check', { simple: true }) as string;
    if (quick !== 'ok') throw new Error(`backup quick_check failed: ${quick}`);
    const identity = getProjectIdentity(verifyDb);
    if (!identity || identity.id !== expected.projectId) {
      throw new Error('backup project identity mismatch');
    }
    if (hasIdentifierLedger(verifyDb)) assertIdentifierIntegrity(verifyDb);
    return inspect?.(verifyDb);
  } finally {
    verifyDb.close();
  }
}

function verifySnapshotDatabase(input: {
  sqlitePath: string;
  expectedProjectId: string;
  expectedAlignmentId: string;
  expectedRevision: number;
  expectedUnitTextCount: number;
}): void {
  verifyProjectDatabase(
    input.sqlitePath,
    { userVersion: DESKTOP_PROJECT_USER_VERSION, projectId: input.expectedProjectId },
    (verifyDb) => {
      const alignRow = verifyDb
        .prepare('SELECT id, revision FROM manuscript_source_alignments WHERE id = ?')
        .get(input.expectedAlignmentId) as { id: string; revision: number } | undefined;
      if (!alignRow || alignRow.revision !== input.expectedRevision) {
        throw new Error('backup pending alignment row mismatch');
      }
      const textCount = (
        verifyDb.prepare('SELECT COUNT(*) AS n FROM unit_texts').get() as { n: number }
      ).n;
      if (textCount !== input.expectedUnitTextCount) {
        throw new Error('backup unit text count mismatch');
      }
    },
  );
}

async function readManifestFile(
  manifestPath: string,
): Promise<SourceAlignmentBackupManifest | null> {
  try {
    const raw = await readFile(manifestPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SourceAlignmentBackupManifest>;
    if (
      parsed.contractVersion !== SOURCE_ALIGNMENT_BACKUP_CONTRACT_VERSION ||
      typeof parsed.operationId !== 'string' ||
      typeof parsed.attemptId !== 'string' ||
      typeof parsed.projectId !== 'string' ||
      typeof parsed.backupKey !== 'string' ||
      typeof parsed.alignmentId !== 'string' ||
      typeof parsed.previewDigest !== 'string' ||
      parsed.userVersion !== DESKTOP_PROJECT_USER_VERSION ||
      typeof parsed.schemaSha256 !== 'string' ||
      typeof parsed.createdAt !== 'string' ||
      typeof parsed.publishedAt !== 'string' ||
      !Number.isSafeInteger(parsed.publishSequence) ||
      (parsed.publishSequence ?? 0) <= 0 ||
      !Array.isArray(parsed.files)
    ) {
      return null;
    }
    return parsed as SourceAlignmentBackupManifest;
  } catch {
    return null;
  }
}

async function readPublishedManifests(
  poolDir: string,
  onFailure?: () => void,
): Promise<Array<{ dirName: string; manifest: SourceAlignmentBackupManifest }>> {
  let entries: string[];
  try {
    entries = await readdir(poolDir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') onFailure?.();
    return [];
  }
  const results: Array<{ dirName: string; manifest: SourceAlignmentBackupManifest }> = [];
  for (const name of entries) {
    if (name.startsWith('.pending-') || name.startsWith('.')) continue;
    const release = onFailure ? acquireBackupReadLease(poolDir, name) : undefined;
    try {
      if (onFailure) await checkPublishedEntry(poolDir, name);
      const manifest = await readManifestFile(join(poolDir, name, 'manifest.json'));
      if (manifest && manifest.operationId === name) {
        // Catalog inspection only checks identity. Full integrity and streamed
        // media checks run under a fresh lease when a restore is confirmed.
        if (onFailure) {
          const db = new Database(join(poolDir, name, 'project', PROJECT_DB_RELPATH), {
            readonly: true,
            fileMustExist: true,
          });
          try {
            if (
              getProjectIdentity(db)?.id !== manifest.projectId ||
              !Number.isFinite(Date.parse(manifest.publishedAt))
            ) {
              throw new Error('invalid published backup metadata');
            }
          } finally {
            db.close();
          }
        }
        results.push({ dirName: name, manifest });
      } else onFailure?.();
    } catch (error) {
      if (!onFailure) throw error;
      onFailure();
    } finally {
      release?.();
    }
  }
  results.sort((a, b) => b.manifest.publishSequence - a.manifest.publishSequence);
  return results;
}

async function checkPublishedEntry(poolDir: string, name: string) {
  assertSafeSegment(name, 'operationId');
  const dir = join(poolDir, name);
  for (const part of [
    dirname(dirname(poolDir)),
    dirname(poolDir),
    poolDir,
    dir,
    join(dir, 'project'),
  ]) {
    if (!(await lstat(part)).isDirectory()) throw new Error('invalid backup directory');
  }
  for (const file of [join(dir, 'manifest.json'), join(dir, 'project', PROJECT_DB_RELPATH)]) {
    const info = await lstat(file);
    if (!info.isFile() || info.nlink !== 1) throw new Error('invalid backup file');
  }
}

async function verifyPublishedBackupDir(
  backupEntryDir: string,
  manifest: SourceAlignmentBackupManifest,
): Promise<void> {
  const projectDir = join(backupEntryDir, 'project');
  verifyProjectDatabase(
    join(projectDir, PROJECT_DB_RELPATH),
    {
      userVersion: manifest.userVersion,
      projectId: manifest.projectId,
    },
    (db) => {
      const files = new Map(manifest.files.map((file) => [file.relpath, file.sha256]));
      const closure = collectManagedFileClosure(db);
      if (
        !files.has(PROJECT_DB_RELPATH) ||
        files.size !== manifest.files.length ||
        files.size !== closure.length + 1 ||
        closure.some(
          ({ relpath, expectedSha256 }) =>
            !files.has(relpath) ||
            (expectedSha256 !== null && files.get(relpath) !== expectedSha256),
        )
      ) {
        throw new Error('published backup file list mismatch');
      }
    },
  );
  for (const entry of manifest.files) {
    const actual = await hashFile(backupFilePath(projectDir, entry.relpath));
    if (actual.size !== entry.byteSize || actual.sha256 !== entry.sha256) {
      throw new Error(`published backup file checksum mismatch: ${entry.relpath}`);
    }
  }
}

export async function rotateSourceAlignmentBackups(
  poolDir: string,
  retain = SOURCE_ALIGNMENT_BACKUP_RETENTION,
): Promise<string[]> {
  const published = await readPublishedManifests(poolDir);
  const removed: string[] = [];
  if (published.length <= retain) return removed;
  for (const entry of published.slice(retain)) {
    if (isBackupReadLeased(poolDir, entry.dirName)) continue;
    // A failed cleanup only leaves an extra copy; it must not demote the newly published backup.
    const cleaned = await rm(join(poolDir, entry.dirName), { recursive: true, force: true }).then(
      () => true,
      () => false,
    );
    if (cleaned) removed.push(entry.dirName);
  }
  return removed;
}

export interface CreateSourceAlignmentBackupInput {
  db: Db;
  folder: string;
  backupDir: string;
  sessionId: string;
  operationId: string;
  alignmentId: string;
  expectedRevision: number;
  previewDigest: string;
  attemptId?: string;
  signal?: AbortSignal;
  /** Test seam: injected failure after staging files, before atomic publish. */
  beforePublishHook?: (stagingDir: string) => Promise<void> | void;
  /** Called when more than the retained number of backups remain after rotation. */
  onRotationIncomplete?: () => void;
}

/**
 * ADR-0174 §4 pre-deletion backup:
 * 1. Reuse already published backup for the same (operationId, previewDigest).
 * 2. Check no pending time drafts, snapshot SQLite via db.backup() into .pending-<attemptId>/project/.
 * 3. Async-copy managed file closure and verify sha256/size.
 * 4. Read-only reopen verification (user_version, foreign_key_check, quick_check, identity, alignment).
 * 5. Write manifest.json and atomically rename to <operationId>, then rotate to keep latest 3.
 */
export async function createSourceAlignmentBackup(
  input: CreateSourceAlignmentBackupInput,
): Promise<Extract<SourceAlignmentBackupResult, { state: 'verified' }>> {
  assertSafeSegment(input.operationId, 'operationId');
  const attemptId = input.attemptId ?? randomUUID();
  assertSafeSegment(attemptId, 'attemptId');

  const poolDir = sourceAlignmentBackupPoolDir(input.backupDir);
  await mkdir(poolDir, { recursive: true });

  // Reuse an already-published backup for the exact same operationId & previewDigest.
  const finalDir = join(poolDir, input.operationId);
  const existingManifest = await readManifestFile(join(finalDir, 'manifest.json'));
  if (
    existingManifest &&
    existingManifest.operationId === input.operationId &&
    existingManifest.previewDigest === input.previewDigest &&
    existingManifest.alignmentId === input.alignmentId
  ) {
    const releaseLease = acquireBackupReadLease(poolDir, input.operationId);
    try {
      await verifyPublishedBackupDir(finalDir, existingManifest);
      return {
        state: 'verified',
        operationId: input.operationId,
        previewDigest: input.previewDigest,
        backupId: input.operationId,
      };
    } finally {
      releaseLease();
    }
  }

  const hasDraft = input.db.prepare('SELECT 1 FROM unit_time_drafts LIMIT 1').get() !== undefined;
  if (hasDraft) {
    throw new Error('manuscript has a time draft');
  }
  const identity = getProjectIdentity(input.db);
  if (!identity) {
    throw new Error('project identity is missing');
  }
  const alignRow = input.db
    .prepare('SELECT id, revision FROM manuscript_source_alignments WHERE id = ?')
    .get(input.alignmentId) as { id: string; revision: number } | undefined;
  if (!alignRow || alignRow.revision !== input.expectedRevision) {
    throw new Error('source alignment is stale');
  }

  const stagingDir = join(poolDir, `.pending-${attemptId}`);
  const stagingProjectDir = join(stagingDir, 'project');
  const stagingSqlite = join(stagingProjectDir, 'project.sqlite');
  const createdAt = new Date().toISOString();

  try {
    assertNotAborted(input.signal);
    await mkdir(stagingProjectDir, { recursive: true });

    // SQLite online backup API (does not hold a SQLite write transaction).
    await input.db.backup(stagingSqlite);
    assertNotAborted(input.signal);

    // Read file closure and text count from the consistent snapshot database.
    let closure: Array<{ relpath: string; expectedSha256: string | null }>;
    let snapshotTextCount: number;
    const snapDb = new Database(stagingSqlite, { readonly: true, fileMustExist: true });
    try {
      closure = collectManagedFileClosure(snapDb);
      snapshotTextCount = (
        snapDb.prepare('SELECT COUNT(*) AS n FROM unit_texts').get() as { n: number }
      ).n;
    } finally {
      snapDb.close();
    }

    const copiedFiles: SourceAlignmentBackupFileEntry[] = [];
    for (const item of closure) {
      assertNotAborted(input.signal);
      const srcPath = managedAssetPath(input.folder, item.relpath);
      const dstPath = managedAssetPath(stagingProjectDir, item.relpath, true);
      const { size, sha256 } = await copyAndHashFile(srcPath, dstPath);
      if (item.expectedSha256 !== null && item.expectedSha256 !== sha256) {
        throw new Error(`backup source file digest mismatch: ${item.relpath}`);
      }
      copiedFiles.push({ relpath: item.relpath, byteSize: size, sha256 });
    }

    // Read-only reopen verification of the snapshot database.
    verifySnapshotDatabase({
      sqlitePath: stagingSqlite,
      expectedProjectId: identity.id,
      expectedAlignmentId: input.alignmentId,
      expectedRevision: input.expectedRevision,
      expectedUnitTextCount: snapshotTextCount,
    });

    const sqliteDigest = await hashFile(stagingSqlite);
    copiedFiles.unshift({
      relpath: PROJECT_DB_RELPATH,
      byteSize: sqliteDigest.size,
      sha256: sqliteDigest.sha256,
    });

    if (input.beforePublishHook) {
      await input.beforePublishHook(stagingDir);
    }
    assertNotAborted(input.signal);

    const published = await readPublishedManifests(poolDir);
    const maxSeq = published.reduce((max, item) => Math.max(max, item.manifest.publishSequence), 0);
    const publishSequence = maxSeq + 1;
    const publishedAt = new Date().toISOString();

    const manifest: SourceAlignmentBackupManifest = {
      contractVersion: SOURCE_ALIGNMENT_BACKUP_CONTRACT_VERSION,
      operationId: input.operationId,
      attemptId,
      projectId: identity.id,
      backupKey: projectBackupKey(input.folder),
      alignmentId: input.alignmentId,
      previewDigest: input.previewDigest,
      userVersion: DESKTOP_PROJECT_USER_VERSION,
      schemaSha256: SCHEMA_SHA256,
      createdAt,
      publishedAt,
      publishSequence,
      files: copiedFiles,
    };

    const manifestTmp = join(stagingDir, 'manifest.json.tmp');
    const manifestFinal = join(stagingDir, 'manifest.json');
    await writeFile(manifestTmp, JSON.stringify(manifest, null, 2), 'utf8');
    await rename(manifestTmp, manifestFinal);
    await rename(stagingDir, finalDir);

    // Readback check after atomic publish.
    const publishedManifest = await readManifestFile(join(finalDir, 'manifest.json'));
    if (!publishedManifest || publishedManifest.publishSequence !== publishSequence) {
      throw new Error('source alignment backup publish readback failed');
    }

    // Rotate only AFTER the new backup is durably published.
    await rotateSourceAlignmentBackups(poolDir, SOURCE_ALIGNMENT_BACKUP_RETENTION).catch(
      () => undefined,
    );
    const remaining = await readPublishedManifests(poolDir).catch(() => []);
    if (remaining.length > SOURCE_ALIGNMENT_BACKUP_RETENTION) input.onRotationIncomplete?.();

    return {
      state: 'verified',
      operationId: input.operationId,
      previewDigest: input.previewDigest,
      backupId: input.operationId,
    };
  } catch (error) {
    await rm(stagingDir, { recursive: true, force: true }).catch(() => undefined);
    const message = error instanceof Error ? error.message : String(error);
    recordSourceAlignmentBackupFailure(input.sessionId, {
      operationId: input.operationId,
      attemptId,
      previewDigest: input.previewDigest,
      failureDigest: computeBackupFailureDigest(message),
      message,
    });
    throw error;
  }
}

export async function listSourceAlignmentBackups(input: {
  backupDir: string;
  projectId?: string;
  backupKey?: string;
  onFailure?: () => void;
}): Promise<SourceAlignmentBackupSummary[]> {
  const poolDir = sourceAlignmentBackupPoolDir(input.backupDir);
  const published = await readPublishedManifests(poolDir, input.onFailure);
  return published
    .filter(({ manifest }) => {
      if (input.backupKey === undefined || manifest.backupKey === input.backupKey) return true;
      input.onFailure?.();
      return false;
    })
    .filter((item) => input.projectId === undefined || item.manifest.projectId === input.projectId)
    .map(({ manifest }) => ({
      operationId: manifest.operationId,
      attemptId: manifest.attemptId,
      projectId: manifest.projectId,
      alignmentId: manifest.alignmentId,
      previewDigest: manifest.previewDigest,
      publishedAt: manifest.publishedAt,
      publishSequence: manifest.publishSequence,
      fileCount: manifest.files.length,
    }));
}

async function resolveWithNearestExisting(targetPath: string): Promise<string> {
  const abs = resolve(targetPath);
  try {
    return await realpath(abs);
  } catch {
    const parent = dirname(abs);
    if (parent === abs) return abs;
    const parentReal = await resolveWithNearestExisting(parent);
    return join(parentReal, relative(parent, abs));
  }
}

function isSameOrInside(candidate: string, root: string): boolean {
  const rel = relative(root, candidate);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

export interface RestoreSourceAlignmentBackupInput {
  backupDir: string;
  projectFolder: string;
  expected?: { projectId: string; backupKey: string; attemptId: string };
  operationId: string;
  destination: string;
}

/**
 * Restores a verified source-alignment backup into a user-selected empty/new directory
 * outside both the current project folder and backup root. Never overwrites the live project.
 */
export async function restoreSourceAlignmentBackup(
  input: RestoreSourceAlignmentBackupInput,
): Promise<{ folder: string; projectId: string; alignmentId: string }> {
  assertSafeSegment(input.operationId, 'operationId');
  const poolDir = sourceAlignmentBackupPoolDir(input.backupDir);
  const sourceEntryDir = join(poolDir, input.operationId);

  const destReal = await resolveWithNearestExisting(input.destination);
  const projectReal = await resolveWithNearestExisting(input.projectFolder);
  const backupRootReal = await resolveWithNearestExisting(input.backupDir);
  if (
    isSameOrInside(destReal, projectReal) ||
    isSameOrInside(projectReal, destReal) ||
    isSameOrInside(destReal, backupRootReal) ||
    isSameOrInside(backupRootReal, destReal)
  ) {
    throw new Error('restore destination overlaps project or backup directory');
  }

  try {
    const st = await stat(destReal);
    if (!st.isDirectory()) throw new Error('restore destination is not a directory');
    const existing = await readdir(destReal);
    if (existing.length > 0) throw new Error('restore destination is not empty');
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error;
  }

  const releaseLease = acquireBackupReadLease(poolDir, input.operationId);
  try {
    await checkPublishedEntry(poolDir, input.operationId);
    const manifest = await readManifestFile(join(sourceEntryDir, 'manifest.json'));
    if (!manifest || manifest.operationId !== input.operationId) {
      throw new Error('source alignment backup manifest is missing or invalid');
    }
    const expected = input.expected;
    if (
      expected &&
      (manifest.projectId !== expected.projectId ||
        manifest.backupKey !== expected.backupKey ||
        manifest.attemptId !== expected.attemptId)
    ) {
      throw new Error('source alignment backup identity changed');
    }
    await verifyPublishedBackupDir(sourceEntryDir, manifest);

    // Stage next to the destination so publishing is a single rename and failures leave nothing behind.
    const stagingDir = join(dirname(destReal), `.restoring-${randomUUID()}`);
    try {
      await mkdir(stagingDir, { recursive: true });
      const srcProjectDir = join(sourceEntryDir, 'project');
      for (const file of manifest.files) {
        const copied = await copyAndHashFile(
          backupFilePath(srcProjectDir, file.relpath),
          backupFilePath(stagingDir, file.relpath, true),
        );
        if (copied.size !== file.byteSize || copied.sha256 !== file.sha256) {
          throw new Error(`restored file checksum mismatch: ${file.relpath}`);
        }
      }
      verifyProjectDatabase(join(stagingDir, PROJECT_DB_RELPATH), {
        userVersion: manifest.userVersion,
        projectId: manifest.projectId,
      });
      // Remove only an empty directory so writes made during staging are preserved.
      try {
        await rmdir(destReal).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error;
        });
        await rename(stagingDir, destReal);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'ENOTEMPTY' || code === 'EEXIST')
          throw new Error('restore destination is not empty', { cause: error });
        throw error;
      }
    } catch (error) {
      await rm(stagingDir, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }

    return {
      folder: destReal,
      projectId: manifest.projectId,
      alignmentId: manifest.alignmentId,
    };
  } finally {
    releaseLease();
  }
}
