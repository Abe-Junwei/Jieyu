import { expect, type Locator } from '@playwright/test';

type ThemeColor =
  | '--tx-selection-member-bg'
  | '--tx-selection-anchor'
  | '--tx-edit-border'
  | '--surface-panel'
  | '--mark-secondary'
  | '--brand-solid'
  | '--text-reading'
  | '--text-secondary'
  | '--text-primary'
  | '--focus-color'
  | '--chrome-context-bg'
  | '--action-subtle'
  | '--action-subtle-hover'
  | '--border-soft'
  | '--desktop-tx-speaker-bg'
  | '--border-control'
  | '--state-warning-solid'
  | '--state-danger-text';

/** Resolve the active appearance's semantic color independently of the component. */
export async function themeColor(target: Locator, token: ThemeColor) {
  const expected = await target.page().evaluate((key) => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'var(' + key + ')';
    document.body.append(probe);
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  }, token);
  expect(expected, token).not.toBe('rgba(0, 0, 0, 0)');
  return expected;
}

export async function expectThemeColor(
  target: Locator,
  property: 'background-color' | 'color' | 'border-color' | 'border-top-color' | 'outline-color',
  token: ThemeColor,
) {
  const expected = await themeColor(target, token);
  await expect(target).toHaveCSS(property, expected);
}
