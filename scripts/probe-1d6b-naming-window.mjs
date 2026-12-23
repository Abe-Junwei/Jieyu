// Synthetic data only. Vite substitutions apply only in this process. No production schema changes.
import electron from 'electron';
import { tmpdir } from 'node:os';
import { createServer } from 'vite';
import { _electron } from 'playwright';
import { rolldown } from 'rolldown';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
const root = fs.mkdtempSync(join(tmpdir(), 'jieyu-naming-window-'));
const folder = join(root, 'archive'),
  copy = join(root, 'copy'),
  main = join(root, 'main.cjs');
fs.writeFileSync(join(root, 'app.html'), '<!doctype html><title>Naming probe</title>');
fs.writeFileSync(
  main,
  `const {app,BrowserWindow}=require('electron');app.setPath('userData',__dirname+'/user');app.on('window-all-closed',()=>{});global.create=()=>{const w=new BrowserWindow({show:false});w.loadFile(__dirname+'/app.html');return w.webContents.id};app.whenReady().then(global.create)`,
);
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  plugins: [
    {
      name: 'isolated-naming',
      enforce: 'pre',
      transform(s, id) {
        if (id.endsWith('/db/desktop/importOutcome.ts'))
          return s + '\nexport { libraryIdentity, fingerprint, stillApplied };';
        if (!id.endsWith('/db/desktop/projectAssetImport.ts')) return;
        const payload = 'payload: { ...input, ownerWindowId: scope.ownerId }';
        const publish =
          'if (hasIdentifierLedger(db)) candidate.staged.reconnect(undefined, onHistoryRollback);';
        assert.ok(s.includes(payload) && s.includes(publish));
        return s
          .replace(
            payload,
            'payload: { choice: input.choice, association: input.association, content: requireAssetCandidate(scope, input.candidateId).digest }',
          )
          .replace(
            publish,
            "if (input.operationId !== 'control') candidate.staged.reconnect(undefined, onHistoryRollback);",
          );
      },
    },
  ],
});
let app, session;
try {
  const load = (n) => vite.ssrLoadModule('/src/db/desktop/' + n + '.ts');
  const { openProject } = await load('openProject'),
    { createConfiguredProject } = await load('projectCreation'),
    { callDesktopSession: call } = await load('desktopCall'),
    { prepareAssetCandidate, requireAssetCandidate } = await load('projectAssetCandidates'),
    { checkAssetImport } = await load('desktopInputChecks'),
    { receiptOf, receiptContext, hasFieldDelivery } = await load('editReceipts'),
    { libraryIdentity, fingerprint, stillApplied } = await load('importOutcome'),
    { readAssetSensitivity } = await load('projectAssetSensitivity');
  session = await load('projectSession');
  const bundle = await rolldown({ input: 'src/db/desktop/client.ts', platform: 'browser' });
  const js = (await bundle.generate({ format: 'iife', name: 'api' })).output[0].code;
  await bundle.close();
  const project = openProject(folder);
  createConfiguredProject(project.db, {
    operationId: 'create',
    projectId: 'p',
    authorizedTarget: folder,
    title: { und: 'Archive' },
    objectLanguages: [{ languageId: 'a' }],
    workingLanguages: [{ languageId: 'b' }],
    newLanguages: ['a', 'b'].map((draftId) => ({
      draftId,
      definition: { name: { und: draftId }, sourceType: 'user-custom' },
    })),
  });
  assert.equal(
    project.db.prepare("select 1 from sqlite_master where name='identifier_counters'").get(),
    undefined,
  );
  project.close();
  const start = (path) => session.openDesktopSession(path, [path]).sessionId;
  const dbOf = (s) => session.requireDesktopSession(s).db;
  const scope = (sessionId, ownerId) => ({
    sessionId,
    ownerId,
    folder: session.desktopSessionFolder(sessionId),
    epoch: session.desktopSessionEpoch(),
  });
  const first = start(folder);
  app = await _electron.launch({ args: [main], executablePath: electron, timeout: 15000 });
  const a = await app.firstWindow();
  const owner = await app.evaluate(
    ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.id,
  );
  const prepare = async (s, id, file, bytes) => {
    const source = join(root, file);
    fs.writeFileSync(source, bytes);
    return prepareAssetCandidate(scope(s, id), source, () => true);
  };
  const input = (candidateId, operationId) => ({
    candidateId,
    operationId,
    association: null,
    choice: { kind: 'new', information: { displayName: 'sample0039.txt' } },
  });
  // Ticket adapter for one external attachment. Real candidate scope, content digest and receipt.
  const ticketFor = (s, id, raw) => {
    const db = dbOf(s),
      { candidateId, operationId, choice, association } = checkAssetImport(raw);
    const content = requireAssetCandidate(scope(s, id), candidateId).digest;
    const { projectId, digest } = receiptContext(db, 'assets.import', {
      choice,
      association,
      content,
    });
    const library = libraryIdentity(db),
      method = 'assets.import';
    return {
      projectId,
      method,
      operationId,
      library,
      fingerprint: fingerprint(library, method, operationId, digest),
    };
  };
  const running = new Set();
  function inspect(db, t) {
    const { method, operationId, projectId, library } = t;
    if (
      libraryIdentity(db) !== library ||
      projectId !== db.prepare('SELECT id FROM project').get().id
    )
      return { status: 'wrong-library' };
    const row = receiptOf(db, operationId);
    if (!row) return { status: running.has(operationId) ? 'pending' : 'not-found' };
    if (
      hasFieldDelivery(db, operationId) ||
      row.project_id !== projectId ||
      row.kind !== method ||
      fingerprint(library, method, operationId, row.digest) !== t.fingerprint
    )
      return { status: 'conflict' };
    const saved = JSON.parse(row.result_json);
    if (!saved?.asset || !stillApplied(db, saved) || readAssetSensitivity(db).has(saved.asset.id))
      return { status: 'unavailable' };
    const current = db
      .prepare('SELECT id,display_name FROM project_assets WHERE id=? AND deleted_at IS NULL')
      .get(saved.asset.id);
    return current ? { status: 'committed', current } : { status: 'unavailable' };
  }
  // Fail after publishing the real bytes and writing the asset, at receipt insertion.
  const db = dbOf(first);
  for (const op of ['control', 'guarded', 'preserve']) {
    const bytes = 'payload-' + op;
    const c = await prepare(first, owner, op + '.txt', bytes);
    const candidate = requireAssetCandidate(scope(first, owner), c);
    const target = join(folder, 'attachments', 'objects', candidate.digest);
    if (op === 'preserve') fs.writeFileSync(target, bytes, { flag: 'wx' });
    let seen = false;
    db.function('published_' + op, () => {
      seen = fs.readFileSync(target, 'utf8') === bytes;
      return 1;
    });
    db.exec(
      `CREATE TEMP TRIGGER fail_${op} BEFORE INSERT ON edit_receipts WHEN NEW.operation_id='${op}' BEGIN SELECT published_${op}(); SELECT RAISE(ABORT,'late fault'); END`,
    );
    assert.throws(() => call(first, 'assets.import', input(c, op), undefined, owner), /late fault/);
    assert.ok(seen);
    assert.equal(receiptOf(db, op), undefined);
    for (const table of ['project_assets', 'attachment_files'])
      assert.equal(db.prepare('SELECT count(*) AS n FROM ' + table).get().n, 0);
    assert.equal(fs.existsSync(target), op !== 'guarded');
    assert.equal(fs.readFileSync(join(root, op + '.txt'), 'utf8'), bytes);
    if (op === 'preserve') assert.equal(fs.readFileSync(target, 'utf8'), bytes);
    if (op !== 'control') candidate.staged.verify();
    call(first, 'assets.cancelImport', { candidateId: c }, undefined, owner);
  }
  console.log(
    'FILES late failure: control leaves orphan, adapted path removes fresh bytes only; originals, preexisting bytes and retry staging intact',
  );
  const candidateId = await prepare(first, owner, 'private.txt', 'same');
  const desired = input(candidateId, 'lost');
  const original = ticketFor(first, owner, desired);
  assert.throws(() => ticketFor(first, owner + 1, desired), /expired/);
  let writes = 0;
  async function attach(page, id) {
    await page.waitForLoadState();
    await page.exposeFunction('bridgeCall', async (s, m, args) => {
      if (m === 'imports.reconcile') {
        if (args.action === 'prepare') {
          assert.equal(args.method, 'assets.import');
          return ticketFor(s, id, args.args);
        }
        assert.equal(args.action, 'inspect');
        return inspect(dbOf(s), args.ticket);
      }
      assert.ok(['assets.import', 'project.get'].includes(m));
      if (m === 'project.get') return call(s, m, args, undefined, id);
      writes++;
      const result = await call(s, m, args, undefined, id);
      assert.ok(result.asset.id);
      await page.close();
    });
    await page.addScriptTag({
      content: js + '\nwindow.client=api.createDesktopClient({desktopCall:window.bridgeCall});',
    });
  }
  await attach(a, owner);
  await a
    .evaluate(([s, input]) => window.client.importProjectAsset(s, input, 'lost'), [first, desired])
    .catch((e) => {
      if (!a.isClosed()) throw e;
    });
  assert.equal(writes, 1);
  assert.equal(inspect(db, original).status, 'committed');
  session.closeDesktopSession(first);
  fs.cpSync(folder, copy, { recursive: true });
  const clone = start(copy);
  const waiting = app.waitForEvent('window', { timeout: 10000 });
  const nextOwner = await app.evaluate(() => global.create());
  const b = await waiting;
  await attach(b, nextOwner);
  assert.notEqual(owner, nextOwner);
  const stored = await b.evaluate(() =>
    Object.values(window.localStorage).map((v) => JSON.parse(v)),
  );
  assert.deepEqual(stored, [original]);
  const reconcile = async (s) => {
    const changes = () => dbOf(s).prepare('select total_changes() AS n').get().n;
    const before = changes();
    const results = await b.evaluate((s) => window.client.reconcilePendingImports(s), s);
    assert.equal(changes(), before);
    return results;
  };
  assert.deepEqual(await reconcile(clone), [
    { ticket: original, outcome: { status: 'wrong-library' } },
  ]);
  session.closeDesktopSession(clone);
  const second = start(folder),
    reopened = dbOf(second);
  const repeated = await prepare(second, nextOwner, 'different.txt', 'same');
  assert.deepEqual(ticketFor(second, nextOwner, input(repeated, 'lost')), original);
  const changed = await prepare(second, nextOwner, 'changed.txt', 'different');
  assert.equal(
    inspect(reopened, ticketFor(second, nextOwner, input(changed, 'lost'))).status,
    'conflict',
  );
  const asset = reopened.prepare('SELECT id FROM project_assets').get();
  reopened.prepare("UPDATE project_assets SET display_name='new.txt' WHERE id=?").run(asset.id);
  const committed = [
    {
      ticket: original,
      outcome: { status: 'committed', current: { id: asset.id, display_name: 'new.txt' } },
    },
  ];
  assert.deepEqual(await reconcile(second), committed);
  const reads = async (status) => {
    assert.deepEqual(await reconcile(second), [{ ticket: original, outcome: { status } }]);
  };
  // Counterfactual states on the same ticket are confined to a rolled-back transaction.
  reopened.exec('BEGIN');
  try {
    reopened.prepare("INSERT INTO asset_sensitivity VALUES(?,'identity')").run(asset.id);
    await reads('unavailable');
    reopened.exec(
      "DELETE FROM asset_sensitivity;UPDATE project_assets SET deleted_at='2026-12-23T00:00:00.000Z',retain_until='2026-12-24T00:00:00.000Z'",
    );
    await reads('unavailable');
    reopened.exec("DELETE FROM edit_receipts WHERE operation_id='lost'");
    running.add('lost');
    await reads('pending');
    running.clear();
    await reads('not-found');
  } finally {
    reopened.exec('ROLLBACK');
  }
  assert.deepEqual(await reconcile(second), committed);
  await b.evaluate((t) => window.client.acknowledgeImportOutcome(t), original);
  assert.deepEqual(await reconcile(second), []);
  assert.equal(writes, 1);
  assert.equal(reopened.prepare('SELECT count(*) n FROM project_assets').get().n, 1);
  session.closeDesktopSession(second);
  console.log(
    'WINDOW isolated adapter: Electron owners',
    owner,
    nextOwner,
    'writes',
    writes,
    'copy rejected, same intent stable, changed bytes rejected, renamed/sensitive/deleted/pending/missing/ack OK',
  );
} finally {
  session?.resetDesktopSessions();
  if (app) await app.close();
  await vite.close();
  fs.rmSync(root, { recursive: true, force: true });
}
