import { expect, test } from '@playwright/test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import Database from 'better-sqlite3';
import { openWaveformZoom,
  launch, stubFolderDialog, rememberChosenSession, chosenSessionId, clipLayer, desktopCall,
  transcriptionMedia,
} from './project-flow.fixtures';

const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1c-3 existing spectrum views keep playback, selection and viewport ${locale}`, async () => {
    if (!folder) throw new Error('desktop flow fixture missing');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-1c3-views-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
    const db = new Database(join(copy, 'project.sqlite'));
    try {
      db.prepare(
        "UPDATE project_assets SET media_qualification_status='ready' WHERE media_id=(SELECT id FROM media WHERE relpath='clip.wav')",
      ).run();
      expect(
        db.prepare(
          "SELECT media_qualification_status AS status FROM project_assets WHERE media_id=(SELECT id FROM media WHERE relpath='clip.wav')",
        ).get(),
      ).toEqual({ status: 'ready' });
    } finally {
      db.close();
    }
    const ffmpeg =
      process.env.JIEYU_DESKTOP_TEST_FFMPEG_PATH ??
      process.env.JIEYU_DESKTOP_FFMPEG_PATH ??
      '/usr/bin/ffmpeg';
    const app = await launch(
      '1c3-views',
      undefined,
      { JIEYU_DESKTOP_FFMPEG_PATH: ffmpeg },
      undefined,
      locale,
    );
    try {
      await stubFolderDialog(app, copy);
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 1600, height: 1000 });
      await rememberChosenSession(app);
      await page.locator('main').getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/ }).click();
      await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      const session = await chosenSessionId(app);
      const { layerId } = await clipLayer(page, session);
      const before = await desktopCall<{ id: string; text: string }[]>(page, session, 'units.list', { layerId });
      const selected = before.find(unit => unit.text === 'two');
      if (!selected) throw new Error('selection fixture missing');
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await expect(transcriptionMedia(page)).toHaveAttribute('src', /precomputed-waveform=1/);
      const play = page.getByRole('button', { name: /^(Play|播放)$/ });
      await expect(play).toBeEnabled();
      const card = page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${selected.id}"]`).first();
      await card.click({ position: { x: 8, y: 36 } });
      const wave = page.getByTestId('desktop-waveform');
      const wrapper = wave.locator('[part="wrapper"]');
      const scroll = wave.locator('[part="scroll"]');
      const audio = transcriptionMedia(page);
      const frameSnapshot = () => wave.evaluate(node => ({
        width: node.clientWidth, parent: node.parentElement?.clientWidth,
        host: node.closest('.desktop-tx-wave-host')?.getBoundingClientRect().width,
        window: innerWidth, zoom: document.querySelector('.desktop-tx-zoom-pct')?.textContent,
      }));
      const stableWidth = async () => {
        let last: number | undefined;
        let settled = 0;
        await expect.poll(async () => {
          const width = await wrapper.evaluate(node => node.scrollWidth);
          settled = width === last ? settled + 1 : 0;
          last = width;
          return settled;
        }, { intervals: [50] }).toBe(3);
        return last;
      };
      for (const [size, width, height] of [['wide', 1600, 1000], ['narrow', 1000, 760]] as const) {
        await page.setViewportSize({ width, height });
        await openWaveformZoom(page);
        const slider = page.locator('.desktop-tx-zoom-slider');
        const sliderBox = await slider.boundingBox();
        if (!sliderBox) throw new Error('zoom control missing');
        await slider.click({ position: { x: sliderBox.width * 0.95, y: sliderBox.height / 2 } });
        await expect.poll(() => wrapper.evaluate(node => node.scrollWidth)).toBeGreaterThan(2000);
        for (const theme of ['light', 'dark'] as const) {
          await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
          const playContrast = await play.evaluate(node => {
            // The glyph sits on a transparent icon button. Read its painted surface.
            const glyph = node.querySelector('svg')!;
            let surface: Element | null = node;
            while (surface && getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') {
              surface = surface.parentElement;
            }
            if (!surface) throw new Error('Playback control has no background surface');
            const luminance = (color: string) => {
              const rgb = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(value => {
                const normalized = value / 255;
                return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
              });
              return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722;
            };
            const ink = luminance(getComputedStyle(glyph).fill);
            const paper = luminance(getComputedStyle(surface).backgroundColor);
            return (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05);
          });
          expect(playContrast).toBeGreaterThanOrEqual(4.5);
          for (const [mode, label] of [
            ['spectrogram', /^(Spectrogram|语谱)$/], ['split', /^(Split view|分屏)$/],
          ] as const) {
            const zoom = await page.locator('.desktop-tx-zoom-pct').textContent();
            const contentWidth = await stableWidth();
            const beforeFrame = await frameSnapshot();
            await page.getByTestId('desktop-view').locator('summary').click();
            await page.getByRole('menuitemradio', { name: label }).click();
            await expect(page.locator(`.desktop-tx-wave-host-${mode}`)).toBeVisible();
            const tile = page
              .locator('.desktop-tx-spectrogram .desktop-tx-spectral-tiles img')
              .first();
            await expect(tile).toBeVisible();
            await expect
              .poll(() => tile.evaluate((image: HTMLImageElement) => image.naturalWidth))
              .toBeGreaterThan(0);
            await expect(card).toHaveClass(/timeline-annotation-selected/);
            await expect(page.locator('.desktop-tx-ruler')).toBeVisible();
            await expect(page.locator('.desktop-tx-zoom-pct')).toHaveText(zoom!);
            expect(await stableWidth(), JSON.stringify({ beforeFrame, afterFrame: await frameSnapshot() })).toBe(contentWidth);
            await audio.evaluate(node => { (node as HTMLAudioElement).currentTime = 0; });
            await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).currentTime)).toBeLessThan(0.1);
            await play.click();
            await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).currentTime)).toBeGreaterThan(0.15);
            await page.getByRole('button', { name: /^(Pause|暂停)$/ }).click();
            const left = await scroll.evaluate(node => node.scrollLeft);
            const specBox = await page.locator('.desktop-tx-spectrogram').boundingBox();
            if (!specBox) throw new Error('spectrum viewport missing');
            await page.mouse.move(specBox.x + specBox.width / 2, specBox.y + specBox.height / 2);
            await page.mouse.wheel(left > 50 ? -200 : 200, 0);
            await expect.poll(() => scroll.evaluate(node => node.scrollLeft)).not.toBe(left);
            await expect(card).toHaveClass(/timeline-annotation-selected/);
            await page.screenshot({ path: test.info().outputPath(`1c3-${locale}-${theme}-${size}-${mode}.png`) });
          }
        }
      }
      expect(await desktopCall(page, session, 'units.list', { layerId })).toEqual(before);
    } finally {
      await app.close();
      rmSync(copy, { recursive: true, force: true });
    }
  });
}


for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1c-1 audition stops at the endpoint and global playback continues ${locale}`, async () => {
    test.skip(/^(?:0|false)$/i.test(process.env.VITE_DESKTOP_PLAYBACK_CONTROLS_V1_ENABLED?.trim() ?? ''), 'playback controls explicitly disabled');
    if (!folder) throw new Error('desktop flow fixture missing');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-1c1-controls-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
    const originalAudio = readFileSync(join(copy, 'clip.wav'));
    const app = await launch('1c1-controls', undefined, undefined, undefined, locale);
    try {
      await stubFolderDialog(app, copy);
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 1600, height: 1000 });
      await rememberChosenSession(app);
      await page.locator('main').getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/ }).click();
      await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      const session = await chosenSessionId(app);
      const { layerId } = await clipLayer(page, session);
      const before = await desktopCall<{ id: string; text: string }[]>(page, session, 'units.list', { layerId });
      const selected = before.find(unit => unit.text === 'two');
      if (!selected) throw new Error('selection fixture missing');
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const play = page.getByRole('button', { name: /^(Play|播放)$/ });
      await expect(play).toBeEnabled();
      const card = page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${selected.id}"]`).first();
      await card.click({ position: { x: 8, y: 36 } });
      const audio = transcriptionMedia(page);
      const rate = page.getByTestId('desktop-playback-bar').getByTestId('desktop-rate');
      await rate.locator('summary').click();
      await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).playbackRate)).toBe(1);
      await rate.getByRole('menuitemradio', { name: /^2(?:\.0)?×$/ }).click();
      await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).playbackRate)).toBe(2);
      await rate.getByRole('menuitemradio', { name: '0.75×', exact: true }).click();
      await rate.getByRole('menuitem', { name: /Set 0.75× as default|将 0.75× 设为默认倍率/ }).click();
      await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).playbackRate)).toBe(0.75);
      await expect.poll(() => page.evaluate(() => localStorage.getItem('jieyu:default-playback-rate'))).toBe('0.75');
      await page.keyboard.press('Escape');
      if (await rate.evaluate(node => (node as HTMLDetailsElement).open)) await rate.locator('summary').click();
      const waveAudition = page.locator('.desktop-tx-range-controls')
        .getByRole('button', { name: /Play selection|试听选区/ });
      const waveHost = page.locator('.desktop-tx-wave-host-waveform');
      const waveActions = page.locator('.desktop-tx-range-controls');
      await page.getByTestId('desktop-playback-bar').hover();
      await expect(waveActions).toHaveCSS('opacity', '0');
      await waveHost.hover({ position: { x: 30, y: 30 } });
      await expect(waveActions).toHaveCSS('opacity', '1');
      await expect(waveAudition).toBeVisible();
      expect(await waveAudition.evaluate(button => {
        const rect = button.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return button.contains(hit) ? 'audition button' : hit?.className;
      })).toBe('audition button');
      await waveAudition.click();
      await page.getByTestId('desktop-playback-bar').hover();
      await expect(waveActions).toHaveCSS('opacity', '0');
      await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).currentTime)).toBeCloseTo(0.8, 2);
      await page.getByTestId('desktop-view').locator('summary').click();
      await page.getByRole('menuitemradio', { name: /^(Spectrogram|语谱)$/ }).click();
      const range = page.locator('.desktop-tx-range-controls');
      await expect(range).toBeVisible();
      const spectrumDock = await range.evaluate(node => ({
        bottom: getComputedStyle(node).bottom,
        left: Number.parseFloat(getComputedStyle(node).left),
      }));
      expect(spectrumDock.bottom).toBe('11px');
      expect(spectrumDock.left).toBeGreaterThan(12);
      await expect(range).toHaveText('');
      await range.getByRole('button', { name: /Play selection|试听选区/ }).click();
      await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).paused)).toBe(true);
      const endpoint = await audio.evaluate(node => (node as HTMLAudioElement).currentTime);
      const stored = selected as { endMs?: number };
      expect(stored.endMs).toBeDefined();
      expect(Math.abs(endpoint - stored.endMs! / 1000)).toBeLessThan(0.03);
      await play.click();
      await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).currentTime)).toBeGreaterThan(endpoint + 0.03);
      await page.getByRole('button', { name: /^(Pause|暂停)$/ }).click();
      await range.getByRole('button', { name: /Loop selection|循环选区/ }).click();
      const loop = range.getByRole('button', { name: /Stop looping selection|关闭选区循环/ });
      await expect(loop).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).paused)).toBe(false);
      await loop.click();
      await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).paused)).toBe(true);
      expect(await desktopCall(page, session, 'units.list', { layerId })).toEqual(before);
      await page.screenshot({ path: test.info().outputPath(`1c1-${locale}.png`) });
      await rate.locator('summary').click();
      await rate.getByRole('menuitemradio', { name: '1.25×', exact: true }).click();
      await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).playbackRate)).toBe(1.25);
      await rate.locator('summary').click();
      const manuscripts = page.getByRole('button', { name: /^(Transcripts|转写稿)$/ });
      if (await manuscripts.getAttribute('aria-expanded') === 'false') await manuscripts.click();
      for (const title of ['Take', 'Clip']) {
        await page.getByRole('button', { name: new RegExp(`^${title}`) }).first().click();
        await expect(rate.locator('summary')).toContainText('0.75×');
        await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).playbackRate)).toBe(0.75);
      }

      expect(readFileSync(join(copy, 'clip.wav')).equals(originalAudio)).toBe(true);
    } finally {
      await app.close();
      rmSync(copy, { recursive: true, force: true });
    }
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1c-2 JKL leaves the audition range and seeks the real audio ${locale}`, async () => {
    test.skip(
      /^(?:0|false)$/i.test(process.env.VITE_DESKTOP_PLAYBACK_CONTROLS_V1_ENABLED?.trim() ?? '') ||
        /^(?:0|false)$/i.test(process.env.VITE_DESKTOP_REPLAY_HOTKEYS_V1_ENABLED?.trim() ?? ''),
      'playback controls or replay hotkeys explicitly disabled',
    );
    if (!folder) throw new Error('desktop flow fixture missing');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-1c2-replay-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
    const duration = 9;
    const wav = Buffer.alloc(44 + 16000 * duration);
    readFileSync(join(copy, 'clip.wav')).copy(wav, 0, 0, 44);
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.writeUInt32LE(wav.length - 44, 40);
    writeFileSync(join(copy, 'replay.wav'), wav);
    const app = await launch('1c2-replay', undefined, undefined, undefined, locale);
    try {
      await stubFolderDialog(app, copy);
      await rememberChosenSession(app);
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 1600, height: 1000 });
      await page.locator('main').getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/ }).click();
      await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      const session = await chosenSessionId(app);
      const media = await desktopCall<{ id: string }>(page, session, 'media.create', {
        relpath: 'replay.wav', duration, sha256: createHash('sha256').update(wav).digest('hex'),
      });
      const manuscript = await desktopCall<{ id: string }>(page, session, 'manuscripts.create', {
        title: { und: 'Replay fixture' }, mediaId: media.id,
      });
      const layer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId: manuscript.id, key: 'tx', name: { und: 'Replay layer' },
        tierType: 'time-aligned', contentType: 'transcription',
      });
      for (const [index, [startMs, endMs, text]] of [
        [4000, 4800, 'Replay target'], [4100, 4950, 'Overlapping speaker'],
      ].entries()) {
        const speaker = await desktopCall<{ id: string }>(page, session, 'speakers.create', { operationId: globalThis.crypto.randomUUID(), name: `Speaker ${index + 1}` });
        const unit = await desktopCall<{ id: string }>(page, session, 'units.create', {
          layerId: layer.id, startMs, endMs, text,
        });
        await desktopCall(page, session, 'speakers.assign', { speakerId: speaker.id, unitIds: [unit.id] });
        if (index === 1) await desktopCall(page, session, 'layers.replaceLaneLocks', {
          layerId: layer.id, locks: [{ speakerId: speaker.id, laneIndex: 1 }],
        });
      }
      const linked = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId: manuscript.id, key: 'replay-translation', name: { und: 'Replay translation' },
        tierType: 'symbolic-association', contentType: 'translation',
        hosts: [{ hostLayerId: layer.id, preferred: true }],
      });
      const before = await desktopCall(page, session, 'units.list', { layerId: layer.id });
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const manuscripts = page.getByRole('button', { name: /^(Transcripts|转写稿)$/ });
      if (await manuscripts.getAttribute('aria-expanded') === 'false') await manuscripts.click();
      await page.getByRole('button', { name: /^Replay fixture/ }).click();
      const replay = page.getByRole('button', { name: /^(Replay 3 seconds|回听 3 秒)/ });
      const forward = page.getByRole('button', { name: /^(Forward 3 seconds|快进 3 秒)/ });
      await expect(replay).toBeEnabled();
      await expect(page.locator(`.desktop-tx-lane[data-layer-id="${linked.id}"]`).first()).toBeVisible();
      const rate = page.getByTestId('desktop-playback-bar').getByTestId('desktop-rate');
      await rate.locator('summary').click();
      await rate.getByRole('menuitemradio', { name: '1.25×', exact: true }).click();
      await rate.locator('summary').click();
      const card = page.locator('.timeline-annotation').filter({ hasText: 'Replay target' }).first();
      await card.click({ position: { x: 8, y: 36 } });
      const selectedTarget = page.locator('.timeline-annotation-selected').filter({ hasText: 'Replay target' });
      await expect(selectedTarget.first()).toBeVisible();
      const wave = page.locator('.desktop-tx-wave-host');
      await wave.hover({ position: { x: 30, y: 30 } });
      const loop = page.locator('.desktop-tx-range-controls button[aria-pressed]');
      await loop.click();
      await expect(loop).toHaveAttribute('aria-pressed', 'true');
      const audio = transcriptionMedia(page);
      const time = () => audio.evaluate(node => (node as HTMLAudioElement).currentTime);
      const source = await audio.evaluate(node => (node as HTMLAudioElement).currentSrc);
      const paused = () => audio.evaluate(node => (node as HTMLAudioElement).paused);
      await expect.poll(time).toBeGreaterThan(4.03);
      const focusWorkspace = () => page.locator('body').evaluate(node => {
        if (node.ownerDocument.activeElement instanceof HTMLElement) node.ownerDocument.activeElement.blur();
      });
      await expect(loop).toBeFocused();
      await page.keyboard.press('j');
      await expect(loop).toHaveAttribute('aria-pressed', 'false');
      expect(await paused()).toBe(false);
      expect(await audio.evaluate(node => (node as HTMLAudioElement).playbackRate)).toBe(1.25);
      expect(await audio.evaluate(node => (node as HTMLAudioElement).currentSrc)).toBe(source);
      expect(await time()).toBeLessThan(2);
      await expect.poll(time).toBeGreaterThan(4.85);
      await page.keyboard.press('k');
      await expect.poll(paused).toBe(true);
      // Polling on a loaded runner may pass 6s, making the next 3s seek hit EOF.
      // Start this paused seek check at 5s so both forward actions have distinct outcomes.
      await audio.evaluate(node => { (node as HTMLAudioElement).currentTime = 5; });
      await expect.poll(time).toBeCloseTo(5, 1);
      const stopped = await time();
      await forward.click();
      expect(await time()).toBeCloseTo(Math.min(duration, stopped + 3), 1);
      await expect.poll(paused).toBe(false);
      await page.keyboard.press('l');
      await expect.poll(time).toBeCloseTo(duration, 1);
      await expect.poll(paused).toBe(true);
      await page.keyboard.press('l');
      expect(await time()).toBeCloseTo(duration, 1);
      expect(await paused()).toBe(true);
      await replay.click();
      // Dispatch subsequent keys from the waveform workspace.
      await focusWorkspace();
      await page.keyboard.press('j');
      await page.keyboard.press('j');
      expect(await time()).toBeLessThan(0.4);
      await page.keyboard.press('k');
      await expect.poll(paused).toBe(true);
      await wave.hover({ position: { x: 30, y: 30 } });
      await loop.click();
      await expect(loop).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(time).toBeGreaterThan(4.03);
      await page.keyboard.press('l');
      await expect(loop).toHaveAttribute('aria-pressed', 'false');
      expect(await time()).toBeGreaterThan(7);
      expect(await paused()).toBe(false);
      expect(await audio.evaluate(node => (node as HTMLAudioElement).playbackRate)).toBe(1.25);
      await page.keyboard.press('l');
      await expect.poll(time).toBeCloseTo(duration, 1);
      await expect.poll(paused).toBe(true);
      await expect(selectedTarget.first()).toBeVisible();
      expect(await desktopCall(page, session, 'units.list', { layerId: layer.id })).toEqual(before);
      expect(readFileSync(join(copy, 'replay.wav')).equals(wav)).toBe(true);
    } finally {
      await app.close();
      rmSync(copy, { recursive: true, force: true });
    }
  });
}
