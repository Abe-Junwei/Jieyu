import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import {
  PROJECT_CREATION_MARKER_NAME,
  PROJECT_LOCK_NAME,
  releaseProjectLock,
  tryAcquireProjectLock,
  projectLease,
} from './projectLock';
import { checkConfiguredProject } from '../../db/desktop/operationContract';
import {
  configuredProjectDigest,
  type ConfiguredProjectInput,
  type ConfiguredProjectResult,
} from '../../db/desktop/projectCreation';

export interface CreationAuthority {
  generation: string;
  parent: string;
  identity: string;
}
export interface CreationRecord {
  schemaVersion: 1;
  input: ConfiguredProjectInput;
  digest: string;
  parentIdentity: string;
  directoryIdentity: string | null;
  publicationAttempted: boolean;
  publicationAttemptId?: string;
  published: boolean;
  projectLockToken?: string;
  cancelled?: true;
  terminalAt?: number;
  publicationFailure?: { code: string; attemptId: string; observedAt: number };
}
export type CreationState =
  | {
      state:
        'not-submitted' | 'incomplete' | 'cancelled' | 'abandoned' | 'closed-committed' | 'expired';
    }
  | { state: 'staged'; failure?: string }
  | { state: 'committed'; result: ConfiguredProjectResult; needsCleanup: boolean }
  | { state: 'unknown'; reason?: 'creator-busy' | 'unverified' };
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function existsEntry(file: string): boolean {
  try {
    fs.lstatSync(file);
    return true;
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return false;
    throw error;
  }
}
export function assertRegularFile(file: string): fs.Stats {
  const info = fs.lstatSync(file);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error('creation file is not regular');
  return info;
}
export function fileDeviceInode(file: string): string {
  const info = fs.lstatSync(file, { bigint: true });
  return `${info.dev}:${info.ino}`;
}
export function syncPath(file: string): void {
  const windows = process.platform === 'win32';
  // ponytail: no Windows directory flush; validate a native protocol before promising power-loss recovery.
  if (windows && fs.lstatSync(file).isDirectory()) return;
  const fd = fs.openSync(file, windows ? 'r+' : 'r');
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}
export function errorCode(error: unknown): string {
  return error !== null && typeof error === 'object' && 'code' in error ? String(error.code) : '';
}
export class CreationFiles {
  readonly root: string;
  constructor(userDataRoot: string) {
    this.root = path.join(fs.realpathSync(userDataRoot), 'preferences', 'project-creations');
  }
  readOperation(operationId: string): CreationRecord {
    if (!UUID.test(operationId)) throw new Error('invalid creation operation id');
    const file = path.join(this.root, `${operationId}.json`);
    assertRegularFile(file);
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as CreationRecord;
    if (raw.input?.operationId !== operationId) throw new Error('creation identity conflicts');
    return this.read(raw.input);
  }
  locations(input: ConfiguredProjectInput) {
    if (!UUID.test(input.operationId)) throw new Error('invalid creation operation id');
    const folder = input.authorizedTarget;
    return {
      folder,
      intent: path.join(this.root, `${input.operationId}.json`),
      terminal: path.join(this.root, `${input.operationId}.terminal.json`),
      marker: path.join(folder, PROJECT_CREATION_MARKER_NAME),
      stage: path.join(folder, `.${input.operationId}.project.sqlite.tmp`),
      final: path.join(folder, 'project.sqlite'),
    };
  }
  authorize(input: ConfiguredProjectInput, authority: CreationAuthority): void {
    const target = input.authorizedTarget;
    if (
      typeof authority.parent !== 'string' ||
      typeof authority.identity !== 'string' ||
      fs.realpathSync(authority.parent) !== authority.parent ||
      fileDeviceInode(authority.parent) !== authority.identity ||
      path.dirname(target) !== authority.parent ||
      path.resolve(target) !== target
    )
      throw new Error('creation directory authorization changed');
    const within = (left: string, right: string) =>
      right === left || right.startsWith(`${left}${path.sep}`);
    if (within(this.root, target) || within(target, this.root))
      throw new Error('creation target overlaps private records');
  }
  locked<T>(run: () => T): T {
    const prefs = path.dirname(this.root);
    for (const folder of [prefs, this.root]) {
      if (
        existsEntry(folder) &&
        (fs.lstatSync(folder).isSymbolicLink() || !fs.lstatSync(folder).isDirectory())
      )
        throw new Error('creation private directory is invalid');
      fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    }
    const file = path.join(this.root, 'coordinator.sqlite');
    if (!existsEntry(file)) {
      try {
        fs.closeSync(fs.openSync(file, 'wx', 0o600));
      } catch (error) {
        if (errorCode(error) !== 'EEXIST') throw error;
      }
    }
    assertRegularFile(file);
    const db = new Database(file, { fileMustExist: true });
    let locked = false;
    try {
      db.exec('PRAGMA busy_timeout=0');
      db.exec('CREATE TABLE IF NOT EXISTS coordinator (id INTEGER PRIMARY KEY CHECK(id=1))');
      db.prepare('SELECT id FROM coordinator').get();
      db.exec('BEGIN IMMEDIATE');
      locked = true;
      return run();
    } catch (error) {
      if (/SQLITE_BUSY|SQLITE_LOCKED/.test(errorCode(error)))
        throw new Error('creation coordinator busy');
      throw error;
    } finally {
      try {
        if (locked) db.exec('ROLLBACK');
      } finally {
        db.close();
      }
    }
  }
  save(file: string, value: unknown, exclusive = false): void {
    if (exclusive) {
      fs.writeFileSync(file, JSON.stringify(value), { flag: 'wx', mode: 0o600 });
      syncPath(file);
      syncPath(path.dirname(file));
      return;
    }
    const temporary = `${file}.${randomUUID()}.tmp`;
    let created = false;
    try {
      fs.writeFileSync(temporary, JSON.stringify(value), { flag: 'wx', mode: 0o600 });
      created = true;
      syncPath(temporary);
      assertRegularFile(file);
      fs.renameSync(temporary, file);
      created = false;
      syncPath(path.dirname(file));
    } finally {
      if (created) fs.unlinkSync(temporary);
    }
  }
  read(input: ConfiguredProjectInput): CreationRecord {
    const file = this.locations(input).intent;
    assertRegularFile(file);
    const record = JSON.parse(fs.readFileSync(file, 'utf8')) as CreationRecord;
    const normalized = checkConfiguredProject(record.input);
    if (
      record.schemaVersion !== 1 ||
      record.digest !== configuredProjectDigest(input) ||
      configuredProjectDigest(normalized) !== record.digest ||
      normalized.operationId !== input.operationId ||
      normalized.projectId !== input.projectId ||
      normalized.authorizedTarget !== input.authorizedTarget ||
      typeof record.parentIdentity !== 'string' ||
      !(record.directoryIdentity === null || typeof record.directoryIdentity === 'string') ||
      typeof record.publicationAttempted !== 'boolean' ||
      typeof record.published !== 'boolean' ||
      (record.publicationAttemptId !== undefined && !UUID.test(record.publicationAttemptId)) ||
      (record.publicationAttempted && !UUID.test(record.publicationAttemptId ?? '')) ||
      (record.projectLockToken !== undefined && !UUID.test(record.projectLockToken)) ||
      (record.publicationFailure !== undefined &&
        (typeof record.publicationFailure?.code !== 'string' ||
          record.publicationFailure.attemptId !== record.publicationAttemptId ||
          !UUID.test(record.publicationFailure.attemptId) ||
          !Number.isSafeInteger(record.publicationFailure.observedAt) ||
          record.publicationFailure.observedAt < 0)) ||
      (record.cancelled !== undefined && record.cancelled !== true) ||
      (record.terminalAt !== undefined &&
        (!Number.isSafeInteger(record.terminalAt) || record.terminalAt < 0))
    )
      throw new Error('creation record is unreadable or conflicts');
    return { ...record, input: normalized };
  }
  projectLocked<T>(record: CreationRecord, run: () => T): T {
    const loc = this.locations(record.input);
    const lock = path.join(loc.folder, PROJECT_LOCK_NAME);
    if (existsEntry(lock)) {
      const name = existsEntry(path.join(lock, 'owner'))
        ? 'owner'
        : 'owner-' + record.projectLockToken;
      const owner = path.join(lock, name);
      if (
        fs.lstatSync(lock).isSymbolicLink() ||
        !fs.lstatSync(lock).isDirectory() ||
        !record.projectLockToken ||
        fs.readdirSync(lock).join(',') !== name ||
        assertRegularFile(owner).nlink !== 1 ||
        fs.readFileSync(owner, 'utf8') !== record.projectLockToken
      )
        throw new Error('creation project is busy');
      // The creation coordinator is held: this exact recorded creator cannot still be mutating files.
      fs.unlinkSync(owner);
      fs.rmdirSync(lock);
    }
    if (!tryAcquireProjectLock(loc.folder).ok) throw new Error('creation project is busy');
    try {
      record.projectLockToken = projectLease(loc.folder).token;
      this.save(loc.intent, record);
      return run();
    } finally {
      releaseProjectLock(loc.folder, 'temporary');
    }
  }
  terminal(input: ConfiguredProjectInput): CreationTerminal['state'] | null {
    const saved = readCreationTerminal(this.locations(input).terminal, input.operationId);
    if (saved && saved.digest !== null && saved.digest !== configuredProjectDigest(input))
      throw new Error('creation terminal record conflicts');
    return saved?.state ?? null;
  }
}
export interface CreationTerminal {
  schemaVersion: 1;
  operationId: string;
  digest: string | null;
  state: 'abandoned' | 'cancelled' | 'closed-committed';
  terminalAt: number;
}
export function readCreationTerminal(file: string, operationId: string): CreationTerminal | null {
  if (!existsEntry(file)) return null;
  assertRegularFile(file);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as CreationTerminal;
  if (
    Object.keys(saved).sort().join(',') !== 'digest,operationId,schemaVersion,state,terminalAt' ||
    saved.schemaVersion !== 1 ||
    saved.operationId !== operationId ||
    !UUID.test(operationId) ||
    !(
      (typeof saved.digest === 'string' && /^[0-9a-f]{64}$/.test(saved.digest)) ||
      (saved.digest === null && saved.state === 'abandoned')
    ) ||
    !['abandoned', 'cancelled', 'closed-committed'].includes(saved.state) ||
    !Number.isSafeInteger(saved.terminalAt) ||
    saved.terminalAt < 0
  )
    throw new Error('creation terminal record is unreadable');
  return saved;
}
