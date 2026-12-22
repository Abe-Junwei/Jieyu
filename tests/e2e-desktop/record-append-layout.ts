import { expect, type Locator } from '@playwright/test';

export async function expectRecordAppendPosition(add: Locator, hasRows: boolean) {
  const layout = await add.evaluate((el) => {
    const group = el.closest('details')!;
    const table = group.querySelector('table');
    const anchor = (table ?? group.querySelector('summary')!).getBoundingClientRect();
    const button = el.getBoundingClientRect();
    return {
      hasRows: !!table,
      left: button.left - group.getBoundingClientRect().left,
      gap: button.top - anchor.bottom,
      scrolls: !!el.closest('.metric-scroll'),
    };
  });
  expect(layout).toMatchObject({ hasRows, scrolls: false });
  expect(Math.abs(layout.left)).toBeLessThan(1);
  expect(layout.gap).toBeGreaterThanOrEqual(8);
  expect(layout.gap).toBeLessThanOrEqual(16);
}
