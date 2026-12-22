import { expect, type Locator } from '@playwright/test';

const styles = {
  page: [20, 28, 600],
  section: [16, 24, 600],
  group: [14, 22, 600],
  label: [13, 20, 500],
} as const;

export async function expectFormType(nodes: Locator, level: keyof typeof styles) {
  await expect(nodes.first()).toBeVisible();
  const [size, line, weight] = styles[level];
  const samples = await nodes.evaluateAll((elements, secondary) => {
    const probe = document.createElement('span');
    probe.style.color = secondary ? 'var(--text-secondary)' : 'var(--text-primary)';
    elements[0]!.appendChild(probe);
    const expectedColor = getComputedStyle(probe).color;
    probe.remove();
    return elements.map((el) => {
      const style = getComputedStyle(el);
      const scale = Number(style.getPropertyValue('--ui-font-scale')) || 1;
      return {
        name: el.textContent?.trim().slice(0, 30),
        size: parseFloat(style.fontSize) / scale,
        line: parseFloat(style.lineHeight) / scale,
        weight: Number(style.fontWeight),
        color: style.color,
        expectedColor,
      };
    });
  }, level === 'label');
  for (const item of samples) {
    expect(item.size, item.name).toBeCloseTo(size);
    expect(item.line, item.name).toBeCloseTo(line);
    expect(item.weight, item.name).toBe(weight);
    expect(item.color, item.name).toBe(item.expectedColor);
  }
}

export async function expectMaterialType(panel: Locator) {
  await expectFormType(panel.locator('h2.dialog-shell__title'), 'page');
  await expectFormType(panel.locator('.metadata-groups > h3'), 'section');
  await expectFormType(panel.locator('.metadata-groups > details > summary'), 'section');
  await expectFormType(panel.locator('.metadata-groups .dialog-field-label:visible'), 'label');
  await expect(panel.locator('.metadata-groups > details[data-compact=true]')).toHaveCount(0);
  await expect(panel.locator('.metadata-groups > h3').first()).toHaveCSS('min-height', '48px');
  await expect(panel.locator('.metadata-groups > details:not([open])').first()).toHaveCSS(
    'height',
    '48px',
  );
}
