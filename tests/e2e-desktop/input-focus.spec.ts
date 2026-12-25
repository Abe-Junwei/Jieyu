import { expect, test, type Locator } from '@playwright/test';
import { openProjectButton } from './desktop-flags';
import { launchManualApp } from './manual-support';

test('text and independent controls use neutral focus cues', async () => {
  const app = await launchManualApp();
  try {
    const page = await app.firstWindow();
    await expect(page.locator('main').getByRole('button', { name: openProjectButton })).toBeVisible();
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
        <div class="panel-design-match">
          <button class="panel-button panel-button--primary" aria-label="Panel action">Save</button>
          <button class="icon-btn" aria-label="Icon action">+</button>
          <input type="checkbox" aria-label="Check action">
          <input type="radio" aria-label="Radio action">
        </div>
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
    const actions = ['Panel action', 'Icon action', 'Check action', 'Radio action'];
    const independentLabels = [...actions, 'Plain button', 'Volume', 'Zoom', 'Font scale', 'Attachment'];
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
          if (actions.includes(label)) await expect(field).toHaveCSS('outline-offset', '2px');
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

test('focusable desktop controls never expose native pointer or keyboard outlines', async () => {
  const app = await launchManualApp();
  try {
    const page = await app.firstWindow();
    await page.locator('main').getByRole('button', { name: openProjectButton }).waitFor();
    await page.evaluate(async () => {
      for (const file of [
        'pages/desktop-transcription-workspace',
        'panels/settings-modal',
        'ai-hub',
        'panels/ai-chat-thread',
      ]) {
        await import(`/src/styles/${file}.css?import`);
      }
      const root = document.createElement('section');
      root.id = 'focusable-regression';
      root.className = 'desktop-tx-workspace';
      root.style.cssText =
        'position:fixed;inset:0;z-index:9999;overflow:auto;padding:24px;background:var(--surface-panel);display:grid;gap:12px';
      root.innerHTML = `
        <button data-case="button">Button</button>
        <a data-case="link" href="#focusable-regression">Link</a>
        <details class="desktop-tx-rate"><summary data-case="speed" class="desktop-tx-rate-trigger" tabindex="0">Speed</summary></details>
        <details class="desktop-tx-view"><summary data-case="view" class="desktop-tx-view-trigger" tabindex="0">View</summary></details>
        <div class="desktop-tx-lane"><div data-case="layer" class="desktop-tx-layer-label" tabindex="0">Layer</div></div>
        <time data-case="note-time" class="desktop-tx-notes__time" tabindex="0">Time</time>
        <div data-case="decision" class="ai-chat-decision-item" tabindex="0">Decision</div>
        <sup data-case="citation" class="ai-citation-marker" role="button" tabindex="0">Citation</sup>
        <kbd data-case="shortcut" class="shortcuts-kbd-editable" role="button" tabindex="0">Shortcut</kbd>
        <div data-case="settings-panel" class="settings-tab-content" role="tabpanel" tabindex="0">Settings</div>
        <svg data-case="note" class="timeline-annotation-note-icon" role="button" tabindex="0" viewBox="0 0 16 16" style="position:static"><path d="M2 2h12v12H2z" stroke="currentColor"/></svg>
        <input data-case="text" aria-label="Text"><textarea data-case="textarea" aria-label="Textarea"></textarea>
        <select data-case="select" aria-label="Select"><option>One</option></select>
        <input data-case="range" type="range" aria-label="Range">
        <input data-case="file" type="file" aria-label="File">
        <input data-case="checkbox" type="checkbox" aria-label="Checkbox">
        <input data-case="radio" type="radio" aria-label="Radio">`;
      root.addEventListener('click', (e) => e.preventDefault());
      document.body.append(root);
    });
    const fields = page.locator('#focusable-regression [data-case]');
    // Native select/file open platform UI on pointer press; Tab round-trips are unreliable there.
    // Their product cues already key off :focus / :focus-visible after programmatic focus.
    const skipKeyboardRoundTrip = new Set(['select', 'file']);
    const focusForKeyboardCue = async (field: Locator, label: string | null) => {
      await field.focus();
      if (label && skipKeyboardRoundTrip.has(label)) {
        await expect(field).toBeFocused();
        return;
      }
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(field).toBeFocused();
    };
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
      for (const field of await fields.all()) {
        const label = await field.getAttribute('data-case');
        await field.hover();
        await page.mouse.down();
        const pointer = await field.evaluate((el) => ({
          outline: getComputedStyle(el).outline,
          style: getComputedStyle(el).outlineStyle,
        }));
        expect
          .soft(pointer.style, `${theme} pointer ${label}: ${pointer.outline}`)
          .not.toBe('auto');
        await page.mouse.up();
        if (label && skipKeyboardRoundTrip.has(label)) {
          await page.keyboard.press('Escape');
        }
        await focusForKeyboardCue(field, label);
        const keyboard = await field.evaluate((el) => ({
          outline: getComputedStyle(el).outline,
          style: getComputedStyle(el).outlineStyle,
          shadow: getComputedStyle(el).boxShadow,
          color: getComputedStyle(el).outlineColor,
        }));
        if (label === 'link' || label === 'settings-panel') {
          const ring = await page.evaluate(() => {
            const probe = document.createElement('span');
            probe.style.color = 'var(--focus-color)';
            document.body.append(probe);
            const color = getComputedStyle(probe).color;
            probe.remove();
            return color;
          });
          expect.soft(keyboard.color).toBe(ring);
        }
        expect
          .soft(keyboard.style, `${theme} keyboard ${label}: ${keyboard.outline}`)
          .not.toBe('auto');
        expect
          .soft(
            keyboard.style !== 'none' || keyboard.shadow !== 'none',
            `${theme} keyboard ${label} retains focus cue`,
          )
          .toBe(true);
      }
    }
    await page.emulateMedia({ forcedColors: 'active' });
    for (const field of await fields.all()) {
      const label = await field.getAttribute('data-case');
      await focusForKeyboardCue(field, label);
      const style = await field.evaluate((el) => ({
        outline: getComputedStyle(el).outlineStyle,
        shadow: getComputedStyle(el).boxShadow,
      }));
      expect
        .soft(
          style.outline !== 'none' || style.shadow !== 'none',
          `forced colors ${label}`,
        )
        .toBe(true);
    }
  } finally {
    await app.close();
  }
});
