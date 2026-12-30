import type { ParticipantDetail } from '../../src/db/desktop/participantTypes';
import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { desktopCall, restoreStartupSession, stubFolderDialog } from './project-flow.fixtures';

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

export async function checkReopenedDates(app: ElectronApplication, speakerId: string) {
  const reopened = await app.firstWindow();
  await (await app.browserWindow(reopened)).evaluate((w) => w.setContentSize(1560, 960));
  await expect(reopened.getByRole('heading', { name: 'Fieldwork', exact: true })).toBeVisible();
  const restored = await restoreStartupSession(reopened);
  const read = await desktopCall<ParticipantDetail>(reopened, restored, 'participants.detail', {
    id: speakerId,
  });
  expect(read.data.fields).toMatchObject({ birthDate: '1987-06', consentDate: '2026-06' });
  await reopened.getByRole('button', { name: /^(项目信息|Project details)$/ }).click();
  await chooseProjectInfoTab(reopened, 'people');
  await reopened
    .locator('.info-workspace .directory-choice')
    .filter({ hasText: 'Nima' })
    .first()
    .click();
  await expect(reopened.getByLabel(/^(出生日期|Date of birth)$/)).toHaveValue('1987-06');
  await expect(reopened.locator('.participant-age')).toHaveText(/约|About/);
  const consent = reopened
    .locator('.participant-content summary')
    .filter({ hasText: /知情同意与授权|Consent and permissions/ });
  if (!(await consent.locator('..').evaluate((e) => e.hasAttribute('open')))) await consent.click();
  await expect(reopened.getByLabel(/^(确认日期|Confirmation date)$/)).toHaveValue('2026-06');
}
