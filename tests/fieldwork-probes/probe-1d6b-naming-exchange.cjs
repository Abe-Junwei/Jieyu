// D1 isolation only. Real project writers, exchange functions and installs; experimental
// naming tables via an in-memory Vite loader. Projected archives never leave the temp root.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { strFromU8, strToU8, unzipSync, zipSync } = require('fflate');
const names = ['probe_rules', 'probe_prefixes'];
const ddl = `
CREATE TABLE probe_rules(id TEXT PRIMARY KEY,label TEXT NOT NULL,prefix TEXT UNIQUE NOT NULL,
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),used INTEGER NOT NULL CHECK(used BETWEEN 0 AND 999999999),
 next INTEGER NOT NULL CHECK(next BETWEEN used+1 AND 1000000000 AND (next<=999999999 OR used=999999999)),
 owned INTEGER NOT NULL CHECK(owned>=0)) STRICT;
CREATE TABLE probe_prefixes(prefix TEXT PRIMARY KEY,rule TEXT NOT NULL REFERENCES probe_rules(id),
 high INTEGER NOT NULL CHECK(high BETWEEN 1 AND 999999999)) STRICT;
`;
const dataFile = 'data/project.json';
function tablesOf(bytes) {
  return JSON.parse(strFromU8(unzipSync(bytes)[dataFile])).tables;
}
function change(bytes, edit) {
  const files = unzipSync(bytes),
    data = JSON.parse(strFromU8(files[dataFile]));
  edit(data.tables);
  files[dataFile] = strToU8(JSON.stringify(data));
  return zipSync(files);
}
const assetKinds = new Set(['assets.import', 'assets.link', 'assets.unlink', 'assets.patch']);
// Candidate preflight on synthetic archives only. The real importer still checks
// every column, value constraint, FK and media before any files are installed.
function preflight(t, backup) {
  if (!names.every((key) => Array.isArray(t[key]))) throw Error('missing table');
  if (
    !backup &&
    (names.some((key) => t[key].length) || t.edit_receipts.some((row) => assetKinds.has(row.kind)))
  )
    throw Error('private exchange data');
  const labels = new Set();
  for (const { prefix } of [...t.probe_rules, ...t.probe_prefixes]) {
    if (typeof prefix !== 'string' || !/^[a-z0-9]{1,16}$/.test(prefix))
      throw Error('invalid prefix');
  }
  for (const r of t.probe_rules) {
    if (
      typeof r.label !== 'string' ||
      !r.label.trim() ||
      r.label.trim() !== r.label ||
      [...r.label].length > 40
    )
      throw Error('invalid label');
    const key = r.label.normalize('NFC').toLowerCase();
    if (labels.has(key)) throw Error('duplicate label');
    labels.add(key);
    const history = t.probe_prefixes.filter((p) => p.rule === r.id);
    const high = history.reduce((h, p) => Math.max(h, p.high), 0);
    if (
      history.length !== r.owned ||
      high !== r.used ||
      t.probe_prefixes.some((p) => p.prefix === r.prefix && p.rule !== r.id)
    )
      throw Error('inconsistent prefix history');
  }
  if (t.media.some((m) => m.filename !== 'media.mp4')) throw Error('nontechnical media label');
}
async function run(root, vite) {
  const load = (name) => vite.ssrLoadModule('/src/db/desktop/' + name + '.ts');
  const { openConfiguredFixture } = await vite.ssrLoadModule(
    '/src/test/desktopConfiguredFixture.ts',
  );
  const { openProject } = await load('openProject');
  const { importProjectAsset } = await load('projectAssetImport');
  const { prepareAssetCandidate, resetAssetCandidates } = await load('projectAssetCandidates');
  const { bindSessionEdit, expireSessionEdit } = await load('sessionEdit');
  const api = await load('projectExchange');
  const folder = join(root, 'source'),
    file = join(root, 'PRIVATE_NAME.mp4');
  const content = Buffer.from('Synthetic media; qualification stub only');
  fs.writeFileSync(file, content);
  const f = openConfiguredFixture(folder),
    db = f.db;
  const scope = { sessionId: 'synthetic-session', folder, ownerId: 1, epoch: 1 };
  bindSessionEdit(scope.sessionId);
  try {
    const projectId = db.prepare('select id from project').get().id;
    db.exec(`INSERT INTO probe_rules VALUES('r','PRIVATE_RULE','abc',1,80,81,2),('z','PRIVATE_STOPPED','zzz',0,999999999,1000000000,1);
 INSERT INTO probe_prefixes VALUES('old','r',39),('abc','r',80),('zzz','z',999999999)`);
    const { editNamingPreset } = await load('namingPresetEdits');
    const preset = editNamingPreset(db, scope.sessionId, {
      action: 'create',
      operationId: 'PRIVATE_CREATE',
      name: 'PRIVATE_PRODUCT_RULE',
      prefix: 'abc',
      nextNumber: 80,
    });
    const host = f.manuscripts.create({ title: { und: 'Host' } }).id;
    const candidateId = await prepareAssetCandidate(
      scope,
      file,
      () => true,
      async () => ({ status: 'ready', durationSec: 1 }),
    );
    const save = importProjectAsset(db, scope, {
      operationId: 'PRIVATE_OPERATION',
      naming: {
        presetId: preset.id,
        expectedRevision: preset.revision,
        description: 'Story',
        number: 80,
      },
      candidateId,
      association: {
        target: { kind: 'manuscript', id: host },
        information: { purposeNote: null, additionalRestriction: null },
      },
      choice: {
        kind: 'new',
        information: {
          displayName: 'abc0080_story.mp4',
          description: null,
          sourceText: null,
          licenseText: null,
          accessText: null,
          sharingAllowed: 1,
        },
      },
    });
    const id = save.asset.id;
    editNamingPreset(db, scope.sessionId, {
      action: 'disable',
      operationId: 'PRIVATE_DISABLE',
      id: preset.id,
      expectedRevision: 2,
    });
    const production = (db) =>
      ['naming_presets', 'naming_prefixes'].map((table) =>
        db.prepare('SELECT * FROM ' + table).all(),
      );
    const actual = production(db);
    assert.equal(actual[0][0].next_number, 81);
    assert.equal(actual[0][0].active, 0);
    assert.equal(actual[1][0].used_high, 80);
    const video = f.manuscripts.create({ title: { und: 'Story' }, assetId: id }).id;
    const cases = [
      ['ordinary-jym', api.exportDesktopJym(db, folder)],
      ['full-jyt', api.exportDesktopJyt(db)],
      ['single-jyt', api.exportDesktopManuscriptJyt(db, [host])],
      ['video-jyt', api.exportDesktopVideoManuscript(db, folder, video, 'annotations')],
      ['video-jym', api.exportDesktopVideoManuscript(db, folder, video, 'original')],
      ['backup-jym', api.exportDesktopJym(db, folder, 'backup')],
    ];
    const refs = names.map((name) => db.prepare('select * from ' + name + ' order by 1').all());
    function install(dir, bytes, jym, backup) {
      preflight(tablesOf(bytes), backup);
      if (jym)
        api.importDesktopJym(dir, bytes, backup ? { expectedProjectId: projectId } : undefined);
      else api.importDesktopJyt(dir, bytes);
    }
    for (const [name, bytes] of cases) {
      const backup = name === 'backup-jym',
        jym = name.endsWith('jym'),
        videoOnly = name.startsWith('video');
      const raw = tablesOf(bytes);
      assert.deepEqual([raw.naming_presets, raw.naming_prefixes], backup ? actual : [[], []]);
      assert.equal(
        raw.edit_receipts.filter((r) => r.kind === 'naming.edit').length,
        backup ? 2 : 0,
      );
      assert.equal(raw.media[0].filename, 'media.mp4');
      assert.equal(
        raw.edit_receipts.some(
          (r) => r.operation_id === 'PRIVATE_OPERATION' && r.manuscript_id === host,
        ),
        backup,
      );
      assert.equal(raw.probe_rules.length, backup ? 2 : 0);
      assert.equal(raw.probe_prefixes.length, backup ? 3 : 0);
      const candidate = bytes;
      for (const entry of Object.values(unzipSync(candidate))) {
        assert.equal(Buffer.from(entry).includes('PRIVATE_NAME'), false);
        if (!backup) assert.equal(Buffer.from(entry).includes('PRIVATE_'), false);
      }
      const dir = join(root, name);
      install(dir, candidate, jym, backup);
      const reopened = openProject(dir);
      try {
        const d = reopened.db;
        assert.deepEqual(production(d), backup ? actual : [[], []]);
        assert.equal(
          d.prepare("SELECT count(*) n FROM edit_receipts WHERE kind='naming.edit'").get().n,
          backup ? 2 : 0,
        );
        assert.deepEqual(d.pragma('foreign_key_check'), []);
        names.forEach((table, i) =>
          assert.deepEqual(
            d.prepare('select * from ' + table + ' order by 1').all(),
            backup ? refs[i] : [],
          ),
        );
        assert.equal(
          d.prepare('select display_name from project_assets where id=?').get(id).display_name,
          'abc0080_story.mp4',
        );
        assert.equal(
          d
            .prepare("select count(*) n from edit_receipts where operation_id='PRIVATE_OPERATION'")
            .get().n,
          backup ? 1 : 0,
        );
        const row = d.prepare('select filename,relpath from media').get();
        assert.equal(row.filename, 'media.mp4');
        if (jym) assert.deepEqual(fs.readFileSync(join(dir, row.relpath)), content);
        if (!videoOnly)
          assert.equal(
            d.prepare('select asset_id from project_asset_links where manuscript_id=?').get(host)
              .asset_id,
            id,
          );
        if (videoOnly)
          assert.equal(
            d.prepare('select asset_id from manuscripts where id=?').get(video).asset_id,
            id,
          );
        assert.equal(
          d.prepare('select count(*) n from manuscripts').get().n,
          videoOnly || name === 'single-jyt' ? 1 : 2,
        );
        console.log(name, 'projected archive install and reopen OK');
      } finally {
        reopened.close();
      }
    }
    const backup = cases.at(-1)[1];
    function reject(name, edit, pattern, restore = true) {
      const dir = join(root, 'bad-' + name);
      assert.throws(() => install(dir, change(backup, edit), true, restore), pattern);
      assert.equal(fs.existsSync(dir), false);
      console.log(name, 'rejected before target creation');
    }
    reject(
      'false-exhaustion',
      (t) => {
        t.probe_rules.find((r) => r.id === 'r').next = 1000000000;
      },
      /CHECK constraint failed/,
    );
    const badHistory = /inconsistent prefix history/;
    const badDisclosure = /private exchange data/;
    reject(
      'low',
      (t) => {
        t.probe_rules.find((r) => r.id === 'r').next = 80;
      },
      /CHECK constraint failed/,
    );
    reject(
      'missing',
      (t) => {
        delete t.probe_prefixes;
      },
      /missing table/,
    );
    for (const prefix of ['abc', 'old']) {
      reject(
        'missing-' + prefix,
        (t) => {
          t.probe_prefixes = t.probe_prefixes.filter((p) => p.prefix !== prefix);
        },
        badHistory,
      );
    }
    reject(
      'collision',
      (t) => {
        t.probe_rules.find((r) => r.id === 'z').prefix = 'old';
      },
      badHistory,
    );
    reject(
      'prefix-case',
      (t) => {
        t.probe_rules.find((r) => r.id === 'z').prefix = 'OLD';
      },
      /invalid prefix/,
    );
    reject(
      'prefix-history',
      (t) => {
        t.probe_prefixes[0].prefix = 'a!';
      },
      /invalid prefix/,
    );
    reject(
      'prefix-long',
      (t) => {
        t.probe_rules[0].prefix = 'a'.repeat(17);
      },
      /invalid prefix/,
    );
    reject(
      'label-empty',
      (t) => {
        t.probe_rules[0].label = ' ';
      },
      /invalid label/,
    );
    reject(
      'label-duplicate',
      (t) => {
        t.probe_rules[0].label = 'É';
        t.probe_rules[1].label = 'e\u0301';
      },
      /duplicate label/,
    );
    reject(
      'orphan',
      (t) => t.probe_prefixes.push({ prefix: 'bad', rule: 'missing', high: 1 }),
      /FOREIGN KEY|references are invalid/,
    );
    reject(
      'original',
      (t) => {
        t.media[0].filename = 'PRIVATE_NAME.mp4';
      },
      /nontechnical media label/,
    );
    reject('exchange', () => {}, badDisclosure, false);
    reject(
      'receipt-only',
      (t) => {
        for (const key of names) t[key] = [];
      },
      badDisclosure,
      false,
    );
    reject(
      'preset-only',
      (t) => {
        t.edit_receipts = [];
      },
      badDisclosure,
      false,
    );
    assert.deepEqual(fs.readFileSync(file), content);
  } finally {
    resetAssetCandidates();
    expireSessionEdit();
    f.close();
  }
}
async function main() {
  const { createServer } = await import('vite');
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [
      {
        name: 'synthetic-schema',
        enforce: 'pre',
        transform(s, id) {
          if (id.endsWith('/src/db/desktop/schema.ts'))
            return (
              s.replace('export const DESKTOP_PROJECT_SCHEMA_SQL', 'const base') +
              '\nexport const DESKTOP_PROJECT_SCHEMA_SQL=base+' +
              JSON.stringify(ddl) +
              ';'
            );
        },
      },
    ],
  });
  const root = fs.mkdtempSync(join(tmpdir(), 'jieyu-1d6b-exchange-'));
  try {
    await run(root, vite);
  } finally {
    await vite.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
}
require('node:test')('probe-1d6b-naming-exchange', main);
