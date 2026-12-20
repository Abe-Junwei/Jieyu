import { expect, type Locator } from '@playwright/test';

// Measure the rendered label, including the gap before an anonymous text node.
export async function expectInlineChoices(labels: Locator, count: number) {
  await expect(labels).toHaveCount(count);
  for (const label of await labels.all()) {
    await expect(label).toBeVisible();
    const geometry = await label.evaluate((el) => {
      const input = el.querySelector('input')!;
      const box = input.getBoundingClientRect();
      const row = el.getBoundingClientRect();
      const text = document.createRange();
      text.selectNodeContents(el);
      text.setStartAfter(input);
      return {
        gap: text.getBoundingClientRect().left - box.right,
        offset: box.top + box.height / 2 - (row.top + row.height / 2),
      };
    });
    expect(geometry.gap).toBeCloseTo(8, 0);
    expect(Math.abs(geometry.offset)).toBeLessThan(1);
  }
}
