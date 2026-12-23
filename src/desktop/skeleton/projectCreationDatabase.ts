import {
  hasIdentifierLedger,
  assertInitialNumbers,
  readNumberState,
} from '../../db/desktop/projectIdentifiers';
import fs from 'node:fs';
import path from 'node:path';
import { openProject } from '../../db/desktop/openProject';
import { projectTableNames } from '../../db/desktop/projectExchangePayload';
import type { ConfiguredProjectResult } from '../../db/desktop/projectCreation';
import Database from 'better-sqlite3';
import {
  DESKTOP_PROJECT_APPLICATION_ID,
  DESKTOP_PROJECT_SCHEMA_SQL,
  DESKTOP_PROJECT_USER_VERSION,
} from '../../db/desktop/schema';
import { createConfiguredProject } from '../../db/desktop/projectCreation';
import {
  existsEntry,
  syncPath,
  assertRegularFile,
  fileDeviceInode,
  type CreationFiles,
  type CreationRecord,
} from './projectCreationFiles';

/** Read-only proof under the coordinator: a published result must retain its recovery route. */
export function hasCommittedCreation(files: CreationFiles, record: CreationRecord): boolean {
  try {
    const loc = files.locations(record.input);
    if (
      record.directoryIdentity === null ||
      fileDeviceInode(loc.folder) !== record.directoryIdentity ||
      fileDeviceInode(path.dirname(loc.folder)) !== record.parentIdentity ||
      !existsEntry(loc.final)
    )
      return false;
    if (existsEntry(loc.marker)) {
      assertRegularFile(loc.marker);
      const marker = JSON.parse(fs.readFileSync(loc.marker, 'utf8'));
      if (
        marker.operationId !== record.input.operationId ||
        marker.projectId !== record.input.projectId ||
        marker.digest !== record.digest
      )
        return false;
    } else if (!record.published) return false;
    const final = assertRegularFile(loc.final);
    if (existsEntry(loc.stage)) {
      assertRegularFile(loc.stage);
      if (fileDeviceInode(loc.stage) !== fileDeviceInode(loc.final) || final.nlink !== 2)
        return false;
    } else if (final.nlink !== 1) return false;
    return inspectCreationDatabase(loc.final, files.root, record).state === 'committed';
  } catch {
    // Unverifiable residual files remain eligible for non-destructive abandonment (ADR-0157).
    return false;
  }
}

/** Journal replay and schema validation happen only in a private copy, never the candidate. */
export function inspectCreationDatabase(
  file: string,
  privateRoot: string,
  record: CreationRecord,
  phase: 'stage' | 'published' = 'published',
): { state: 'uncommitted' } | { state: 'committed'; result: ConfiguredProjectResult } {
  assertRegularFile(file);
  const scratch = fs.mkdtempSync(path.join(privateRoot, '.inspect-'));
  try {
    const copy = path.join(scratch, 'project.sqlite');
    fs.copyFileSync(file, copy);
    if (existsEntry(`${file}-journal`)) {
      assertRegularFile(`${file}-journal`);
      fs.copyFileSync(`${file}-journal`, `${copy}-journal`);
    }
    const project = openProject(scratch);
    try {
      const db = project.db;
      if (
        (db.prepare('PRAGMA quick_check').get() as { quick_check: string }).quick_check !== 'ok' ||
        db.prepare('PRAGMA foreign_key_check').all().length !== 0
      )
        throw new Error('creation database is inconsistent');
      const rows = db.prepare('SELECT id FROM project').all() as { id: string }[];
      if (rows.length === 0) {
        for (const table of projectTableNames(db))
          if ((db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n !== 0)
            throw new Error('unexpected committed staging data');
        return { state: 'uncommitted' };
      }
      if (rows.length !== 1 || rows[0]?.id !== record.input.projectId)
        throw new Error('creation identity conflicts');
      if (hasIdentifierLedger(db)) {
        if (record.input.shortCode === undefined) throw Error('missing creation code');
        if (phase === 'stage') assertInitialNumbers(db, record.input.shortCode);
        else readNumberState(db);
      } else if (record.input.shortCode !== undefined) throw Error('unexpected creation code');
      const receipt = db
        .prepare(
          'SELECT kind,project_id,digest,result_json FROM edit_receipts WHERE operation_id=?',
        )
        .get(record.input.operationId) as
        { kind: string; project_id: string; digest: string; result_json: string } | undefined;
      if (
        receipt?.kind !== 'projectCreate' ||
        receipt.project_id !== record.input.projectId ||
        receipt.digest !== record.digest
      )
        throw new Error('creation receipt conflicts');
      for (const role of ['object', 'working'])
        if (
          (
            db
              .prepare('SELECT COUNT(*) AS n FROM project_languages WHERE project_id=? AND role=?')
              .get(record.input.projectId, role) as { n: number }
          ).n === 0
        )
          throw new Error('creation language role is empty');
      const result = JSON.parse(receipt.result_json) as ConfiguredProjectResult;
      if (result.project?.id !== record.input.projectId)
        throw new Error('creation result conflicts');
      return { state: 'committed', result };
    } finally {
      project.close('temporary');
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

/** Caller has proved ownership and holds both the creation coordinator and project lease. */
export function prepareCreationDatabase(
  file: string,
  privateRoot: string,
  record: CreationRecord,
  checkpoint?: (step: string) => void,
): void {
  for (const candidate of [file, `${file}-journal`])
    if (existsEntry(candidate)) {
      assertRegularFile(candidate);
      fs.unlinkSync(candidate);
    }
  fs.closeSync(fs.openSync(file, 'wx', 0o600));
  const db = new Database(file, { fileMustExist: true });
  let transaction = false;
  try {
    db.exec(
      `PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA application_id=${DESKTOP_PROJECT_APPLICATION_ID}; PRAGMA user_version=${DESKTOP_PROJECT_USER_VERSION};`,
    );
    db.exec(DESKTOP_PROJECT_SCHEMA_SQL);
    checkpoint?.('schema');
    db.exec('PRAGMA cache_size=1; BEGIN IMMEDIATE');
    transaction = true;
    createConfiguredProject(db, record.input);
    checkpoint?.('transaction');
    db.exec('COMMIT');
    transaction = false;
  } finally {
    try {
      if (transaction) db.exec('ROLLBACK');
    } finally {
      db.close();
    }
  }
  syncPath(file);
  syncPath(path.dirname(file));
  if (inspectCreationDatabase(file, privateRoot, record, 'stage').state !== 'committed')
    throw new Error('creation staging readback failed');
}
