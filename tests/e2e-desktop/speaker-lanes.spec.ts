import { useDesignScale } from './desktop-layout';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  launch,
  desktopCall,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  clipLayer,
  openLayerHeaderMenu,
  restoreStartupSession,
} from './project-flow.fixtures';
const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
const openFolder = /^(Open folder|打开文件夹|Open project…|打开项目…|app\.desktopRead\.openFolder)$/;
type ListedUnit = {
  id: string;
  text: string;
  startMs: number | null;
  endMs: number | null;
  speakerId: string | null;
};
async function closeMenu(page: Page) {
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /^(层样式|Layer style)$/ })).toHaveCount(0);
}
async function checkLayerDisclosure(page: Page, layerId: string, linkedId: string, locale: string) {
  const label = page
    .getByTestId('desktop-readonly-timeline')
    .locator('.desktop-tx-layer-label')
    .first();
  const arrow = label.locator('.desktop-tx-layer-chevron');
  const geometry = () =>
    label.evaluate((n) => {
      const name = n.querySelector('.desktop-tx-layer-name')!,
        button = n.querySelector('.desktop-tx-layer-chevron')!;
      const a = name.getBoundingClientRect(),
        b = button.getBoundingClientRect();
      return {
        gap: b.left - a.right,
        width: b.width,
        height: b.height,
        x: b.x,
        y: b.y,
        centers: Math.abs(a.top + a.height / 2 - b.top - b.height / 2),
        overflow: name.scrollWidth > name.clientWidth,
        opacity: getComputedStyle(button).opacity,
      };
    });
  const child = page.locator(`.desktop-tx-lane[data-layer-id="${linkedId}"]`);
  await expect(child.locator('.desktop-tx-layer-chevron')).toHaveCount(0);
  const initial = await geometry();
  expect(initial).toMatchObject({ width: 28, height: 28, overflow: true, opacity: '1' });
  expect(initial.gap).toBeGreaterThanOrEqual(7.9);
  expect(initial.centers).toBeLessThanOrEqual(1.1);
  await arrow.focus();
  await expect(arrow).toBeFocused();
  await arrow.press('Enter');
  await expect(child).toHaveCount(0);
  await expect(arrow).toHaveAttribute('aria-expanded', 'false');
  expect(await geometry()).toMatchObject({ x: initial.x, y: initial.y });
  await arrow.press('Space');
  await expect(child).toBeVisible();
  await expect(arrow).toHaveAttribute('aria-expanded', 'true');
  expect(await geometry()).toMatchObject({ x: initial.x, y: initial.y });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.screenshot({ path: test.info().outputPath(`layer-header-dark-${locale}.png`) });
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
  await openLayerHeaderMenu(page);
  await page.getByRole('menuitem', { name: /^(收起该层|Collapse this layer)$/ }).click();
  const strip = page.locator(`.desktop-tx-layer-strip[data-layer-id="${layerId}"]`);
  await expect(strip).toBeVisible();
  const compact = await strip.evaluate((n) => {
    const text = n.querySelector('.desktop-tx-layer-name')!.getBoundingClientRect(),
      button = n.querySelector('.desktop-tx-layer-chevron')!.getBoundingClientRect();
    return {
      height: n.getBoundingClientRect().height,
      gap: button.left - text.right,
      buttonHeight: button.height,
      within:
        button.top >= n.getBoundingClientRect().top - 0.1 &&
        button.bottom <= n.getBoundingClientRect().bottom + 0.1,
    };
  });
  expect(compact).toMatchObject({ height: 28, buttonHeight: 28, within: true });
  expect(compact.gap).toBeGreaterThanOrEqual(7.9);
  await page.screenshot({ path: test.info().outputPath(`layer-header-compact-${locale}.png`) });
  await strip.locator('.desktop-tx-layer-strip__body').click();
  await expect(page.getByTestId('desktop-readonly-timeline')).toBeVisible();
}

async function resizeSpeakerLane(
  page: Page,
  sessionId: string,
  manuscriptId: string,
  layerId: string,
) {
  const lane = page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"]`).first();
  const handle = lane.getByRole('button', { name: /^(Resize layer|调整层高)$/ });
  await handle.scrollIntoViewIfNeeded();
  await handle.hover();
  const box = await handle.boundingBox();
  const original = await lane.evaluate((n) => ({
    height: n.getBoundingClientRect().height,
    rows: Number(getComputedStyle(n).getPropertyValue('--tx-speaker-rows')),
  }));
  if (!box) throw new Error('speaker resize handle missing');
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 90, { steps: 8 });
  const preview = await lane.evaluate((n) => ({
    height: n.getBoundingClientRect().height,
    cards: [...n.querySelectorAll('.timeline-annotation')].map(
      (c) => c.getBoundingClientRect().height,
    ),
  }));
  expect(preview.height).toBeCloseTo(original.height + 90, 0);
  for (const height of preview.cards)
    expect(height).toBeCloseTo(preview.height / original.rows - 8, 0);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect
    .poll(() => lane.evaluate((n) => n.getBoundingClientRect().height))
    .toBeCloseTo(original.height, 0);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 90, { steps: 8 });
  await page.mouse.up();
  const perRow = Math.round((original.height + 90) / original.rows);
  await expect
    .poll(
      async () =>
        (
          await desktopCall<{ id: string; laneHeight: number }[]>(page, sessionId, 'layers.list', {
            manuscriptId,
          })
        ).find((l) => l.id === layerId)?.laneHeight,
    )
    .toBe(perRow);
  await expect
    .poll(() => lane.evaluate((n) => n.getBoundingClientRect().height))
    .toBe(perRow * original.rows);
  const saved = (
    await desktopCall<{ id: string; displayFontSize: number }[]>(page, sessionId, 'layers.list', {
      manuscriptId,
    })
  ).find((l) => l.id === layerId)!;
  await expect
    .poll(() =>
      lane
        .locator('.timeline-annotation')
        .first()
        .evaluate((n) => parseFloat(getComputedStyle(n).fontSize)),
    )
    .toBe(saved.displayFontSize);
  const painted = await lane.evaluate((n) =>
    [...n.querySelectorAll('.timeline-annotation')].map((c) => {
      const text = c.querySelector('.timeline-annotation-text');
      return {
        height: c.getBoundingClientRect().height,
        font: parseFloat(getComputedStyle(c).fontSize),
        line: text ? parseFloat(getComputedStyle(text).lineHeight) : 0,
      };
    }),
  );
  for (const card of painted) {
    expect(card.font).toBeGreaterThan(14);
    expect(card.height).toBeGreaterThanOrEqual(card.line);
  }
}

for (const locale of ['en-US', 'zh-CN'] as const)
  test(`speaker lanes UI lock and drag identity survive reopen ${locale}`, async () => {
    if (!folder) throw new Error('desktop flow folder and app are missing');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-speaker-lanes-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
    let app: ElectronApplication | undefined = await launch(
      'speaker-lanes',
      undefined,
      undefined,
      undefined,
      locale,
    );
    let again: ElectronApplication | undefined;
    try {
      await stubFolderDialog(app, copy);
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 800, height: 573 });
      await rememberChosenSession(app);
      await page.locator('main').getByRole('button', { name: openFolder }).click();
      await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      const sessionId = await chosenSessionId(app);
      await useDesignScale(page);
      const { layerId } = await clipLayer(page, sessionId);
      const units = await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId });
      const target = units.find((unit) => unit.text === 'two') ?? units[0];
      if (target?.startMs == null || target.endMs == null) throw new Error('clip unit missing');
      const ada = await desktopCall<{ id: string }>(page, sessionId, 'speakers.create', {
        operationId: globalThis.crypto.randomUUID(),
        name: 'Ada',
      });
      const bai = await desktopCall<{ id: string }>(page, sessionId, 'speakers.create', {
        operationId: globalThis.crypto.randomUUID(),
        name: 'Bai',
      });
      await desktopCall(page, sessionId, 'speakers.assign', {
        speakerId: ada.id,
        unitIds: [target.id],
      });
      const other = await desktopCall<{ id: string }>(page, sessionId, 'units.create', {
        layerId,
        startMs: target.startMs + 100,
        endMs: target.endMs + 300,
        text: 'overlap',
      });
      await desktopCall(page, sessionId, 'speakers.assign', {
        speakerId: bai.id,
        unitIds: [other.id],
      });
      await desktopCall(page, sessionId, 'layers.replaceLaneLocks', {
        layerId,
        locks: [{ speakerId: bai.id, laneIndex: 1 }],
      });
      const manuscriptsBefore = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        sessionId,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscriptsBefore.find((item) => item.title.und === 'Clip')!.id;
      const linked = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
        manuscriptId,
        key: 'lane-translation',
        name: { und: 'Lane translation' },
        tierType: 'symbolic-association',
        contentType: 'translation',
        hosts: [{ hostLayerId: layerId, preferred: true }],
      });
      await desktopCall(page, sessionId, 'layers.rename', {
        id: layerId,
        name: {
          und:
            locale === 'zh-CN'
              ? '音系转写与语音注释的很长层名'
              : 'Transcription with an exceptionally long layer name',
        },
      });
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
      await expect(
        page
          .locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${other.id}"]`)
          .first(),
      ).toHaveAttribute('aria-label', /Bai/);
      const mainCycleCard = (id: string) =>
        page.locator(
          `[data-testid="desktop-readonly-timeline"] .timeline-annotation[data-unit-id="${id}"]`,
        );
      await mainCycleCard(target.id).click({ position: { x: 8, y: 36 } });
      await expect(mainCycleCard(target.id)).toHaveClass(/timeline-annotation-selected/);
      for (const [sourceId, expectedId, index] of [
        [linked.id, other.id, '2/2'],
        [layerId, target.id, '1/2'],
      ] as const) {
        const source = page.locator(`.desktop-tx-lane[data-layer-id="${sourceId}"]`).first();
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.mouse.move(2, 2);
        await expect(page.locator('.desktop-tx-people-preview')).toHaveCount(0);
        await source.locator('.timeline-overlap-cycle:visible').first().click();
        await expect(mainCycleCard(expectedId)).toHaveClass(/timeline-annotation-selected/);
        await expect(mainCycleCard(expectedId)).toBeVisible();
        await expect(mainCycleCard(expectedId === target.id ? other.id : target.id)).toBeHidden();
        await expect(mainCycleCard(expectedId).locator('.timeline-overlap-cycle')).toHaveText(
          index,
        );
        const selectedWave = page.locator('.desktop-tx-wave-seg.is-selected');
        await expect(selectedWave).toHaveCount(1);
        await expect(selectedWave).toHaveAttribute('data-wave-unit', expectedId);
      }
      const beforeWindowUnits = await desktopCall(page, sessionId, 'units.list', { layerId });
      const beforeModes = await page.evaluate(() =>
        Object.fromEntries(Object.entries(localStorage)),
      );
      for (const sourceId of [layerId, linked.id]) {
        const lane = page.locator(`.desktop-tx-lane[data-layer-id="${sourceId}"]`).first();
        const cards = lane.locator('.timeline-annotation');
        const count = await cards.count();
        const arrow = lane.getByRole('button', {
          name: /^(Temporarily expand this overlap window|临时展开该重叠时间窗)$/,
        });
        await arrow.focus();
        await arrow.press('Enter');
        const collapse = lane.getByRole('button', {
          name: /^(Collapse this overlap window|收起该重叠时间窗)$/,
        });
        await expect(collapse).toHaveAttribute('aria-expanded', 'true');
        const rows = await cards.evaluateAll((nodes) =>
          nodes.map((node) => node.getBoundingClientRect().top),
        );
        expect(new Set(rows).size).toBeGreaterThan(1);
        await expect(cards).toHaveCount(count);
        await expect(mainCycleCard(target.id)).toHaveClass(/timeline-annotation-selected/);
        await expect(page.locator('.desktop-tx-wave-seg.is-selected')).toHaveAttribute(
          'data-wave-unit',
          target.id,
        );
        await page.screenshot({
          path: test.info().outputPath(`overlap-window-${locale}-${sourceId}.png`),
        });
        if (sourceId === layerId) {
          await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
          await page.screenshot({
            path: test.info().outputPath(`overlap-window-dark-${locale}.png`),
          });
          await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
        }
        await collapse.press('Space');
        await expect(arrow).toHaveAttribute('aria-expanded', 'false');
        await expect(arrow).toBeFocused();
        const restored = await cards.evaluateAll((nodes) =>
          nodes.map((node) => node.getBoundingClientRect().top),
        );
        expect(new Set(restored).size).toBe(1);
      }
      expect(await desktopCall(page, sessionId, 'units.list', { layerId })).toEqual(
        beforeWindowUnits,
      );
      expect(await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)))).toEqual(
        beforeModes,
      );
      await checkLayerDisclosure(page, layerId, linked.id, locale);
      await openLayerHeaderMenu(page);
      await page.getByRole('button', { name: /说话人轨道|Speaker tracks/ }).click();
      await page.getByRole('menuitemradio', { name: /^(自动分轨|Split overlaps)$/ }).click();
      await expect(page.getByTestId('speaker-name').filter({ hasText: 'Ada' })).toBeVisible();
      await expect(page.getByTestId('speaker-name').filter({ hasText: 'Bai' })).toBeVisible();
      const tops = await page
        .getByTestId('speaker-name')
        .evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top)));
      expect(new Set(tops).size).toBeGreaterThan(1);
      await closeMenu(page);
      await page.mouse.move(0, 0);
      await expect(page.locator('.jieyu-icon-tip')).toHaveCount(0);
      const mainCard = page
        .locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${other.id}"]`)
        .first();
      await mainCard.click();
      await openLayerHeaderMenu(page);
      await page.getByRole('button', { name: /Speaker tracks|说话人轨道/ }).click();
      await page.getByRole('menuitemradio', { name: /^(One row each|一人一轨)$/ }).click();
      const beforeLock = await mainCard.boundingBox();
      const mainTrack = await page
        .locator(`[data-layer-id="${layerId}"] .desktop-tx-lane__track`)
        .first()
        .boundingBox();
      if (!beforeLock || !mainTrack) throw new Error('speaker row missing');
      const rows = await page
        .locator(`[data-layer-id="${layerId}"].desktop-tx-lane`)
        .first()
        .evaluate((n) => Number(getComputedStyle(n).getPropertyValue('--tx-speaker-rows')));
      const paintedRow = Math.floor((beforeLock.y - mainTrack.y) / (mainTrack.height / rows));
      await page.getByRole('menuitem', { name: /^(Lock to this row|锁定到这一行)$/ }).click();
      await expect
        .poll(() => desktopCall(page, sessionId, 'layers.listLaneLocks', { manuscriptId }))
        .toEqual([{ layerId, speakerId: bai.id, laneIndex: paintedRow }]);
      await expect(
        page.getByText(
          locale === 'zh-CN'
            ? `已锁定到第 ${paintedRow + 1} 行`
            : `Locked to row ${paintedRow + 1}`,
          { exact: true },
        ),
      ).toBeVisible();
      await closeMenu(page);
      await page.getByRole('button', { name: /^(点击关闭|Dismiss toast)$/ }).click();
      await resizeSpeakerLane(page, sessionId, manuscriptId, layerId);
      const createdIds: { id: string; speakerId: string }[] = [];
      for (const [id, from, to, sourceId, speakerId] of [
        [layerId, 1.0, 1.15, target.id, ada.id],
        [layerId, 1.3, 1.5, other.id, bai.id],
        [linked.id, 1.6, 1.8, other.id, bai.id],
      ] as const) {
        if (id === linked.id) {
          await openLayerHeaderMenu(page, /^Lane translation$/);
          await page.getByRole('button', { name: /Speaker tracks|说话人轨道/ }).click();
          await page.getByRole('menuitemradio', { name: /^(One row each|一人一轨)$/ }).click();
          await closeMenu(page);
          await resizeSpeakerLane(page, sessionId, manuscriptId, linked.id);
        }
        const lane = page.locator(`.desktop-tx-lane[data-layer-id="${id}"]`).first();
        const track = lane.locator('.desktop-tx-lane__track').first();
        const card = lane.locator(`.timeline-annotation[data-unit-id="${sourceId}"]`).first();
        await expect(card).toBeVisible();
        await card.scrollIntoViewIfNeeded();
        await page.keyboard.down('Alt');
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        const trackBox = await track.boundingBox();
        const cardBox = await card.boundingBox();
        if (!trackBox || !cardBox) throw new Error('speaker track geometry missing');
        const y = Math.floor(cardBox.y + cardBox.height / 2);
        const before = await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId });
        const pressX = Math.floor(trackBox.x + (trackBox.width * from) / 2);
        await page.mouse.move(pressX, y);
        // Use an actual empty gap and check the native hit after hover settles.
        await expect.poll(() => track.evaluate((node, point) => {
          const hit = document.elementFromPoint(point.x, point.y);
          return hit === node ? 'track' : hit?.outerHTML.slice(0, 300) ?? 'outside viewport';
        }, { x: pressX, y })).toBe('track');
        await page.mouse.down();
        await page.mouse.move(trackBox.x + (trackBox.width * to) / 2, y, { steps: 8 });
        await page.mouse.up();
        await page.keyboard.up('Alt');
        await expect
          .poll(
            async () =>
              (await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId })).length,
          )
          .toBe(before.length + 1);
        const created = (
          await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId })
        ).find((unit) => !before.some((old) => old.id === unit.id));
        expect(created).toMatchObject({ speakerId });
        expect(Math.abs((created!.startMs ?? 0) - from * 1000)).toBeLessThanOrEqual(10);
        expect(Math.abs((created!.endMs ?? 0) - to * 1000)).toBeLessThanOrEqual(10);
        createdIds.push({ id: created!.id, speakerId });
      }
      const savedStyles = (
        await desktopCall<{ id: string; laneHeight: number; displayFontSize: number }[]>(
          page,
          sessionId,
          'layers.list',
          { manuscriptId },
        )
      ).map(({ id, laneHeight, displayFontSize }) => ({ id, laneHeight, displayFontSize }));
      await page.screenshot({ path: test.info().outputPath(`speaker-lanes-${locale}.png`) });
      await openLayerHeaderMenu(page);
      await page.getByRole('button', { name: /Speaker tracks|说话人轨道/ }).click();
      await page.getByRole('menuitemradio', { name: /^(Single row|单轨)$/ }).click();
      const openWindow = page
        .getByTestId('desktop-readonly-timeline')
        .locator('.timeline-overlap-toggle');
      await openWindow.click();
      await expect(openWindow).toHaveAttribute('aria-expanded', 'true');
      await app.close();
      app = undefined;
      again = await launch('speaker-lanes-again', undefined, undefined, undefined, locale);
      await stubFolderDialog(again, copy);
      const reopened = await again.firstWindow();
      await rememberChosenSession(again);
      const reopenOpen = reopened.locator('main').getByRole('button', { name: openFolder });
      const reopenClip = reopened.getByRole('button', { name: 'Clip', exact: true });
      await expect(reopenOpen.or(reopenClip)).toBeVisible();
      await expect
        .poll(async () => (await reopenClip.isVisible()) || (await reopenOpen.first().isEnabled()))
        .toBe(true);
      if (!(await reopenClip.isVisible())) await reopenOpen.first().click();
      await expect(reopenClip).toBeVisible();
      const nextSession = (await again.evaluate(() => (globalThis as { flowSession?: { sessionId?: string } }).flowSession?.sessionId))
        ?? await restoreStartupSession(reopened);
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        reopened,
        nextSession,
        'manuscripts.list',
        {},
      );
      const clip = manuscripts.find((item) => item.title.und === 'Clip');
      if (clip === undefined) throw new Error('clip manuscript missing');
      const reopenedStyles = (
        await desktopCall<{ id: string; laneHeight: number; displayFontSize: number }[]>(
          reopened,
          nextSession,
          'layers.list',
          { manuscriptId: clip.id },
        )
      ).map(({ id, laneHeight, displayFontSize }) => ({ id, laneHeight, displayFontSize }));
      expect(reopenedStyles).toEqual(savedStyles);
      const locks = await desktopCall<{ speakerId: string; laneIndex: number }[]>(
        reopened,
        nextSession,
        'layers.listLaneLocks',
        { manuscriptId: clip.id },
      );
      expect(locks).toEqual([{ layerId, speakerId: bai.id, laneIndex: paintedRow }]);
      const readback = await desktopCall<ListedUnit[]>(reopened, nextSession, 'units.list', {
        layerId,
      });
      for (const { id, speakerId } of createdIds)
        expect(readback.find((unit) => unit.id === id)).toMatchObject({ speakerId });
      await reopened.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await expect(reopened.getByTestId('desktop-transcription-workspace')).toBeVisible();
      await expect(
        reopened.getByTestId('desktop-readonly-timeline').locator('.timeline-overlap-toggle'),
      ).toHaveAttribute('aria-expanded', 'false');
      const mainStyle = savedStyles.find((l) => l.id === layerId)!;
      await expect(
        reopened.locator(`[data-layer-id="${layerId}"] .timeline-annotation`).first(),
      ).toHaveCSS('font-size', `${mainStyle.displayFontSize}px`);
      await openLayerHeaderMenu(reopened);
      await reopened.getByRole('button', { name: /Speaker tracks|说话人轨道/ }).click();
      await reopened.getByRole('menuitemradio', { name: /^(Split overlaps|自动分轨)$/ }).click();
      await expect(reopened.getByText(/Bai.*(locked row|锁定行)/)).toBeVisible();
      await reopened
        .getByRole('menuitem', { name: /^(Unlock the conflicting speakers|解除这几人的锁定)$/ })
        .click();
      await expect
        .poll(() =>
          desktopCall(reopened, nextSession, 'layers.listLaneLocks', { manuscriptId: clip.id }),
        )
        .toEqual([]);
      await closeMenu(reopened);
      const readLocks = () =>
        desktopCall(reopened, nextSession, 'layers.listLaneLocks', { manuscriptId: clip.id });
      await reopened.keyboard.press('Meta+z');
      await expect.poll(readLocks).toEqual(locks);
      await reopened.keyboard.press('Meta+Shift+z');
      await expect.poll(readLocks).toEqual([]);
    } finally {
      await app?.close();
      await again?.close();
    }
  });
