import { _electron as electron, expect, test, type Page } from '@playwright/test';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Unit } from '../../src/db/desktop/units';
import type { UnitViewGuard } from '../../src/db/desktop/operationContract';
import type { Layer } from '../../src/db/desktop/layers';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';

// Supply a read-only SQLite backup plus its media to replay the same matrix on a real project.
const source = process.env.JIEYU_MERGE_BOUNDARY_FOLDER ?? process.env.JIEYU_DESKTOP_FLOW_FOLDER;
const locale = process.env.JIEYU_MERGE_BOUNDARY_LOCALE === 'zh-CN' ? 'zh-CN' : 'en-US';
type Main = {
  dialog: { showOpenDialog: () => Promise<{ canceled: boolean; filePaths: string[] }> };
  ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => Promise<unknown>> };
  BrowserWindow: { getAllWindows: () => { destroy: () => void }[] };
};
const cases = ['prefix-three', 'suffix-three', 'middle-three', 'all-four', 'two-with-tail',
  'reverse-command-selection', 'waveform-entry', 'keyboard-entry', 'same-speaker',
  'other-speaker-between', 'unassigned-other-speaker-disabled', 'mixed-skip', 'empty-texts', 'layer-metadata', 'saved-draft',
  'cancel', 'noncontiguous-disabled', 'different-speakers-disabled', 'stale-text', 'stale-note',
  'failed-write-retry', 'lost-reply-retry', 'double-confirm', 'repeat-merge', 'unknown-outcome-retry', 'children', 'fields-conflict', 'recordings-cap', 'all-empty-texts', 'adjacent', 'missing-certainty', 'stale-time', 'time-draft-rejected', 'child-layer-disabled'] as const;

async function call<T>(page: Page, session: string, method: string, args: unknown = {}): Promise<T> {
  return page.evaluate(({ session, method, args }) =>
    (window as unknown as { jieyuDesktop: Required<DesktopReadHost> }).jieyuDesktop.desktopCall(session, method, args),
  { session, method, args }) as Promise<T>;
}
async function launch(project: string, profile: string, language = locale, extraArgs: string[] = []) {
  const env: Record<string, string> = { JIEYU_DESKTOP_USER_DATA: profile, JIEYU_DESKTOP_HIDE_WINDOW: process.env.JIEYU_DESKTOP_HIDE_WINDOW ?? (process.env.CI === 'true' ? '0' : '1') };
  for (const [key, value] of Object.entries(process.env)) if (typeof value === 'string' && !(key in env)) env[key] = value;
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.JIEYU_SQLITE_STORAGE_PORT;
  const app = await electron.launch({ args: [join(process.cwd(), 'electron/dist/main.js'), ...extraArgs], env, locale: language });
  const page = await app.firstWindow();
  if (env.JIEYU_DESKTOP_HIDE_WINDOW === '1') {
    const window = await app.browserWindow(page);
    expect(await window.evaluate(win => ({ visible: win.isVisible(), focused: win.isFocused() })))
      .toEqual({ visible: false, focused: false });
  }
  await app.evaluate((main, folder) => {
    const { dialog, ipcMain } = main as unknown as Main;
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
    const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => Promise<unknown>> })._invokeHandlers;
    const original = handlers.get('desktop:choose-folder')!;
    handlers.set('desktop:choose-folder', async (...args) => {
      const result = await original(...args);
      (globalThis as { mergeSession?: unknown }).mergeSession = result;
      return result;
    });
  }, project);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
  await expect.poll(() => app.evaluate(() => (globalThis as { mergeSession?: { sessionId?: string } }).mergeSession?.sessionId)).toBeTruthy();
  const session = await app.evaluate(() => {
    const id = (globalThis as { mergeSession?: { sessionId?: string } }).mergeSession?.sessionId;
    if (!id) throw new Error('opened session missing');
    return id;
  });
  return { app, page, session };
}
async function refresh(page: Page) {
  await page.getByRole('link', { name: /^(Home|首页)$/ }).click();
  await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
  await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
}
async function state(page: Page, session: string, manuscriptId: string) {
  const layers = await call<Layer[]>(page, session, 'layers.list', { manuscriptId });
  const definitions = await call<{ id: string }[]>(page, session, 'customFields.listDefinitions');
  return {
    fields: await Promise.all(definitions.map(definition => call(page, session, 'customFields.locateValues', { definitionId: definition.id }))),
    layers,
    units: await Promise.all(layers.map(layer => call<Unit[]>(page, session, 'units.list', { layerId: layer.id }))),
    notes: await call(page, session, 'notes.list', { manuscriptId }),
    recordings: await Promise.all(layers.filter(layer => layer.modality === 'audio').map(layer => call(page, session, 'recordings.list', { layerId: layer.id }))),
  };
}
const business = (value: unknown) => JSON.parse(JSON.stringify(value, (key, val: unknown) =>
  key === 'updatedAt' || key === 'createdAt' ? undefined : val)) as unknown;

// Child-row selection and bulk actions must share the same target set; merging remains disabled.
for (const scenario of cases) test(`merge boundaries ${scenario}`, async () => {
  if (!source) throw new Error('merge boundary source folder missing');
  const project = test.info().outputPath('project');
  mkdirSync(project, { recursive: true });
  cpSync(source, project, { recursive: true });
  rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
  let running: Awaited<ReturnType<typeof launch>> | undefined;
  try {
    running = await launch(project, test.info().outputPath('profile'));
    const { page, session, app } = running;
    const manuscripts = await call<{ id: string }[]>(page, session, 'manuscripts.list');
    const manuscriptId = manuscripts[0]!.id;
    const layers = await call<Layer[]>(page, session, 'layers.list', { manuscriptId });
    const layerId = layers.find(layer => layer.tierType === 'time-aligned' && layer.contentType === 'transcription')!.id;
    let originals = await call<Unit[]>(page, session, 'units.list', { layerId });
    for (let index = originals.length; index < 4; index++)
      await call(page, session, 'units.create', { layerId, startMs: 1000 + (index - 2) * 300, endMs: 1200 + (index - 2) * 300, text: `extra-${index}` });
    originals = await call<Unit[]>(page, session, 'units.list', { layerId });
    await call(page, session, 'speakers.clear', { unitIds: originals.map(unit => unit.id) });
    if (scenario === 'middle-three' || (scenario === 'other-speaker-between' || scenario === 'unassigned-other-speaker-disabled')) {
      let left = originals[0]!;
      const right = originals[1]!;
      const gapMs = Math.min(200, Math.floor((left.endMs! - left.startMs!) / 2));
      if (right.startMs! - left.endMs! < gapMs) {
        await call(page, session, 'units.moveEdge', { unitId: left.id, edge: 'end', time: right.startMs! - gapMs });
        left = await call<Unit>(page, session, 'units.get', { id: left.id });
      }
      await call(page, session, 'units.create', { layerId, startMs: left.endMs! + 1, endMs: right.startMs! - 1, text: 'intervening' });
      originals = await call<Unit[]>(page, session, 'units.list', { layerId });
    }
    let selected = scenario === 'suffix-three' ? originals.slice(-3) : scenario === 'all-four' ? originals.slice(0,4)
      : scenario === 'middle-three' ? originals.slice(1,4) : scenario === 'two-with-tail' ? originals.slice(0,2)
      : scenario === 'noncontiguous-disabled' ? [originals[0]!, originals[2]!, originals[3]!]
      : (scenario === 'other-speaker-between' || scenario === 'unassigned-other-speaker-disabled') ? [originals[0]!, originals[2]!, originals[3]!] : originals.slice(0,3);
    if (['same-speaker', 'different-speakers-disabled', 'other-speaker-between', 'unassigned-other-speaker-disabled'].includes(scenario)) {
      if (scenario === 'other-speaker-between') {
        const selectedSpeaker = await call<{ id: string }>(page, session, 'speakers.create', { name: 'Selected speaker' });
        await call(page, session, 'speakers.assign', { unitIds: selected.map(unit => unit.id), speakerId: selectedSpeaker.id });
      }
      const speaker = await call<{ id: string }>(page, session, 'speakers.create', { name: 'Boundary speaker' });
      await call(page, session, 'speakers.assign', { unitIds: scenario === 'same-speaker' ? selected.map(unit => unit.id)
        : [(scenario === 'other-speaker-between' || scenario === 'unassigned-other-speaker-disabled') ? originals[1]!.id : selected[1]!.id], speakerId: speaker.id });
    }
    if (scenario === 'mixed-skip') await call(page, session, 'units.setManySkipProcessing', { unitIds: [selected[1]!.id], skip: true });
    if (scenario === 'empty-texts' || scenario === 'all-empty-texts') for (const unit of scenario === 'all-empty-texts' ? selected : [selected[0]!, selected[2]!])
      await call(page, session, 'units.updateText', { unitId: unit.id, text: '' });
    if (scenario === 'all-empty-texts') await call(page, session, 'notes.editUnits', {
      unitIds: [selected[0]!.id], action: 'add', content: { und: 'empty carrier note survives merge' },
    });
    let menuLayerId = layerId;
    let audioLayerId: string | undefined;
    if (scenario === 'children' || scenario === 'child-layer-disabled') {
      const child = await call<{ id: string }>(page, session, 'layers.create', { manuscriptId, key: 'boundary-child', name: { und: 'Children' }, tierType: 'time-subdivision', contentType: 'transcription', hosts: [{ hostLayerId: layerId }] });
      for (const unit of selected) await call(page, session, 'units.create', { layerId: child.id, parentUnitId: unit.id, startMs: unit.startMs! + 1, endMs: unit.endMs! - 1, text: 'child' });
      if (scenario === 'child-layer-disabled') { menuLayerId = child.id; selected = await call<Unit[]>(page, session, 'units.list', { layerId: child.id }); }
    }
    if (scenario === 'fields-conflict') {
      const definition = await call<{ id: string }>(page, session, 'customFields.createDefinition', { targetType: 'unit', name: { und: 'Merge conflict' }, fieldType: 'text' });
      for (const [index, unit] of selected.entries()) await call(page, session, 'customFields.setValue', { definitionId: definition.id, targetType: 'unit', targetId: unit.id, value: `different-${index}`, expectedRevision: 1 });
    }
    if (scenario === 'recordings-cap') {
      const pair = await call<{ audioLayerId: string }>(page, session, 'recordings.createPair', { hostLayerId: layerId, kind: 'oral', audioName: { und: 'Boundary recordings' }, textName: { und: 'Boundary oral text' } });
      audioLayerId = pair.audioLayerId;
      for (const [index, unit] of selected.entries()) for (let take = 0; take < 2; take++) {
        await page.evaluate(async ({ session, unitId, layerId, index, take }) => {
          const bytes = new Uint8Array(32044), view = new DataView(bytes.buffer);
          const word = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
          word(0, 'RIFF'); view.setUint32(4, 32036, true); word(8, 'WAVE'); word(12, 'fmt '); view.setUint32(16, 16, true);
          view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); word(36, 'data'); view.setUint32(40, 32000, true);
          for (let i = 0; i < 16000; i++) view.setInt16(44 + i * 2, Math.round(Math.sin(i * (220 + index * 40 + take * 10) / 16000) * 6000), true);
          await (window as unknown as { jieyuDesktop: Required<DesktopReadHost> }).jieyuDesktop.desktopCall(session, 'recordings.attach', { unitId, layerId, mimeType: 'audio/wav', bytes, operationId: `boundary-${index}-${take}` });
        }, { session, unitId: unit.id, layerId: audioLayerId, index, take });
      }
    }
    let translationId: string | undefined;
    if (scenario === 'layer-metadata') {
      const translation = await call<{ id: string }>(page, session, 'layers.create', { manuscriptId, key: 'merge-boundary-translation', name: { und: 'Boundary translation' }, tierType: 'symbolic-association', contentType: 'translation', hosts: [{ hostLayerId: layerId }] });
      translationId = translation.id;
      for (const [index, unit] of selected.entries()) {
        await call(page, session, 'units.updateText', { unitId: unit.id, textLayerId: translation.id, text: `translation-${index}` });
        await call(page, session, 'units.setCertainty', { unitIds: [unit.id], textLayerId: layerId, value: index === 1 ? 'uncertain' : 'certain' });
        await call(page, session, 'units.setCertainty', { unitIds: [unit.id], textLayerId: translation.id, value: 'certain' });
      }
      await call(page, session, 'notes.editUnits', { unitIds: selected.map(unit => unit.id), textLayerId: translation.id, action: 'add', content: { und: 'keep layer notes' } });
      await call(page, session, 'notes.editUnits', { unitIds: selected.map(unit => unit.id), action: 'add', content: { und: 'keep segment notes' } });
    }
    if (scenario === 'adjacent') for (let index = 1; index < selected.length; index++) await call(page, session, 'units.moveEdge', { unitId: selected[index]!.id, edge: 'start', time: selected[index - 1]!.endMs });
    if (scenario === 'missing-certainty') {
      await call(page, session, 'units.setCertainty', { unitIds: selected.map(unit => unit.id), textLayerId: layerId, value: 'certain' });
      await call(page, session, 'units.setCertainty', { unitIds: [selected[1]!.id], textLayerId: layerId, value: null });
    }
    if (scenario === 'time-draft-rejected') await call(page, session, 'units.putTimeDraft', { unitId: selected[0]!.id, edge: 'start', rawInput: 'invalid', baseMs: selected[0]!.startMs, issue: 'invalid' });
    if (scenario === 'saved-draft') await call(page, session, 'units.putTextDraft', { unitId: selected[1]!.id, rawInput: 'pending draft', baseBody: selected[1]!.text });
    selected = (await call<Unit[]>(page, session, 'units.list', { layerId: menuLayerId })).filter(unit => selected.some(row => row.id === unit.id));
    if (scenario === 'prefix-three') {
      // Exercise the view-protection API over real Electron IPC; filter UI is a separate gate.
      const pristine = await state(page, session, manuscriptId);
      const unit = await call<Unit>(page, session, 'units.get', { id: selected[0]!.id });
      const input = { unitId: unit.id, skip: !unit.skipProcessing, operationId: 'native-view-skip' };
      const scope = { kind: 'units', manuscriptId, unitIds: [unit.id] };
      const preview = await call<UnitViewGuard>(page, session, 'units.previewViewEdit', { method: 'units.setSkipProcessing', input, scope });
      const guarded = { ...input, ...preview };
      const saved = await call<Unit>(page, session, 'units.setSkipProcessing', guarded);
      expect(saved.skipProcessing).toBe(!unit.skipProcessing);
      expect(await call<Unit>(page, session, 'units.setSkipProcessing', guarded)).toEqual(saved);
      await expect(call(page, session, 'units.setSkipProcessing', { ...guarded, viewScope: { kind: 'all', manuscriptId } })).rejects.toThrow(/operation id conflict/);
      const hiddenScope = { kind: 'units' as const, manuscriptId, unitIds: [] as string[] };
      await call(page, session, 'units.undo', { manuscriptId, viewScope: hiddenScope });
      expect(business(await state(page, session, manuscriptId))).toEqual(business(pristine));
      const hidden = await call<UnitViewGuard>(page, session, 'units.previewViewEdit', { method: 'units.setSkipProcessing', input, scope: hiddenScope });
      await expect(call(page, session, 'units.setSkipProcessing', { ...input, operationId: 'native-hidden-rejected', ...hidden })).rejects.toThrow(/view excludes hidden unit/);
      expect(business(await state(page, session, manuscriptId))).toEqual(business(pristine));
    }
    const before = await state(page, session, manuscriptId);
    const beforeRoot = before.units[before.layers.findIndex(layer => layer.id === layerId)]!;
    await refresh(page);
    const card = (id: string) => page.locator(`[data-layer-id="${menuLayerId}"] .timeline-annotation[data-unit-id="${id}"]`).first();
    if (scenario === 'reverse-command-selection') {
      for (const [index, unit] of [...selected].reverse().entries()) await card(unit.id).click({ modifiers: index === 0 ? [] : ['Meta'] });
    } else if (scenario === 'noncontiguous-disabled' || (scenario === 'other-speaker-between' || scenario === 'unassigned-other-speaker-disabled')) {
      for (const [index, unit] of selected.entries()) await card(unit.id).click({ modifiers: index === 0 ? [] : ['Meta'] });
    } else {
      await card(selected[0]!.id).click();
      await card(selected.at(-1)!.id).click({ modifiers: ['Shift'] });
    }
    for (const unit of selected) await expect(card(unit.id)).toHaveClass(/timeline-annotation-selected/);
    if (scenario === 'keyboard-entry') await page.keyboard.press('Meta+m');
    else {
      if (scenario === 'waveform-entry') {
        const box = await page.locator(`[data-wave-unit="${selected[1]!.id}"]`).first().boundingBox();
        if (!box) throw new Error('waveform geometry missing');
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
      }
      else await card(selected[1]!.id).click({ button: 'right' });
      const merge = page.getByRole('menuitem', { name: /^(合并 \d+ 个句段|Merge \d+ segments)/ });
      if (scenario.endsWith('-disabled')) {
        // Subdivision merging is inapplicable; the current menu hides that command.
        if (scenario === 'child-layer-disabled') await expect(merge).toHaveCount(0);
        else await expect(merge).toBeDisabled();
        await page.screenshot({ path: test.info().outputPath('disabled.png') });
        await page.keyboard.press('Escape');
        expect(await state(page, session, manuscriptId)).toEqual(before);
        if (scenario === 'child-layer-disabled') {
          const chooseAll = async () => {
            await card(selected[0]!.id).click();
            await card(selected.at(-1)!.id).click({ modifiers: ['Shift'] });
            for (const unit of selected) await expect(card(unit.id)).toHaveClass(/timeline-annotation-selected/);
          };
          const restore = async () => {
            await page.keyboard.press('Meta+z');
            await expect.poll(async () => business(await state(page, session, manuscriptId))).toEqual(business(before));
          };
          await card(selected[1]!.id).click({ modifiers: ['Meta'] });
          await expect(card(selected[1]!.id)).not.toHaveClass(/timeline-annotation-selected/);
          await expect(card(selected[0]!.id)).toHaveClass(/timeline-annotation-selected/);
          await card(selected[1]!.id).click({ modifiers: ['Meta'] });
          for (const unit of selected) await expect(card(unit.id)).toHaveClass(/timeline-annotation-selected/);
          await card(selected[1]!.id).click();
          await expect(card(selected[0]!.id)).not.toHaveClass(/timeline-annotation-selected/);
          await chooseAll();
          await card(selected[1]!.id).click({ button: 'right' });
          await page.getByRole('menuitem', { name: /^(Skip processing for 3 segments|跳过所选 3 段的处理)$/ }).click();
          await expect.poll(async () => (await call<Unit[]>(page, session, 'units.list', { layerId: menuLayerId })).every(unit => unit.skipProcessing)).toBe(true);
          expect((await state(page, session, manuscriptId)).units[before.layers.findIndex(layer => layer.id === layerId)]).toEqual(beforeRoot);
          await restore();
          await chooseAll();
          await card(selected[1]!.id).click({ button: 'right' });
          await page.getByRole('menuitem', { name: /^(Self-certainty|确信程度)$/ }).hover();
          await page.getByRole('menuitemradio', { name: /^Certain|^确定/ }).click();
          await expect.poll(async () => (await call<Unit[]>(page, session, 'units.list', { layerId: menuLayerId })).every(unit => unit.selfCertainty === 'certain')).toBe(true);
          await restore();
          await chooseAll();
          await card(selected[1]!.id).click({ button: 'right' });
          await page.getByRole('menuitem', { name: /^(Add note|添加备注)$/ }).click();
          await page.getByRole('dialog').getByRole('textbox').fill('child batch note');
          await page.getByRole('dialog').getByRole('button', { name: /^(Add notes|确认添加)$/ }).click();
          await expect(page.getByRole('dialog')).toHaveCount(0);
          await expect.poll(async () => (await call<{ content: Record<string, string> }[]>(page, session, 'notes.list', { manuscriptId })).filter(note => Object.values(note.content).includes('child batch note')).length).toBe(3);
          await restore();
          await chooseAll();
          await card(selected[1]!.id).click({ button: 'right' });
          await page.getByRole('menuitem', { name: /^(Delete 3 selected segments|删除所选 3 段)$/ }).click();
          await page.getByRole('dialog').getByRole('button', { name: /^(Delete 3 segments|删除 3 个句段)$/ }).click();
          await expect.poll(() => call<Unit[]>(page, session, 'units.list', { layerId: menuLayerId })).toHaveLength(0);
          await restore();
          await chooseAll();
          const rootCard = page.locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${beforeRoot[0]!.id}"]`).first();
          await rootCard.click({ modifiers: ['Meta'] });
          await expect(rootCard).toHaveClass(/timeline-annotation-selected/);
          for (const unit of selected) await expect(card(unit.id)).not.toHaveClass(/timeline-annotation-selected/);
          await chooseAll();
          await card(selected[1]!.id).click({ button: 'right' });
          await page.getByRole('menuitem', { name: /^(Add note|添加备注)$/ }).click();
          await page.getByRole('dialog').getByRole('textbox').fill('child note persisted after reopen');
          await page.getByRole('dialog').getByRole('button', { name: /^(Add notes|确认添加)$/ }).click();
          await expect(page.getByRole('dialog')).toHaveCount(0);
          await expect.poll(async () => (await call<{ content: Record<string, string> }[]>(page, session, 'notes.list', { manuscriptId })).filter(note => Object.values(note.content).includes('child note persisted after reopen')).length).toBe(3);
          await page.screenshot({ path: test.info().outputPath('child-batch-verified.png') });
        }
      } else await merge.click();
    }
    if (scenario === 'time-draft-rejected') {
      await expect(page.getByText(/^(请先处理待生效的时间草稿|Resolve pending time drafts before merging)$/)).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(await state(page, session, manuscriptId)).toEqual(before);
    }
    if (!scenario.endsWith('-disabled') && scenario !== 'time-draft-rejected') {
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await page.screenshot({ path: test.info().outputPath('preview.png') });
      if (scenario === 'cancel') {
        await dialog.locator('button.btn-secondary').click();
        expect(await state(page, session, manuscriptId)).toEqual(before);
      } else {
        if (scenario === 'stale-text') await call(page, session, 'units.updateText', { unitId: selected[1]!.id, text: 'changed after preview' });
        if (scenario === 'stale-time') await call(page, session, 'units.moveEdge', { unitId: selected[0]!.id, edge: 'end', time: selected[0]!.endMs! - 1 });
        if (scenario === 'stale-note') await call(page, session, 'notes.editUnits', { unitIds: [selected[1]!.id], action: 'add', content: { und: 'changed after preview' } });
        if (scenario === 'failed-write-retry' || scenario === 'lost-reply-retry' || scenario === 'unknown-outcome-retry') await app.evaluate((main, mode) => {
          const { ipcMain } = main as unknown as Main;
          const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (...args: unknown[]) => Promise<unknown>> })._invokeHandlers;
          const original = handlers.get('desktop:call')!;
          let attempts = 0;
          handlers.set('desktop:call', async (...args) => {
            if (mode === 'unknown-outcome-retry' && args.some(arg => arg === 'units.inspectEdit')) {
              handlers.set('desktop:call', original);
              throw new Error('boundary injected inspection failure');
            }
            if (args.some(arg => arg === 'units.merge') || args.some(arg => arg && typeof arg === 'object' && (arg as { method?: string }).method === 'units.merge')) {
              attempts++;
              if (mode === 'lost-reply-retry' || attempts === 2) handlers.set('desktop:call', original);
              if (mode !== 'failed-write-retry') await original(...args);
              throw new Error('boundary injected commit failure');
            }
            return original(...args);
          });
        }, scenario);
        if (scenario === 'recordings-cap') {
          await expect(dialog.locator('.desktop-tx-merge__row')).toHaveCount(6);
          await expect(dialog.locator('button.btn-primary')).toBeDisabled();
          await dialog.getByRole('checkbox').last().check();
          await expect(dialog.locator('button.btn-primary')).toBeEnabled();
        }
        if (scenario === 'double-confirm') await dialog.locator('button.btn-primary').evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
        else await dialog.locator('button.btn-primary').click();
        if (scenario === 'stale-text' || scenario === 'stale-note' || scenario === 'stale-time' || scenario === 'fields-conflict') {
          if (scenario === 'fields-conflict') {
            await expect(page.getByText(/^(没有合并|Could not merge)$/)).toBeVisible();
            expect(await state(page, session, manuscriptId)).toEqual(before);
          }
          await expect(dialog).toBeVisible();
          expect((await call<Unit[]>(page, session, 'units.list', { layerId })).map(unit => unit.id)).toEqual(beforeRoot.map(unit => unit.id));
          await dialog.locator('button.btn-secondary').click();
        } else {
          if (scenario === 'failed-write-retry' || scenario === 'unknown-outcome-retry') {
            await expect(page.getByText(/^(没有合并|Could not merge)$/)).toBeVisible();
            await expect(dialog).toBeVisible();
            if (scenario === 'failed-write-retry') expect(await state(page, session, manuscriptId)).toEqual(before);
            await dialog.locator('button.btn-primary').click();
          }
          await expect(dialog).toHaveCount(0);
          const afterUnits = await call<Unit[]>(page, session, 'units.list', { layerId });
          const merged = afterUnits.find(unit => !beforeRoot.some(row => row.id === unit.id))!;
          expect(merged).toBeDefined();
          expect(afterUnits).toHaveLength(beforeRoot.length - selected.length + 1);
          expect(merged.text).toBe(selected.map(unit => unit.draftText ?? unit.text).filter(Boolean).join(' '));
          expect(merged.startMs).toBe(selected[0]!.startMs);
          expect(merged.endMs).toBe(selected.at(-1)!.endMs);
          if (scenario === 'all-empty-texts') {
            const notes = await call<{ unitId: string; content: Record<string, string>; attachment: string }[]>(page, session, 'notes.list', { manuscriptId });
            expect(notes.find(note => note.content.und === 'empty carrier note survives merge')).toMatchObject({ unitId: merged.id, attachment: 'active' });
          }
          if (scenario === 'mixed-skip') expect(merged.skipProcessing).toBe(true);
          if (scenario === 'missing-certainty') expect(merged.selfCertainty).toBeNull();
          if (audioLayerId) expect(await call<unknown[]>(page, session, 'recordings.list', { layerId: audioLayerId })).toHaveLength(5);
          if (scenario === 'children') {
            const child = (await call<Layer[]>(page, session, 'layers.list', { manuscriptId })).find(layer => layer.key === 'boundary-child')!;
            for (const unit of await call<Unit[]>(page, session, 'units.list', { layerId: child.id })) expect(unit.parentUnitId).toBe(merged.id);
          }
          if (translationId) {
            expect(merged.selfCertainty).toBe('uncertain');
            const translated = await call<Unit[]>(page, session, 'units.list', { layerId: translationId });
            expect(translated.find(unit => unit.id === merged.id)).toMatchObject({ text: 'translation-0 translation-1 translation-2', selfCertainty: 'certain' });
            expect(await call<unknown[]>(page, session, 'notes.list', { manuscriptId })).toHaveLength((before.notes as unknown[]).length);
          }
          const after = await state(page, session, manuscriptId);
          await page.keyboard.press('Meta+z');
          await expect(card(selected[0]!.id)).toBeVisible();
          expect(business(await state(page, session, manuscriptId))).toEqual(business(before));
          await page.keyboard.press('Meta+Shift+z');
          await expect(card(merged.id)).toBeVisible();
          expect(business(await state(page, session, manuscriptId))).toEqual(business(after));
          if (scenario === 'repeat-merge') {
            const remaining = await call<Unit[]>(page, session, 'units.list', { layerId });
            await card(remaining[0]!.id).click();
            await page.keyboard.press('Meta+m');
            await page.getByRole('dialog').locator('button.btn-primary').click();
            await expect(page.getByRole('dialog')).toHaveCount(0);
            expect(await call<Unit[]>(page, session, 'units.list', { layerId })).toHaveLength(1);
            await page.keyboard.press('Meta+z');
            await expect(card(merged.id)).toBeVisible();
            expect(business(await state(page, session, manuscriptId))).toEqual(business(after));
          }
          await page.screenshot({ path: test.info().outputPath('after-redo.png') });
        }
      }
    }
    const final = await state(page, session, manuscriptId);
    await test.info().attach('case-result', { body: JSON.stringify({ scenario, source, selected: selected.map(unit => unit.id), before, final }, null, 2), contentType: 'application/json' });
    await running.app.close();
    running = await launch(project, test.info().outputPath('profile-reopen'));
    expect(await state(running.page, running.session, manuscriptId)).toEqual(final);
    await refresh(running.page);
    await running.page.screenshot({ path: test.info().outputPath('reopened.png') });
  } finally {
    if (running) {
      await running.app.evaluate((main) => { for (const window of (main as unknown as Main).BrowserWindow.getAllWindows()) window.destroy(); }).catch(() => {});
      await running.app.close();
    }
  }
});

for (const language of ['en-US', 'zh-CN'] as const) test(`speaker inheritance menu assignment filtering undo redo reopen ${language}`, async () => {
 test.setTimeout(120_000);
 if (!source) throw new Error('speaker source missing');
 const project=test.info().outputPath('project');mkdirSync(project,{recursive:true});cpSync(source,project,{recursive:true});rmSync(join(project,'.jieyu.lock'),{force:true,recursive:true});
 let running=await launch(project,test.info().outputPath('profile'),language);
 try {
  let {page,session}=running;
  const manuscripts=await call<{id:string}[]>(page,session,'manuscripts.list');const manuscript=manuscripts[0]!;
  const root=await call<{id:string}>(page,session,'layers.create',{manuscriptId:manuscript.id,key:'inheritance',name:{und:'Inheritance'},tierType:'time-aligned',contentType:'transcription'});
  const alpha=await call<{id:string}>(page,session,'speakers.create',{name:'Tree Alpha'});const beta=await call<{id:string}>(page,session,'speakers.create',{name:'Tree Beta'});
  const parent=await call<Unit>(page,session,'units.create',{layerId:root.id,startMs:0,endMs:1200,text:'tree parent',speakerId:alpha.id});
  const layer=await call<{id:string}>(page,session,'layers.create',{manuscriptId:manuscript.id,key:'inheritance-child',name:{und:'Tree child'},tierType:'time-subdivision',contentType:'transcription',hosts:[{hostLayerId:root.id}]});
  const child=await call<Unit>(page,session,'units.create',{layerId:layer.id,parentUnitId:parent.id,startMs:100,endMs:1000,text:'tree child'});
  await refresh(page);
  const card=(id:string)=>page.locator(`.timeline-annotation[data-unit-id="${id}"]`).first();
  const read=async()=>Promise.all([parent.id,child.id].map(id=>call<Unit>(page,session,'units.get',{id})));
  await card(parent.id).click({button:'right'});await page.getByRole('menuitem',{name:/^(Speakers|说话人)$/}).hover();await page.getByRole('menuitem',{name:'Tree Beta',exact:true}).click();
  await expect.poll(async()=>(await read()).map(unit=>unit.speakerId)).toEqual([beta.id,beta.id]);
  await card(parent.id).focus();
  await page.keyboard.press('Meta+z');await expect.poll(async()=>(await read()).map(unit=>unit.speakerId)).toEqual([alpha.id,alpha.id]);
  await page.keyboard.press('Meta+Shift+z');await expect.poll(async()=>(await read()).map(unit=>unit.speakerId)).toEqual([beta.id,beta.id]);
  await card(parent.id).click({button:'right'});await page.getByRole('menuitem',{name:/^(Speakers|说话人)$/}).hover();await page.getByRole('menuitem',{name:/^(Clear|清除)$/}).click();
  await expect.poll(async()=>(await read()).map(unit=>unit.speakerId)).toEqual([null,null]);
  await card(parent.id).focus();
  await page.keyboard.press('Meta+z');await expect.poll(async()=>(await read()).map(unit=>unit.speakerId)).toEqual([beta.id,beta.id]);
  await running.app.close();running=await launch(project,test.info().outputPath('profile-reopen'),language);page=running.page;session=running.session;
  expect((await read()).map(unit=>unit.speakerId)).toEqual([beta.id,beta.id]);
 } finally {await running.app.close();}
});
