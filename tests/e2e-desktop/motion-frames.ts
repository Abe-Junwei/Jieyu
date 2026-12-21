import { expect, type Locator } from '@playwright/test';

/** Include two settled frames so a late React commit cannot hide an end-of-motion jump. */
export async function expectDisclosureMotion(disclosure: Locator) {
  const { opening, frames } = await disclosure.evaluate(async (node) => {
    const row = node as HTMLDetailsElement;
    const header = row.querySelector('summary')!;
    const measure = () => ({
      header: header.getBoundingClientRect().height,
      height: row.getBoundingClientRect().height,
    });
    const moving = () =>
      row
        .getAnimations({ subtree: true })
        .filter((a) => a instanceof CSSTransition && a.playState === 'running');
    await Promise.allSettled(moving().map((a) => a.finished));
    const opening = !row.open;
    const frames = [measure()];
    header.click();
    let idle = 0;
    while (idle < 2) {
      await new Promise(requestAnimationFrame);
      frames.push(measure());
      // Chromium may omit ::details-content from getAnimations().
      const unchanged = frames.at(-1)!.height === frames.at(-2)!.height;
      idle = unchanged && !moving().length ? idle + 1 : 0;
      if (frames.length > 180) throw new Error('Disclosure did not settle');
    }
    return { opening, frames };
  });
  const trace = JSON.stringify(frames);
  expectDirectionalMotion(
    frames.map((f) => f.height),
    opening,
    trace,
  );
  expect(
    frames.every((f) => Math.abs(f.header - frames[0]!.header) <= 0.5),
    trace,
  ).toBe(true);
}

export function expectDirectionalMotion(
  values: number[],
  increasing: boolean,
  label: string,
  tolerance = 0.5,
) {
  const direction = increasing ? 1 : -1;
  const trace = label + ': ' + values.join(' → ');
  expect((values.at(-1)! - values[0]!) * direction, trace).toBeGreaterThan(0);
  for (let i = 1; i < values.length; i++) {
    expect((values[i]! - values[i - 1]!) * direction, trace).toBeGreaterThanOrEqual(-tolerance);
  }
}
