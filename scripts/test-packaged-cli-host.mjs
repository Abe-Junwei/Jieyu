// Packaged GUI regression: preload and utilityProcess must survive the entry split and fuse change.
import { _electron } from '@playwright/test';
import { mkdtempSync, realpathSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const home = realpathSync(mkdtempSync(join(tmpdir(), 'cli-home-')));
const profile = join(home, 'profile');
const parent = join(home, 'projects');
mkdirSync(parent);
const mac = process.platform === 'darwin';
const app = await _electron.launch({
  executablePath: resolve(process.argv[2]),
  args: [],
  env: {
    ...process.env,
    ...(mac ? { HOME: home, CFFIXED_USER_HOME: home } : {}),
    JIEYU_DESKTOP_USER_DATA: profile,
    JIEYU_DESKTOP_HIDE_WINDOW: '1',
  },
  timeout: 45000,
});
try {
  const page = await app.firstWindow({ timeout: 30000 });
  await page.getByRole('main').waitFor({ timeout: 30000 });
  assert.equal(await page.evaluate(() => window.jieyuDesktop.projectReadEnabled), true);
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
  }, parent);
  const creation = await page.evaluate(async () => {
    const host = window.jieyuDesktop;
    const grant = await host.chooseProjectCreationParent(null);
    const fields = {
      title: { und: 'CLI fixture' },
      objectLanguages: [{ languageId: 'karang', orthographyId: null }],
      workingLanguages: [{ languageId: 'karang', orthographyId: null }],
      newLanguages: [
        { draftId: 'karang', definition: { name: { und: 'Karang' }, sourceType: 'user-custom' } },
      ],
      fieldValues: {},
    };
    return host.createConfiguredProject(grant.grantId, fields);
  });
  assert.equal(creation.state, 'committed', JSON.stringify(creation));
  console.log('Packaged GUI created a project.');
  if (mac) {
    assert.equal(realpathSync(await app.evaluate(({ app }) => app.getPath('home'))), home);
    const cmd = join(home, '.local/bin/jieyu');
    for (const installed of [true, false]) {
      const result = await app.evaluate(({ Menu, dialog }) => {
        const item = Menu.getApplicationMenu().getMenuItemById('jieyu-cli');
        let msg;
        dialog.showMessageBox = async (o) => {
          msg = o.message;
          return { response: 0 };
        };
        const label = item.label;
        item.click();
        return { label, next: item.label, msg };
      });
      console.log(result);
      assert.notEqual(result.label, result.next);
      assert.equal(existsSync(cmd), installed);
      if (installed) {
        const output = execFileSync(basename(cmd), ['inspect', join(parent, 'CLI fixture'), '--json'], {
          encoding: 'utf8',
          env: {
            ...process.env,
            HOME: home,
            CFFIXED_USER_HOME: home,
            PATH: join(home, '.local/bin') + ':/usr/bin:/bin',
            JIEYU_DESKTOP_USER_DATA: profile,
          },
          timeout: 15000,
        });
        assert.equal(JSON.parse(output).manuscripts, 0);
      }
    }
  }
} finally {
  await app.close();
  rmSync(home, { recursive: true, force: true });
}
