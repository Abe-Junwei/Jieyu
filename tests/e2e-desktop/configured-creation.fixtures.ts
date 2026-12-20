import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { stubFolderDialog } from './project-flow.fixtures';

/** Exercises the production forms; no bypass of the format-37 creation gate. */
export async function completeProjectCreation(
  page: Page,
  app: ElectronApplication,
  parent: string,
  title: string,
) {
  const dialog = page.getByRole('dialog', { name: /^(New project|新建项目)$/ });
  await dialog.getByLabel(/^(Project name \(required\)|项目名称（必填）)$/).fill(title);
  await stubFolderDialog(app, parent);
  await dialog.getByRole('button', { name: /^(Choose location…|选择位置…)$/ }).click();
  for (const role of [
    /^(Object languages \(at least one\)|对象语言（至少一种）)$/,
    /^(Working languages \(at least one\)|工作语言（至少一种）)$/,
  ]) {
    const input = dialog.getByRole('combobox', { name: role });
    await input.fill('English');
    await dialog.getByRole('option', { name: /^(English|英语)$/, exact: true }).click();
    await dialog.getByRole('button', { name: /^(Add 1 language|添加 1 种语言)$/ }).click();
  }
  await dialog.getByRole('button', { name: /^(Create project|创建项目)$/ }).click();
  await expect(page.getByRole('dialog', { name: /^(New transcript|新建转写稿)$/ })).toBeVisible();
  const session = await page.evaluate(async () => {
    const host = (
      window as unknown as {
        jieyuDesktop: { restoreStartupProject(): Promise<{ sessionId?: string }> };
      }
    ).jieyuDesktop;
    const result = await host.restoreStartupProject();
    if (!result.sessionId) throw new Error('created session missing');
    return result.sessionId;
  });
  await app.evaluate((_main, sessionId) => {
    (globalThis as { flowSession?: unknown }).flowSession = { sessionId };
  }, session);
  return session;
}
