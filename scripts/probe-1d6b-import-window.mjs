// Run from the repository root with Node's SQLite binding. Synthetic files and an isolated profile only.
import electron from 'electron';
import { tmpdir } from 'node:os';
import { createServer } from 'vite';
import { _electron } from 'playwright';
import { rolldown } from 'rolldown';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
const root = fs.mkdtempSync(join(tmpdir(), 'jieyu-import-window-')),
  folder = join(root, 'archive');
const html = join(root, 'app.html');
fs.writeFileSync(html, '<!doctype html><title>Import check</title>');
const main = join(root, 'main.cjs');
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
      name: 'candidate',
      enforce: 'pre',
      transform(s, id) {
        if (id.endsWith('/db/desktop/schema.ts'))
          return (
            s.replace('export const DESKTOP_PROJECT_SCHEMA_SQL', 'const base') +
            "\nimport {identifierSchema} from '../../test/identifierSchema';export const DESKTOP_PROJECT_SCHEMA_SQL=identifierSchema(base);"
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
    { callDesktopSession } = await load('desktopCall'),
    { prepareAssetCandidate } = await load('projectAssetCandidates');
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
    shortCode: 'Fn',
    objectLanguages: [{ languageId: 'a' }],
    workingLanguages: [{ languageId: 'b' }],
    newLanguages: ['a', 'b'].map((draftId) => ({
      draftId,
      definition: { name: { und: draftId }, sourceType: 'user-custom' },
    })),
  });
  project.close();
  const start = () => session.openDesktopSession(folder, [folder]).sessionId;
  const first = start();
  app = await _electron.launch({ args: [main], executablePath: electron, timeout: 15000 });
  const a = await app.firstWindow();
  const owner = await app.evaluate(
    ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.id,
  );
  const source = join(root, 'sample.txt');
  fs.writeFileSync(source, 'synthetic');
  const candidateId = await prepareAssetCandidate(
    { sessionId: first, ownerId: owner, epoch: session.desktopSessionEpoch(), folder },
    source,
    () => true,
    async () => ({ status: 'unavailable' }),
  );
  let writes = 0;
  async function attach(page, id) {
    await page.waitForLoadState();
    await page.exposeFunction('bridgeCall', async (s, m, args) => {
      const result = callDesktopSession(s, m, args, undefined, id);
      if (m === 'assets.import') {
        writes++;
        await page.close();
        return;
      }
      return result;
    });
    await page.addScriptTag({
      content: js + '\nwindow.client=api.createDesktopClient({desktopCall:window.bridgeCall});',
    });
  }
  await attach(a, owner);
  const changed = await a.evaluate(
    (s) =>
      client.updateProjectShortCode(
        s,
        { projectId: 'p', expectedMetadataRevision: 0, shortCode: 'Tx7' },
        'code',
      ),
    first,
  );
  assert.equal(changed.shortCode, 'Tx7');
  await a
    .evaluate(
      ([s, candidateId]) =>
        client.importProjectAsset(
          s,
          {
            candidateId,
            choice: {
              kind: 'new',
              information: {
                displayName: 'sample.txt',
                description: null,
                licenseText: null,
                sourceText: null,
                accessText: null,
              },
            },
            association: null,
          },
          'lost',
        ),
      [first, candidateId],
    )
    .catch((e) => {
      if (!a.isClosed()) throw e;
    });
  assert.equal(writes, 1);
  session.closeDesktopSession(first);
  const second = start();
  const waiting = app.waitForEvent('window', { timeout: 10000 });
  const nextOwner = await app.evaluate(() => global.create());
  const b = await waiting;
  await attach(b, nextOwner);
  assert.notEqual(owner, nextOwner);
  const answers = await b.evaluate((s) => client.reconcilePendingImports(s), second);
  assert.deepEqual(
    answers.map((x) => x.outcome),
    [{ status: 'committed', numbers: ['Tx7_res_0001'] }],
  );
  const state = callDesktopSession(
    second,
    'project.metadata.get',
    { id: 'p' },
    undefined,
    nextOwner,
  ).numberState;
  assert.deepEqual(state, { shortCode: 'Tx7', locked: true });
  assert.equal(writes, 1);
  console.log('PASS', owner, nextOwner, writes, answers[0].outcome, state);
  session.closeDesktopSession(second);
} finally {
  session?.resetDesktopSessions();
  if (app) await app.close();
  await vite.close();
  fs.rmSync(root, { recursive: true, force: true });
}
