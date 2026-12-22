import { expect } from '@playwright/test';
import {
  chosenSessionId,
  clipLayer,
  desktopCall,
  launch,
  rememberChosenSession,
  stubFolderDialog,
} from './project-flow.fixtures';

// The desktop test TypeScript config deliberately stubs Electron's DOM types.
type Item = { types: readonly string[]; getType: (type: string) => Promise<unknown> };
type ClipboardHost = {
  ClipboardItem: new (data: Record<string, unknown>) => Item;
  clipboard: {
    read(): Promise<Item[]>;
    write(items: Item[]): Promise<void>;
    readText(): Promise<string>;
    writeText(text: string): Promise<void>;
    clear(): void;
  };
};

const sample = 'sha ʃa e\u0301';
export const mixedSource = `one ${sample} ${sample}`;
export const mixedOutput = 'wʌn ʃa ʃa e\u0301 ʃa ʃa e\u0301';

export async function editMixedText(folder: string) {
  const app = await launch('conversion-edit', undefined, undefined, undefined, 'zh-CN');
  try {
    await stubFolderDialog(app, folder);
    await rememberChosenSession(app);
    const page = await app.firstWindow();
    await page
      .locator('main')
      .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
      .click();
    await expect(page.getByText('Clip', { exact: true }).first()).toBeVisible();
    const session = await chosenSessionId(app);
    const { layerId } = await clipLayer(page, session);
    const list = () =>
      desktopCall<{ id: string; text: string }[]>(page, session, 'units.list', { layerId });
    const id = (await list()).find((row) => row.text === 'one')!.id;
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    const card = page.locator(
      `.desktop-tx-lane[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${id}"]`,
    );
    const editor = card.locator('.timeline-annotation-input');
    await card.click();
    await expect(card).toHaveClass(/timeline-annotation-selected/);
    if (!(await editor.isVisible())) await card.click();
    await editor.press('ControlOrMeta+a');
    await page.keyboard.type(`one ${sample} `);
    await expect(editor).toHaveValue(`one ${sample} `);
    // Keep clipboard contents in Electron, out of the test log and trace.
    const restore = await app.evaluateHandle(async (main, text) => {
      const { clipboard, ClipboardItem } = main as unknown as ClipboardHost;
      const before = await clipboard.read();
      // Electron cannot round-trip some native formats. Leave the clipboard untouched.
      if (before.some((item) => item.types.length === 0)) return null;
      const snapshot = await Promise.all(
        before.map(
          async (item) =>
            new ClipboardItem(
              Object.fromEntries(
                await Promise.all(
                  item.types.map(async (type) => [type, await item.getType(type)] as const),
                ),
              ),
            ),
        ),
      );
      await clipboard.writeText(text);
      return async () => {
        if ((await clipboard.readText()) !== text) return;
        if (snapshot.length) await clipboard.write(snapshot);
        else clipboard.clear();
      };
    }, sample);
    try {
      if (await restore.evaluate((reset) => reset === null)) {
        console.info('Mixed text via insertText. Native clipboard formats cannot be restored.');
        await page.keyboard.insertText(sample);
      } else {
        await editor.press('ControlOrMeta+v');
      }
      await expect(editor).toHaveValue(mixedSource);
    } finally {
      await restore.evaluate((reset) => reset?.());
      await restore.dispose();
    }
    await editor.blur();
    await expect
      .poll(async () => (await list()).find((row) => row.id === id)?.text)
      .toBe(mixedSource);
    return { session, id };
  } finally {
    await app.close();
  }
}
