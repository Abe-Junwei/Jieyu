// @vitest-environment jsdom
import { QingEmptyContext } from '../components/QingEmpty';
import { beforeAll, afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { CenterSnapshot } from '../desktop/projectCenterTypes';
import { DesktopProjectCenterPage } from './DesktopProjectCenterPage';
import { SettingsBackupList } from './DesktopSettingsBackups';
import { centerBackupTime } from './DesktopProjectCenterItems';
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);
it('keeps the source confirmation after a nonempty target and exposes the corrected restored copy', async () => {
  const snapshot: CenterSnapshot = {
    projects: [
      {
        key: 'source',
        projectId: 'p',
        location: '/field/project',
        title: { und: 'Field project' },
        status: 'ready',
        backupStatus: 'ready',
        deleted: [],
        backups: [
          {
            id: 'b',
            kind: 'backup',
            title: { und: '2026-12-05' },
            retainUntil: null,
            createdAt: '2026-12-05T01:42:18Z',
          },
        ],
      },
    ],
  };
  let rejected = false;
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopCall: async () => null,
    desktopMediaUrl: async () => ({ url: '' }),
    projectCenter: async (request) => {
      if (request.action === 'list') return { status: 'listed', snapshot };
      if (request.action === 'restore-backup') {
        if (!rejected) {
          rejected = true;
          return {
            status: 'rejected',
            reason: 'destination-not-empty',
            folder: '/downloads/nonempty',
          };
        }
        snapshot.lastRestore = {
          token: 'copy',
          folder: '/downloads/empty',
          projectKey: 'source',
          backupId: 'b',
        };
        return { status: 'restored', token: 'copy', folder: '/downloads/empty' };
      }
      throw new Error('unexpected operation');
    },
  };
  render(
    <LocaleProvider locale="en-US">
      <MemoryRouter>
        <SettingsBackupList host={host} onClose={() => undefined} />
      </MemoryRouter>
    </LocaleProvider>,
  );
  const restore = await screen.findByRole('button', { name: 'Restore as a copy' });
  const filterOptions = within(
    screen.getByRole('combobox', { name: 'Filter projects' }),
  ).getAllByRole('option');
  expect(filterOptions.map((option) => option.textContent)).toEqual([
    'All projects',
    'Field project',
  ]);
  fireEvent.click(restore);
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Choose empty folder…' }),
  );
  const error = await screen.findByRole('dialog', { name: 'The selected folder is not empty' });
  expect(within(error).getByRole('alert')).toHaveTextContent('Restoration has not started');
  expect(
    screen.queryByText('The result could not be confirmed. Refresh and check before acting again.'),
  ).toBeNull();
  fireEvent.click(within(error).getByRole('button', { name: 'Choose another folder…' }));
  expect(
    await screen.findByRole('heading', { name: 'Backup restored. Your copy is ready' }),
  ).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Open restored copy' })).toHaveClass(
    'panel-button--primary',
  );
  expect(screen.getAllByRole('heading', { name: 'Field project' }).length).toBeGreaterThan(0);
});

it('labels actual snapshot generation time with seconds and explains old missing timestamps', () => {
  const item = {
    id: 'b',
    kind: 'backup' as const,
    title: { und: '2026-12-05' },
    retainUntil: null,
    createdAt: '2026-12-05T01:42:18Z',
  };
  expect(centerBackupTime(item, 'en-US')).toContain('Snapshot created:');
  expect(centerBackupTime(item, 'en-US')).toMatch(/\d{2}:\d{2}:18/);
  expect(centerBackupTime({ ...item, createdAt: null }, 'en-US')).toBe(
    '2026-12-05 · Exact creation time unavailable',
  );
});

it.each([
  ['recycle', 'trash'],
  ['backups', 'backup'],
] as const)('keeps the project filter reversible for empty Qing %s', async (tool, scene) => {
  const snapshot: CenterSnapshot = {
    projects: [
      {
        key: 'source',
        projectId: 'p',
        location: '/field/project',
        title: { und: 'Field project' },
        status: 'ready',
        backupStatus: 'ready',
        deleted: [],
        backups: [],
      },
    ],
  };
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopCall: async () => null,
    desktopMediaUrl: async () => ({ url: '' }),
    projectCenter: async () => ({ status: 'listed', snapshot }),
  };
  const { container } = render(
    <LocaleProvider locale="en-US">
      <MemoryRouter>
        <QingEmptyContext.Provider value={true}>
          {tool === 'backups' ? (
            <SettingsBackupList host={host} onClose={() => undefined} />
          ) : (
            <DesktopProjectCenterPage host={host} tool={tool} onOpened={() => undefined} />
          )}
        </QingEmptyContext.Provider>
      </MemoryRouter>
    </LocaleProvider>,
  );
  await screen.findByRole('option', { name: 'Field project' });
  const filter = screen.getByRole('combobox', { name: 'Filter projects' });
  expect(container.querySelector('[data-qing-empty]')).toHaveAttribute('data-qing-empty', scene);
  fireEvent.change(filter, { target: { value: 'source' } });
  fireEvent.click(screen.getByRole('button', { name: 'View all projects' }));
  expect(filter).toHaveValue('');
});
