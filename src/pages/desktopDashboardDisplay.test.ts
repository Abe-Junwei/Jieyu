import { expect, it } from 'vitest';
import { projectPathLabel } from './desktopDashboardDisplay';
it('expands indistinguishable suffixes while keeping ordinary project paths compact', () => {
  const locations = ['/field/trip/project', '/backups/trip/project', '/other/notes'];
  expect(projectPathLabel(locations[0]!, locations)).toBe('field / trip / project');
  expect(projectPathLabel(locations[1]!, locations)).toBe('backups / trip / project');
  expect(projectPathLabel(locations[2]!, locations)).toBe('other / notes');
  expect(projectPathLabel('C:\\field\\project', ['D:\\field\\project'])).toBe(
    'C: / field / project',
  );
});
