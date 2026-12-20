import { expect, type Locator } from '@playwright/test';

// Read played ranges and presented frames before any final seek could hide an overrun.
export async function checkProofPlayback(locator: Locator, seconds: number) {
  await expect(locator).toHaveCount(1, { timeout: 12000 });
  await expect
    .poll(() => locator.evaluate((m: HTMLMediaElement) => m.readyState))
    .toBeGreaterThan(0);
  const duration = await locator.evaluate((m: HTMLMediaElement) => m.duration);
  expect(duration).toBeLessThanOrEqual(seconds + 0.001);
  expect(duration).toBeGreaterThanOrEqual(seconds - 0.05);
  for (let play = 0; play < 2; play++) {
    const result = await locator.evaluate(async (m: HTMLMediaElement) => {
      m.muted = true;
      const frames: number[] = [];
      const video = m instanceof HTMLVideoElement ? m : null;
      let id = 0;
      const frame: VideoFrameRequestCallback = (_, meta) => {
        frames.push(meta.mediaTime);
        id = video!.requestVideoFrameCallback(frame);
      };
      if (video) id = video.requestVideoFrameCallback(frame);
      try {
        await m.play();
        let peak = m.currentTime;
        const start = m.currentTime;
        const deadline = performance.now() + 5000;
        while (!m.paused && performance.now() < deadline) {
          peak = Math.max(peak, m.currentTime);
          await new Promise((done) => setTimeout(done, 5));
        }
        return {
          start,
          peak,
          frames,
          video: !!video,
          paused: m.paused,
          ended: m.ended,
          played: Array.from({ length: m.played.length }, (_, i) => m.played.end(i)),
          stop: m.currentTime,
        };
      } finally {
        if (video) video.cancelVideoFrameCallback(id);
      }
    });
    expect(result.start).toBeLessThan(0.08);
    expect(result.ended && result.paused).toBe(true);
    expect(result.stop).toBeCloseTo(duration, 3);
    expect(result.peak).toBeLessThanOrEqual(seconds + 0.001);
    expect(result.played.length).toBeGreaterThan(0);
    expect(Math.max(...result.played)).toBeLessThanOrEqual(seconds + 0.001);
    if (result.video) {
      expect(result.frames.length).toBeGreaterThan(0);
      expect(Math.max(...result.frames)).toBeLessThan(seconds);
    }
  }
  const seek = await locator.evaluate(async (m: HTMLMediaElement) => {
    const move = (t: number) =>
      new Promise<number>((resolve) => {
        m.addEventListener('seeked', () => resolve(m.currentTime), { once: true });
        m.currentTime = t;
      });
    return [await move(-5), await move(m.duration + 5)];
  });
  expect(seek[0]).toBe(0);
  expect(seek[1]).toBeCloseTo(duration, 3);
}
