import { test } from 'node:test';
// Synthetic data, production session dispatcher and real hidden windows. Playwright bridges the renderer.
import electron from 'electron';
import { tmpdir } from 'node:os';
import { createServer } from 'vite';
import { _electron } from 'playwright';
import { rolldown } from 'rolldown';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
test('probe-1d6b-naming-window', async () => {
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
  });
  let app, session;
  try {
    const load = (n) => vite.ssrLoadModule('/src/db/desktop/' + n + '.ts');
    const { openProject } = await load('openProject'),
      { createConfiguredProject } = await load('projectCreation'),
      { callDesktopSession: call } = await load('desktopCall'),
      { prepareAssetCandidate, requireAssetCandidate } = await load('projectAssetCandidates'),
      { receiptOf } = await load('editReceipts');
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
    const preset = call(
      first,
      'naming.edit',
      { action: 'create', operationId: 'make', name: 'Sample', prefix: 'SAMPLE', nextNumber: 39 },
      undefined,
      owner,
    );
    const naming = {
      presetId: preset.id,
      expectedRevision: preset.revision,
      number: 39,
      description: '',
    };
    const input = (candidateId, operationId) => ({
      naming,
      candidateId,
      operationId,
      association: null,
      choice: { kind: 'new', information: { displayName: 'sample0039.txt' } },
    });
    const ticketFor = (s, id, args) =>
      call(
        s,
        'imports.reconcile',
        { action: 'prepare', method: 'assets.import', args },
        undefined,
        id,
      );
    const inspect = (s, id, ticket) =>
      call(s, 'imports.reconcile', { action: 'inspect', ticket }, undefined, id);
    // Fail after publishing the real bytes and writing the asset, at receipt insertion.
    const db = dbOf(first);
    for (const op of ['guarded', 'preserve']) {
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
      assert.throws(
        () => call(first, 'assets.import', input(c, op), undefined, owner),
        /late fault/,
      );
      assert.ok(seen);
      assert.deepEqual(call(first, 'naming.list', {}, undefined, owner), [preset]);
      assert.equal(receiptOf(db, op), undefined);
      for (const table of ['project_assets', 'attachment_files', 'naming_prefixes'])
        assert.equal(db.prepare('SELECT count(*) AS n FROM ' + table).get().n, 0);
      assert.equal(fs.existsSync(target), op !== 'guarded');
      assert.equal(fs.readFileSync(join(root, op + '.txt'), 'utf8'), bytes);
      if (op === 'preserve') assert.equal(fs.readFileSync(target, 'utf8'), bytes);
      candidate.staged.verify();
      call(first, 'assets.cancelImport', { candidateId: c }, undefined, owner);
    }
    console.log(
      'FILES late failure: rollback removes fresh bytes only; originals, preexisting bytes and retry staging intact',
    );
    const candidateId = await prepare(first, owner, 'private.txt', 'same');
    const desired = input(candidateId, 'lost');
    const original = ticketFor(first, owner, desired);
    assert.equal(inspect(first, owner, original).status, 'pending');
    assert.throws(() => ticketFor(first, owner + 1, desired), /expired/);
    let writes = 0;
    async function attach(page, id) {
      await page.waitForLoadState();
      await page.exposeFunction('bridgeCall', async (s, m, args) => {
        if (['naming.preview', 'naming.list', 'imports.reconcile'].includes(m))
          return call(s, m, args, undefined, id);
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
    assert.deepEqual(
      await a.evaluate(
        ([s, candidateId, presetId]) =>
          window.client.previewPresetImport(s, { candidateId, presetId, description: '' }),
        [first, candidateId, preset.id],
      ),
      { ...naming, displayName: 'sample0039.txt' },
    );
    await a
      .evaluate(
        ([s, input]) => window.client.importProjectAsset(s, input, 'lost'),
        [first, desired],
      )
      .catch((e) => {
        if (!a.isClosed()) throw e;
      });
    assert.equal(writes, 1);
    assert.equal(inspect(first, owner, original).status, 'committed');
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
    const readNext = () => b.evaluate((s) => window.client.listNamingPresets(s), second);
    const after = [{ ...preset, nextNumber: 40, usedHigh: 39, revision: preset.revision + 1 }];
    assert.deepEqual(await readNext(), after);
    const repeated = await prepare(second, nextOwner, 'different.txt', 'same');
    assert.deepEqual(ticketFor(second, nextOwner, input(repeated, 'lost')), original);
    const changed = await prepare(second, nextOwner, 'changed.txt', 'different');
    assert.equal(
      inspect(second, nextOwner, ticketFor(second, nextOwner, input(changed, 'lost'))).status,
      'conflict',
    );
    const asset = reopened.prepare('SELECT id FROM project_assets').get();
    reopened.prepare("UPDATE project_assets SET display_name='new.txt' WHERE id=?").run(asset.id);
    const committed = [
      {
        ticket: original,
        outcome: { status: 'committed', items: [{ kind: 'asset', id: asset.id, name: 'new.txt' }] },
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
      await reads('not-found');
    } finally {
      reopened.exec('ROLLBACK');
    }
    assert.deepEqual(await reconcile(second), committed);
    await b.evaluate((t) => window.client.acknowledgeImportOutcome(t), original);
    assert.deepEqual(await reconcile(second), []);
    assert.equal(writes, 1);
    assert.equal(reopened.prepare('SELECT count(*) n FROM project_assets').get().n, 1);
    assert.deepEqual(await readNext(), after);
    assert.equal(
      reopened.prepare('SELECT used_high FROM naming_prefixes WHERE prefix=?').get('sample')
        .used_high,
      39,
    );
    session.closeDesktopSession(second);
    console.log(
      'WINDOW production dispatcher: Electron owners',
      owner,
      nextOwner,
      'writes',
      writes,
      'copy rejected, same intent stable, changed bytes rejected, renamed/sensitive/deleted/missing/ack OK',
    );
  } finally {
    session?.resetDesktopSessions();
    if (app) await app.close();
    await vite.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
