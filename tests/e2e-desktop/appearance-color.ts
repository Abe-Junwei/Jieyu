import { expect, type Locator } from '@playwright/test';

/** Resolve the active appearance's semantic color independently of the component. */
export async function expectThemeColor(
  target: Locator,
  property: 'background-color' | 'color',
  token: '--tx-selection-member-bg' | '--surface-panel' | '--mark-secondary' | '--brand-solid',
) {
  const expected = await target.page().evaluate((key) => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'var(' + key + ')';
    document.body.append(probe);
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  }, token);
  expect(expected, token).not.toBe('rgba(0, 0, 0, 0)');
  await expect(target).toHaveCSS(property, expected);
}
