import { expect, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { keys } from './appearance-commands.fixtures';
import { clipLayer, desktopCall, transcriptionMedia } from './project-flow.fixtures';

export async function expectFocusedNode(page: Page, name: string, description: RegExp) {
  const client = await page.context().newCDPSession(page);
  try {
    await expect
      .poll(
        async () => {
          const { nodes } = await client.send('Accessibility.getFullAXTree');
          const node = nodes.find(
            (n) =>
              !n.ignored &&
              n.name?.value === name &&
              n.properties?.some((p) => p.name === 'focused' && p.value.value === true),
          );
          return node?.description?.value ?? '';
        },
        { timeout: 3500 },
      )
      .toMatch(description);
  } finally {
    await client.detach();
  }
}
// Only replace the audio in the isolated fixture. Keep source paths out of the project.
export function hourClip(folder: string, recording?: string) {
  let duration = 3660;
  const path = join(folder, 'clip.wav');
  if (recording) {
    copyFileSync(recording, path);
    duration = Number(
      execFileSync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
        { encoding: 'utf8' },
      ),
    );
    expect(duration).toBeGreaterThanOrEqual(3650);
  } else {
    const wav = Buffer.alloc(44 + 16000 * duration);
    readFileSync(path).copy(wav, 0, 0, 44);
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.writeUInt32LE(wav.length - 44, 40);
    writeFileSync(path, wav);
  }
  const db = new Database(join(folder, 'project.sqlite'));
  try {
    db.prepare("UPDATE media SET duration=?,sha256=? WHERE relpath='clip.wav'").run(
      duration,
      createHash('sha256').update(readFileSync(path)).digest('hex'),
    );
  } finally {
    db.close();
  }
  return duration;
}
export async function hourNavigation(page: Page, session: string, duration: number) {
  const { layerId } = await clipLayer(page, session);
  for (let i = 0; i < 30; i++) {
    const startMs = 3590000 + i * 2000;
    await desktopCall(page, session, 'units.create', {
      layerId,
      startMs,
      endMs: startMs + 1500,
      text: 'Hour ' + i,
    });
  }
  const tailMs = Math.floor(duration - 4) * 1000;
  await desktopCall(page, session, 'units.create', {
    layerId,
    startMs: tailMs,
    endMs: tailMs + 1500,
    text: 'Tail',
  });
  const { timeline, go, press, shot } = keys(page);
  await timeline();
  const cards = page.locator('.desktop-tx-lane .timeline-annotation[data-unit-id]');
  const audio = transcriptionMedia(page);
  await audio.evaluate((el: HTMLMediaElement) => {
    el.muted = true;
  });
  await expect
    .poll(() => audio.evaluate((a: HTMLMediaElement) => a.duration), { timeout: 15000 })
    .toBeCloseTo(duration, 1);
  await expect(page.locator('.desktop-tx-play')).toBeEnabled({ timeout: 90000 });
  const zoom = page.getByTestId('desktop-wave-zoom').locator('summary');
  await keys(page).open(zoom);
  await go(page.locator('.desktop-tx-zoom-slider'));
  await press('End');
  // Use the slider's native page keys for a viewport spanning several 2s segments.
  for (let i = 0; i < 3; i++) await press('PageDown');
  await press('Escape');
  await go(cards.first());
  await press('ArrowRight');
  await press('ArrowRight');
  const firstHour = cards.nth(2);
  await expect(firstHour).toBeFocused();
  await expect(firstHour).toBeInViewport();
  const steps = await cards.evaluateAll((els) => {
    const width = els[2]!.closest('.desktop-tx-lane__body')!.clientWidth;
    const spacing = els[3]!.getBoundingClientRect().left - els[2]!.getBoundingClientRect().left;
    return Math.round(width / spacing);
  });
  expect(steps).toBeGreaterThan(1);
  expect(steps).toBeLessThan(29);
  await press('PageDown');
  await expect(cards.nth(2 + steps)).toBeFocused({ timeout: 3000 });
  await expect(cards.nth(2 + steps)).toBeInViewport({ timeout: 3000 });
  await shot('page-hour');
  await press('PageUp');
  await expect(firstHour).toBeFocused();
  await press('Shift+End');
  await expect(cards.last()).toBeFocused();
  await expect(cards.last()).toHaveAccessibleDescription(/31 个句段/);
  await press('Escape');
  await press('Home');
  await keys(page).open(zoom);
  await go(page.locator('.desktop-tx-zoom-slider'));
  await press('End');
  await press('Escape');
  await expect(cards).toHaveCount(33);
  await go(cards.first());
  await press('PageDown');
  await expect(cards.nth(1)).toBeFocused();
  await press('PageUp');
  await expect(cards.first()).toBeFocused();
  await press('ArrowRight');
  for (let i = 0; i < 30; i++) {
    await press('ArrowRight');
    await expect(cards.nth(i + 2)).toBeFocused();
    await expect(cards.nth(i + 2)).toBeInViewport();
  }
  await expectFocusedNode(page, 'Hour 29', /01:00:48/);
  await shot('hour');
  await press('Shift+ArrowLeft');
  await expectFocusedNode(page, 'Hour 28', /01:00:46.*2 个句段/);
  await press('Escape');
  await expectFocusedNode(page, 'Hour 28', /01:00:46.*1 个句段/);
  await press('End');
  await expect(cards.last()).toBeFocused();
  await expect(cards.last()).toBeInViewport({ timeout: 3000 });
  await shot('tail');
  await press('Home');
  await expect(cards.first()).toBeFocused();
  await expect(cards.first()).toBeInViewport();
  expect(await audio.evaluate((a: HTMLAudioElement) => a.currentTime)).toBe(0);
  await press('Space');
  await expect
    .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime), { timeout: 15000 })
    .toBeGreaterThan(0);
  await press('PageDown');
  await expect(cards.nth(1)).toBeFocused();
  await press('End');
  await expect(cards.last()).toBeFocused();
  await expect(cards.last()).toBeInViewport({ timeout: 3000 });
  expect(await audio.evaluate((el: HTMLAudioElement) => !el.paused && el.currentTime < 30)).toBe(
    true,
  );
  await press('Space');
  await expect.poll(() => audio.evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);
}
