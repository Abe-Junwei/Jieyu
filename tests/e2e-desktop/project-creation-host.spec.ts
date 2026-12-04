import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { launch, stubFolderDialog, desktopCall } from './project-flow.fixtures';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { ProjectCreationFields } from '../../src/desktop/projectCreationTypes';
import { buildCreationTestApp } from './creation-test-app';

type HostWindow = Window & { jieyuDesktop: Required<DesktopReadHost> };
const baseFields: ProjectCreationFields = {
  title: { und: 'Fieldwork' },
  objectLanguages: [{ languageId: 'karang', orthographyId: null }],
  workingLanguages: [{ languageId: 'karang', orthographyId: null }],
  newLanguages: [
    { draftId: 'karang', definition: { name: { und: 'Karang' }, sourceType: 'user-custom' } },
  ],
  fieldValues: {},
};
for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1d-1 native creation host grants, creates and reopens ${locale}`, async () => {
    const fields = { ...baseFields, title: { und: locale === 'zh-CN' ? '田野记录' : 'Fieldwork' } };
    test.setTimeout(150_000);
    const root = fs.realpathSync.native(fs.mkdtempSync(path.join(tmpdir(), 'jieyu-native-grant-')));
    const parent = path.join(root, 'projects');
    fs.mkdirSync(parent);
    const validationProfile = path.join(root, 'validationProfile');
    const output = path.resolve('tmp', `creation-host-${randomUUID()}`);
    let app = await launch('creation-host-validation', validationProfile, undefined, undefined, locale);
    try {
      let page = await app.firstWindow();
      await page.waitForLoadState('load');
      await stubFolderDialog(app, parent);
      const selected = await page.evaluate(() =>
        (window as unknown as HostWindow).jieyuDesktop.chooseProjectCreationParent(null),
      );
      expect(selected.status).toBe('granted');
      if (selected.status !== 'granted') throw new Error('missing grant');
      expect(selected.parentPath).toBe(parent);
      expect(
        await page.evaluate(
          ({ id, fields }) =>
            (window as unknown as HostWindow).jieyuDesktop.createConfiguredProject(id, fields),
          { id: selected.grantId, fields: { ...fields, objectLanguages: [] } },
        ),
      ).toEqual({ state: 'rejected', code: 'invalid-request' });
      expect(fs.readdirSync(parent)).toEqual([]);
      expect(fs.existsSync(path.join(validationProfile, 'preferences', 'project-creations'))).toBe(false);
      await app.evaluate((main) => {
        const host = main as unknown as {
          dialog: { showOpenDialog: () => Promise<{ canceled: boolean; filePaths: string[] }> };
        };
        host.dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
      });
      expect(
        await page.evaluate(() =>
          (window as unknown as HostWindow).jieyuDesktop.chooseProjectCreationParent(null),
        ),
      ).toEqual({ status: 'cancelled' });
      const refusal = await app.evaluate(async (main) => {
        const host = main as unknown as {
          ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> };
          BrowserWindow: { getAllWindows: () => { webContents: unknown }[] };
        };
        try {
          await host.ipcMain._invokeHandlers.get('desktop:choose-creation-parent')!(
            { sender: host.BrowserWindow.getAllWindows()[0]!.webContents, senderFrame: null },
            null,
          );
        } catch (error) {
          return error instanceof Error ? error.message : '';
        }
        return 'unexpectedly accepted';
      });
      expect(refusal).toBe('creation sender refused');
      await page.reload();
      await page.waitForLoadState('load');
      expect(
        await page.evaluate(
          ({ id, fields }) =>
            (window as unknown as HostWindow).jieyuDesktop.createConfiguredProject(id, fields),
          { id: selected.grantId, fields },
        ),
      ).toEqual({ state: 'rejected', code: 'invalid-request' });
      await app.close();
      await buildCreationTestApp(output);
      const profile37 = path.join(root, 'profile37');
      const entry = path.join(output, 'main.js');
      app = await launch('creation-host-37', profile37, undefined, undefined, locale, entry);
      page = await app.firstWindow();
      await page.waitForLoadState('load');
      await stubFolderDialog(app, parent);
      const grant = await page.evaluate(() =>
        (window as unknown as HostWindow).jieyuDesktop.chooseProjectCreationParent(null),
      );
      if (grant.status !== 'granted') throw new Error('creation grant missing');
      expect(
        await page.evaluate(
          ({ id, fields }) =>
            (window as unknown as HostWindow).jieyuDesktop.createConfiguredProject(id, fields),
          { id: grant.grantId, fields },
        ),
      ).toMatchObject({ state: 'committed', needsCleanup: false });
      await app.evaluate((main) => {
        const host = main as unknown as {
          dialog: { showOpenDialog: () => Promise<{ canceled: boolean; filePaths: string[] }> };
        };
        host.dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
      });
      // This existing entry refuses a non-null live session before showing the picker.
      expect(
        await page.evaluate(() =>
          (window as unknown as HostWindow).jieyuDesktop.chooseExistingProject(null),
        ),
      ).toEqual({ cancelled: true });
      const opened = await page.evaluate(
        (id) => (window as unknown as HostWindow).jieyuDesktop.openCreatedProject(id),
        grant.grantId,
      );
      if (opened.status !== 'opened') throw new Error('creation open failed');
      expect(await desktopCall(page, opened.sessionId, 'project.get', {})).toMatchObject({
        title: fields.title,
      });
      const firstFile = path.join(parent, fields.title.und, 'project.sqlite');
      const before = fs.readFileSync(firstFile);
      const secondParent = path.join(root, 'second');
      fs.mkdirSync(secondParent);
      await stubFolderDialog(app, secondParent);
      const second = await page.evaluate(
        (session) =>
          (window as unknown as HostWindow).jieyuDesktop.chooseProjectCreationParent(session),
        opened.sessionId,
      );
      if (second.status !== 'granted') throw new Error('second grant missing');
      expect(
        await page.evaluate(
          ({ id, fields }) =>
            (window as unknown as HostWindow).jieyuDesktop.createConfiguredProject(id, fields),
          { id: second.grantId, fields },
        ),
      ).toMatchObject({ state: 'committed' });
      expect(await desktopCall(page, opened.sessionId, 'project.get', {})).toMatchObject({
        title: fields.title,
      });
      const folder = path.join(secondParent, fields.title.und);
      const lock = path.join(folder, '.jieyu.lock');
      fs.mkdirSync(lock);
      fs.writeFileSync(path.join(lock, 'owner'), randomUUID());
      expect(
        await page.evaluate(
          (id) => (window as unknown as HostWindow).jieyuDesktop.openCreatedProject(id),
          second.grantId,
        ),
      ).toEqual({ status: 'unavailable' });
      expect(await desktopCall(page, opened.sessionId, 'project.get', {})).toMatchObject({
        title: fields.title,
      });
      fs.unlinkSync(path.join(lock, 'owner'));
      fs.rmdirSync(lock);
      const next = await page.evaluate(
        (id) => (window as unknown as HostWindow).jieyuDesktop.openCreatedProject(id),
        second.grantId,
      );
      expect(next.status).toBe('opened');
      const recent = await page.evaluate(() =>
        (window as unknown as HostWindow).jieyuDesktop.listRecentProjects(),
      );
      expect(recent).toMatchObject({
        status: 'ok',
        entries: expect.arrayContaining([
          expect.objectContaining({ absolutePath: path.join(parent, fields.title.und) }),
          expect.objectContaining({ absolutePath: folder }),
        ]),
      });
      expect(fs.readFileSync(firstFile)).toEqual(before);
      await app.close();
      app = await launch('creation-host-reopen', profile37, undefined, undefined, locale, entry);
      page = await app.firstWindow();
      await page.waitForLoadState('load');
      await stubFolderDialog(app, folder);
      const reloaded = await page.evaluate(() =>
        (window as unknown as HostWindow).jieyuDesktop.chooseExistingProject(null),
      );
      if ('cancelled' in reloaded) throw new Error('reopen cancelled');
      expect(await desktopCall(page, reloaded.sessionId, 'project.get', {})).toMatchObject({
        title: fields.title,
      });
      expect(await desktopCall(page, reloaded.sessionId, 'catalog.listLanguages', {})).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: 'karang', iso6393: null })]),
      );
    } finally {
      await app.close();
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(output, { recursive: true, force: true });
    }
  });
}
