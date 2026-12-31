// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createDesktopClient, type ParticipantRow } from '../app/desktopProjectReadPageAccess';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { projectPeople, ProjectParticipants } from './ProjectParticipants';

beforeAll(async () => {
  await preloadLocaleDictionary('en-US');
  await preloadLocaleDictionary('zh-CN');
});
afterEach(cleanup);

const translator = {
  id: 'translator',
  label: 'translator',
  builtin: 1 as const,
  materialOnly: true,
};
const directory: ParticipantRow[] = [
  { id: '1', code: 'P001', name: 'Nima', pseudonym: null, restricted: false, roles: [translator] },
  { id: '2', code: 'P002', name: null, pseudonym: null, restricted: false, roles: [] },
  { id: '3', code: 'P003', name: null, pseudonym: 'Alias', restricted: true, roles: [] },
];

function read(rows: ParticipantRow[], speakers: unknown[]) {
  const client = createDesktopClient({
    desktopCall: async (_id, method) => {
      if (method === 'participants.directory') return rows;
      if (method === 'speakers.list') return speakers;
      throw Error('unexpected ' + method);
    },
  });
  return projectPeople(client, 'session');
}

it.each(['zh-CN', 'en-US'] as const)(
  'keeps the read-only directory grouped by role origin and excludes hidden roles in %s',
  async (locale) => {
    const people = await read(directory, [
      { id: '3', name: 'Secret', gender: 'hidden', birthDate: '2000' },
      { id: '2' },
      { id: '1', gender: 'female', birthDate: '1990-06' },
    ]);
    const { container } = render(
      <LocaleProvider locale={locale}>
        <ProjectParticipants people={people} retry={vi.fn()} />
      </LocaleProvider>,
    );
    const zh = locale === 'zh-CN';
    const members = (group: string) =>
      Array.from(
        screen
          .getByText(group, { selector: 'summary' })
          .closest('details')!
          .querySelectorAll('button'),
        (row) => row.textContent,
      );
    const materials = zh ? '仅参与材料' : 'Materials only';
    const readOnly = zh ? '只读' : 'Read only';
    expect(members(zh ? '全部人员' : 'All people')).toEqual(['Nima', 'P002', 'Alias']);
    expect(members(materials)).toEqual(['Nima']);
    expect(members(zh ? '未分配角色' : 'Unassigned')).toEqual(['P002']);
    expect(container.querySelector('.info-title small')).toHaveTextContent(materials);
    expect(screen.getByText('female')).toBeVisible();
    expect(screen.getByText('1990')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Alias' }));
    expect(container.querySelector('.info-title small')?.textContent).toBe(readOnly);
    expect(container.textContent).not.toMatch(/Secret|hidden|2000/);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'secret' } });
    expect(container.querySelector('.directory-choice')).toBeNull();
  },
);

it('withholds stale private details when either projection is restricted or missing', async () => {
  const rows = ['restricted', 'missing', 'refused'].map((id) => ({
    id,
    code: id,
    name: 'Secret',
    pseudonym: null,
    restricted: false,
    roles: [translator],
  }));
  const people = await read(rows, [
    { id: 'restricted', accessRights: 'confidential', gender: 'hidden', birthDate: '2000' },
    { id: 'refused', consentStatus: 'refused', gender: 'hidden', birthDate: '2000' },
  ]);
  for (const person of people)
    expect(person).toMatchObject({ name: null, gender: null, birthYear: null });
  expect(people.slice(0, 2)).toMatchObject([
    { restricted: true, roles: [] },
    { restricted: true, roles: [] },
  ]);
});
