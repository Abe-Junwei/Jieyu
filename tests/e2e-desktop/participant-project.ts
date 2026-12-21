import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { stubFolderDialog } from './project-flow.fixtures';

export async function createParticipantProject(
  app: ElectronApplication,
  page: Page,
  parent: string,
  zh: boolean,
) {
  const title = zh ? '新建项目' : 'New project';
  await page
    .locator('.desktop-recent-projects')
    .getByRole('button', { name: title, exact: true })
    .click();
  const form = page.getByRole('dialog', { name: title });
  await form.getByLabel(zh ? '项目名称（必填）' : 'Project name (required)').fill('Fieldwork');
  await stubFolderDialog(app, parent);
  await form.getByRole('button', { name: zh ? '选择位置…' : 'Choose location…' }).click();
  for (const role of zh
    ? ['对象语言（至少一种）', '工作语言（至少一种）']
    : ['Object languages (at least one)', 'Working languages (at least one)']) {
    const picker = form.getByRole('combobox', { name: role, exact: true });
    const english = zh ? '英语' : 'English';
    await picker.fill(english);
    await form.getByRole('option', { name: english, exact: true }).click();

    await form.locator('.creation-language-popover').getByRole('button').last().click();
  }
  await form.getByRole('button', { name: zh ? '创建项目' : 'Create project', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Fieldwork', exact: true })).toBeVisible();
}

export async function chooseProjectInfoTab(page: Page, tab: 'people' | 'basic') {
  const navigation = page.locator(`.info-heading select:visible, #project-info-${tab}-tab:visible`);
  await expect(navigation).toBeVisible();
  if (await navigation.evaluate((el) => el.tagName === 'SELECT'))
    await navigation.selectOption(tab);
  else await navigation.click();
}
