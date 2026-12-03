/** Disposable ADR-0156 protocol experiment; not connected to Electron or production storage. */
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { loadDesktop1d1FormatProposal } from '../lib/desktop-1d1-format-proposal.mjs';
import {
  createSyntheticDir,
  assertSyntheticWriteTarget,
  syntheticWriteFile,
  syntheticDirGrant,
  adoptSyntheticDir,
} from '../lib/synthetic-write-target.mjs';
import { killWhenReady } from '../lib/sigkill-harness.mjs';

const { sql, record } = loadDesktop1d1FormatProposal();
const self = fileURLToPath(import.meta.url);
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const identity = (file) => {
  const s = fs.lstatSync(file);
  return `${s.dev}:${s.ino}`;
};
const titleOf = (value) => {
  assert(typeof value === 'string' && value.trim());
  return value.trim().normalize('NFC');
};
function bindingsOf(items) {
  assert(Array.isArray(items) && items.length > 0);
  const rows = items.map((item) => ({
    languageId: typeof item === 'string' ? item : item.languageId,
    orthographyId: typeof item === 'string' ? null : (item.orthographyId ?? null),
  }));
  assert(
    rows.every(
      (row) =>
        typeof row.languageId === 'string' &&
        row.languageId.length > 0 &&
        (row.orthographyId === null ||
          (typeof row.orthographyId === 'string' && row.orthographyId.length > 0)),
    ),
  );
  assert.equal(new Set(rows.map((row) => row.languageId)).size, rows.length, 'duplicate language');
  return rows;
}
const requestDigest = (root, input) =>
  digest({
    encodingVersion: 1,
    target: path.join(fs.realpathSync(root), input.folderName ?? 'project'),
    title: titleOf(input.title),
    englishFallback: input.englishFallback?.trim().normalize('NFC') || null,
    object: bindingsOf(input.object ?? ['object-language']),
    working: bindingsOf(input.working ?? ['working-language']),
  });
const existsEntry = (file) => {
  try {
    fs.lstatSync(file);
    return true;
  } catch (e) {
    if (e.code === 'ENOENT') return false;
    throw e;
  }
};
const tombstoneFile = (root, input) =>
  path.join(root, 'host', `${input.operationId}.terminal.json`);
function terminal(root, input) {
  const file = tombstoneFile(root, input);
  if (!fs.existsSync(file)) return null;
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.schemaVersion, 1);
  assert.equal(saved.operationId, input.operationId);
  assert(['abandoned', 'closed-committed', 'cancelled'].includes(saved.state));
  assert.equal(saved.digest, input.digest, 'operation conflict');
  return saved;
}
const regular = (file) => {
  const s = fs.lstatSync(file);
  assert(s.isFile() && !s.isSymbolicLink());
  return s;
};
function sync(file) {
  const fd = fs.openSync(file, 'r');
  try {
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}
function save(file, value, exclusive = false) {
  const temp = `${file}.${randomUUID()}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value), { flag: 'wx', mode: 0o600 });
  sync(temp);
  if (exclusive) {
    fs.linkSync(temp, file);
    fs.unlinkSync(temp);
  } else fs.renameSync(temp, file); // Only the private host record, under the coordinator lock.
  sync(path.dirname(file));
}
function locations(root, input) {
  assert.equal(fs.realpathSync(root), path.resolve(root));
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(root, '.probe-grant'), 'utf8')),
    input.grant,
    'creation namespace expired; choose folder again',
  );
  assert.equal(input.digest, requestDigest(root, input), 'invalid request digest');
  const name = input.folderName ?? 'project';
  assert(name && name !== '.' && name !== '..' && path.basename(name) === name);
  const folder = path.join(root, name);
  const host = path.join(root, 'host');
  return {
    folder,
    host,
    intentFile: path.join(host, `${input.operationId}.json`),
    marker: path.join(folder, '.jieyu-creation.json'),
    final: path.join(folder, 'project.sqlite'),
    stage: path.join(folder, `.${input.operationId}.project.sqlite.tmp`),
  };
}
function locked(root, run) {
  // ponytail: one local creation at a time; shard this mutex only if creation throughput matters.
  const db = new DatabaseSync(syntheticWriteFile(path.join(root, 'host', 'coordinator.sqlite')));
  db.exec('PRAGMA busy_timeout=0');
  db.prepare('SELECT id FROM coordinator').get();
  try {
    db.exec('BEGIN IMMEDIATE');
    return run(db);
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK');
    db.close();
  }
}
async function checkpoint(stage, wanted) {
  if (stage !== wanted) return;
  process.stdout.write('ready\n');
  await new Promise(() => setTimeout(() => process.exit(9), 5000));
}
function intentFor(root, input) {
  const loc = locations(root, input);
  const intent = JSON.parse(fs.readFileSync(loc.intentFile, 'utf8'));
  assert.equal(intent.schemaVersion, 1);
  assert.equal(intent.digestVersion, 1);
  assert.equal(intent.operationId, input.operationId);
  assert.equal(intent.digest, input.digest, 'operation conflict');
  assert.equal(intent.folder, loc.folder);
  return { ...loc, intent };
}
function readCandidate(file, loc) {
  regular(file);
  const scratch = fs.mkdtempSync(path.join(loc.host, '.inspect-'));
  try {
    const copy = path.join(scratch, 'candidate.sqlite');
    fs.copyFileSync(file, copy);
    if (fs.existsSync(`${file}-journal`)) {
      regular(`${file}-journal`);
      fs.copyFileSync(`${file}-journal`, `${copy}-journal`);
    }
    const db = new DatabaseSync(syntheticWriteFile(copy)); // Recovery writes only a private copy, never an unknown source.
    try {
      assert.equal(db.prepare('PRAGMA application_id').get().application_id, record.applicationId);
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, record.userVersion);
      assert.equal(db.prepare('PRAGMA quick_check').get().quick_check, 'ok');
      const expected = new DatabaseSync(':memory:');
      expected.exec(sql);
      const signature = (d) =>
        JSON.stringify(
          d
            .prepare(
              "SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name",
            )
            .all(),
        );
      try {
        assert.equal(signature(db), signature(expected));
      } finally {
        expected.close();
      }
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
      const projects = db.prepare('SELECT id FROM project').all();
      if (projects.length === 0) {
        for (const table of record.tables)
          assert.equal(
            db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n,
            0,
            'unexpected committed staging data',
          );
        return { state: 'uncommitted' };
      }
      assert.equal(projects.length, 1);
      assert.equal(projects[0].id, loc.intent.projectId);
      const receipt = db
        .prepare('SELECT project_id,digest,result_json FROM edit_receipts WHERE operation_id=?')
        .get(loc.intent.operationId);
      assert(receipt);
      assert.equal(receipt.project_id, loc.intent.projectId);
      assert.equal(receipt.digest, loc.intent.digest);
      for (const role of ['object', 'working'])
        assert(
          db.prepare('SELECT COUNT(*) AS n FROM project_languages WHERE role=?').get(role).n > 0,
        );
      return { state: 'committed', result: JSON.parse(receipt.result_json) };
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
function inspectUnlocked(root, input) {
  const end = terminal(root, input);
  if (end) return { state: end.state, compacted: true };
  const loc = intentFor(root, input);
  if (loc.intent.cancelled) return { state: 'cancelled' };
  if (!fs.existsSync(loc.folder))
    return {
      state:
        loc.intent.published || loc.intent.publishAttempted || loc.intent.directoryIdentity
          ? 'unknown'
          : 'not-submitted',
    };
  const folder = fs.lstatSync(loc.folder);
  if (
    !folder.isDirectory() ||
    folder.isSymbolicLink() ||
    !loc.intent.directoryIdentity ||
    identity(loc.folder) !== loc.intent.directoryIdentity
  )
    return { state: 'unknown' };
  try {
    if (fs.existsSync(loc.marker)) {
      regular(loc.marker);
      const marker = JSON.parse(fs.readFileSync(loc.marker, 'utf8'));
      assert.equal(marker.operationId, input.operationId);
      assert.equal(marker.digest, input.digest);
      assert.equal(marker.projectId, loc.intent.projectId);
    } else assert(loc.intent.published && fs.existsSync(loc.final));
    if (fs.existsSync(loc.final)) {
      const finalStat = regular(loc.final);
      const result = readCandidate(loc.final, loc);
      assert.equal(result.state, 'committed');
      if (fs.existsSync(loc.stage)) {
        regular(loc.stage);
        assert.equal(identity(loc.stage), identity(loc.final));
        assert.equal(finalStat.nlink, 2);
      } else assert.equal(finalStat.nlink, 1);
      return { ...result, needsAliasCleanup: fs.existsSync(loc.stage) };
    }
    if (loc.intent.published || loc.intent.publishAttempted) return { state: 'unknown' };
    const allowed = new Set([
      '.jieyu-creation.json',
      path.basename(loc.stage),
      `${path.basename(loc.stage)}-journal`,
    ]);
    assert(fs.readdirSync(loc.folder).every((name) => allowed.has(name)));
    if (!fs.existsSync(loc.stage)) return { state: 'incomplete' };
    assert.equal(regular(loc.stage).nlink, 1);
    const result = readCandidate(loc.stage, loc);
    return {
      ...result,
      state: result.state === 'committed' ? 'staged' : 'incomplete',
      publicationFailure: loc.intent.publicationFailure ?? null,
    };
  } catch {
    return { state: 'unknown' };
  }
}
function inspect(root, input) {
  try {
    locations(root, input);
    return locked(root, () => inspectUnlocked(root, input));
  } catch (error) {
    return {
      state: 'unknown',
      reason: /locked/.test(error.message) ? 'creator-busy' : 'intent-unreadable-or-conflict',
    };
  }
}
async function seedStage(loc, input, stop) {
  const fd = fs.openSync(loc.stage, 'wx', 0o600);
  fs.closeSync(fd);
  const db = new DatabaseSync(syntheticWriteFile(loc.stage));
  db.exec(`PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;
    PRAGMA application_id=${record.applicationId}; PRAGMA user_version=${record.userVersion};`);
  db.exec(sql);
  await checkpoint('schema', stop);
  db.exec('PRAGMA cache_size=1; BEGIN IMMEDIATE');
  db.prepare('INSERT INTO project(id,title_json,created_at,updated_at) VALUES (?,?,?,?)').run(
    loc.intent.projectId,
    JSON.stringify({ und: titleOf(input.title) }),
    't',
    't',
  );
  for (const [i, language] of ['object-language', 'working-language'].entries()) {
    db.prepare(
      "INSERT INTO languages(id,name_json,source_type,created_at,updated_at) VALUES (?,?,'user-custom','t','t')",
    ).run(language, JSON.stringify({ und: language }));
    db.prepare('INSERT INTO project_languages VALUES (?,?,?,NULL,0)').run(
      loc.intent.projectId,
      i === 0 ? 'object' : 'working',
      language,
    );
  }
  if (stop === 'transaction') return db; // Deliberately open transaction for the SIGKILL experiment.
  db.prepare('INSERT INTO edit_receipts VALUES (?,?,?,?,NULL,?,?)').run(
    input.operationId,
    'projectCreate',
    input.digest,
    loc.intent.projectId,
    JSON.stringify({ projectId: loc.intent.projectId }),
    't',
  );
  db.exec('COMMIT');
  db.close();
  sync(loc.stage);
  sync(loc.folder);
  return null;
}
async function create(root, input, stop = '', options = {}) {
  // Hold an OS-backed SQLite lock across filesystem work; process death releases it, no stale timer.
  locations(root, input); // Verify the synthetic grant before any writable SQLite constructor.
  const coordinator = new DatabaseSync(
    syntheticWriteFile(path.join(root, 'host', 'coordinator.sqlite')),
  );
  coordinator.exec('PRAGMA busy_timeout=0');
  coordinator.prepare('SELECT id FROM coordinator').get();
  try {
    coordinator.exec('BEGIN IMMEDIATE');
    const loc = locations(root, input);
    const end = terminal(root, input);
    assert(!end, 'operation closed: start a new operation');
    let intent;
    if (fs.existsSync(loc.intentFile)) intent = intentFor(root, input).intent;
    else {
      intent = {
        schemaVersion: 1,
        digestVersion: 1,
        operationId: input.operationId,
        digest: input.digest,
        projectId: randomUUID(),
        folder: loc.folder,
        directoryIdentity: null,
        published: false,
      };
      save(loc.intentFile, intent, true);
    }
    assert(!intent.cancelled, 'operation cancelled');
    loc.intent = intent;
    await checkpoint('intent', stop);
    if (!intent.directoryIdentity) {
      fs.mkdirSync(loc.folder);
      sync(root);
      await checkpoint('mkdir', stop);
      save(
        loc.marker,
        { operationId: input.operationId, digest: input.digest, projectId: intent.projectId },
        true,
      );
      await checkpoint('marker', stop);
      intent.directoryIdentity = identity(loc.folder);
      save(loc.intentFile, intent);
    }
    await checkpoint('owner', stop);
    const state = inspectUnlocked(root, input);
    assert.notEqual(state.state, 'unknown', 'unknown result must retain all files');
    if (state.state === 'committed') {
      if (state.needsAliasCleanup) {
        fs.unlinkSync(loc.stage);
        sync(loc.folder);
      }
      intent.published = true;
      save(loc.intentFile, intent);
      if (fs.existsSync(loc.marker)) {
        fs.unlinkSync(loc.marker);
        sync(loc.folder);
      }
      intent.terminalAt ??= Date.now();
      save(loc.intentFile, intent);
      return state.result;
    }
    if (state.state !== 'staged') {
      if (fs.existsSync(loc.stage)) {
        fs.unlinkSync(loc.stage);
        if (fs.existsSync(`${loc.stage}-journal`)) fs.unlinkSync(`${loc.stage}-journal`);
      }
      const db = await seedStage(loc, input, stop);
      if (db) {
        await checkpoint('transaction', stop);
        throw new Error('unreachable');
      }
    }
    await checkpoint('committed', stop);
    if (options.beforeLink) options.beforeLink(loc);
    intent.publishAttempted = true;
    intent.attemptId = randomUUID();
    delete intent.publicationFailure;
    save(loc.intentFile, intent);
    await checkpoint('publishing', stop);
    const stageIdentity = identity(loc.stage);
    try {
      (options.link ?? fs.linkSync)(loc.stage, loc.final);
    } catch (error) {
      const definite = [
        'ENOTSUP',
        'EOPNOTSUPP',
        'EXDEV',
        'EPERM',
        'EACCES',
        'EROFS',
        'ENOSPC',
        'EDQUOT',
      ].includes(error.code);
      if (
        definite &&
        !existsEntry(loc.final) &&
        identity(loc.folder) === intent.directoryIdentity &&
        regular(loc.stage).nlink === 1 &&
        identity(loc.stage) === stageIdentity
      ) {
        intent.publishAttempted = false;
        intent.publicationFailure = {
          attemptId: intent.attemptId,
          code: error.code,
          observedAt: Date.now(),
        };
        save(loc.intentFile, intent);
        await checkpoint('link-error-recorded', stop);
      }
      throw error;
    }
    sync(loc.folder);
    if (options.afterLink) throw new Error('response lost after publication');
    await checkpoint('linked', stop);
    fs.unlinkSync(loc.stage);
    sync(loc.folder);
    await checkpoint('unlinked', stop);
    intent.published = true;
    save(loc.intentFile, intent);
    await checkpoint('host-recorded', stop);
    fs.unlinkSync(loc.marker);
    sync(loc.folder);
    intent.terminalAt ??= Date.now();
    save(loc.intentFile, intent);
    await checkpoint('marker-removed', stop);
    return { projectId: intent.projectId };
  } finally {
    if (coordinator.isTransaction) coordinator.exec('ROLLBACK');
    coordinator.close();
  }
}
function cancel(root, input) {
  locations(root, input);
  return locked(root, () => {
    const state = inspectUnlocked(root, input);
    const loc = intentFor(root, input);
    if (['committed', 'staged', 'unknown'].includes(state.state))
      return { state: 'refused', reason: state.state };
    if (state.state === 'incomplete') {
      for (const file of [loc.stage, `${loc.stage}-journal`])
        if (fs.existsSync(file)) {
          regular(file);
          fs.unlinkSync(file);
        }
      fs.unlinkSync(loc.marker);
      fs.rmdirSync(loc.folder);
      sync(root);
    }
    loc.intent.cancelled = true;
    loc.intent.terminalAt = Date.now();
    save(loc.intentFile, loc.intent);
    return { state: 'cancelled' }; // Intent retained: cancellation is not an instruction to retry.
  });
}
// Abandonment changes host metadata only, including when the original intent cannot be parsed.
function abandon(root, input) {
  locations(root, input);
  return locked(root, () => {
    const prior = terminal(root, input);
    if (prior) return { state: prior.state };
    save(
      tombstoneFile(root, input),
      {
        schemaVersion: 1,
        operationId: input.operationId,
        digest: input.digest,
        state: 'abandoned',
        terminalAt: Date.now(),
      },
      true,
    );
    return { state: 'abandoned' };
  });
}
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
function compactHistory(root, input, now) {
  locations(root, input);
  return locked(root, () => {
    let count = 0;
    for (const name of fs.readdirSync(path.join(root, 'host'))) {
      if (!/^[0-9a-f-]{36}\.json$/.test(name)) continue;
      const file = path.join(root, 'host', name);
      let saved;
      try {
        saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {
        /* an abandonment may still authorize compaction */
      }
      const operationId = name.slice(0, -5);
      const closedFile = tombstoneFile(root, { operationId });
      const closed = fs.existsSync(closedFile)
        ? JSON.parse(fs.readFileSync(closedFile, 'utf8'))
        : null;
      if (!saved && !closed) continue;
      const key = { ...input, operationId, digest: closed?.digest ?? saved.digest };
      const end = terminal(root, key);
      const terminalAt = end?.terminalAt ?? saved?.terminalAt;
      if (
        !Number.isSafeInteger(terminalAt) ||
        terminalAt < 0 ||
        now - terminalAt < RETENTION_MS ||
        !(end || saved?.published || saved?.cancelled)
      )
        continue;
      if (!end)
        save(
          tombstoneFile(root, key),
          {
            schemaVersion: 1,
            operationId: saved.operationId,
            digest: saved.digest,
            state: saved.published ? 'closed-committed' : 'cancelled',
            terminalAt,
          },
          true,
        );
      fs.unlinkSync(file);
      sync(path.dirname(file));
      count++;
    }
    return count;
  });
}
function clearHistory(root, input) {
  locations(root, input);
  return locked(root, () => {
    const host = path.join(root, 'host');
    const records = fs.readdirSync(host).filter((name) => /^[0-9a-f-]{36}\.json$/.test(name));
    for (const name of records) {
      const key = { ...input, operationId: name.slice(0, -5) };
      let saved;
      try {
        saved = JSON.parse(fs.readFileSync(path.join(host, name), 'utf8'));
      } catch {
        /* requires abandonment */
      }
      assert(
        fs.existsSync(tombstoneFile(root, key)) ||
          (saved?.terminalAt && (saved.published || saved.cancelled)),
        'unresolved operation must be abandoned first',
      );
    }
    // Rotate the probe grant before removing tombstones: old requests can never recreate a project.
    save(path.join(root, '.probe-grant'), randomUUID());
    for (const name of fs.readdirSync(host))
      if (/^[0-9a-f-]{36}(?:\.terminal)?\.json$/.test(name)) fs.unlinkSync(path.join(host, name));
    sync(host);
    return { state: 'history-cleared' };
  });
}
function fixture() {
  const root = fs.realpathSync(createSyntheticDir('jieyu-1d1-create-'));
  assertSyntheticWriteTarget(root);
  const grant = randomUUID();
  fs.writeFileSync(path.join(root, '.probe-grant'), JSON.stringify(grant), { mode: 0o600 });
  fs.mkdirSync(path.join(root, 'host'), { mode: 0o700 });
  const db = new DatabaseSync(syntheticWriteFile(path.join(root, 'host', 'coordinator.sqlite')));
  db.exec('CREATE TABLE coordinator (id INTEGER PRIMARY KEY)');
  db.close();
  const input = { operationId: randomUUID(), grant, title: 'synthetic project' };
  input.digest = requestDigest(root, input);
  return { root, input };
}
async function crash(root, input, stop, linkError) {
  await killWhenReady(self, {
    nodeArgs: [],
    env: {
      JIEYU_CREATION_PROBE: JSON.stringify({
        root,
        input,
        stop,
        linkError,
        syntheticGrant: syntheticDirGrant(root),
      }),
      NODE_NO_WARNINGS: '1',
    },
  });
}
async function isolated(name, run) {
  await test(name, { timeout: 15000 }, async () => {
    const { root, input } = fixture();
    try {
      await run(root, input);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
}
if (process.env.JIEYU_CREATION_PROBE) {
  const { root, input, stop, linkError, syntheticGrant } = JSON.parse(
    process.env.JIEYU_CREATION_PROBE,
  );
  assert.equal(syntheticGrant.dir, root);
  adoptSyntheticDir(syntheticGrant);
  const options = linkError
    ? {
        link: () => {
          throw Object.assign(new Error('injected link failure'), { code: linkError });
        },
      }
    : {};
  console.log(JSON.stringify(await create(root, input, stop, options)));
} else {
  for (const [stop, expected] of [
    ['intent', 'not-submitted'],
    ['mkdir', 'unknown'],
    ['marker', 'unknown'],
    ['owner', 'incomplete'],
    ['schema', 'incomplete'],
    ['transaction', 'incomplete'],
    ['committed', 'staged'],
    ['publishing', 'unknown'],
    ['linked', 'committed'],
    ['unlinked', 'committed'],
    ['host-recorded', 'committed'],
    ['marker-removed', 'committed'],
  ]) {
    await isolated(
      `SIGKILL after ${stop}: ${expected}, same operation retains identity`,
      async (root, input) => {
        await crash(root, input, stop);
        const loc = intentFor(root, input);
        const state = inspect(root, input);
        assert.equal(state.state, expected);
        if (stop === 'transaction') {
          assert.equal(
            fs.readFileSync(`${loc.stage}-journal`).subarray(0, 8).toString('hex'),
            'd9d505f920a163d7',
          );
          const dirtyFile = path.join(loc.host, 'without-journal.sqlite');
          fs.copyFileSync(loc.stage, dirtyFile);
          const dirty = new DatabaseSync(syntheticWriteFile(dirtyFile));
          try {
            assert.equal(
              dirty.prepare('SELECT COUNT(*) AS n FROM project').get().n,
              1,
              'fixture must spill an uncommitted row',
            );
            assert(
              dirty
                .prepare('PRAGMA quick_check')
                .all()
                .some((row) =>
                  Object.values(row).some((value) =>
                    /wrong # of entries in index/.test(String(value)),
                  ),
                ),
              'fixture must really need its rollback journal',
            );
          } finally {
            dirty.close();
            fs.unlinkSync(dirtyFile);
          }
          assert.equal(inspect(root, input).state, 'incomplete');
        }
        if (expected === 'unknown') {
          assert.equal(cancel(root, input).state, 'refused');
          await assert.rejects(create(root, input));
          return;
        }
        const result = JSON.parse(
          execFileSync(process.execPath, [self], {
            encoding: 'utf8',
            env: {
              ...process.env,
              NODE_NO_WARNINGS: '1',
              JIEYU_CREATION_PROBE: JSON.stringify({
                root,
                input,
                stop: '',
                syntheticGrant: syntheticDirGrant(root),
              }),
            },
          }),
        );
        assert.equal(result.projectId, loc.intent.projectId);
        assert.equal(regular(loc.final).nlink, 1);
        assert.equal(inspect(root, input).state, 'committed');
        assert.equal(fs.existsSync(loc.stage), false);
        assert.equal(cancel(root, input).state, 'refused');
      },
    );
  }
  await isolated(
    'response lost: repeated submit is byte-identical and does not create a second project',
    async (root, input) => {
      await assert.rejects(create(root, input, '', { afterLink: true }));
      const loc = intentFor(root, input);
      const before = fs.readFileSync(loc.final);
      const one = await create(root, input);
      const two = await create(root, input);
      assert.deepEqual(one, two);
      assert.deepEqual(fs.readFileSync(loc.final), before);
      const changed = { ...input, title: 'changed title' };
      changed.digest = requestDigest(root, changed);
      await assert.rejects(create(root, changed), /operation conflict/);
      await assert.rejects(
        create(root, { ...input, title: 'forged title' }),
        /invalid request digest/,
      );
      assert.deepEqual(fs.readFileSync(loc.final), before);
    },
  );
  await isolated('exclusive publication never overwrites a competing file', async (root, input) => {
    await assert.rejects(
      create(root, input, '', {
        beforeLink: (loc) => fs.writeFileSync(loc.final, 'foreign', { flag: 'wx' }),
      }),
      /EEXIST/,
    );
    assert.equal(inspect(root, input).state, 'unknown');
    assert.equal(cancel(root, input).state, 'refused');
    assert.equal(fs.readFileSync(locations(root, input).final, 'utf8'), 'foreign');
  });
  await isolated(
    'unsupported hard links preserve the committed stage without copy fallback',
    async (root, input) => {
      await assert.rejects(
        create(root, input, '', {
          link: () => {
            assert.equal(intentFor(root, input).intent.publishAttempted, true);
            throw Object.assign(new Error('hard links unavailable'), { code: 'ENOTSUP' });
          },
        }),
        /unavailable/,
      );
      assert.equal(inspect(root, input).state, 'staged');
      assert.equal(inspect(root, input).publicationFailure.code, 'ENOTSUP');
      assert.equal(fs.existsSync(locations(root, input).final), false);
      assert.equal(cancel(root, input).state, 'refused');
    },
  );
  await isolated(
    'existing empty target and different operation are never adopted',
    async (root, input) => {
      fs.mkdirSync(path.join(root, 'project'));
      await assert.rejects(create(root, input), /EEXIST/);
      assert.equal(inspect(root, input).state, 'unknown');
      assert.equal(fs.readdirSync(path.join(root, 'project')).length, 0);
      await assert.rejects(create(root, { ...input, operationId: randomUUID() }), /EEXIST/);
    },
  );
  await isolated(
    'owned incomplete cancellation removes only known private files; extra files block it',
    async (root, input) => {
      await crash(root, input, 'owner');
      const loc = locations(root, input);
      fs.writeFileSync(path.join(loc.folder, 'keep.txt'), 'keep');
      assert.equal(cancel(root, input).state, 'refused');
      assert.equal(fs.readFileSync(path.join(loc.folder, 'keep.txt'), 'utf8'), 'keep');
      fs.unlinkSync(path.join(loc.folder, 'keep.txt'));
      assert.equal(cancel(root, input).state, 'cancelled');
      assert.equal(fs.existsSync(loc.folder), false);
      assert.equal(inspect(root, input).state, 'cancelled');
      await assert.rejects(create(root, input), /operation cancelled/);
    },
  );
  await isolated(
    'unrelated hard link and symlink replacement remain unknown and unchanged',
    async (root, input) => {
      await crash(root, input, 'linked');
      const loc = locations(root, input);
      fs.linkSync(loc.final, path.join(root, 'foreign-alias'));
      const before = fs.readFileSync(loc.final);
      assert.equal(inspect(root, input).state, 'unknown');
      assert.equal(cancel(root, input).state, 'refused');
      assert.deepEqual(fs.readFileSync(loc.final), before);
      fs.unlinkSync(path.join(root, 'foreign-alias'));
      fs.renameSync(loc.folder, path.join(root, 'moved'));
      fs.symlinkSync(path.join(root, 'moved'), loc.folder, 'dir');
      assert.equal(inspect(root, input).state, 'unknown');
      assert.equal(cancel(root, input).state, 'refused');
      assert.deepEqual(fs.readFileSync(path.join(root, 'moved', 'project.sqlite')), before);
    },
  );
  await isolated(
    'missing published file and corrupt intent never mean not-submitted',
    async (root, input) => {
      await crash(root, input, 'unlinked');
      const loc = intentFor(root, input);
      fs.unlinkSync(loc.final);
      assert.equal(inspect(root, input).state, 'unknown');
      await assert.rejects(create(root, input), /unknown result/);
      fs.renameSync(loc.folder, path.join(root, 'moved-project'));
      assert.equal(inspect(root, input).state, 'unknown');
      await assert.rejects(create(root, input), /unknown result/);
      fs.writeFileSync(loc.intentFile, '{broken');
      assert.equal(inspect(root, input).state, 'unknown');
      await assert.rejects(create(root, input));
      assert.equal(fs.existsSync(loc.final), false);
    },
  );
  await isolated(
    'unexpected committed catalogue in an incomplete stage is retained, not rebuilt',
    async (root, input) => {
      await crash(root, input, 'schema');
      const loc = locations(root, input);
      const db = new DatabaseSync(syntheticWriteFile(loc.stage));
      db.exec(
        "INSERT INTO languages(id,name_json,source_type,created_at,updated_at) VALUES ('extra','{}','user-custom','t','t')",
      );
      db.close();
      const before = fs.readFileSync(loc.stage);
      assert.equal(inspect(root, input).state, 'unknown');
      assert.equal(cancel(root, input).state, 'refused');
      await assert.rejects(create(root, input), /unknown result/);
      assert.deepEqual(fs.readFileSync(loc.stage), before);
    },
  );
  await isolated(
    'damaged receipt retains the published bytes and refuses cleanup',
    async (root, input) => {
      await create(root, input);
      const loc = locations(root, input);
      const db = new DatabaseSync(syntheticWriteFile(loc.final));
      db.prepare('UPDATE edit_receipts SET digest=?').run('f'.repeat(64));
      db.close();
      const before = fs.readFileSync(loc.final);
      assert.equal(inspect(root, input).state, 'unknown');
      assert.equal(cancel(root, input).state, 'refused');
      assert.deepEqual(fs.readFileSync(loc.final), before);
    },
  );
  await isolated(
    'a recorded link failure survives SIGKILL and remains staged',
    async (root, input) => {
      await crash(root, input, 'link-error-recorded', 'ENOTSUP');
      assert.equal(inspect(root, input).state, 'staged');
      assert.equal(inspect(root, input).publicationFailure.code, 'ENOTSUP');
      assert.equal(intentFor(root, input).intent.publishAttempted, false);
    },
  );
  await isolated(
    'uncertain link errors remain unknown; a link that took effect is never reset',
    async (root, input) => {
      await assert.rejects(
        create(root, input, '', {
          link: () => {
            throw Object.assign(new Error('io'), { code: 'EIO' });
          },
        }),
        /io/,
      );
      assert.equal(inspect(root, input).state, 'unknown');
      assert.equal(intentFor(root, input).intent.publishAttempted, true);
    },
  );
  await isolated(
    'an error after the actual link preserves the committed result',
    async (root, input) => {
      await assert.rejects(
        create(root, input, '', {
          link: (from, to) => {
            fs.linkSync(from, to);
            throw Object.assign(new Error('after link'), { code: 'ENOTSUP' });
          },
        }),
        /after link/,
      );
      assert.equal(inspect(root, input).state, 'committed');
      const loc = intentFor(root, input);
      assert.equal(loc.intent.publishAttempted, true);
      const before = fs.readFileSync(loc.final);
      await create(root, input);
      assert.deepEqual(fs.readFileSync(loc.final), before);
    },
  );
  for (const point of ['mkdir', 'marker', 'publishing', 'corrupt-intent']) {
    await isolated(
      `abandon ${point} without deleting files, then create at a new name`,
      async (root, input) => {
        await crash(root, input, point === 'corrupt-intent' ? 'owner' : point);
        const loc = locations(root, input);
        if (point === 'corrupt-intent') fs.writeFileSync(loc.intentFile, '{broken');
        const snapshot = (folder) =>
          fs
            .readdirSync(folder)
            .sort()
            .map((name) => [name, digest(fs.readFileSync(path.join(folder, name)))]);
        const before = snapshot(loc.folder);
        const originalIntent = fs.readFileSync(loc.intentFile);
        assert.deepEqual(abandon(root, input), { state: 'abandoned' });
        assert.equal(inspect(root, input).state, 'abandoned');
        assert.deepEqual(snapshot(loc.folder), before);
        assert.deepEqual(fs.readFileSync(loc.intentFile), originalIntent);
        await assert.rejects(create(root, input), /operation closed/);
        const replacement = { ...input, operationId: randomUUID(), folderName: 'replacement' };
        replacement.digest = requestDigest(root, replacement);
        await create(root, replacement);
        assert.equal(inspect(root, replacement).state, 'committed');
        assert.deepEqual(snapshot(loc.folder), before);
      },
    );
  }
  await isolated(
    '90-day compaction removes path-bearing records, keeps dedup tombstones and project bytes',
    async (root, input) => {
      await create(root, input);
      const loc = intentFor(root, input);
      const before = fs.readFileSync(loc.final);
      assert.equal(compactHistory(root, input, loc.intent.terminalAt + RETENTION_MS - 1), 0);
      assert.equal(compactHistory(root, input, loc.intent.terminalAt + RETENTION_MS), 1);
      assert.equal(fs.existsSync(loc.intentFile), false);
      const compact = fs.readFileSync(tombstoneFile(root, input), 'utf8');
      assert(!compact.includes(root));
      assert(!compact.includes(input.title));
      assert.equal(inspect(root, input).state, 'closed-committed');
      await assert.rejects(create(root, input), /operation closed/);
      assert.deepEqual(fs.readFileSync(loc.final), before);
    },
  );
  await isolated(
    'unknown records do not expire; explicit clearing requires abandonment and revokes old requests',
    async (root, input) => {
      await crash(root, input, 'marker');
      const loc = locations(root, input);
      const before = fs.readFileSync(loc.marker);
      assert.equal(compactHistory(root, input, Date.now() + 365 * 24 * 60 * 60 * 1000), 0);
      assert.throws(() => clearHistory(root, input), /abandoned first/);
      abandon(root, input);
      assert.equal(clearHistory(root, input).state, 'history-cleared');
      await assert.rejects(create(root, input), /namespace expired/);
      assert.deepEqual(fs.readFileSync(loc.marker), before);
      assert(!fs.readdirSync(loc.host).some((name) => /\.json$/.test(name)));
      const fresh = {
        ...input,
        operationId: randomUUID(),
        folderName: 'after-clear',
        grant: JSON.parse(fs.readFileSync(path.join(root, '.probe-grant'), 'utf8')),
      };
      fresh.digest = requestDigest(root, fresh);
      await create(root, fresh);
      assert.equal(inspect(root, fresh).state, 'committed');
      assert.deepEqual(fs.readFileSync(loc.marker), before);
    },
  );
  await isolated(
    'equivalent title normalization replays; language ordering stays meaningful',
    async (root, input) => {
      const one = { ...input, title: '  e\u0301  ' };
      one.digest = requestDigest(root, one);
      const two = { ...one, title: '\u00e9' };
      two.digest = requestDigest(root, two);
      assert.equal(one.digest, two.digest);
      const first = await create(root, one);
      assert.deepEqual(await create(root, two), first);
      assert.notEqual(
        requestDigest(root, { ...two, object: ['a', 'b'] }),
        requestDigest(root, { ...two, object: ['b', 'a'] }),
      );
      assert.equal(
        requestDigest(root, { ...two, object: [{ languageId: 'a', orthographyId: null }] }),
        requestDigest(root, { ...two, object: [{ orthographyId: null, languageId: 'a' }] }),
      );
      assert.throws(
        () => requestDigest(root, { ...two, object: ['a', 'a'] }),
        /duplicate language/,
      );
      const db = new DatabaseSync(locations(root, one).final, { readOnly: true });
      try {
        assert.equal(
          JSON.parse(db.prepare('SELECT title_json FROM project').get().title_json).und,
          '\u00e9',
        );
      } finally {
        db.close();
      }
    },
  );
  await isolated(
    'active creator excludes recovery; SIGKILL releases the SQLite coordinator',
    async (root, input) => {
      const child = spawn(process.execPath, [self], {
        env: {
          ...process.env,
          NODE_NO_WARNINGS: '1',
          JIEYU_CREATION_PROBE: JSON.stringify({
            root,
            input,
            stop: 'owner',
            syntheticGrant: syntheticDirGrant(root),
          }),
        },
        stdio: ['ignore', 'pipe', 'inherit'],
      });
      const ended = once(child, 'exit');
      try {
        let output = '';
        while (!output.includes('ready')) {
          const [chunk] = await once(child.stdout, 'data');
          output += String(chunk);
        }
        assert.throws(() => locked(root, () => {}), /locked/);
        assert.deepEqual(inspect(root, input), { state: 'unknown', reason: 'creator-busy' });
        const competing = { ...input, operationId: randomUUID() };
        await assert.rejects(create(root, competing), /locked/);
        assert.equal(fs.existsSync(locations(root, competing).intentFile), false);
      } finally {
        child.kill('SIGKILL');
        await ended;
      }
      assert.equal(inspect(root, input).state, 'incomplete');
      assert.equal((await create(root, input)).projectId, intentFor(root, input).intent.projectId);
    },
  );
  console.log(
    `Design experiment only: platform=${process.platform}/${process.arch}; no Electron integration, power-loss or Windows claim.`,
  );
}
