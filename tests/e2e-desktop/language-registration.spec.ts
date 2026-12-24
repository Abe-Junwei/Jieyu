import { capturePanelThemes } from './panel-theme-capture';
import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ProjectLanguage } from '../../src/db/desktop/catalog';
import type { MetadataSnapshot } from '../../src/db/desktop/metadataSnapshot';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  desktopCall,
} from './project-flow.fixtures';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1d-1 code-less language registration retries and reopens ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('project fixture missing');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-custom-language-'));
    const folder = join(root, 'project');
    const profile = join(root, 'profile');
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    let app = await launch(`language-${locale}`, profile, undefined, undefined, locale);
    const input = { id: 'custom-language', name: { zh: '卡朗语' }, sourceType: 'user-custom' };
    try {
      const open = async () => {
        await stubFolderDialog(app, folder);
        await rememberChosenSession(app);
        const page = await app.firstWindow();
        // desktop-selector-locale: open the same existing project through both localized native entry points.
        if (process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1') {
          const opened = await page.evaluate(async () =>
            (
              window as unknown as {
                jieyuDesktop: { restoreStartupProject(): Promise<{ sessionId?: string }> };
              }
            ).jieyuDesktop.restoreStartupProject(),
          );
          if (opened.sessionId) {
            await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
            return { page, session: opened.sessionId };
          }
        }
        await page
          .locator('main')
          .getByRole('button', {
            name:
              process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1'
                ? locale === 'en-US'
                  ? 'Open project…'
                  : '打开项目…'
                : locale === 'en-US'
                  ? 'Open folder'
                  : '打开文件夹',
            exact: true,
          })
          .click();
        await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
        return { page, session: await chosenSessionId(app) };
      };
      let { page, session } = await open();
      const before = await desktopCall<ProjectLanguage[]>(
        page,
        session,
        'catalog.listLanguages',
        {},
      );
      const created = await desktopCall<ProjectLanguage>(
        page,
        session,
        'catalog.ensureProjectDefinition',
        input,
      );
      expect(created).toMatchObject({ id: input.id, iso6393: null, glottocode: null });
      const project = await desktopCall<{ id: string }>(page, session, 'project.get', {});
      const projectMeta = await desktopCall<MetadataSnapshot>(
        page,
        session,
        'project.metadata.get',
        { id: project.id },
      );
      await desktopCall(page, session, 'project.metadata.update', {
        id: project.id,
        operationId: randomUUID(),
        expectedRevision: projectMeta.revision,
        patch: {
          objectLanguages: [
            ...projectMeta.objectLanguages,
            { languageId: input.id, orthographyId: null },
          ],
          workingLanguages: [
            ...projectMeta.workingLanguages,
            { languageId: input.id, orthographyId: null },
          ],
        },
      });
      const request = {
        operationId: randomUUID(),
        title: { und: 'Text' },
        mode: 'text',
        objectLanguages: [{ languageId: input.id }],
        workingLanguages: [{ languageId: input.id }],
      };
      const manuscript = await desktopCall<{
        manuscript: { id: string };
        objectLanguages: { languageId: string }[];
      }>(page, session, 'manuscripts.createConfigured', request);
      expect(manuscript.objectLanguages[0]?.languageId).toBe(input.id);
      expect(await desktopCall(page, session, 'manuscripts.createConfigured', request)).toEqual(
        manuscript,
      );

      expect(await desktopCall(page, session, 'catalog.ensureProjectDefinition', input)).toEqual(
        created,
      );
      await desktopCall(page, session, 'catalog.ensureProjectDefinition', {
        ...input,
        id: 'custom-language-variant',
      });
      expect(
        await desktopCall<ProjectLanguage[]>(page, session, 'catalog.listLanguages', {}),
      ).toHaveLength(before.length + 2);
      await app.close();
      app = await launch(`language-reopen-${locale}`, profile, undefined, undefined, locale);
      ({ page, session } = await open());
      expect(await desktopCall(page, session, 'catalog.getLanguage', { id: input.id })).toEqual(
        created,
      );
      expect(
        await desktopCall(page, session, 'manuscripts.metadata.get', {
          id: manuscript.manuscript.id,
        }),
      ).toMatchObject({
        objectLanguages: [{ languageId: input.id }],
        workingLanguages: [{ languageId: input.id }],
      });
      expect(
        await desktopCall<ProjectLanguage[]>(page, session, 'catalog.listLanguages', {}),
      ).toHaveLength(before.length + 2);
      await page.evaluate(() => {
        history.pushState(null, '', '/assets/language-metadata');
        dispatchEvent(new PopStateEvent('popstate'));
      });
      const catalog = page.getByTestId('desktop-catalog-page');
      const matches = catalog.getByRole('button', { name: /卡朗语 · #custom-language/ });
      await expect(matches).toHaveCount(2);
      const chosen = catalog.getByRole('button', {
        name: '卡朗语 · #custom-language-',
        exact: true,
      });
      await chosen.focus();
      await chosen.press('Enter');
      await expect(chosen).toHaveAttribute('aria-current', 'true');
      await expect(catalog.getByRole('textbox')).toHaveValue(input.name.zh);
      await capturePanelThemes(catalog, 'catalog-same-name');
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
