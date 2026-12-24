import { expect, type Locator } from '@playwright/test';

export async function checkFooterDivider(panel: Locator) {
  const footer = panel.locator(':scope > .dialog-footer');
  await expect(footer).toBeVisible();
  await expect(footer).toHaveCSS('border-top-width', '1px');
  await expect(footer).toHaveCSS('border-top-style', 'solid');
  const geometry = await footer.evaluate((node) => {
    const shell = node.parentElement!;
    const style = getComputedStyle(node);
    const line = node.getBoundingClientRect();
    const bounds = shell.getBoundingClientRect();
    return {
      visible:
        style.opacity === '1' &&
        style.borderTopColor !== 'rgba(0, 0, 0, 0)' &&
        style.borderTopColor !== style.backgroundColor,
      fullWidth:
        Math.abs(line.width - shell.clientWidth) < 1 &&
        Math.abs(line.left - bounds.left - shell.clientLeft) < 1,
      inside: line.top >= bounds.top && line.bottom <= bounds.bottom + 1,
    };
  });
  expect(geometry).toEqual({ visible: true, fullWidth: true, inside: true });
}
