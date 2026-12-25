import { checkFooterDivider } from './footer-divider';
import { checkControlEdges } from './control-edges';
import { expectFormType } from './form-typography';
import { expectRecordAppendPosition } from './record-append-layout';
import { expectDisclosureMotion } from './motion-frames';
import { setFontScale } from './participant-layout';
import { participantsEnabled, projectInfoLayout } from './fieldwork-flags';
import { expectInlineChoices } from './inline-choice-layout';
import { capturePanelThemes } from './panel-theme-capture';
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  launch,
  historyUiEnabled,
  stubFolderDialog,
  restoreStartupSession,
  desktopCall,
} from './project-flow.fixtures';
import { buildCreationTestApp } from './creation-test-app';
import { dashboardEnabled } from './desktop-flags';

if (dashboardEnabled && projectInfoLayout) {
  for (const locale of ['zh-CN', 'en-US'] as const)
    test(`project information workspace ${locale}`, async ({}, testInfo) => {
      const rules = !/^(0|false)$/i.test(
        process.env.VITE_DESKTOP_ORTHOGRAPHY_RULES_ENABLED?.trim() ?? '',
      );
      const zh = locale === 'zh-CN';
      const root = fs.mkdtempSync(path.join(tmpdir(), 'jieyu-info-'));
      const output = path.resolve('tmp', 'info-' + randomUUID());
      const parent = path.join(root, 'projects');
      fs.mkdirSync(parent);
      const entry = await buildCreationTestApp(output);
      let savedPoint = '';
      let parentLanguageId = '';
      let app = await launch(
        'creation-directory',
        path.join(root, 'profile'),
        undefined,
        undefined,
        locale,
        entry,
      );
      try {
        const tiles = await app.evaluateHandle((electron) => {
          const { session } = electron as unknown as {
            session: {
              fromPartition: (name: string) => { fetch: (url: string) => Promise<Response> };
            };
          };
          const calls: string[] = [];
          for (const partition of ['persist:distribution', 'distribution-tiles'])
            session.fromPartition(partition).fetch = async (url) => {
              calls.push(String(url));
              return new Response(
                Buffer.from(
                  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
                  'base64',
                ),
                { headers: { 'content-type': 'image/png' } },
              );
            };
          session.fromPartition('distribution-search').fetch = async (raw) => {
            const url = new URL(raw);
            if (url.hostname !== 'search.example.test') throw Error('Unexpected provider');
            calls.push(url.href);
            if (url.pathname === '/reverse') {
              await new Promise((resolve) => setTimeout(resolve, 400));
              return Response.json({
                display_name: 'Picked valley',
                lat: '1',
                lon: '2',
                address: { country_code: 'cn' },
              });
            }
            return Response.json([{ display_name: 'Village lookup', lat: '30', lon: '103' }]);
          };
          return calls;
        });
        const page = await app.firstWindow();
        const win = await app.browserWindow(page);
        await win.evaluate((w) => w.setContentSize(1560, 960));
        const title = zh ? '新建项目' : 'New project';
        await page
          .locator('.desktop-recent-projects')
          .getByRole('button', { name: title, exact: true })
          .click();
        const form = page.getByRole('dialog', { name: title });
        await checkFooterDivider(form);
        await form
          .getByLabel(zh ? '项目名称（必填）' : 'Project name (required)')
          .fill('Fieldwork');
        await stubFolderDialog(app, parent);
        await form.getByRole('button', { name: zh ? '选择位置…' : 'Choose location…' }).click();
        for (const role of zh
          ? ['对象语言（至少一种）', '工作语言（至少一种）']
          : ['Object languages (at least one)', 'Working languages (at least one)']) {
          const picker = form.getByRole('combobox', { name: role, exact: true });
          const english = zh ? '英语' : 'English';
          await picker.fill(english);
          await form.getByRole('option', { name: english, exact: true }).click();
          if (role.startsWith('Object') || role.startsWith('对象')) {
            const japanese = zh ? '日语' : 'Japanese';
            await picker.fill(japanese);
            await form.getByRole('option', { name: japanese, exact: true }).click();
          }
          await form.locator('.creation-language-popover').getByRole('button').last().click();
        }
        await form
          .getByRole('button', { name: zh ? '创建项目' : 'Create project', exact: true })
          .click();
        await expect(page.getByRole('heading', { name: 'Fieldwork', exact: true })).toBeVisible();
        const sessionId = await restoreStartupSession(page);
        await desktopCall(page, sessionId, 'customFields.createDefinition', {
          targetType: 'project',
          fieldType: 'text',
          name: { und: 'Field note' },
          required: false,
        });
        const { id: languageField } = await desktopCall<{ id: string }>(
          page,
          sessionId,
          'customFields.createDefinition',
          {
            targetType: 'language',
            fieldType: 'text',
            name: { und: 'Survey label' },
            required: false,
          },
        );
        const { id: personId } = await desktopCall<{ id: string }>(
          page,
          sessionId,
          'speakers.create',
          {
            name: 'Nima',
            operationId: randomUUID(),
          },
        );
        const readOnly = !participantsEnabled;
        if (readOnly) {
          const { id: manuscriptId } = await desktopCall<{ id: string }>(
            page,
            sessionId,
            'manuscripts.createText',
            {
              title: { und: 'Field notes' },
              operationId: randomUUID(),
            },
          );
          // Seed a material role in this disposable project. No role is assigned at project level.
          const folder = path.join(
            parent,
            fs.readdirSync(parent, { withFileTypes: true }).find((entry) => entry.isDirectory())!
              .name,
          );
          const db = new DatabaseSync(path.join(folder, 'project.sqlite'));
          try {
            db.exec(`BEGIN IMMEDIATE;
              INSERT INTO participant_terms(id,kind,label,name_key,is_builtin) VALUES('translator','role','translator','TRANSLATOR',1) ON CONFLICT(id) DO NOTHING;`);
            db.prepare('INSERT INTO manuscript_people(owner_id,person_id) VALUES(?,?)').run(
              manuscriptId,
              personId,
            );
            db.prepare(
              "INSERT INTO manuscript_roles(owner_id,person_id,role) VALUES(?,?,'translator')",
            ).run(manuscriptId, personId);
            db.exec('COMMIT');
          } finally {
            db.close();
          }
        }
        // Pixel assertions below use the 100% design size, independent of display scaling.
        await page.getByRole('button', { name: /^(Settings|设置)$/ }).click();
        await page
          .locator(
            zh ? '.desktop-palette input[value="qing"]' : '.desktop-palette input[value="ink"]',
          )
          .check();
        await page.keyboard.press('Escape');
        await setFontScale(page, 100);
        await page
          .getByRole('button', {
            name: zh ? '项目信息' : 'Project details',
            exact: true,
          })
          .click();
        const workspace = page.locator('.info-workspace');
        const name = workspace.locator('#metadata-name');
        await expect(name).toHaveValue('Fieldwork');
        const onePerson = zh ? '1 人' : '1 person';
        await expect
          .soft(workspace.locator('.info-index'))
          .toContainText(onePerson, { timeout: 3000 });
        const capture = async (id: string) =>
          workspace.screenshot({ path: testInfo.outputPath(id + '.png') });
        const working = workspace.locator('.info-working');
        await expectInlineChoices(working.locator('label'), 2);
        const japaneseChoice = working.getByRole('checkbox', {
          name: zh ? '日语' : 'Japanese',
          exact: true,
        });
        await expect(japaneseChoice).not.toBeChecked();
        const option = working.getByText(zh ? '日语' : 'Japanese', { exact: true });
        const clickText = () => option.click({ position: { x: 28, y: 10 } });
        await clickText();
        await expect(japaneseChoice).toBeChecked();
        await clickText();
        await expect(japaneseChoice).not.toBeChecked();
        await name.fill('Fieldwork II');
        const bar = workspace.locator('.form-action-bar');
        await expect(bar).toBeVisible();
        const modules = workspace.locator('.info-module-list');
        const sections = modules.locator('details');
        await expect(sections).toHaveCount(6);
        expect(
          await sections.evaluateAll((nodes) =>
            nodes
              .slice(1)
              .every(
                (el, i) =>
                  Math.abs(
                    el.getBoundingClientRect().top - nodes[i]!.getBoundingClientRect().bottom,
                  ) < 1,
              ),
          ),
        ).toBe(true);
        const languages = sections.first();
        const participants = sections.nth(4);
        await languages.locator('summary').click();
        await expect(languages.locator('dd').first()).toContainText(zh ? '英语' : 'English');
        await participants.locator('summary').press('Enter');
        await expect(participants.locator('dd').first()).toHaveText(onePerson);
        await expect(languages.locator('dl')).toBeVisible();
        await expect(workspace.locator('#project-info-basic-tab')).toHaveAttribute(
          'aria-selected',
          'true',
        );
        await expect(name).toHaveValue('Fieldwork II');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await modules.screenshot({
          path: testInfo.outputPath('basic-expanded.png'),
          animations: 'disabled',
          scale: 'css',
        });
        await participants.locator('summary').press('Space');
        await expect(participants).not.toHaveAttribute('open', '');
        await expectDisclosureMotion(languages);
        const workingFold = workspace.locator(
          'details:has(> .form-disclosure-body > .info-working)',
        );
        const workingHeader = workingFold.locator('summary');
        await workingHeader.evaluate((el) => (el.style.inlineSize = '190px'));
        await expectDisclosureMotion(workingFold);
        await expect(workingHeader.locator('.form-caption')).toBeVisible();
        await expectDisclosureMotion(workingFold);
        await expect(workingHeader.locator('.form-caption')).toBeHidden();
        await workingHeader.evaluate((el) => el.style.removeProperty('inline-size'));
        await name.focus();
        await capture('basic');
        await checkControlEdges(workspace.getByRole('tab', { selected: true }).first());
        await name.focus();
        await workspace.locator('#project-info-languages-tab').click({ position: { x: 3, y: 14 } });
        await expect(page.getByRole('dialog')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(name).toBeFocused();
        await name.press('Tab');
        await expect(workspace.locator('#metadata-location')).toBeFocused();
        await name.fill('');
        await bar.locator('button').last().click();
        await expect(name).toHaveAttribute('aria-invalid', 'true');
        await name.fill('Fieldwork II');
        for (const field of ['textarea', '.project-summary']) {
          await workspace.locator('.info-detail details:has(' + field + ') > summary').click();
          await expect(workspace.locator('.info-detail ' + field)).toBeVisible();
        }
        await expect(workspace.locator('.project-summary dt')).toHaveCount(4);
        await capturePanelThemes(workspace, 'info-workspace-basic');
        expect((await bar.boundingBox())!.x).toBeGreaterThan(
          (await workspace.locator('aside').boundingBox())!.x + 200,
        );
        await bar.locator('button').last().click();
        await expect(bar).toHaveCount(0);
        let recordFont = 0;
        for (const id of ['languages', 'orthographies', 'distribution', 'usage', 'people']) {
          const tab = workspace.locator('#project-info-' + id + '-tab');
          if (id === 'distribution') expect(await tiles.jsonValue()).toHaveLength(0);
          await tab.click();
          if (id !== 'people')
            await expect(workspace.locator('aside header h2')).toHaveText(
              id === 'orthographies'
                ? zh
                  ? '语言目录'
                  : 'Language directory'
                : (await tab.innerText()).trim(),
            );
          if (id !== 'people')
            await expect(workspace.locator('.directory-choice').first()).toBeEnabled();
          else await expect(workspace.getByRole('searchbox')).toBeVisible();
          if (id === 'languages') {
            const first = workspace.locator('.directory-language-profile summary').first();
            const heading = workspace.locator('.directory-language-heading').first();
            await expect(first).toBeVisible();
            expect((await first.boundingBox())!.y).toBeGreaterThanOrEqual(
              (await heading.boundingBox())!.y + (await heading.boundingBox())!.height - 1,
            );
            const field = workspace.locator('input[name="name"]').first();
            const saved = await field.inputValue();
            const code = workspace.locator('input[name=glottocode]');
            const existing = 'test1234';
            await code.fill(existing);
            await workspace.locator('[data-form-command=submit]').click();
            await expect(workspace.locator('[data-form-command=submit]')).toBeHidden();
            await expect(code).toHaveValue(existing);
            await workspace
              .getByRole('button', { name: zh ? '新建语言' : 'New language', exact: true })
              .click();
            await code.fill(existing);
            const occupied = workspace.getByRole('status').filter({ hasText: 'Glottocode' });
            await expect(occupied).toContainText(saved);
            const submit = workspace.locator('[data-form-command=submit]');
            await expect(submit).toBeDisabled();
            await code.focus();
            await capturePanelThemes(workspace, 'info-glotto-occupied');
            const warning = await occupied.evaluate((el) => {
              const probe = document.createElement('span');
              probe.style.color = 'var(--state-warning-text)';
              el.append(probe);
              const result = getComputedStyle(probe).color;
              probe.remove();
              return result;
            });
            await expect.soft(occupied).toHaveCSS('color', warning, { timeout: 600 });
            await code.fill('');
            await expect(occupied).toHaveCount(0);
            await expect(submit).toBeEnabled();
            await workspace.locator('[data-form-command=cancel]').click();
            await expect(field).toHaveValue(saved);
            const remove = workspace.locator('[data-delete-language]');
            const popups = workspace.locator('.info-actions [aria-haspopup]');
            await expect(popups).toHaveCount(historyUiEnabled ? 1 : 0);
            if (historyUiEnabled) {
              await expect(popups).toHaveAttribute('aria-haspopup', 'dialog');
              await expect(popups).toHaveAccessibleName(/^(Operation history|操作历史)/);
            }
            await expect(remove).toHaveClass(/panel-button--danger-subtle/);
            await remove.click();
            const cancelRemoval = workspace.locator('.form-delete-actions button').first();
            if (readOnly) {
              // The seeded manuscript references this language.
              await expect(
                workspace.locator('.directory-content .dialog-field-error[role=alert]'),
              ).toBeFocused();
            } else {
              // No manuscript references it, but it is the last working language.
              await expect(workspace.locator('.directory-content [role=status]')).toHaveText(
                zh ? '未发现外部引用' : 'No external references',
              );
              await expect(
                workspace.getByText(
                  zh ? '请至少选择一种工作语言。' : 'Select at least one working language.',
                ),
              ).toBeVisible();
              await expect(cancelRemoval).toBeFocused();
            }
            await expect(
              workspace.locator('.form-delete-actions button[type=submit]'),
            ).toBeDisabled();
            await expect(cancelRemoval).toBeEnabled();
            await cancelRemoval.click();
            await expect(remove).toBeFocused();
            await capturePanelThemes(workspace, 'info-workspace-languages');
            await field.fill('Language draft');
            await workspace.locator('.directory-choice:not([aria-current=true])').first().click();
            const prompt = page.getByRole('dialog');
            await capturePanelThemes(prompt, 'info-workspace-leave');
            await prompt.getByRole('button', { name: zh ? '继续编辑' : 'Keep editing' }).click();
            await expect(field).toBeFocused();
            await expect(field).toHaveValue('Language draft');
            await workspace.locator('.form-action-bar [data-form-command=cancel]').click();
            await expect(field).toHaveValue(saved);
            const tree = workspace.locator('.variety-tree');
            const directory = workspace.locator('aside');
            const add = async (button: string, value: string) => {
              await tree.getByRole('button', { name: button, exact: true }).click();
              const input = tree.getByRole('textbox');
              await input.fill(value);
              await input.press('Enter');
              await expect(
                directory
                  .locator('.directory-node')
                  .filter({ hasText: new RegExp(`(?:^| › )${value}$`) }),
              ).toBeVisible();
            };
            await add(zh ? '添加方言' : 'Add dialect', 'South');
            await add(zh ? '为「South」添加土语' : 'Add local variety to South', 'River');
            const alias = workspace.getByRole('textbox', {
              name: zh ? '检索别名' : 'Search aliases',
            });
            await expect(alias).toHaveAttribute(
              'placeholder',
              zh ? '输入后按回车添加' : 'Type and press Enter to add',
            );
            await alias.fill('River survey');
            await alias.press('Enter');
            await expect(alias).toBeFocused();
            await alias.fill('Discard');
            await alias.press('Enter');
            await alias.press('Backspace');
            await expect(workspace.locator('.token-item[data-selected=true]')).toHaveText(
              /Discard/,
            );
            await alias.press('Backspace');
            await workspace.getByText('River survey', { exact: true }).click();
            await expect(alias).toHaveValue('River survey');
            await alias.fill('Discard');
            await alias.press('Escape');
            await expect(workspace.getByText('River survey', { exact: true })).toBeVisible();
            await field.scrollIntoViewIfNeeded();
            await capturePanelThemes(workspace, 'token-alias');
            await workspace.getByRole('textbox', { name: 'Survey label' }).fill('North bank');
            await capturePanelThemes(workspace, 'info-variety-draft');
            await bar.locator('[data-form-command=submit]').click();
            await expect(bar).toHaveCount(0);
            const river = directory.locator('.directory-choice').filter({ hasText: 'River' });
            await expect(river).toBeEnabled();
            await river.click();
            await expect(field).toHaveValue('River');
            // Adding a variety moves only the object role; the defaults check below needs both.
            const roles = workspace.locator('.language-bindings');
            if (!(await roles.locator('input[name=working]').isVisible()))
              await roles.locator('summary').first().click();
            await roles.locator('input[name=working]').check();
            await bar.locator('[data-form-command=submit]').click();
            await expect(bar).toHaveCount(0);
            await directory.locator('.directory-choice').filter({ hasText: saved }).first().click();
            await expect(field).toHaveValue(saved);
            parentLanguageId = (await directory
              .locator('.directory-choice[aria-current=true]')
              .getAttribute('data-node'))!;
            expect(parentLanguageId).toBeTruthy();
            await capturePanelThemes(workspace, 'info-variety-saved');
          }
          if (id === 'people') {
            const search = workspace.getByRole('searchbox');
            await search.fill('absent');
            await expect(workspace.locator('.info-people h2 small')).toHaveText(
              readOnly ? (zh ? '0 人' : '0 people') : '0 / ' + onePerson,
            );
            await expect(workspace.getByRole('heading', { name: 'Nima' })).toHaveCount(0);
            await search.clear();
            await expect
              .soft(workspace.locator('.info-people h2 small'))
              .toHaveText(onePerson, { timeout: 3000 });
            if (readOnly) {
              const only = zh ? '仅参与材料' : 'Materials only';
              const materials = workspace
                .locator('.info-people details')
                .filter({ has: page.locator('summary').filter({ hasText: only }) });
              await expect(materials.locator('.directory-choice')).toHaveText(['Nima']);
              await expect(
                workspace
                  .locator('.info-people summary')
                  .filter({ hasText: zh ? '未分配角色' : 'Unassigned' }),
              ).toHaveCount(0);
              await expect(workspace.locator('.info-title small')).toContainText(only);
              await expect(workspace.locator('.info-title small')).toContainText(
                zh ? '只读' : 'Read only',
              );
              await expect(workspace.locator('.info-people header button')).toHaveCount(0);
            } else {
              const create = workspace.getByRole('button', {
                name: zh ? '新建参与者' : 'New participant',
                exact: true,
              });
              await expect(create).toBeVisible();
              await expect(create).toBeEnabled();
            }
            await capturePanelThemes(workspace, 'info-workspace-people');
          }
          if (id === 'distribution' || id === 'usage') {
            const river = workspace.locator('.directory-choice').filter({ hasText: 'River' });
            await river.click();
            await expect(workspace.locator('.info-title')).toHaveCSS('border-bottom-width', '0px');
            await expect(workspace.locator('.info-title h2')).toContainText('South › River');
            await workspace
              .locator('.directory-choice')
              .filter({ hasText: zh ? '英语' : 'English' })
              .first()
              .click();
            await expect(workspace.locator('.info-title h2')).toHaveText(zh ? '英语' : 'English');
          }
          if (id === 'distribution') {
            const map = workspace.locator('.directory-canvas[data-loaded=true]');
            const switcher = workspace.getByRole('button', {
              name: zh ? '切换地图' : 'Switch map',
            });
            const online = !/^(false|0)$/.test(
              process.env.VITE_DESKTOP_DISTRIBUTION_ONLINE_ENABLED ?? '',
            );
            if (online) {
              await expect(map).toBeVisible();
              expect(
                (await tiles.jsonValue()).some((url) =>
                  url.startsWith('https://tile.openstreetmap.org/'),
                ),
              ).toBe(true);
              await switcher.click();
              const osm = page.getByRole('menuitemradio', { name: 'OpenStreetMap' });
              const xyz = page.getByRole('menuitemradio', { name: 'tiles.example.test' });
              const config = page.getByRole('menuitem', {
                name: zh ? '配置自定义 XYZ…' : 'Configure custom XYZ…',
              });
              await expect(osm).toHaveAttribute('aria-checked', 'true');
              await expect(page.getByRole('menu')).toHaveClass(/desktop-tx-context-menu/);
              await expect(osm.locator('.context-menu-item-selection-check')).toBeVisible();
              await page.keyboard.press('End');
              await expect(config).toBeFocused();
              await page.keyboard.press('Home');
              await expect(osm).toBeFocused();
              await page.keyboard.press('ArrowDown');
              await expect(config).toBeFocused();
              await page.keyboard.press('ArrowUp');
              await expect(osm).toBeFocused();
              await expect(workspace.locator('[name=template]')).toHaveCount(0);
              await page.keyboard.press('Escape');
              await expect(switcher).toBeFocused();
              await switcher.click();
              await switcher.click();
              await expect(config).toHaveCount(0);
              await switcher.click();
              await config.click();
              await expect(map).toBeVisible();
              await expect(workspace.locator('[name=template]')).toBeFocused();
              await map.evaluate((el) => el.setAttribute('data-same-map', 'yes'));
              await workspace.locator('[name=template]').fill('https://tiles.example.test/invalid');
              await workspace.locator('[name=credit]').fill('Test tiles');
              const saveBasemap = workspace.getByRole('button', {
                name: zh ? '保存底图' : 'Save basemap',
              });
              await saveBasemap.click();
              await expect(workspace.locator('.place-map-config [role=alert]')).toBeVisible();
              await expect(switcher).toHaveText('OpenStreetMap');
              await workspace
                .locator('[name=template]')
                .fill('https://tiles.example.test/{z}/{x}/{y}.png');
              await capturePanelThemes(workspace, 'info-map-settings');
              await saveBasemap.click();
              await expect(switcher).toHaveText('tiles.example.test');
              await expect
                .poll(async () =>
                  (await tiles.jsonValue()).some((url) =>
                    url.startsWith('https://tiles.example.test/'),
                  ),
                )
                .toBe(true);
              await expect(map).toBeVisible();
              await switcher.click();
              await expect(xyz).toHaveAttribute('aria-checked', 'true');
              await expect(page.getByRole('menu')).toHaveCSS('width', '264px');
              await expect(xyz.locator('.context-menu-item-selection-check')).toBeVisible();
              await capturePanelThemes(page.getByRole('menu'), 'info-basemap-menu');
              await osm.click();
              await expect(switcher).toHaveText('OpenStreetMap');
              await expect(map).toBeVisible();
              await switcher.click();
              await xyz.click();
              await expect(switcher).toHaveText('tiles.example.test');
              await expect(map).toBeVisible();
              await expect(map).toHaveAttribute('data-same-map', 'yes');
              await switcher.click();
              await osm.click();
              await expect(map).toBeVisible();
              await expect(workspace.locator('.distribution-credit a')).toBeVisible();
              const tools = workspace.locator('.place-tools');
              const query = tools.locator('[name=query]');
              const button = (name: string) => tools.getByRole('button', { name, exact: true });
              const pick = button(zh ? '地图点选' : 'Pick on map');
              const onlineSearch = button(zh ? '搜索' : 'Search');
              await expect(query).toBeVisible();
              await map.click({ position: { x: 110, y: 120 } });
              await expect(workspace.locator('.distribution-place-form')).toHaveCount(0);
              await pick.click();
              await page.keyboard.press('Escape');
              await expect(pick).toHaveAttribute('aria-pressed', 'false');
              await onlineSearch.click();
              const service = tools.locator('select');
              await expect(service).toBeFocused();
              await page.keyboard.press('Escape');
              await expect(query).toBeFocused();
              await onlineSearch.click();
              await expect(service).toBeFocused();
              await capturePanelThemes(workspace, 'info-place-provider');
              await service.selectOption('nominatim');
              await tools
                .locator('[name=providerValue]')
                .fill('https://search.example.test/search');
              await button(zh ? '保存服务' : 'Save provider').click();
              await expect(query).toBeFocused();
              await query.fill('Public village');
              expect(
                (await tiles.jsonValue()).some((url) => url.includes('search.example.test')),
              ).toBe(false);
              await onlineSearch.click();
              await expect(tools).toContainText('Village lookup');
              await capturePanelThemes(workspace, 'info-place-search');
              await button(zh ? '选用' : 'Use').click();
              const description = workspace.getByLabel(
                zh ? '地点名称或描述' : 'Place name or description',
              );
              await expect(description).toHaveValue('Village lookup');
              await bar.locator('[data-form-command=cancel]').click();
              await expect(query).toBeVisible();
              await expect(workspace.locator('.distribution-table')).toHaveCount(0);
              await map.evaluate((node) => node.setAttribute('data-stable', 'yes'));
              const before = await map.boundingBox();
              await pick.click();
              await expect(map).toHaveAttribute('data-picking', 'true');
              await capturePanelThemes(workspace, 'info-place-pick');
              await map.click({ position: { x: 155, y: 115 } });
              await expect(bar.locator('[data-form-command=submit]')).toBeDisabled();
              await expect(description).toHaveValue('Picked valley', { timeout: 5000 });
              await expect(map).toHaveAttribute('data-stable', 'yes');
              const after = await map.boundingBox();
              expect(after?.height).toBe(before?.height);
              expect(after?.width).toBe(before?.width);
              await expect(
                workspace.locator('.distribution-place-form select[name=country]'),
              ).toHaveValue('CN');
              const url = new URL(
                (await tiles.jsonValue()).find((url) => url.includes('example.test/reverse?'))!,
              );
              const coordinates = ['lat', 'lon'].map((key) => Number(url.searchParams.get(key)));
              for (const [index, v] of coordinates.entries()) {
                const ticks = Math.round(Math.abs(v) * 360000);
                const axis = workspace.locator('.place-dms').nth(index);
                await expect(axis.locator('input').first()).toHaveValue(
                  String(Math.floor(ticks / 360000)),
                );
                await expect(axis.locator('input').nth(1)).toHaveValue(
                  String(Math.floor(ticks / 6000) % 60).padStart(2, '0'),
                );
                await expect(axis.locator('input').last()).toHaveValue(
                  ((ticks % 6000) / 100).toFixed(2).padStart(5, '0'),
                );
                await expect(axis.locator('select')).toHaveValue(
                  (index ? 'EW' : 'NS')[v < 0 ? 1 : 0]!,
                );
              }
              savedPoint = coordinates.join(', ');
              await bar.locator('[data-form-command=submit]').click();
              await expect(workspace.locator('.distribution-table')).toContainText('Picked valley');
              await workspace.locator('.distribution-table tbody button').first().click();
              const submitPlace = bar.locator('[data-form-command=submit]');
              await workspace.locator('.place-dms input').nth(2).focus();
              const axes = workspace.locator('.place-dms');
              await expect(axes).toHaveCount(2);
              for (const axis of await axes.all()) {
                await expect(axis).toHaveCSS('width', '234px');
                await expect(axis).toHaveCSS('border-top-width', '0px');
                const segments = axis.locator('input, select');
                await expect(segments).toHaveCount(4);
                for (const segment of await segments.all()) {
                  await expect(segment).toHaveCSS('border-bottom-width', '1px');
                  await expect(segment).toHaveCSS('border-inline-start-width', '0px');
                }
              }
              await expect(workspace.locator('.place-pin-label')).toHaveCSS('height', '32px');
              await capturePanelThemes(workspace, 'info-place-edit');
              const deleteDraft = workspace.getByRole('button', {
                name: zh ? '删除地点' : 'Delete place',
                exact: true,
              });
              await description.fill('Unsaved name');
              await workspace
                .getByRole('button', { name: zh ? '清除坐标' : 'Clear coordinates' })
                .click();
              await expect(workspace.locator('.place-dms input').first()).toHaveValue('');
              await pick.click();
              await deleteDraft.click();
              const confirm = workspace.locator('.form-delete-confirmation');
              await expect(confirm).toContainText('Picked valley');
              await expect(confirm).toContainText('°');
              await expect(workspace.locator('.place-pin-label')).toHaveText('Picked valley');
              await expect(confirm.locator('button').first()).toBeFocused();
              await expect(map).toHaveAttribute('data-picking', 'false');
              await expect(workspace.locator('.place-records')).toHaveCSS(
                'border-top-width',
                '1px',
              );
              await capturePanelThemes(workspace, 'info-place-delete-mapped');
              await page.keyboard.press('Escape');
              await expect(deleteDraft).toBeFocused();
              await expect(map).toHaveAttribute('data-picking', 'true');
              await expect(description).toHaveValue('Unsaved name');
              await page.keyboard.press('Escape');
              await expect(pick).toHaveAttribute('aria-pressed', 'false');
              await expect(workspace.locator('.place-dms input').first()).toHaveValue('');
              await bar.locator('[data-form-command=cancel]').click();
              await workspace.locator('.distribution-table [data-edit-place]').first().click();
              await expect(submitPlace).toBeDisabled();
              const direction = workspace.locator('.place-dms select').first();
              const original = await direction.inputValue();
              await direction.selectOption(original === 'N' ? 'S' : 'N');
              await expect(submitPlace).toBeEnabled();
              await direction.selectOption(original);
              await expect(submitPlace).toBeDisabled();
              await description.fill('Picked valley renamed');
              await submitPlace.click();
              await expect(workspace.locator('.distribution-table')).toContainText(
                'Picked valley renamed',
              );
              await pick.click();
              await map.click({ position: { x: 140, y: 90 } });
              await expect(bar.locator('[data-form-command=submit]')).toBeDisabled();
              await description.fill('Manual override');
              await expect(bar.locator('[data-form-command=submit]')).toBeEnabled();
              await expect(description).toHaveValue('Manual override');
              await bar.locator('[data-form-command=cancel]').click();
              await expect(workspace.locator('.distribution-table')).not.toContainText(
                'Manual override',
              );
            } else {
              await expect(switcher).toHaveCount(0);
              expect(await tiles.jsonValue()).toHaveLength(0);
            }
            for (const station of ['Field station', 'Riverside']) {
              await workspace
                .getByRole('button', { name: zh ? '添加地点' : 'Add place', exact: true })
                .click();
              await workspace
                .getByLabel(zh ? '地点名称或描述' : 'Place name or description')
                .fill(station);
              if (station === 'Riverside') {
                await workspace
                  .locator('.distribution-place-form select[name=country]')
                  .selectOption('CN');
                const fields = workspace.locator('.place-dms input');
                await fields.first().fill('91');
                await expect(workspace.locator('.place-dms').first()).toHaveAttribute(
                  'aria-invalid',
                  'true',
                );
                await fields.first().fill('28');
                await fields.nth(1).fill('123');
                await expect(fields.nth(1)).toHaveValue('123');
                await expect(workspace.locator('.place-dms').first()).toHaveAttribute(
                  'aria-invalid',
                  'true',
                );
                await expect(bar.locator('[data-form-command=submit]')).toBeDisabled();
                for (const [index, part] of ['28', '12', '00.00', '101', '24', '00.00'].entries())
                  await fields.nth(index).fill(part);
                await expect(workspace.locator('.place-axes')).not.toContainText('WGS');
                if (online) {
                  await switcher.click();
                  await page.getByRole('menuitemradio', { name: 'tiles.example.test' }).click();
                  await expect(switcher).toHaveText('tiles.example.test');
                  await expect(fields.first()).toHaveValue('28');
                  await switcher.click();
                  await page.getByRole('menuitemradio', { name: 'OpenStreetMap' }).click();
                  await expect(map).toBeVisible();
                }
                await capturePanelThemes(workspace, 'info-place-form');
              }
              await bar.locator('[data-form-command=submit]').click();
              await expect(workspace.locator('.distribution-table')).toContainText(station);
            }
            await expect(workspace.locator('.info-summary dd').last()).toHaveText('1');
            if (online) {
              await expect(workspace.locator('.distribution-map-index')).toHaveCount(0);
              await expect(workspace.locator('.distribution-table thead')).not.toContainText(
                zh ? '操作' : 'Actions',
              );
              await expect(workspace.locator('.distribution-table')).toContainText(
                '28° 12′ 00.00″ N',
              );
              await expect(workspace.locator('.distribution-table')).toContainText(
                '101° 24′ 00.00″ E',
              );
              await expect(map).toBeVisible();
            }
            const stationRow = workspace
              .locator('.distribution-table tr')
              .filter({ hasText: 'Field station' });
            const trash = stationRow.locator('[data-delete-place]');
            await stationRow.locator('[data-edit-place]').focus();
            await page.keyboard.press('Tab');
            await expect(trash).toBeFocused();
            await capturePanelThemes(workspace, 'info-workspace-distribution');
            await trash.press('Enter');
            const deletion = workspace.locator('.form-delete-confirmation');
            await expect(deletion).toContainText('Field station');
            await expect(deletion.locator('button').first()).toBeFocused();
            await capturePanelThemes(workspace, 'info-place-delete');
            await deletion.locator('button').first().click();
            await expect(trash).toBeFocused();
            await trash.click();
            await deletion.getByRole('button', { name: zh ? '删除地点' : 'Delete place' }).click();
            await expect(stationRow).toHaveCount(0);
            await expect(workspace.locator('.info-summary dd').last()).toHaveText('0');
            await expect(
              workspace
                .locator('.distribution-table tr')
                .filter({ hasText: 'Riverside' })
                .locator('[data-edit-place]'),
            ).toBeFocused();
            if (online) {
              const tools = workspace.locator('.place-tools');
              await tools
                .getByRole('button', { name: zh ? '搜索设置' : 'Search settings' })
                .click();
              await tools
                .getByRole('button', { name: zh ? '移除服务' : 'Remove provider' })
                .click();
              await expect(tools.locator('select')).toHaveCount(0);
              await workspace
                .locator('.distribution-table tr')
                .filter({ hasText: 'Riverside' })
                .locator('[data-edit-place]')
                .click();
              await tools.getByRole('button', { name: zh ? '地图点选' : 'Pick on map' }).click();
              await map.click({ position: { x: 125, y: 95 } });
              await expect(
                workspace.locator('.distribution-place-form select[name=country]'),
              ).toHaveValue('CN');
              await bar.locator('[data-form-command=submit]').click();
              await expect(workspace.locator('.distribution-table')).toContainText('Riverside');
            }
          }
          if (id === 'usage') {
            const groups = workspace.locator('.directory-groups');
            await expect(groups.locator('details[data-compact=false]')).toHaveCount(5);
            const count = groups.locator('input[name=speaker_count_l1]');
            const add = groups.locator('#observation-population');
            await expect(count).toHaveCount(0);
            await expect(add).toHaveCSS('height', '32px');
            await expect(add).toHaveCSS('padding-right', '12px');
            await expectRecordAppendPosition(add, false);
            await capturePanelThemes(workspace, 'info-usage-empty');
            await add.press('Enter');
            await expect(groups.locator('input[type=number]').first()).toBeFocused();
            await expect(add).toBeDisabled();
            const standardHeight = await count.evaluate((el) => el.getBoundingClientRect().height);
            await count.fill('-1');
            await bar.locator('[data-form-command=submit]').click();
            await expect(count).toBeFocused();
            await count.fill('200');
            await capturePanelThemes(workspace, 'info-workspace-usage');
            await bar.locator('[data-form-command=submit]').click();
            await expect(groups.getByRole('table')).toContainText('200');
            await expect(count).toHaveCount(0);
            const usageSummary = workspace.locator('.info-summary');
            await expect(usageSummary).toContainText('200');
            const current = workspace.locator('.directory-choice[aria-current=true]');
            await expect(current).toHaveCSS('font-size', '14px');
            await expect(current.locator('.directory-node')).toHaveCSS('font-size', '16px');
            await expect(current.locator('small')).toHaveCSS('font-size', '13px');
            await expectRecordAppendPosition(add, true);
            await capturePanelThemes(workspace, 'info-usage-saved');
            const more = groups.getByRole('table').locator('button[aria-haspopup=menu]').first();
            await expect(add).toBeVisible();
            await expect(groups.getByRole('columnheader')).toHaveCount(6);
            await more.click();
            recordFont = await page
              .getByRole('menuitem')
              .first()
              .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
            await page.keyboard.press('Escape');
            await add.click();
            await expect(count).toHaveValue('');
            await bar.locator('[data-form-command=cancel]').click();
            await expect(count).toHaveCount(0);
            await expect(groups.getByRole('table')).toContainText('200');
            await expect(add).toBeFocused();
            await add.click();
            await count.fill('350');
            await groups
              .locator('input[name=source]')
              .first()
              .fill(
                'Survey two · 河谷东岸沿线村落语言使用补充走访汇总（春季） · North bank district interview records',
              );
            await bar.locator('[data-form-command=submit]').click();
            await expect(groups.getByRole('table')).toContainText('350');
            await expect(groups.getByRole('table')).toContainText('200');
            await expect(count).toHaveCount(0);
            const vitality = groups.locator('details').filter({
              has: page.locator('summary').filter({ hasText: zh ? '语言活力' : 'Vitality' }),
            });
            await vitality.locator('summary').click();
            await vitality.locator('#observation-vitality').click();
            await vitality.locator('input[type=number]').first().fill('2015');
            await vitality.locator('[name=source]').fill(zh ? '调查' : 'Survey');
            await vitality.locator('[name=endangerment_level]').selectOption('safe');
            await vitality.locator('[name=aes_status]').selectOption('threatened');
            await vitality.locator('[name=egids]').fill('6a');
            await bar.locator('[data-form-command=submit]').click();
            const table = vitality.getByRole('table');
            const headers = table.getByRole('columnheader');
            await expect(headers).toHaveCount(6);
            await expect(headers.last()).toHaveAccessibleName(zh ? '操作' : 'Actions');
            await expect(headers.last()).toHaveText('');
            const populationActions = groups.locator('table[data-kind=population] thead th').last();
            await expect(populationActions).toHaveText('');
            await expect(populationActions).toHaveAccessibleName(zh ? '操作' : 'Actions');
            await expect(headers.last()).toBeVisible();
            await expect(table.getByRole('cell').nth(1)).toHaveText(zh ? '安全' : 'Safe');
            await expect(table.getByRole('cell').nth(2)).toHaveText(zh ? '受威胁' : 'Threatened');
            await expect(table.getByRole('cell').nth(3)).toHaveText('6a');
            await expect(table.getByRole('rowheader').getByRole('button')).toHaveCount(0);
            const actions = table.getByRole('cell').last();
            const trigger = actions.locator('button[aria-haspopup=menu]');
            const prefer = page.getByRole('menuitem', {
              name: zh ? '设为当年首选' : 'Set as preferred',
            });
            await expect(actions.getByRole('button')).toHaveCount(2);
            await expect(actions).toHaveText(zh ? '编辑' : 'Edit');
            await win.evaluate((w) => w.setContentSize(1271, 850));
            await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1271);
            await expect(groups.locator('.metric-scroll').first()).toBeVisible();
            await expectFormType(workspace.locator('h1'), 'page');
            await expectFormType(
              workspace.locator('.directory-groups > details > summary'),
              'section',
            );
            await capturePanelThemes(workspace, 'info-usage-wide');
            await win.evaluate((w) => w.setContentSize(1560, 960));
            await capturePanelThemes(workspace, 'info-vitality-columns');
            await trigger.click();
            await prefer.click();
            await expect(workspace.getByRole('checkbox')).toBeChecked();
            await bar.locator('[data-form-command=cancel]').click();
            await expect(trigger).toBeFocused();
            await trigger.click();
            await prefer.click();
            await bar.locator('[data-form-command=submit]').click();
            await expect(table.locator('.observation-preferred')).toBeVisible();
            await expect(trigger).toHaveCount(0);
            const remove = actions.getByRole('button', { name: /^(移除|Remove)/ });
            await expect(actions.getByRole('button').first()).toBeFocused();
            await remove.press('Enter');
            await bar.locator('[data-form-command=cancel]').click();
            await expect(remove).toBeFocused();
            const positions = await groups
              .locator('.metric-table')
              .evaluateAll((tables) =>
                tables.map((t) =>
                  [0, 1, 5].map(
                    (i) => t.querySelectorAll('thead th')[i]!.getBoundingClientRect().left,
                  ),
                ),
              );
            expect(positions[0]).toEqual(positions[1]);
            const editRecord = actions.getByRole('button', { name: /^(编辑|Edit)/ });
            await editRecord.click();
            await expect(vitality.locator('[name=source]')).toBeVisible();
            await expect(groups.locator('.metric-table[data-kind=population]')).toBeVisible();
            await capturePanelThemes(workspace, 'info-usage-editor');
            await bar.locator('[data-form-command=cancel]').click();
            await expect(editRecord).toBeFocused();
            await groups.locator('summary').last().click();
            const note = groups.locator('[name=notes_json]');
            const research = groups.locator('details').last();
            const controls = research.locator('select,textarea[name=notes_json],.token-field');
            await expect(controls).toHaveCount(6);
            expect(
              await controls.evaluateAll((els) =>
                els.map((el) => el.getBoundingClientRect().height),
              ),
            ).toEqual(Array(6).fill(standardHeight));
            const tokens = research.locator('.token-editor');
            await tokens.first().fill('Discard');
            await tokens.first().press('Tab');
            await expect(research.getByText('Discard', { exact: true })).toBeVisible();
            await note.click();
            await note.pressSequentially('Draft');
            for (let line = 2; line <= 5; line++) {
              await note.press('Enter');
              await note.pressSequentially('Line ' + line);
            }
            const noteVisible = async () => {
              const field = (await note.boundingBox())!;
              const actions = (await bar.boundingBox())!;
              return field.y + field.height <= actions.y;
            };
            await expect.poll(noteVisible, { timeout: 2500 }).toBe(true);
            await note.press('Shift+ArrowLeft');
            for (const escape of [false, true]) {
              await workspace.locator('#project-info-languages-tab').click();
              const dialog = page.getByRole('dialog');
              await expect(dialog).toBeVisible();
              if (escape) await page.keyboard.press('Escape');
              else
                await dialog
                  .getByRole('button', { name: zh ? '继续编辑' : 'Keep editing' })
                  .click();
              await expect(note).toBeFocused({ timeout: 2500 });
              await expect(note).toHaveValue(/Line 5$/);
              expect(
                await note.evaluate((el: HTMLTextAreaElement) =>
                  el.value.slice(el.selectionStart, el.selectionEnd),
                ),
              ).toBe('5');
              await expect.poll(noteVisible, { timeout: 2500 }).toBe(true);
            }
            expect(await note.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(
              standardHeight,
            );
            expect(
              await research
                .locator('select')
                .last()
                .evaluate((el) => el.getBoundingClientRect().height),
            ).toBe(standardHeight);
            await capturePanelThemes(workspace, 'info-research-form');
            await win.evaluate((w) => w.setContentSize(800, 600));
            const scale = await page.locator('html').evaluate((el) => {
              const previous = el.style.getPropertyValue('--ui-font-scale');

              return previous;
            });
            await page
              .locator('html')
              .evaluate((el) => el.style.setProperty('--ui-font-scale', '1.4'));
            await tokens.first().fill('声调 / ŋà · North bank');
            await tokens.first().press('Enter');
            await tokens.first().fill('家庭、学校 / 南岸社区');
            await tokens.first().press('Enter');
            await tokens.first().press('ControlOrMeta+Home');
            await tokens.first().scrollIntoViewIfNeeded();
            await expect(research.locator('.token-field').first()).toBeVisible();
            expect(
              await research
                .locator('.token-field')
                .first()
                .evaluate(
                  (el) =>
                    el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().height > 52,
                ),
            ).toBe(true);
            const viewport = await page.evaluate(() => ({
              width: window.innerWidth,
              height: window.innerHeight,
              scale: getComputedStyle(document.documentElement).getPropertyValue('--ui-font-scale'),
            }));
            expect(viewport).toEqual({ width: 800, height: 600, scale: '1.4' });
            await capturePanelThemes(research, 'token-narrow');
            await note.fill((zh ? '田野调查备注' : 'Field notes').repeat(400));
            await note.press('ControlOrMeta+End');
            await note.pressSequentially(' end');
            await expect.poll(noteVisible).toBe(true);
            await expect
              .poll(() =>
                note.evaluate((el: HTMLTextAreaElement) => {
                  const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
                  return (
                    el.selectionEnd === el.value.length &&
                    remaining < parseFloat(getComputedStyle(el).lineHeight) / 2
                  );
                }),
              )
              .toBe(true);
            await capturePanelThemes(workspace, 'info-research-narrow');
            await page
              .locator('html')
              .evaluate((el, previous) => el.style.setProperty('--ui-font-scale', previous), scale);
            await win.evaluate((w) => w.setContentSize(1560, 960));
            await bar.locator('[data-form-command=cancel]').click();
            await expect(note).toHaveValue('');
            for (const select of await research.locator('select').all()) {
              await expect(
                select.evaluate((el) => getComputedStyle(el, '::picker(select)').positionTryOrder),
              ).resolves.toBe('normal');
            }
            await expect(research.locator('.token-item')).toHaveCount(0);
            await tokens.first().fill('Home、Work / ã');
            await tokens.first().press('Enter');
            await tokens.first().fill('ŋà');
            await tokens.first().press('Tab');
            await tokens.nth(1).fill('North bank');
            await tokens.nth(1).press('Enter');
            await tokens.last().fill('IPA');
            await tokens.last().press('Enter');
            await tokens.last().fill('拉丁文字');
            await tokens.last().press('Tab');
            await tokens.first().focus();
            await capturePanelThemes(research, 'token-research');
            await note.fill('Field note saved');
            await research.locator('[name=official_status]').selectOption('national');
            await research.locator('[name=documentation_level]').selectOption('marginally');
            await bar.locator('[data-form-command=submit]').click();
            await expect(note).toHaveCount(0);
            await expect(groups.getByText('Field note saved')).toBeVisible();
            await expect(research.locator('.token-item')).toHaveCount(5);
            await expect(research.locator('.token-item button')).toHaveCount(0);
            await capturePanelThemes(research, 'token-read');
            await expect(research.locator('dt')).toHaveCount(6);
            await expect(research.locator('dd')).toHaveCount(6);
            await expect(research.locator('.directory-tools')).toHaveCount(0);
            await expect(usageSummary.locator('dd')).toHaveCount(4);
            await expect(usageSummary).toContainText(zh ? '安全' : 'Safe');
            const editPositions = await groups
              .locator('table .observation-actions button:first-child,#research-edit')
              .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().right));
            expect(editPositions.length).toBeGreaterThan(1);
            expect(Math.max(...editPositions) - Math.min(...editPositions)).toBeLessThan(1);
            await capturePanelThemes(workspace, 'info-research-saved');
            await groups.locator('#research-edit').press('Enter');
            await expect(tokens.first()).toBeFocused();
            await expect(note).toHaveValue('Field note saved');
            await research.getByText('Home、Work / ã', { exact: true }).click();
            await expect(tokens.first()).toBeFocused();
            await tokens.first().fill('暂存');
            await tokens.first().press('Enter');
            await expect(tokens.first()).toBeFocused();
            // desktop-selector-data: The temporary domain entered above is identical in both locales.
            await expect(research.getByText('暂存', { exact: true })).toBeVisible();
            await bar.locator('[data-form-command=cancel]').click();
          }
          if (id === 'orthographies') {
            // Roles sit on the most specific node, so defaults are edited on the variety.
            const riverRow = workspace
              .locator('.directory-tree-row')
              .filter({ hasText: 'South › River' });
            await riverRow.locator('.directory-choice').click();
            await expect(riverRow).toHaveAttribute('data-selected', 'true');
            await expect(riverRow).toHaveCSS('background-image', 'none');
            const toggle = workspace.getByRole('switch', {
              name: zh ? '默认' : 'Default',
              exact: true,
            });
            for (const scheme of ['Latin A', 'Latin B']) {
              await workspace.locator('[data-create-scheme]').click();
              const editor = workspace.locator('.scheme-editor');
              await editor.locator('[name=name]').fill(scheme);
              await editor.locator('[name=script]').fill('Latn');
              await editor.locator('[name=characters]').fill('a b c');
              if (rules && scheme === 'Latin A')
                await editor.locator('[name=font]').fill('Jieyu Missing Fixture Font');
              await bar.locator('[data-form-command=submit]').click();
              await expect(workspace.locator('.scheme-profile')).toBeVisible();
            }
            await expect(
              workspace.locator('[data-scheme-default],[data-clear-default]'),
            ).toHaveCount(0);
            await expect(toggle).toHaveCount(0);
            const usage = workspace.locator('.scheme-profile dd').nth(1);
            const setDefault = async (role: 'object' | 'working', on: boolean) => {
              const selected = await workspace
                .locator('.directory-choice[aria-current=true]')
                .getAttribute('data-node');
              await workspace.locator('#project-info-languages-tab').click();
              const language = workspace.locator(`.directory-choice[data-node="${selected}"]`);
              if ((await language.getAttribute('aria-current')) !== 'true') await language.click();
              const group = workspace.locator('[data-language-scheme-overview]');
              const selector = group.locator(`select[name="${role}Default"]`);
              await expect(selector).toBeAttached();
              if (!(await selector.isVisible())) await group.locator('summary').click();
              await expect(group.locator('summary')).toContainText(
                zh ? '默认正字法' : 'Default orthography',
              );
              await expect(group.getByRole('list')).toHaveCount(0);
              await expect(group.getByRole('combobox')).toHaveCount(2);
              await selector.selectOption(on ? { label: 'Latin B · Latn' } : '');
              if (role === 'working') {
                await expect(page.locator('.transcription-toast')).toHaveCount(0);
                const fields = group.getByRole('combobox');
                await fields.first().focus();
                await fields.first().press('Tab');
                await expect(fields.last()).toBeFocused();
                const layout = () =>
                  group.evaluate((el) => {
                    const [object, working] = [...el.querySelectorAll('select')].map((c) =>
                      c.getBoundingClientRect(),
                    );
                    return {
                      stacked: working!.top >= object!.bottom,
                      overflow: el.scrollWidth > el.clientWidth,
                    };
                  });
                expect(await layout()).toEqual({ stacked: false, overflow: false });
                await capturePanelThemes(group, 'directory-scheme-default');
                // Constrain only the field group, just as in a narrow detail pane.
                await group.evaluate((el) => (el.style.maxWidth = '384px'));
                try {
                  expect(await layout()).toEqual({ stacked: true, overflow: false });
                  await group.evaluate((el) => el.scrollIntoView({ block: 'center' }));
                  await group.screenshot({
                    path: testInfo.outputPath('default-narrow.png'),
                    scale: 'css',
                  });
                } finally {
                  await group.evaluate((el) => el.style.removeProperty('max-width'));
                }
              }
              await bar.locator('[data-form-command=submit]').click();
              await expect(bar).toHaveCount(0);
              await tab.click();
              await expect(workspace.locator('.scheme-title select option:checked')).toContainText(
                'Latin B',
              );
              await expect(usage).toHaveText(
                on
                  ? role === 'object'
                    ? zh
                      ? '对象语言'
                      : 'Object languages'
                    : zh
                      ? '工作语言'
                      : 'Working languages'
                  : '—',
              );
            };
            await expect(workspace.locator('.scheme-preview')).toHaveText('a b c');
            await expect(workspace.locator('.scheme-editor [name=characters]')).not.toBeVisible();
            const schemeName = workspace.locator('.scheme-editor [name=name]');
            await schemeName.fill('Temporary');
            await expect(workspace.locator('.scheme-title select')).toBeDisabled();
            await schemeName.fill('Latin B');
            await expect(workspace.locator('.scheme-title select')).toBeEnabled();
            await setDefault('object', true);
            await capturePanelThemes(workspace, 'info-workspace-orthographies');
            const inUse = workspace.locator('[data-remove-scheme]');
            await inUse.click();
            if (rules)
              await page
                .getByRole('menuitem', { name: zh ? '移除正字法' : 'Remove orthography' })
                .click();
            const protection = workspace.locator('.form-delete-actions button');
            await expect(protection).toHaveCount(1);
            await expect(protection).toBeFocused();
            await protection.press('Enter');
            await expect(inUse).toBeFocused();
            await setDefault('object', false);
            await capturePanelThemes(workspace, 'info-default-off');
            await expect(bar).toHaveCount(0);
            const remove = workspace.locator('[data-remove-scheme]');
            await expect(workspace.locator('.scheme-catalog [aria-haspopup]')).toHaveCount(
              rules ? 1 : 0,
            );
            await expect(remove).toHaveClass(rules ? /panel-more/ : /panel-button--danger-subtle/);
            await remove.click();
            if (rules)
              await page
                .getByRole('menuitem', { name: zh ? '移除正字法' : 'Remove orthography' })
                .click();
            const cancelRemoval = workspace.locator('.form-delete-actions button').first();
            await expect(cancelRemoval).toBeFocused();
            await cancelRemoval.click();
            await expect(remove).toBeFocused();
            await setDefault('working', true);
            const riverChoice = workspace
              .locator('.directory-choice')
              .filter({ hasText: 'River' })
              .first();
            const japanese = workspace
              .locator('.directory-choice')
              .filter({ hasText: zh ? '日语' : 'Japanese' })
              .first();
            await japanese.click();
            await workspace.locator('[data-create-scheme]').click();
            await schemeName.fill('Latin A');
            await workspace.locator('.scheme-editor [name=script]').fill('Latn');
            await workspace.locator('.scheme-editor [name=characters]').fill('x y z');
            await bar.locator('[data-form-command=submit]').click();
            await expect(workspace.locator('.scheme-preview')).toHaveText('x y z');
            await schemeName.fill('Unsaved Japanese scheme');
            await riverChoice.click();
            await page
              .getByRole('dialog')
              .getByRole('button', { name: zh ? '继续编辑' : 'Keep editing' })
              .click();
            await expect(schemeName).toHaveValue('Unsaved Japanese scheme');
            await bar.locator('[data-form-command=cancel]').click();
            await expect(schemeName).toHaveValue('Latin A');
            await riverChoice.click();
            const picker = workspace.locator('.scheme-title select');
            await picker.selectOption({ label: 'Latin A · Latn' });
            await expect(workspace.locator('.scheme-preview')).toHaveText('a b c');
            await expect(schemeName).toHaveValue('Latin A');
            if (rules) {
              await expect(
                workspace.getByText(
                  zh
                    ? '未找到所选字体，已使用备用字体。'
                    : 'Selected font unavailable. Using a fallback.',
                ),
              ).toBeVisible();
              await expect(workspace.locator('.scheme-preview')).toHaveCSS(
                'font-family',
                /Jieyu Missing Fixture Font/,
              );
              await capturePanelThemes(workspace, 'rule-schemes');
            }
            await picker.selectOption({ label: 'Latin B · Latn' });
            await expect(schemeName).toHaveValue('Latin B');
            if (rules) {
              await remove.click();
              await page
                .getByRole('menuitem', { name: zh ? '转换规则' : 'Conversion rules' })
                .click();
              const panel = workspace.locator('.rule-panel');
              const act = (name: string) =>
                panel.getByRole('button', { name, exact: true }).click();
              await act(zh ? '新建规则' : 'New rule set');
              const fields = panel.locator('.rule-pair input');
              await fields.first().fill('sh');
              await fields.first().press('Tab');
              await expect(fields.nth(1)).toBeFocused();
              await fields.nth(1).fill('X');
              await fields.nth(1).press('Tab');
              const actions = panel.locator('.rule-pair button[aria-haspopup=menu]');
              await expect(actions).toBeFocused();
              await actions.press('Enter');
              await expect(page.getByRole('menu')).toBeVisible();
              await page.keyboard.press('Escape');
              await expect(actions).toBeFocused();
              await panel.locator('.rule-try input').first().fill('sha');
              await expect(panel.locator('.rule-try input').last()).toHaveValue('Xa');
              await expect(panel.locator('.rule-try input').last()).toHaveCSS(
                'font-family',
                /Jieyu Missing Fixture Font/,
              );
              await act(zh ? '添加样例' : 'Add sample');
              const samples = panel.locator('.rule-case input');
              await expect(panel.locator('[data-failed]')).toHaveCount(0);
              await samples.first().fill('sha');
              await samples.nth(1).fill('X');
              const activate = panel.getByRole('button', {
                name: zh ? '保存并启用' : 'Save and activate',
              });
              await expect(panel.locator('[data-failed]')).toHaveCount(0);
              await samples.nth(1).blur();
              await expect(panel.locator('[data-failed=true]')).toBeVisible();
              await expect(activate).toBeDisabled();
              await samples.nth(1).fill('Xa');
              await expect(activate).toBeEnabled();
              await expect
                .poll(() =>
                  workspace
                    .locator('.directory-content')
                    .evaluate((el) => el.scrollWidth - el.clientWidth),
                )
                .toBeLessThanOrEqual(1);
              const bounds = await panel
                .locator('.rule-pair input,.rule-case input,.rule-try input')
                .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().left));
              expect(bounds.slice(0, 2)).toEqual(bounds.slice(4, 6));
              expect(bounds[2]).toBe(bounds[6]);
              await capturePanelThemes(workspace, 'rule-editor');
              await capture('rules-editor');
              await activate.click();
              await expect(panel.locator('tbody tr')).toHaveCount(1);
              await capturePanelThemes(workspace, 'rule-list');
              await act(zh ? '编辑' : 'Edit');
              await expect(samples.last()).toHaveValue('Xa');
              await act(zh ? '取消' : 'Cancel');
              await act(zh ? '新建规则' : 'New rule set');
              const conflict = page.getByText(
                zh
                  ? '该方向已有启用的规则，请先停用原规则。'
                  : 'Another rule set is active for this direction. Deactivate it first.',
                { exact: true },
              );
              await fields.first().fill('b');
              await fields.nth(1).fill('B');
              await act(zh ? '添加样例' : 'Add sample');
              await samples.first().fill('b');
              await samples.nth(1).fill('B');
              await expect(conflict).toHaveCount(0);
              await activate.click();
              await expect(conflict).toBeVisible();
              await expect(page.getByRole('alert').filter({ has: conflict })).toBeVisible();
              await capture('rules-conflict');
              await expect(samples.first()).toHaveValue('b');
              await expect(fields.nth(1)).toHaveValue('B');
              await act(zh ? '保存草稿' : 'Save draft');
              await expect(panel.locator('tbody tr')).toHaveCount(2);
              await expect(panel.locator('tbody')).toContainText(zh ? '已启用' : 'Active');
              await expect(panel.locator('tbody')).toContainText(zh ? '草稿' : 'Draft');
              await expect(conflict).toHaveCount(0);
              await act(zh ? '返回正字法' : 'Back to orthographies');
            }
          }
          await capture(id);
        }
        await expect(workspace.getByRole('heading', { name: 'Nima' })).toBeVisible();
        await workspace.locator('#project-info-custom-tab').click();
        await expect(workspace.getByText('Field note', { exact: false }).first()).toBeVisible();
        await capture('custom');
        await capturePanelThemes(workspace, 'info-workspace-custom');
        await workspace.locator('.info-heading .icon-btn').last().click();
        await setFontScale(page, 140);
        const pane = page.locator('.app-left-rail-pane-toggle');
        if ((await pane.getAttribute('aria-expanded')) === 'false') await pane.click();
        await page
          .getByRole('button', {
            name: zh ? '项目信息' : 'Project details',
            exact: true,
          })
          .click();
        const choosePage = async (tab: 'usage' | 'basic') => {
          const compact = workspace.locator('.info-heading select');
          // The history toolbar and 140% text can switch the header to a select after mount.
          await expect(async () => {
            if (await compact.isVisible()) await compact.selectOption(tab, { timeout: 1000 });
            else await workspace.locator('#project-info-' + tab + '-tab').click({ timeout: 1000 });
            await expect(workspace.locator('#project-info-' + tab)).toBeVisible({ timeout: 1000 });
          }).toPass({ timeout: 6000 });
        };
        await choosePage('usage');
        const english = workspace
          .locator('.directory-choice')
          .filter({ hasText: zh ? '英语' : 'English' })
          .first();
        await english.click();
        const population = workspace.locator('.metric-table[data-kind=population]');
        await expect(population).toBeVisible({ timeout: 5000 });
        await capture('usage-140');
        const px = async (target: typeof english) =>
          target.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        expect.soft(await px(workspace.locator('.info-title h2'))).toBeCloseTo(22.4);
        expect.soft(await px(english)).toBeCloseTo(19.6);
        expect.soft(await px(english.locator('.directory-node'))).toBeCloseTo(22.4);
        expect.soft(await px(english.locator('small'))).toBeCloseTo(18.2);
        expect.soft(await px(population.locator('thead th').first())).toBeCloseTo(18.2);
        expect
          .soft(await px(population.locator('.observation-actions button').first()))
          .toBeCloseTo(18.2);
        await population.locator('[aria-haspopup=menu]').first().click();
        const recordAction = page.getByRole('menuitem').first();
        await expect(recordAction).toBeVisible();
        expect.soft(await px(recordAction)).toBeCloseTo(recordFont * 1.4);
        await page.keyboard.press('Escape');
        await choosePage('basic');
        await win.evaluate((w) => w.setContentSize(800, 600));
        await workspace.locator('.info-heading select').selectOption('usage');
        await workspace.locator('.directory-choice').first().click();
        await expect(workspace.locator('.directory-return')).toBeVisible();
        await capture('narrow');
        await page.locator('html').evaluate((el) => {
          el.dataset.theme = 'dark';
        });
        await capture('narrow-dark');
        expect(await workspace.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        await workspace.locator('.directory-return').click();
        await expect(workspace.locator('.directory-choice').first()).toBeFocused();
        await english.click();
        await expect(population).toBeVisible();
        const scroller = population.locator('..');
        await scroller.evaluate((el) => {
          el.scrollLeft = 0;
          el.scrollIntoView({ block: 'start' });
        });
        expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
        expect(await workspace.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        // Position the table below the compact sticky heading after the summary folds.
        // Folding can clamp scrollTop after the first placement, so reapply until the gap holds.
        await expect(workspace.locator('.directory-content')).toHaveAttribute(
          'data-scrolled',
          'true',
        );
        await expect
          .poll(() =>
            scroller.evaluate((el) => {
              const body = el.closest('.directory-content')!;
              const heading = body.querySelector('.info-title')!;
              const gap =
                el.getBoundingClientRect().top - heading.getBoundingClientRect().bottom - 12;
              if (Math.abs(gap) >= 1) body.scrollTop += gap;
              return Math.abs(
                el.getBoundingClientRect().top - heading.getBoundingClientRect().bottom - 12,
              );
            }),
          )
          .toBeLessThan(1);
        await capturePanelThemes(workspace, 'info-usage-narrow');
        const firstEdit = population.locator('.observation-actions button').first();
        await firstEdit.focus();
        await expect(firstEdit).toBeInViewport();
        const scrollPosition = () =>
          scroller.evaluate((el) => [el.closest('.directory-content')!.scrollTop, el.scrollLeft]);
        const beforeEdit = await scrollPosition();
        await firstEdit.press('Enter');
        await expect(workspace.locator('[name=speaker_count_l1]')).toBeVisible();
        const yearLabel = workspace.locator('.directory-groups form .dialog-field').first();
        await expect
          .poll(
            async () =>
              (await yearLabel.boundingBox())!.y -
              (await workspace
                .locator('.info-title')
                .evaluate((el) => el.getBoundingClientRect().bottom)),
          )
          .toBeGreaterThanOrEqual(-1);
        await capturePanelThemes(workspace, 'info-edit-narrow');
        await workspace.locator('[data-form-command=cancel]').click();
        await expect(firstEdit).toBeFocused();
        await expect(firstEdit).toBeInViewport();
        await expect.poll(scrollPosition).toEqual(beforeEdit);
        await workspace.locator('.directory-return').click();
        await workspace.locator('.info-heading select').selectOption('orthographies');
        await workspace.locator('.directory-choice').filter({ hasText: 'River' }).first().click();
        await expect(workspace.locator('.scheme-profile')).toBeVisible();
        expect(
          await workspace
            .locator('.directory-content')
            .evaluate((el) => el.scrollWidth <= el.clientWidth),
        ).toBe(true);
        await capture('scheme-narrow-dark');
        if (rules) {
          await workspace.locator('.scheme-title select').selectOption({ label: 'Latin B · Latn' });
          await workspace.locator('[data-remove-scheme]').click();
          await page.getByRole('menuitem', { name: zh ? '转换规则' : 'Conversion rules' }).click();
          const panel = workspace.locator('.rule-panel');
          await panel
            .getByRole('row')
            .filter({
              has: page.getByRole('cell', { name: zh ? '已启用' : 'Active', exact: true }),
            })
            .getByRole('button', { name: zh ? '编辑' : 'Edit', exact: true })
            .click();
          await expect(panel.locator('.rule-case input').last()).toHaveValue('Xa');
          await capture('rules-narrow-dark');
          expect(
            await workspace
              .locator('.directory-content')
              .evaluate((el) => el.scrollWidth <= el.clientWidth),
          ).toBe(true);
          await panel.getByRole('button', { name: zh ? '取消' : 'Cancel', exact: true }).click();
          await panel
            .getByRole('button', { name: zh ? '返回正字法' : 'Back to orthographies' })
            .click();
        }

        const remove = workspace.locator('[data-remove-scheme]');
        await expect(workspace.locator('.scheme-catalog [aria-haspopup]')).toHaveCount(
          rules ? 1 : 0,
        );
        await expect(remove).toHaveClass(rules ? /panel-more/ : /panel-button--danger-subtle/);
        await remove.press('Enter');
        if (rules)
          await page
            .getByRole('menuitem', { name: zh ? '移除正字法' : 'Remove orthography' })
            .click();
        const cancelRemoval = workspace.locator('.form-delete-actions button').first();
        await expect(cancelRemoval).toBeFocused();
        await cancelRemoval.click();
        await expect(remove).toBeFocused();
        await workspace.locator('.info-heading select').selectOption('distribution');
        await workspace
          .locator('.directory-choice')
          .filter({ hasText: zh ? '英语' : 'English' })
          .first()
          .click();
        await workspace
          .locator('.distribution-table tr')
          .filter({ hasText: 'Riverside' })
          .locator('[data-edit-place]')
          .click();
        await workspace.locator('.place-dms input').last().focus();
        await capturePanelThemes(workspace, 'info-place-narrow');
        expect(
          await workspace
            .locator('.place-dms input, .place-dms select, .place-fields')
            .evaluateAll((nodes) =>
              nodes.every((node) => node.scrollWidth <= node.clientWidth + 1),
            ),
        ).toBe(true);
        await bar.locator('[data-form-command=cancel]').click();
        await workspace.locator('.info-heading select').selectOption('basic');
        await expect(name).toHaveValue('Fieldwork II');
        await expectInlineChoices(working.locator('label'), 3);
        await expect(working.getByRole('checkbox', { name: 'River' })).toBeChecked();
        await name.fill('Cancel this');
        await capture('basic-dark');
        await bar.locator('[data-form-command=cancel]').click();
        await expect(name).toHaveValue('Fieldwork II');
        if (savedPoint) {
          for (const w of app.windows())
            await (await app.browserWindow(w)).evaluate((win) => win.destroy());
          await app.close();
          app = await launch(
            'creation-directory-reopen',
            path.join(root, 'profile'),
            undefined,
            undefined,
            locale,
            entry,
          );
          const reopened = await app.firstWindow();
          const restored = await restoreStartupSession(reopened);
          const project = await desktopCall<{ id: string }>(reopened, restored, 'project.get', {});
          type Binding = { languageId: string; orthographyId: string | null };
          const metadata = await desktopCall<{
            objectLanguages: Binding[];
            workingLanguages: Binding[];
          }>(reopened, restored, 'project.metadata.get', { id: project.id });
          const schemes = await Promise.all(
            metadata.workingLanguages.map(async (binding) => {
              const catalog = await desktopCall<{ id: string; name: Record<string, string> }[]>(
                reopened,
                restored,
                'orthographies.list',
                { languageId: binding.languageId },
              );
              return catalog
                .filter((item) => Object.values(item.name).includes('Latin B'))
                .map((item) => ({ binding, item }));
            }),
          );
          expect(schemes.flat()).toHaveLength(1);
          const { binding, item } = schemes.flat()[0]!;
          expect(binding.orthographyId).toBe(item.id);
          expect(
            metadata.objectLanguages.find((row) => row.languageId === binding.languageId)
              ?.orthographyId,
          ).toBeNull();
          const twins = await Promise.all(
            metadata.objectLanguages.map(async ({ languageId }) => {
              const rows = await desktopCall<
                { id: string; languageId: string; name: Record<string, string> }[]
              >(reopened, restored, 'orthographies.list', { languageId });
              return rows.filter((item) => Object.values(item.name).includes('Latin A'));
            }),
          );
          expect(twins.flat()).toHaveLength(2);
          expect(new Set(twins.flat().map((row) => row.languageId)).size).toBe(2);
          expect(new Set(twins.flat().map((row) => row.id)).size).toBe(2);
          const catalog = await desktopCall<{ id: string }[]>(
            reopened,
            restored,
            'catalog.listLanguages',
            {},
          );
          expect(catalog.map(({ id }) => id)).toContain(parentLanguageId);
          const languages = await Promise.all(
            catalog.map(({ id }) =>
              desktopCall<{
                aliases: { alias: string; aliasType: string; sourceType: string }[];
                profile?: {
                  fieldValues?: Record<string, unknown>;
                  fields?: Record<string, string>;
                  places: {
                    latitude: number;
                    longitude: number;
                    description: string;
                    country_code: string;
                  }[];
                };
              }>(reopened, restored, 'catalog.getLanguage', { id }),
            ),
          );
          const surveyed = languages.filter(
            (lang) => lang.profile?.fieldValues?.[languageField] === 'North bank',
          );
          expect(surveyed).toHaveLength(1);
          expect(languages.map((lang) => lang.profile?.fields)).toContainEqual(
            expect.objectContaining({
              domains_json: JSON.stringify(['Home、Work / ã', 'ŋà']),
              countries_official_json: JSON.stringify(['North bank']),
              writing_systems_json: JSON.stringify(['IPA', '拉丁文字']),
            }),
          );
          expect(surveyed[0]!.aliases).toContainEqual(
            expect.objectContaining({
              alias: 'River survey',
              aliasType: 'search',
              sourceType: 'user-custom',
            }),
          );
          expect(
            languages
              .flatMap((lang) => lang.profile?.places ?? [])
              .some((place) => place.description === 'Field station'),
          ).toBe(false);
          const moved = languages
            .flatMap((lang) => lang.profile?.places ?? [])
            .find((p) => p.description === 'Riverside');
          expect(moved?.country_code).toBe('CN');
          expect(moved?.latitude).not.toBe(28.2);
          const matches = languages
            .flatMap((lang) => lang.profile?.places ?? [])
            .filter((place) => place.description === 'Picked valley renamed');
          expect(matches).toHaveLength(1);
          expect(matches[0]!.country_code).toBe('CN');
          expect([matches[0]!.latitude, matches[0]!.longitude].join(', ')).toBe(savedPoint);
        }
      } finally {
        for (const page of app.windows())
          await (await app.browserWindow(page)).evaluate((w) => w.destroy());
        await app.close();
        fs.rmSync(root, { recursive: true, force: true });
        fs.rmSync(output, { recursive: true, force: true });
      }
    });
}
