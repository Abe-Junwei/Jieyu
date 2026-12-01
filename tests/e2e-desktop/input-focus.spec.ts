import { expect, test } from '@playwright/test';
import { launchManualApp } from './manual-support';

test('text and independent controls use neutral focus cues', async () => {
  const app = await launchManualApp();
  try {
    const page = await app.firstWindow();
    await expect(page.getByRole('button', { name: 'Open folder', exact: true })).toBeVisible();
    await page.evaluate(async () => {
      for (const file of ['pages/desktop-transcription-workspace', 'panels/settings-modal']) {
        await import(`/src/styles/${file}.css?import`);
      }
      const fields = document.createElement('section');
      fields.id = 'focus-regression';
      fields.style.cssText = 'padding:24px;display:grid;gap:12px;background:var(--surface-panel)';
      fields.innerHTML = `
        <input aria-label="Plain">
        <div class="dialog-field"><input aria-label="Dialog"></div>
        <input class="input" aria-label="Shared">
        <textarea aria-label="Multiline"></textarea>
        <select aria-label="Select"><option>One</option></select>
        <div class="desktop-tx-orthography-form"><input aria-label="Manuscript title"></div>
        <form class="desktop-tx-layer-list__rename"><input aria-label="Layer name"></form>
        <button type="button" aria-label="Plain button">Action</button>
        <label class="desktop-tx-volume"><input type="range" aria-label="Volume"></label>
        <div class="desktop-tx-zoom"><input type="range" class="desktop-tx-zoom-slider" aria-label="Zoom"></div>
        <input type="range" class="settings-font-scale-slider" aria-label="Font scale">
        <input type="file" aria-label="Attachment">
        <div class="desktop-tx-lane"><div class="timeline-annotation timeline-annotation-active"><input class="timeline-annotation-input" aria-label="Segment text"></div></div>`;
      document.body.append(fields);
    });
    const outlineWidth = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.outline = '1.5px solid';
      document.body.append(probe);
      const width = getComputedStyle(probe).outlineWidth;
      probe.remove();
      return width;
    });
    const textLabels = [
      'Plain',
      'Dialog',
      'Shared',
      'Multiline',
      'Select',
      'Manuscript title',
      'Layer name',
    ];
    const independentLabels = ['Plain button', 'Volume', 'Zoom', 'Font scale', 'Attachment'];
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
      for (const label of [...textLabels, ...independentLabels]) {
        const field = page.getByLabel(label, { exact: true });
        await field.focus();
        const style = await field.evaluate((element) => {
          const actual = getComputedStyle(element);
          const probe = document.createElement('span');
          document.body.append(probe);
          probe.style.color = 'var(--text-secondary)';
          const border = getComputedStyle(probe).color;
          probe.style.color = 'var(--focus-color)';
          const ring = getComputedStyle(probe).color;
          probe.remove();
          return {
            outline: actual.outlineStyle,
            width: actual.outlineWidth,
            color: actual.outlineColor,
            border: actual.borderTopColor,
            shadow: actual.boxShadow,
            expectedBorder: border,
            expectedRing: ring,
          };
        });
        if (textLabels.includes(label)) {
          expect.soft(style.outline, `${theme}: ${label}`).toBe('none');
          expect.soft(style.border, `${theme}: ${label}`).toBe(style.expectedBorder);
          expect.soft(style.shadow, `${theme}: ${label}`).toContain('3px');
        } else {
          expect.soft(style.outline, `${theme}: ${label}`).toBe('solid');
          expect.soft(style.width, `${theme}: ${label}`).toBe(outlineWidth);
          expect.soft(style.color, `${theme}: ${label}`).toBe(style.expectedRing);
        }
      }
      const segment = page.getByLabel('Segment text', { exact: true });
      await segment.focus();
      await expect(segment).toHaveCSS('box-shadow', 'none');
      await page
        .locator('#focus-regression')
        .screenshot({ path: test.info().outputPath(`focus-${theme}.png`) });
    }
    await page.emulateMedia({ forcedColors: 'active' });
    for (const label of [...textLabels, ...independentLabels]) {
      const field = page.getByLabel(label, { exact: true });
      await field.focus();
      await expect(field).toHaveCSS('outline-style', 'solid');
      await expect(field).toHaveCSS('outline-width', outlineWidth);
    }
  } finally {
    await app.close();
  }
});
