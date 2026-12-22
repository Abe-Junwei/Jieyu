import { expect, type Locator } from '@playwright/test';

/** Check both hit edges without firing a destructive action, then exercise keyboard return. */
export async function checkControlEdges(control: Locator) {
  await expect(control).toBeEnabled();
  await control.scrollIntoViewIfNeeded();
  const box = await control.boundingBox();
  if (!box) throw new Error('Missing control bounds');
  for (const x of [2, box.width - 3]) {
    await control.click({ position: { x, y: box.height / 2 }, trial: true, timeout: 5000 });
  }
  await control.focus();
  await expect(control).toBeFocused();
  await control.press('Tab');
  await control.page().keyboard.press('Shift+Tab');
  await expect(control).toBeFocused({ timeout: 2500 });
}
