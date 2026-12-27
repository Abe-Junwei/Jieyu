import { checkControlEdges } from './control-edges';
import { test, expect, type Locator } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { desktopCall, launch, stubFolderDialog } from './project-flow.fixtures';

for (const palette of ['qing', 'ink'])
  test('text scale routes retain editing, selection and mixed scripts ' + palette, async () => {
    test.setTimeout(90000);
    const root = mkdtempSync(join(tmpdir(), 'text-scale-'));
    const folder = join(root, 'fixture');
    cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { force: true, recursive: true });
    const app = await launch('text-scale', join(root, 'profile'), undefined, undefined, 'en-US');
    try {
      const page = await app.firstWindow();
      const win = await app.browserWindow(page);
      await page.evaluate((value) => {
        localStorage.setItem('jieyu-desktop-appearance-v1', value);
        window.dispatchEvent(new CustomEvent('jieyu-preferences-restored'));
      }, palette);
      await expect(page.locator('html[data-appearance="qing"]')).toHaveCount(
        palette === 'qing' ? 1 : 0,
      );
      const panel = page.locator('.desktop-project-read');
      const text = 'العربية ɲ̊ãː t͡ʃ 中文 ' + 'ɬ'.repeat(112);
      const scale = async (n: number) =>
        page.evaluate(async (value) => {
          localStorage.setItem(
            'jieyu:ui-font-scale',
            JSON.stringify({ mode: 'manual', manualScale: value }),
          );
          window.dispatchEvent(
            new CustomEvent('jieyu:ui-font-scale-changed', {
              detail: { mode: 'manual', manualScale: value },
            }),
          );
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          return getComputedStyle(document.documentElement).getPropertyValue('--ui-font-scale');
        }, n);
      async function mixed(field: Locator) {
        await field.focus();
        const input = await page.context().newCDPSession(page);
        try {
          await input.send('Input.imeSetComposition', {
            text: '中文',
            selectionStart: 2,
            selectionEnd: 2,
          });
          await expect(field).toHaveValue('中文');
          expect(await scale(0.85)).toBe('0.85');
          await expect(field).toBeFocused();
          expect(await scale(1.4)).toBe('1.4');
          await expect(field).toHaveValue('中文');
          await input.send('Input.insertText', { text });
        } finally {
          await input.detach();
        }
        await expect(field).toHaveValue(text);
        await expect(field).toBeFocused();
      }
      async function capture(name: string) {
        await expect(panel.locator('[role=alert]')).toHaveCount(0);
        expect
          .soft(await panel.evaluate((e) => e.scrollWidth - e.clientWidth), name)
          .toBeLessThanOrEqual(1);
        await page.screenshot({ path: test.info().outputPath(name + '.png') });
      }
      await stubFolderDialog(app, folder);
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open folder|Open project…)$/ })
        .click();
      await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      // Enter before loading other routes that also import the shared reading styles.
      for (const path of ['/assets/orthographies', '/assets/orthography-bridges']) {
        await page.evaluate((route) => {
          history.pushState({}, '', route);
          window.dispatchEvent(new PopStateEvent('popstate'));
        }, path);
        const title = page.locator('[data-testid="desktop-catalog-page"] .qing-empty-title');
        await expect(title).toBeInViewport();
        await expect.poll(() => title.evaluate((el) => el.clientWidth)).toBeGreaterThan(100);
      }
      const session = await page.evaluate(
        async () =>
          (
            await (
              window as unknown as {
                jieyuDesktop: { restoreStartupProject(): Promise<{ sessionId: string }> };
              }
            ).jieyuDesktop.restoreStartupProject()
          ).sessionId,
      );
      const manuscripts = await desktopCall<{ id: string; title: { und: string } }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find((row) => row.title.und === 'Clip')!.id;
      for (const layer of await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId,
      })) {
        const units = await desktopCall<{ id: string; text: string }[]>(
          page,
          session,
          'units.list',
          {
            layerId: layer.id,
          },
        );
        const first = units.find((row) => row.text === 'one');
        if (first) await desktopCall(page, session, 'analysis.segmentWords', { unitId: first.id });
      }
      for (let i = 0; i < 60; i++)
        await desktopCall(page, session, 'lexicon.saveEntry', {
          entry: {
            headword: 'anchor' + String(i).padStart(2, '0'),
            senses: [{ headwordTranslations: [{ text: 'translation' }] }],
          },
        });
      for (const route of ['annotation', 'analysis', 'lexicon', 'corpus']) {
        await win.evaluate((w) => w.setContentSize(1440, 900));
        await page.locator('.app-left-rail-primary a[href*="' + route + '"]').click();
        if (route === 'corpus')
          await expect(panel.locator('.desktop-project-read-query')).toBeVisible();
        else
          await expect(panel.getByRole('heading', { name: new RegExp(route, 'i') })).toBeVisible();
        await win.evaluate((w) => w.setContentSize(800, 600));
        expect(await scale(1.4)).toBe('1.4');
        if (route === 'annotation' || route === 'analysis') {
          await panel
            .locator('.desktop-project-read-manuscripts button')
            .filter({ hasText: 'Clip' })
            .first()
            .press('Enter');
          const unit = panel
            .locator('.desktop-project-read-units button')
            .filter({ hasText: 'one' })
            .first();
          await checkControlEdges(unit);
          await unit.press('Enter');
          await expect(unit).toHaveAttribute('aria-pressed', 'true');
          const details = panel.locator('.desktop-project-read-details');
          await expect(details).toBeVisible();
          if (route === 'annotation') {
            const field = details.locator('textarea').last();
            await mixed(field);
            await details.locator('button[type=submit]').press('Enter');
            await expect(field).toHaveValue('');
            await expect(details).toContainText(text);
          } else {
            const note = details.locator('.desktop-node-note').first();
            await mixed(note.locator('input'));
            await note.locator('button').press('Enter');
            await expect(note).toContainText(text);
          }
          await capture(route);
        } else if (route === 'lexicon') {
          const anchor = panel.getByRole('button', { name: 'anchor36', exact: true });
          expect(await scale(0.85)).toBe('0.85');
          await anchor.focus();
          await anchor.evaluate((e) => e.scrollIntoView({ block: 'center' }));
          const before = (await anchor.boundingBox())!.y;
          expect(await scale(1.4)).toBe('1.4');
          expect(Math.abs((await anchor.boundingBox())!.y - before)).toBeLessThanOrEqual(1);
          await expect(anchor).toBeFocused();
          await expect.soft(anchor).toBeInViewport({ timeout: 1000 });
          await panel.getByRole('button', { name: 'New lexeme', exact: true }).press('Enter');
          const head = panel.getByRole('textbox', { name: 'Headword', exact: true });
          await mixed(head);
          await panel.getByRole('textbox', { name: 'Sense translation', exact: true }).fill('معنى');
          await panel.getByRole('button', { name: 'Create lexeme', exact: true }).press('Enter');
          const item = panel
            .locator('.desktop-project-read-entries button')
            .filter({ hasText: text });
          await expect(item).toBeVisible();
          await checkControlEdges(item);
          await item.press('Enter');
          await expect(head).toHaveValue(text);
          await capture(route);
        } else {
          const query = panel.locator('.desktop-project-read-query');
          const input = query.locator('input').first();
          await mixed(input);
          await input.fill('one');
          await query.locator(':scope > button').first().press('Enter');
          const result = query.locator('.desktop-project-read-units button').first();
          await checkControlEdges(result);
          await result.focus();
          await result.scrollIntoViewIfNeeded();
          await capture(route);
          await result.press('Enter');
          await expect(page).toHaveURL(/transcription/);
        }
      }
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
