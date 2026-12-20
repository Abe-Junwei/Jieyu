import { readFileSync } from 'node:fs';
import { expect, test, type Locator } from '@playwright/test';
import { launch } from './project-flow.fixtures';
import { capturePanelThemes } from './panel-theme-capture';

async function token(control: Locator, property: string, value: string) {
  const expected = await control.evaluate(
    (element, [name, css]) => {
      const probe = document.createElement('span');
      probe.style.setProperty(name, css);
      element.after(probe);
      const resolved = getComputedStyle(probe).getPropertyValue(name);
      probe.remove();
      return resolved;
    },
    [property, value] as const,
  );
  await expect(control).toHaveCSS(property, expected);
}

// Sample page overrides independently of route loading, including legacy styles.
// These are declaration swatches. The controls below exercise the actual desktop cascade.
const samples: [string, string, string][] = [
  ['ai-hub', '.waveform-zoom-slider', 'accent-color'],
  ['collaboration-sync-surface', '.app-collaboration-sync-badge.is-syncing', 'border-color'],
  ['components/orthography-builder', '.orthography-builder-hint', 'color'],
  [
    'foundation/language-asset-section-contract',
    '.la-shell :is(.ob-list-item-active',
    'border-color',
  ],
  ['foundation/media-controls', '.waveform-gain-slider', 'accent-color'],
  ['foundation/panel-primitives', '.panel-edge-nav-btn:focus-visible', 'outline'],
  ['foundation/waveform-display', '.waveform-analysis-hotspot-line', 'stroke'],
  ['global', '.spinner', 'border-top-color'],
  ['pages/ai-chat-window', '.transcription-chat-window-trigger-dot', 'background'],
  ['pages/ai-sidebar-shell', '.transcription-ai-panel-toggle:focus-visible', 'outline'],
  ['pages/annotation-workspace', '.annotation-igt-line-drop', 'background'],
  ['pages/feature-availability', '.feature-availability-badge', 'color'],
  ['pages/language-metadata-workspace', '.lm-chip', 'background'],
  ['pages/lexicon-workspace', '.lexicon-workspace-hit-link:focus-visible', 'outline'],
  ['pages/orthography-bridge-workspace', '.ob-filter-toggle .btn-active', 'background'],
  ['pages/orthography-manager-panel', '.om-shell .om-list .om-list-item:hover', 'background'],
  ['pages/timeline/time-ruler', '.time-ruler-lane-toggle:hover', 'background'],
  ['pages/timeline/timeline-annotation', '.timeline-annotation-overlap-cycle-badge', 'color'],
  ['pages/timeline/timeline-axis-status', '.timeline-axis-status-strip--info', 'background'],
  ['pages/timeline/timeline-lane-label', '.timeline-lane-timebase-badge', 'background'],
  ['pages/timeline/timeline-lane', '.timeline-lane-flash .timeline-lane-label', 'color'],
  ['pages/timeline/timeline-layout', '.timeline-lane-drop-indicator', 'background'],
  ['pages/timeline/timeline-paired-reading', '.timeline-paired-reading-note-icon', 'color'],
  [
    'pages/timeline/timeline-text-item',
    '.timeline-text-item-saving .timeline-text-item-status-dot',
    'background',
  ],
  ['pages/transcription-layout', '.video-preview-resize-handle:hover', 'background'],
  ['pages/transcription-toolbar', '.speed-select:focus-visible', 'border-color'],
  ['pages/transcription-waveform', '.waveform-note-indicator-icon', 'color'],
  ['panels/action-dialogs', '.layer-action-dialog-auto-linked-hint', 'color'],
  ['panels/ai-chat-composer', '.ai-chat-composer-voice-entry-btn.is-active', 'color'],
  ['panels/ai-chat-thread', '.ai-citation-marker', 'color'],
  ['panels/analysis-panel', '.transcription-analysis-acoustic-tone-line-f0', 'stroke'],
  ['panels/layer-list', '.transcription-side-pane-item-flash', 'background'],
  ['panels/note-panel', '.note-panel-edit-trigger:hover', 'background'],
  ['panels/note-popover', '.note-popover-tag-comment', 'color'],
  ['panels/pdf-preview-embed', '.transcription-pdf-preview-header', 'background'],
  ['panels/undo-history', '.transcription-undo-chip', 'background'],
];

test('shared control colors follow Paper in both themes', async () => {
  const app = await launch('control-colors');
  try {
    const page = await app.firstWindow();
    await expect(page.locator('main')).toBeVisible();
    // Render the same state combinations with the desktop bundle and its normal cascade.
    await page.evaluate(() => {
      const panel = document.createElement('section');
      panel.id = 'color-samples';
      panel.style.cssText =
        'position:fixed;inset:20px auto auto 20px;z-index:99999;display:grid;gap:12px;padding:20px;width:380px;background:var(--surface-panel)';
      panel.innerHTML = `
        <button class="btn">Default</button>
        <div class="layer-action-dialog"><button class="panel-button panel-button--primary">Save</button></div>
        <div><button class="icon-btn icon-btn-active">T</button> <input type="checkbox" checked aria-label="Enabled"></div>
        <button class="context-menu-item"><span class="context-menu-item-selection-dot context-menu-item-selection-selected"></span>Selected</button>
        <input type="search" class="context-menu-search-input" placeholder="Search">
        <div class="dialog-field"><input class="panel-input" aria-invalid="true" value="Invalid"></div>
        <p class="panel-feedback panel-feedback--info">Information</p>
        <p class="panel-feedback panel-feedback--warn">Warning</p>
        <p class="panel-feedback panel-feedback--error">Error</p>`;
      document.body.append(panel);
    });
    const panel = page.locator('#color-samples');
    const menu = panel.locator('.context-menu-item');
    const search = panel.locator('input[type=search]');
    const save = panel.locator('.panel-button');
    await panel.evaluate(
      (el, entries) => {
        const grid = document.createElement('div');
        grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:6px';
        for (const { file, selector, property, source } of entries) {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync(source);
          const rule = Array.from(sheet.cssRules).find(
            (item): item is CSSStyleRule =>
              item instanceof CSSStyleRule &&
              item.selectorText.startsWith(selector) &&
              !!item.style.getPropertyValue(property),
          );
          if (!rule) throw Error(file + ' missing ' + selector + ' ' + property);
          const swatch = document.createElement('span');
          swatch.title = file + ' ' + selector;
          swatch.style.cssText = 'height:10px;display:block';
          const value = rule.style.getPropertyValue(property).replace(/^1.5px solid /, '');
          swatch.style.background = value;
          grid.append(swatch);
        }
        el.append(grid);
      },
      samples.map(([file, selector, property]) => ({
        file,
        selector,
        property,
        source: readFileSync('src/styles/' + file + '.css', 'utf8'),
      })),
    );
    for (const theme of ['light', 'dark']) {
      await page.locator('html').evaluate((el, mode) => el.setAttribute('data-theme', mode), theme);
      const unresolved = await panel
        .locator('span[title]')
        .evaluateAll((nodes) =>
          nodes
            .filter((node) => getComputedStyle(node).backgroundColor === 'rgba(0, 0, 0, 0)')
            .map((node) => node.getAttribute('title')),
        );
      expect(unresolved).toEqual([]);
      await page.mouse.move(0, 0);
      await token(panel.locator('.btn'), 'background-color', 'var(--surface-panel)');
      await token(panel.locator('.btn'), 'color', 'var(--text-primary)');
      await token(save, 'background-color', 'var(--action-solid)');
      await token(save, 'color', 'var(--text-on-action)');
      await save.hover();
      await token(save, 'background-color', 'var(--action-hover)');
      await token(panel.locator('.icon-btn'), 'color', 'var(--mark-secondary)');
      await token(panel.locator('.icon-btn'), 'background-color', 'var(--brand-tint)');
      await token(panel.locator('[type=checkbox]'), 'background-color', 'var(--brand-solid)');
      await token(panel.locator('.panel-feedback--info'), 'color', 'var(--text-primary)');
      await token(panel.locator('.panel-feedback--info'), 'background-color', 'var(--gray-3)');
      await token(panel.locator('.panel-feedback--warn'), 'color', 'var(--state-warning-text)');
      await token(panel.locator('.panel-feedback--error'), 'color', 'var(--state-danger-text)');
      await menu.hover();
      await token(menu.locator('span'), 'background-color', 'var(--theme-accent-solid)');
      await page.keyboard.press('Shift');
      await menu.focus();
      await token(menu, 'outline', '1.5px solid var(--focus-color)');
      await expect(menu).toHaveCSS('outline-offset', '-1.5px');
      await page.keyboard.press('Tab');
      await expect(search).toBeFocused();
      await token(search, 'border-left-color', 'var(--text-secondary)');
      await token(search, 'box-shadow', '0 0 0 3px var(--focus-ring-soft)');
      await page.keyboard.press('Tab');
      await expect(panel.locator('[aria-invalid]')).toBeFocused();
      await token(panel.locator('[aria-invalid]'), 'border-left-color', 'var(--state-danger-text)');
    }
    await search.focus();
    await capturePanelThemes(panel, 'control-colors');
    await page.emulateMedia({ forcedColors: 'active' });
    await expect(search).toHaveCSS('outline-style', 'solid');
  } finally {
    await app.close();
  }
});
