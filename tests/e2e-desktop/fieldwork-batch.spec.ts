import { expectFormType } from './form-typography';
import { interruptSave } from './fieldwork-interrupt';
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BatchRead, BatchKind } from '../../src/db/desktop/fieldworkBatchTypes';
import type { historyState } from '../../src/db/desktop/sessionHistory';
import { capturePanelThemes } from './panel-theme-capture';
import { setFontScale } from './participant-layout';
import { dashboardEnabled } from './desktop-flags';
import {
  chosenSessionId,
  desktopCall,
  launch,
  rememberChosenSession,
  restoreStartupSession,
  stubFolderDialog,
} from './project-flow.fixtures';

if (dashboardEnabled)
  for (const locale of ['zh-CN', 'en-US'] as const) {
    test('fieldwork batch selection, conflict, replay and reopen ' + locale, async () => {
      const root = mkdtempSync(join(tmpdir(), 'jieyu-batch-'));
      const folder = join(root, 'project'),
        profile = join(root, 'profile');
      cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
      rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
      let app = await launch('batch', profile, undefined, undefined, locale);
      try {
        let page = await app.firstWindow();
        await stubFolderDialog(app, folder);
        await rememberChosenSession(app);
        await page
          .locator('main')
          .getByRole('button', { name: /^(Open project…|打开项目…)$/ })
          .click();
        let session = await chosenSessionId(app);
        const call = <T>(method: string, args: unknown = {}) =>
          desktopCall<T>(page, session, method, args);
        const projectId = (await call<{ id: string }>('project.get')).id;
        const ids = async (method: string) =>
          (await call<{ id: string }[]>(method)).map((r) => r.id);
        const languageId = (
          await call<{ objectLanguages: { languageId: string }[] }>('project.metadata.get', {
            id: projectId,
          })
        ).objectLanguages[0]!.languageId;
        const selections = {
          manuscript: await ids('manuscripts.list'),
          asset: await ids('assets.list'),
        };
        const read = async (kind: BatchKind) =>
          (await call<BatchRead>('fieldwork.read', { projectId, kind, ids: selections[kind] }))
            .targets;
        const scopeId = 'project/' + projectId;
        const state = (scopeId: string) =>
          call<ReturnType<typeof historyState>>('history.state', { scopeId });
        async function replay(direction: 'undo' | 'redo') {
          const frame = (await state(scopeId))[direction].at(-1)!;
          expect(frame.kind).toBe('fieldworkBatch');
          const revisions: Record<string, number> = {};
          for (const scope of frame.scopeIds) {
            const current = await state(scope);
            expect(current[direction].at(-1)?.frameId).toBe(frame.frameId);
            revisions[scope] = current.revision;
          }
          await call('history.' + direction, {
            frameId: frame.frameId,
            revisions,
            scopeId,
            operationId: randomUUID(),
          });
        }
        const checks = page.locator('input[data-dashboard-batch-check]');
        const open = page.locator('button[data-dashboard-batch-open]');
        const dialog = page.getByRole('dialog');
        const save = dialog.getByRole('button', { name: /^(保存|Save)$/ });
        async function selectBoth() {
          await expect(checks).toHaveCount(2);
          await expect(open).toHaveCount(0);
          await checks.first().press('Space');
          await expect(checks.first()).toBeChecked();
          await expect(open).toContainText('1');
          await checks.first().press('Space');
          await expect(open).toHaveCount(0);
          await checks.first().check();
          await checks.last().check();
          await expect(open).toContainText('2');
          const dashboard = page.locator('.desktop-dashboard');
          if (
            (await page.locator('#dashboard-assets-tab').getAttribute('aria-selected')) === 'true'
          )
            await capturePanelThemes(dashboard, 'batch-selection-assets');
          else await capturePanelThemes(dashboard, 'batch-selection-manuscripts');
          await open.click();
          await expect(dialog).toBeVisible();
          await expect(save).toBeDisabled();
        }
        await expect(checks).toHaveCount(2);
        await page.setViewportSize({ width: 800, height: 600 });
        await setFontScale(page, 140);
        const { id: personId } = await call<{ id: string }>('speakers.create', {
          name: 'River',
          operationId: randomUUID(),
        });
        const initial = await read('manuscript');
        await selectBoth();
        await dialog.getByRole('button', { name: /^(取消|Cancel)$/ }).click();
        await expect(dialog).toBeHidden();
        await expect(open).toBeFocused();
        expect(await read('manuscript')).toEqual(initial);
        await expect(page.locator('[data-dashboard-batch-check]:checked')).toHaveCount(2);
        await open.click();
        const people = dialog.locator('select[name=people]');
        await people.selectOption('replace');
        await expect(save).toBeDisabled();
        await people.selectOption('add');
        await dialog.getByRole('checkbox').first().press('Space');
        await dialog.locator('.batch-roles input').first().press('Space');
        await expect(save).toBeEnabled();
        await capturePanelThemes(dialog, 'batch-manuscripts');
        await save.click();
        await expect(dialog).toBeHidden();
        const roster = async () =>
          (await read('manuscript')).map((t) => t.relations.people.map((p) => p.personId));
        expect(await roster()).toEqual([[personId], [personId]]);
        await replay('undo');
        expect(await roster()).toEqual([[], []]);
        await replay('redo');
        expect(await roster()).toEqual([[personId], [personId]]);
        await selectBoth();
        await people.selectOption('replace');
        await dialog.getByRole('checkbox').first().check();
        const tables = dialog.getByRole('table');
        const targets = dialog.locator('details').first();
        await expect(targets).toHaveJSProperty('open', false);
        await expect(targets.locator('summary')).toContainText('2');
        await targets.locator('summary').press('Space');
        await expect(targets).toHaveJSProperty('open', true);
        await targets.locator('summary').press('Enter');
        const impact = dialog.locator('details').last().locator('summary');
        await expect(impact).toHaveCSS('font-weight', '600');
        await expect(tables).toHaveCount(2);
        await expect(impact).toContainText(/修改后摘要|Preview after editing/);
        for (const table of await tables.all()) {
          await expect(table.getByRole('rowheader')).toHaveCount(1);
          await expect(table.getByRole('cell')).toHaveText(/River/);
          await expect(table).not.toContainText(/修改前|Before|移除|Removed/);
        }
        await impact.press('Enter');
        await expect(impact).toContainText('2');
        await expect(impact).toBeFocused();
        await expect(tables).toHaveCount(0);
        await expect(dialog.getByText(/移除角色|Remove roles/)).toHaveCount(0);
        await impact.press('Space');
        await tables.last().scrollIntoViewIfNeeded();
        await expectFormType(dialog.locator('h2.dialog-shell__title'), 'page');
        await expectFormType(dialog.locator('.batch-form summary'), 'section');
        await expectFormType(dialog.locator('.batch-line .dialog-field-label'), 'label');
        await capturePanelThemes(dialog, 'batch-replace');
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        expect(
          (await read('manuscript')).every((row) => row.relations.people[0]?.roles.length === 1),
        ).toBe(true);
        await page.locator('#dashboard-assets-tab').click();
        await page
          .locator('.desktop-dashboard')
          .getByRole('button', { name: /^(List|列表)$/ })
          .click();
        await selectBoth();
        await dialog.locator('select[name=languages]').selectOption('add');
        await expect(dialog.locator('select[name=languages] option')).toHaveCount(2);
        await dialog.getByRole('checkbox').first().check();
        await dialog.locator('select[name=startDate]').selectOption('set');
        const date = dialog.locator('input[name=startDate]');
        const warning = dialog.locator('#batch-input-error');
        await date.fill('1987-13');
        await expect(warning).toContainText(/月份应在|Month must/);
        await date.fill('2');
        await expect(save).toBeDisabled();
        await expect(dialog.getByRole('alert')).toHaveCount(0);
        await date.press('Tab');
        await expect(warning).toContainText(/四位年份|Enter a year/);
        await date.fill('2024-2-30');
        await expect(warning).toContainText(/日期不存在|does not exist/);
        await expect(save).toBeDisabled();
        await capturePanelThemes(dialog, 'batch-date-error');
        await dialog.locator('select[name=locationText]').selectOption('set');
        await dialog.locator('input[name=locationText]').fill('North');
        await expect(warning).toContainText(/日期不存在|does not exist/);
        await dialog.locator('select[name=locationText]').selectOption('keep');
        await date.fill('2024-2-29');
        await expect(date).toHaveValue('2024-2-29');
        await expect(warning).toHaveCount(0);
        await expect(save).toBeEnabled();
        await date.press('Tab');
        await dialog.locator('select[name=endDate]').selectOption('set');
        await expect(date).toHaveValue('2024-02-29');
        const end = dialog.locator('input[name=endDate]');
        await date.fill('2');
        await expect(warning).toHaveCount(0);
        await date.fill('2024-2-29');
        await end.fill('2025');
        await end.press('Alt+ArrowDown');
        const calendar = page.locator('.date-input-popup[open]');
        await calendar.getByText('2023', { exact: true }).click();
        await expect(end).toHaveAccessibleDescription(/不能早于|cannot precede/);
        await expect(save).toBeDisabled();
        await end.press('Alt+ArrowDown');
        await calendar.getByText('2025', { exact: true }).click();
        await expect(warning).toHaveCount(0);
        await expect(save).toBeEnabled();
        await end.fill('2024-2-9');
        await end.press('Tab');
        await expect(warning).toContainText(/不能早于|cannot precede/);
        await expect(save).toBeDisabled();
        await dialog.locator('select[name=endDate]').selectOption('keep');
        await expect(warning).toHaveCount(0);
        await dialog.locator('select[name=coordinates]').selectOption('set');
        await dialog.locator('input[name=latitude]').fill('0');
        await expect(save).toBeDisabled();
        const longitude = dialog.locator('input[name=longitude]');
        await longitude.focus();
        await expect(warning).toHaveCount(0);
        await longitude.press('Tab');
        await expect(warning).toContainText(/经度|longitude/);
        await date.fill('2');
        await expect(warning).toHaveCount(0);
        await date.fill('2024-2-29');
        await expect(warning).toContainText(/经度|longitude/);
        await longitude.fill('102.5');
        await expect(warning).toHaveCount(0);
        const field = dialog.locator('input[name=locationText]');
        await dialog.locator('select[name=locationText]').selectOption('set');
        await field.fill('North bank');
        const before = await read('asset');
        const stale = before[1]!;
        await call('assets.patch', {
          operationId: randomUUID(),
          assetId: stale.id,
          assetExpectedRevision: stale.expectedRevision,
          assetExpectedGeneration: stale.expectedGeneration,
          patch: { sourceText: 'Edited elsewhere' },
        });
        const newer = await read('asset');
        expect(newer[1]!.expectedRevision).toBeGreaterThan(stale.expectedRevision);
        await save.click();
        const reload = dialog.getByRole('button', { name: /重新读取|Reload/i });
        await expect(reload).toBeFocused();
        await expect(tables).toHaveCount(0);
        await expect(reload).toBeInViewport();
        await expect(dialog.getByRole('alert')).toBeInViewport();
        await expect(field).toHaveValue('North bank');
        expect(await read('asset')).toEqual(newer);
        await capturePanelThemes(dialog, 'batch-conflict');
        await reload.click();
        await expect(save).toBeEnabled();
        await expect(field).toHaveValue('North bank');
        await field.focus();
        await capturePanelThemes(dialog, 'batch-place');
        await expect(tables).toHaveCount(2);
        await expect(
          dialog.locator('details').last().locator('.form-disclosure-body > p'),
        ).toContainText(/2/);
        await expect(tables.last().getByText('North bank')).toBeVisible();
        await tables.last().scrollIntoViewIfNeeded();
        await capturePanelThemes(dialog, 'batch-assets');
        await interruptSave(app, 'after', 'fieldwork.batch');
        await save.click();
        const check = dialog.getByRole('button', { name: /查询保存结果|Check save result/ });
        await expect(check).toBeEnabled();
        await expect(field).toBeDisabled();
        await expect(dialog.getByRole('alert')).toBeInViewport();
        await check.click();
        await expect(dialog).toBeHidden();
        const locations = async () => (await read('asset')).map((t) => t.capture?.locationText);
        expect(await locations()).toEqual(['North bank', 'North bank']);
        const committed = await read('asset');
        for (const target of committed) {
          expect(target.capture).toMatchObject({
            coordinates: { latitude: 0, longitude: 102.5 },
            capturePeriod: { start: { date: { value: '2024-02-29' } } },
          });
          expect(target.languages).toContainEqual({
            languageId,
            orthographyId: null,
          });
        }
        await replay('undo');
        expect(await locations()).toEqual(before.map((t) => t.capture?.locationText));
        await replay('redo');
        expect(await locations()).toEqual(['North bank', 'North bank']);
        await app.close();
        app = await launch('batch-reopen', profile, undefined, undefined, locale);
        page = await app.firstWindow();
        await expect(page.locator('.desktop-dashboard')).toBeVisible();
        session = await restoreStartupSession(page);
        expect(await locations()).toEqual(['North bank', 'North bank']);
        expect(await roster()).toEqual([[personId], [personId]]);
        expect(
          (await read('asset')).map(({ languages, capture }) => ({ languages, capture })),
        ).toEqual(committed.map(({ languages, capture }) => ({ languages, capture })));
        expect((await state(scopeId)).undo).toHaveLength(0);
      } finally {
        for (const page of app.windows()) {
          const win = await app.browserWindow(page);
          await win.evaluate((w) => w.destroy());
        }
        await app.close();
        rmSync(root, { recursive: true, force: true });
      }
    });
  }
