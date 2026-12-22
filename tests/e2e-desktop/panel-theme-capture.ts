import { expect, test, type Locator } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

/** Chromium snaps both outline width and inset to device pixels. */
export async function expectPanelFocus(target: Locator, inset: boolean, video = false) {
  const ring = await target.evaluate(
    (el, options) => {
      const probe = document.createElement('span');
      probe.style.outline = options.video
        ? '1.5px solid var(--video-foreground)'
        : '1.5px solid var(--focus-color)';
      probe.style.outlineOffset = options.inset ? '-1.5px' : '2px';
      el.ownerDocument.body.append(probe);
      const { outline, outlineOffset } = getComputedStyle(probe);
      probe.remove();
      return { outline, outlineOffset };
    },
    { inset, video },
  );
  await expect(target).toHaveCSS('outline', ring.outline);
  await expect(target).toHaveCSS('outline-offset', ring.outlineOffset);
}

/** Capture a live panel at a stable point in an existing desktop interaction. */
export async function capturePanelThemes(
  panel: Locator,
  scope: string,
  focused?: { target: Locator; inset: boolean; video?: boolean },
) {
  if (process.env.JIEYU_PANEL_THEME_AUDIT !== '1') return;
  const auditScopes = process.env.JIEYU_PANEL_THEME_SCOPE?.split(',');
  if (auditScopes && !auditScopes.includes(scope)) return;
  await expect(panel).toBeVisible();
  const page = panel.page();
  const root = page.locator('html');
  const previous = await root.getAttribute('data-theme');
  try {
    for (const theme of ['light', 'dark'] as const) {
      await root.evaluate((el, value) => el.setAttribute('data-theme', value), theme);
      const base = test.info().outputPath(`panel-${scope}-${theme}`);
      if (focused) {
        await expect(focused.target).toBeFocused();
        await expectPanelFocus(focused.target, focused.inset, focused.video);
      }
      await panel.screenshot({ path: `${base}.png`, animations: 'disabled', scale: 'css' });
      const geometry = await panel.evaluate((el) => {
        const panelBox = el.getBoundingClientRect();
        return Array.from(el.querySelectorAll('input, select, textarea, .dialog-field-label'))
          .filter((node) => node.getClientRects().length > 0)
          .map((node) => {
            const rect = node.getBoundingClientRect();
            const style = getComputedStyle(node);
            return {
              control: node.tagName.toLowerCase(),
              type: node.getAttribute('type'),
              shared: node.matches(
                '.input, .panel-input, .select-caret, .dialog-field-label, .dialog-field *',
              ),
              x: rect.x - panelBox.x,
              width: rect.width,
              height: rect.height,
              paddingInlineStart: style.paddingInlineStart,
              paddingInlineEnd: style.paddingInlineEnd,
              backgroundImage: style.backgroundImage,
              fontSize: style.fontSize,
              color: style.color,
              background: style.backgroundColor,
            };
          });
      });
      await writeFile(`${base}.json`, JSON.stringify(geometry, null, 2));
      if (process.env.JIEYU_PANEL_FOCUS_AUDIT === '1') {
        // Enter keyboard modality without moving the tab stop or changing a field value.
        await page.keyboard.press('Shift');
        const focus = await panel.evaluate(async (el, activeOnly) => {
          const previous = document.activeElement;
          const controls = activeOnly
            ? [document.activeElement as HTMLElement]
            : el.querySelectorAll<HTMLElement>('input, select, textarea, button, [tabindex]');
          const probe = document.createElement('span');
          probe.style.outline = '1.5px solid var(--focus-color)';
          probe.style.outlineOffset = '-1.5px';
          document.body.append(probe);
          const { outline: expected, outlineOffset: inset } = getComputedStyle(probe);
          probe.remove();
          const results = [];
          for (const node of controls) {
            if (
              !node.getClientRects().length ||
              node.matches(':disabled, [inert] *') ||
              node.closest('details:not([open]) > :not(summary)') ||
              (!activeOnly && node.tabIndex < 0)
            )
              continue;
            node.focus({ preventScroll: true });
            // Even reduced motion keeps a short transition on checkboxes.
            if (node.matches('input[type="checkbox"]'))
              await new Promise<void>((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
              );
            const style = getComputedStyle(node);
            results.push({
              tag: node.tagName,
              className: node.className,
              type: node.getAttribute('type'),
              focused: document.activeElement === node,
              visible: node.matches(':focus-visible'),
              outline: style.outline,
              offset: style.outlineOffset,
              expected: node.matches(
                '.panel-button, .icon-btn, input[type="checkbox"], input[type="radio"]',
              )
                ? expected
                : undefined,
              expectedOffset: node.matches('button.directory-tree-toggle')
                ? inset
                : node.matches('.project-info-page .desktop-tabs-underline button')
                  ? '-4px'
                  : '2px',
              shadow: style.boxShadow,
              invalid: node.getAttribute('aria-invalid'),
            });
          }
          if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
          return results;
        }, Boolean(focused));
        await writeFile(`${base}.focus.json`, JSON.stringify(focus, null, 2));
        const missing = focus.filter(
          (control) =>
            !control.focused ||
            !control.visible ||
            (control.expected &&
              (control.outline !== control.expected ||
                control.offset !== control.expectedOffset)) ||
            (control.outline.includes('none') && control.shadow === 'none'),
        );
        expect(missing, `${scope} (${theme}) controls without keyboard focus cues`).toEqual([]);
      }
    }
  } finally {
    await root.evaluate((el, value) => {
      if (value === null) el.removeAttribute('data-theme');
      else el.setAttribute('data-theme', value);
    }, previous);
  }
}
