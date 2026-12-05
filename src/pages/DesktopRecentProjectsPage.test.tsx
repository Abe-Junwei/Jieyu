// @vitest-environment jsdom
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { RecentProjectsStore, type RecentProject } from '../desktop/skeleton/recentProjects';
import { MemoryRouter } from 'react-router-dom';
import { DesktopDashboardProjects } from './DesktopDashboardProjects';
import { useDesktopRecentProjectsController } from './useDesktopRecentProjectsController';

let root: string;
let store: RecentProjectsStore;
let entry: RecentProject;
beforeAll(() => preloadLocaleDictionary('en-US'));
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'jieyu-recent-ui-'));
  const folder = path.join(root, 'project');
  await fs.mkdir(folder);
  await fs.writeFile(path.join(folder, 'project.sqlite'), 'project bytes');
  store = new RecentProjectsStore(path.join(root, 'profile'));
  entry = {
    projectId: 'p',
    absolutePath: folder,
    displayTitle: { und: 'Field notes' },
    lastOpenedAt: '2026-12-04T00:00:00.000Z',
  };
  entry = (await store.remember(entry))[0]!;
});
afterEach(async () => {
  cleanup();
  await fs.rm(root, { recursive: true, force: true });
});

function host(overrides: Partial<DesktopReadHost> = {}): DesktopReadHost {
  return {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    chooseExistingProject: async () => ({ cancelled: true }),
    desktopCall: async () => null,
    desktopMediaUrl: async () => ({ url: '' }),
    restoreStartupProject: async () => ({ status: 'skipped' }),
    listRecentProjects: async () => ({ status: 'ok', entries: await store.list() }),
    removeRecentProject: async (id, folder) => ({
      status: 'ok',
      entries: await store.remove(id, folder),
    }),
    ...overrides,
  };
}
function Harness({ api, opened }: { api: DesktopReadHost; opened: (id: string) => void }) {
  const actions = useDesktopRecentProjectsController(api, opened);
  return (
    <DesktopDashboardProjects
      host={api}
      actions={actions}
      currentPath={null}
      projectId=""
      title=""
      onOpened={opened}
      onCreate={() => undefined}
      onInfo={() => undefined}
      onPath={() => undefined}
    />
  );
}
function show(api: DesktopReadHost, opened: (id: string) => void = () => undefined) {
  return render(
    <LocaleProvider locale="en-US">
      <ToastProvider>
        <MemoryRouter>
          <Harness api={api} opened={opened} />
        </MemoryRouter>
      </ToastProvider>
    </LocaleProvider>,
  );
}

it('opens the shared location modal and cancels removal without changing the stored list', async () => {
  show(host());
  await screen.findByRole('button', { name: 'Field notes' });
  fireEvent.click(screen.getByRole('button', { name: 'Project actions Field notes' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'View saved location…' }));
  expect(within(screen.getByRole('dialog')).getByText(entry.absolutePath)).toBeTruthy();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Done' }));
  fireEvent.click(screen.getByRole('button', { name: 'Project actions Field notes' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from recent projects…' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  expect(await store.list()).toEqual([entry]);
});

it('confirms local removal, reads back the empty list and preserves project bytes', async () => {
  show(host());
  await screen.findByRole('button', { name: 'Field notes' });
  fireEvent.click(screen.getByRole('button', { name: 'Project actions Field notes' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from recent projects…' }));
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove recent record' }),
  );
  await screen.findByText('No recent projects');
  expect(await new RecentProjectsStore(path.join(root, 'profile')).list()).toEqual([]);
  expect(await fs.readFile(path.join(entry.absolutePath, 'project.sqlite'), 'utf8')).toBe(
    'project bytes',
  );
});

it('shows startup failure, relocates through the row action and refreshes the persisted path', async () => {
  const moved = path.join(root, 'moved');
  await fs.rename(entry.absolutePath, moved);
  show(
    host({
      restoreStartupProject: async () => ({
        status: 'failed',
        reason: 'missing',
        projectId: entry.projectId,
        absolutePath: entry.absolutePath,
      }),
      relocateRecentProject: async (id, old) => ({
        status: 'ok',
        entries: await store.relocate(id, old, moved),
      }),
    }),
  );
  const action = await screen.findByRole('button', { name: 'Relocate…' });
  expect(document.querySelector('.transcription-toast')).toHaveTextContent(
    'The project location or library is missing.',
  );
  fireEvent.click(action);
  await waitFor(() => expect(document.querySelector('.transcription-toast')).toBeNull());
  await waitFor(async () =>
    expect((await store.list())[0]?.absolutePath).toBe(await fs.realpath(moved)),
  );
  await screen.findByRole('button', { name: 'Field notes' });
  fireEvent.click(screen.getByRole('button', { name: 'Project actions Field notes' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'View saved location…' }));
  expect(within(screen.getByRole('dialog')).getByText(await fs.realpath(moved))).toBeTruthy();
});

it('does not adopt a late open result after the page unmounts', async () => {
  let resolve!: (value: { sessionId: string }) => void;
  const result = new Promise<{ sessionId: string }>((done) => {
    resolve = done;
  });
  const adopted: string[] = [];
  const view = show(host({ openRecentProject: () => result }), (id) => adopted.push(id));
  await screen.findByRole('button', { name: 'Field notes' });
  fireEvent.click(screen.getByRole('button', { name: 'Field notes' }));
  view.unmount();
  resolve({ sessionId: 'late' });
  await result;
  expect(adopted).toEqual([]);
});

it('does not attribute an obsolete startup failure to another recent entry', async () => {
  show(
    host({
      restoreStartupProject: async () => ({
        status: 'failed',
        reason: 'missing',
        projectId: 'obsolete',
        absolutePath: '/obsolete',
      }),
    }),
  );
  await screen.findByRole('button', { name: 'Field notes' });
  expect(screen.queryByRole('button', { name: 'Relocate…' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Project actions Field notes' }));
  expect(screen.getByRole('menuitem', { name: 'Open' })).toBeTruthy();
  expect(screen.getByRole('menuitem', { name: 'Relocate…' })).toBeTruthy();
});

it('adopts the existing host session on renderer reload', async () => {
  const adopted: string[] = [];
  show(
    host({ restoreStartupProject: async () => ({ status: 'skipped', sessionId: 'live' }) }),
    (id) => adopted.push(id),
  );
  await waitFor(() => expect(adopted).toEqual(['live']));
});

it('uses one opened-project menu for current and other projects and targets information correctly', async () => {
  const other = {
    ...entry,
    projectId: 'other',
    absolutePath: path.join(root, 'other'),
    displayTitle: { und: 'Other project' },
  };
  const api = host();
  const onInfo = vi.fn();
  const opened = () => undefined;
  function OpenedProjects() {
    const actions = useDesktopRecentProjectsController(api, opened, false);
    return (
      <DesktopDashboardProjects
        host={api}
        actions={actions}
        projectId={entry.projectId}
        currentPath={entry.absolutePath}
        openedProjects={[entry, other]}
        title="Field notes"
        onOpened={() => undefined}
        onCreate={() => undefined}
        onInfo={onInfo}
        onPath={() => undefined}
      />
    );
  }
  render(
    <LocaleProvider locale="en-US">
      <ToastProvider>
        <MemoryRouter>
          <OpenedProjects />
        </MemoryRouter>
      </ToastProvider>
    </LocaleProvider>,
  );
  const current = await screen.findByRole('button', {
    name: 'Current project actions Field notes',
  });
  await waitFor(() => expect(current).toBeEnabled());
  fireEvent.click(current);
  const expected = ['Open', 'Project details', 'View saved location…'];
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(expected);
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  fireEvent.contextMenu(
    screen.getByRole('button', { name: 'Other project' }).closest('.dashboard-project-row')!,
  );
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(expected);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Project details' }));
  expect(onInfo).toHaveBeenCalledWith(other);
});
