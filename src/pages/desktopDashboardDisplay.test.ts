import { expect, it } from 'vitest';
import {
  dashboardTitle,
  projectPathLabel,
  sortDashboardManuscripts,
} from './desktopDashboardDisplay';
it('expands indistinguishable suffixes while keeping ordinary project paths compact', () => {
  const locations = ['/field/trip/project', '/backups/trip/project', '/other/notes'];
  expect(projectPathLabel(locations[0]!, locations)).toBe('field / trip / project');
  expect(projectPathLabel(locations[1]!, locations)).toBe('backups / trip / project');
  expect(projectPathLabel(locations[2]!, locations)).toBe('other / notes');
  expect(projectPathLabel('C:\\field\\project', ['D:\\field\\project'])).toBe(
    'C: / field / project',
  );
});

it('orders the same localized titles the Dashboard displays, including numeric and fallback names', () => {
  const a = {
    id: 'a',
    title: { 'zh-CN': '访谈 10', 'en-US': 'Interview 1' },
    createdAt: '2026-01-01',
    lastActivityAt: null,
  };
  const b = {
    id: 'b',
    title: { 'zh-CN': '访谈 2', und: 'Interview 3' },
    createdAt: '2026-01-02',
    lastActivityAt: '2026-02-03',
  };
  const c = {
    id: 'c',
    title: { other: 'Interview 3' },
    createdAt: '2026-01-03',
    lastActivityAt: null,
  };
  const items = [c, a, b];
  const sort = { field: 'name', direction: 'ascending' } as const;
  const chinese = sortDashboardManuscripts(items, sort, 'zh-CN').map(({ title }) =>
    dashboardTitle(title, 'zh-CN'),
  );
  expect(chinese).toContain('Interview 3');
  expect(chinese.indexOf('访谈 2')).toBeLessThan(chinese.indexOf('访谈 10'));
  expect(sortDashboardManuscripts(items, sort, 'en-US').map(({ id }) => id)).toEqual([
    'a',
    'b',
    'c',
  ]);
  expect(
    sortDashboardManuscripts(items, { ...sort, direction: 'descending' }, 'en-US').map(
      ({ id }) => id,
    ),
  ).toEqual(['b', 'c', 'a']);
  expect(
    sortDashboardManuscripts(items, { field: 'created', direction: 'descending' }, 'en-US').map(
      ({ id }) => id,
    ),
  ).toEqual(['c', 'b', 'a']);
  expect(
    sortDashboardManuscripts(items, { field: 'modified', direction: 'descending' }, 'en-US').map(
      ({ id }) => id,
    ),
  ).toEqual(['b', 'c', 'a']);
});
