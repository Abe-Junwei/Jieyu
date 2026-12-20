// Isolated candidate only. Remember just the serials that automatic allocation can emit.
import type Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { codeKey, verifyCodes } from './project-people.probe';
import { withEditReceipt } from '../../src/db/desktop/editReceipts';

type Db = InstanceType<typeof Database>;
type Issue = { serial: number; automatic: number };
const display = (serial: number) => 'P' + String(serial).padStart(3, '0');
export function serialOf(key: string) {
  const serial = Number(key.slice(1));
  return Number.isSafeInteger(serial) && serial > 0 && display(serial) === key ? serial : null;
}

export function issueDigest(issues: Issue[]) {
  const digest = createHash('sha256');
  for (const { serial, automatic } of issues) digest.update(`${serial}:${automatic}\n`);
  return digest.digest('hex');
}

function issuesIn(db: Db) {
  return db.prepare('SELECT serial,automatic FROM person_serials ORDER BY serial').all() as Issue[];
}

export function checkSerials(db: Db) {
  verifyCodes(db);
  const issued = issuesIn(db);
  const project = db
    .prepare('SELECT person_high_water,person_serials_sha256 FROM project')
    .get() as { person_high_water: number; person_serials_sha256: string } | undefined;
  const used = new Set<number>();
  let high = 0;
  for (const { serial, automatic } of issued) {
    if (!Number.isSafeInteger(serial) || serial < 1 || (automatic !== 0 && automatic !== 1))
      throw Error('invalid serial value');
    used.add(serial);
    if (automatic) {
      if (serial !== used.size) throw Error('serial gap');
      high = serial;
    }
  }
  if (project?.person_high_water !== high || project.person_serials_sha256 !== issueDigest(issued))
    throw Error('invalid serial ledger');
  for (const { code_key } of db.prepare('SELECT code_key FROM speakers').all() as {
    code_key: string;
  }[]) {
    const serial = serialOf(code_key);
    if (serial !== null && !used.has(serial)) throw Error('unregistered serial');
  }
  return { high, used };
}

// Called inside the same transaction as the profile and its receipt.
export function reserveCode(db: Db, manual?: string) {
  const { high, used } = checkSerials(db);
  let next = high;
  if (manual === undefined) {
    do {
      if (!Number.isSafeInteger(++next)) throw Error('serial exhausted');
    } while (used.has(next));
  }
  const code = manual ?? display(next);
  const serial = serialOf(codeKey(code));
  if (serial !== null && !used.has(serial)) {
    db.prepare('INSERT INTO person_serials(serial, automatic) VALUES (?,?)').run(
      serial,
      Number(manual === undefined),
    );
    db.prepare('UPDATE project SET person_high_water=?,person_serials_sha256=?').run(
      next,
      issueDigest(issuesIn(db)),
    );
  }
  return code;
}

export function changeCode(
  db: Db,
  operationId: string,
  id: string,
  revision: number,
  code: string,
) {
  if (!Number.isSafeInteger(revision) || revision < 0) throw Error('invalid profile revision');
  if (!operationId.trim()) throw Error('missing operation');
  return withEditReceipt(
    db,
    {
      operationId,
      kind: 'probe.changeCode',
      payload: { id, revision, code },
      manuscriptId: () => null,
    },
    () => {
      const current = db
        .prepare('SELECT code FROM speakers WHERE id=? AND profile_revision=?')
        .get(id, revision) as { code: string } | undefined;
      if (!current) throw Error('stale');
      if (current.code === code) return { id, revision };
      reserveCode(db, code);
      db.prepare(
        `UPDATE speakers SET code=?,code_key=?,profile_revision=profile_revision+1,
      field_revisions_json=json_set(field_revisions_json,'$.code',coalesce(json_extract(field_revisions_json,'$.code'),0)+1)
      WHERE id=?`,
      ).run(code, codeKey(code), id);
      checkSerials(db);
      return { id, revision: revision + 1 };
    },
  );
}
