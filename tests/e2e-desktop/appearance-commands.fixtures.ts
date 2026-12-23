import { expect, test, type Locator, type Page } from '@playwright/test';

// Only synthetic projects. Reach the control by its real keyboard route, without locator.focus().
export function keys(page: Page) {
  const press = (key: string) => page.keyboard.press(key);
  const dialog = page.getByRole('dialog').last();
  const clip = page.getByRole('button', { name: 'Clip', exact: true });
  const go = async (target: Locator, key = 'Tab') => {
    await expect(target).toBeVisible({ timeout: 4000 });
    const path = [];
    for (let i = 0; i < 70; i++) {
      if (await target.evaluate((el) => el === document.activeElement)) {
        await expect(target).toBeInViewport();
        return;
      }
      await press(key);
      path.push(
        await page.evaluate(
          () =>
            document.activeElement?.getAttribute('aria-label') ||
            document.activeElement?.textContent?.trim().slice(0, 14),
        ),
      );
    }
    throw Error('Keyboard unreachable: ' + target + ' ' + path.slice(-26).join('|'));
  };
  const open = async (target: Locator, key = 'Tab') => {
    await go(target, key);
    await press('Enter');
  };
  const shot = async (name: string) => {
    await page.screenshot({
      path: test.info().outputPath(name + '.png'),
      animations: 'disabled',
      scale: 'css',
    });
  };
  const inspect = async (name: string) => {
    await expect(dialog).toBeVisible({ timeout: 4000 });
    await press('Tab');
    await expect
      .poll(() => dialog.evaluate((el) => el.contains(document.activeElement)), { timeout: 1500 })
      .toBe(true);
    await press('Shift+Tab');
    await expect
      .poll(() => dialog.evaluate((el) => el.contains(document.activeElement)), { timeout: 1500 })
      .toBe(true);
    await shot(name);
  };
  const close = async () => {
    await press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 2000 });
  };
  const menu = async (target: Locator) => {
    await go(target);
    await press('Shift+F10');
    await expect(page.getByRole('menuitem').first()).toBeVisible({ timeout: 3000 });
  };
  const item = (name: RegExp) => open(page.getByRole('menuitem', { name }).first(), 'ArrowDown');
  const timeline = async () => {
    await open(clip);
    await expect(page.locator('.desktop-tx-play')).toBeEnabled();
  };
  const paired = async () => {
    await timeline();
    await open(page.locator('.desktop-rail-subnav__item').last());
    const cell = page.locator('button.desktop-paired-reading__cell').first();
    await go(cell);
    return cell;
  };
  return { press, dialog, clip, go, open, shot, inspect, close, menu, item, timeline, paired };
}

export async function confirmEdit(
  page: Page,
  keyboard: ReturnType<typeof keys>,
  command: 'split' | 'merge',
) {
  const { open, dialog, press, shot } = keyboard;
  const cards = page.locator('.timeline-annotation');
  await expect(cards).toHaveCount(2);
  await press(command === 'split' ? 'ControlOrMeta+Shift+s' : 'ControlOrMeta+m');
  if (command === 'merge') await open(dialog.getByRole('button', { name: /^(Merge|合并)$/ }));
  const count = command === 'split' ? 3 : 1;
  await expect(cards).toHaveCount(count, { timeout: 4000 });
  await expect(dialog).toHaveCount(0, { timeout: 4000 });
  if (command === 'split') {
    await expect(cards.first()).toContainText('one');
    await expect(cards.nth(1)).not.toContainText('one');
    await expect(cards.last()).toContainText('two');
  }
  await shot(command + '-done');
  await press('ControlOrMeta+z');
  await expect(cards).toHaveCount(2, { timeout: 4000 });
  await expect(cards.first()).toContainText('one');
  await expect(cards.last()).toContainText('two');
  await press('ControlOrMeta+Shift+z');
  await expect(cards).toHaveCount(count, { timeout: 4000 });
}

export async function chooseAppearance(page: Page, appearance: 'ink' | 'qing') {
  const { open, go, press, close } = keys(page);
  if (appearance === 'ink') {
    await open(page.getByRole('button', { name: /^(设置|Settings)$/ }));
    await go(page.locator('.desktop-palette input[value="qing"]'));
    await press('ArrowLeft');
    await expect(page.locator('.desktop-palette input[value="ink"]')).toBeChecked();
    await close();
    await expect(page.locator('html')).not.toHaveAttribute('data-appearance', 'qing');
  } else await expect(page.locator('html')).toHaveAttribute('data-appearance', 'qing');
}

export async function editPaired(
  page: Page,
  { paired, press, shot, go, inspect, close }: ReturnType<typeof keys>,
  appearance: 'ink' | 'qing',
) {
  await chooseAppearance(page, appearance);
  const outline = appearance === 'qing' ? 'solid' : 'none';
  const cell = await paired();
  await press('F2');
  const editor = page.locator('textarea:focus');
  await expect(editor).toHaveValue('one', { timeout: 3000 });
  await press('ControlOrMeta+a');
  await page.keyboard.type('draft');
  await press('Escape');
  await expect(cell).toHaveText('one');
  await expect(cell).toBeFocused();
  await expect(cell).toHaveCSS('outline-style', outline, { timeout: 1500 });
  await shot('cancel-edit');
  await press('Enter');
  await expect(editor).toHaveValue('one');
  await press('ControlOrMeta+a');
  await page.keyboard.type('revised');
  await shot('edit');
  await press('Enter');
  await expect(cell).toHaveText('revised');
  await expect(cell).toBeFocused();
  await expect(cell).toHaveCSS('outline-style', outline, { timeout: 1500 });
  await shot('saved');
  await press('Shift+Tab');
  await press('Tab');
  await expect(cell).toBeFocused();
  await expect(cell).toHaveCSS('outline-style', 'solid');
  await shot('return');
  await press('ControlOrMeta+z');
  await expect(cell).toHaveText('one', { timeout: 4000 });
  await press('ControlOrMeta+Shift+z');
  await expect(cell).toHaveText('revised', { timeout: 4000 });
  await shot('redo');
  await go(cell);
  await press('Delete');
  await inspect('delete');
  await close();
  await expect(cell).toHaveText('revised');
}
