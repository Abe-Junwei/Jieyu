// @vitest-environment jsdom
import { QingEmptyContext } from '../components/QingEmpty';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { readOpenedProjects, trackOpenedProjectSession } from '../desktop/openProjectSession';
import { RecentProjectsStore, type RecentProject } from '../desktop/skeleton/recentProjects';
import { MemoryRouter } from 'react-router-dom';
import { featureFlags } from '../ai/config/featureFlags';
import { subscribeProjectClose } from '../desktop/projectClose';
import { DesktopRecentProjectsPage } from './DesktopRecentProjectsPage';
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
      actions={actions}
      currentPath={null}
      projectId=""
      title=""
      onCreate={() => undefined}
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

it('restores focus after repeated main panel retry failures and recovery', async () => {
  let attempts = 0;
  const api = host({
    listRecentProjects: async () => {
      if (++attempts < 3) throw new Error('temporary');
      return { status: 'ok', entries: await store.list() };
    },
  });
  const opened = vi.fn();
  function Main() {
    const actions = useDesktopRecentProjectsController(api, opened);
    return <DesktopRecentProjectsPage actions={actions} onCreate={vi.fn()} />;
  }
  render(
    <LocaleProvider locale="en-US">
      <ToastProvider>
        <MemoryRouter>
          <Main />
        </MemoryRouter>
      </ToastProvider>
    </LocaleProvider>,
  );
  const button = await screen.findByRole('button', { name: 'Retry' });
  button.focus();
  fireEvent.click(button);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Retry' })).toHaveFocus());
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(document.querySelector('[data-open-project]')).toHaveFocus());
});

it('cancels removal without changing the stored list', async () => {
  show(host());
  await screen.findByRole('button', { name: 'Field notes' });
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
  await waitFor(() => expect(screen.getByText('No recent projects')).toHaveFocus());
  expect(await new RecentProjectsStore(path.join(root, 'profile')).list()).toEqual([]);
  expect(await fs.readFile(path.join(entry.absolutePath, 'project.sqlite'), 'utf8')).toBe(
    'project bytes',
  );
});

it('shows startup failure, relocates through the row action and refreshes the persisted path', async () => {
  const moved = path.join(root, 'moved');
  await fs.rename(entry.absolutePath, moved);
  trackOpenedProjectSession(entry);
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
  expect(action.getAttribute('aria-description')).toContain('Field notes');
  fireEvent.click(action);
  await waitFor(() => expect(document.querySelector('.transcription-toast')).toBeNull());
  const movedPath = await fs.realpath(moved);
  await waitFor(async () => expect((await store.list())[0]?.absolutePath).toBe(movedPath));
  expect(readOpenedProjects().map((project) => project.absolutePath)).toEqual([movedPath]);
  await screen.findByRole('button', { name: 'Field notes' });
  fireEvent.click(screen.getByRole('button', { name: 'Project actions Field notes' }));
  expect(screen.queryByRole('menuitem', { name: 'View saved location…' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Field notes' })).toHaveAttribute(
    'title',
    await fs.realpath(moved),
  );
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
  expect(screen.queryByRole('menuitem', { name: 'Open' })).toBeNull();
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

it.each([false, true])(
  'keeps project rows free of edit buttons and preserves recent actions with close enabled=%s',
  async (enabled) => {
    const previous = featureFlags.desktopProjectCloseEnabled;
    Object.assign(featureFlags, { desktopProjectCloseEnabled: enabled });
    const close = vi.fn();
    const detach = subscribeProjectClose(close);
    onTestFinished(() => {
      detach();
      Object.assign(featureFlags, { desktopProjectCloseEnabled: previous });
    });
    const other = {
      ...entry,
      absolutePath: path.join(root, 'other'),
      displayTitle: { und: 'Other project' },
    };
    const api = host();
    const opened = () => undefined;
    function OpenedProjects() {
      const actions = useDesktopRecentProjectsController(api, opened, false);
      return (
        <DesktopDashboardProjects
          actions={actions}
          projectId={entry.projectId}
          currentPath={entry.absolutePath}
          openedProjects={[entry, other]}
          title="Field notes"
          onCreate={() => undefined}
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
    const row = await screen.findByRole('button', { name: 'Other project' });
    await waitFor(() => expect(row).toBeEnabled());
    expect(screen.queryByRole('button', { name: /^Edit project / })).toBeNull();
    const current = screen.queryByRole('button', { name: 'Current project actions Field notes' });
    if (!enabled) {
      expect(current).toBeNull();
    } else {
      const otherMore = screen.getByRole('button', {
        name: 'Opened project actions Other project',
      });
      fireEvent.keyDown(row, { key: 'F10', shiftKey: true });
      const item = screen.getByRole('menuitem', { name: 'Close project' });
      expect(item).toHaveFocus();
      expect(otherMore).toHaveAttribute('aria-expanded', 'true');
      fireEvent.keyDown(item, { key: 'Escape' });
      expect(otherMore).toHaveFocus();
      expect(otherMore).toHaveAttribute('aria-expanded', 'false');
      expect(close).not.toHaveBeenCalled();
      fireEvent.contextMenu(row, { clientX: 18, clientY: 32 });
      expect(screen.getAllByRole('menuitem')).toHaveLength(1);
      fireEvent.click(screen.getByRole('menuitem', { name: 'Close project' }));
      expect(close).toHaveBeenCalledWith(
        expect.objectContaining({ entry: other, trigger: otherMore }),
      );
      fireEvent.click(current!);
      fireEvent.click(screen.getByRole('menuitem', { name: 'Close project' }));
      expect(close).toHaveBeenLastCalledWith(expect.objectContaining({ entry, trigger: current }));
    }
    expect(screen.queryByRole('button', { name: 'Recent projects actions' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Project actions Field notes' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Relocate…',
      'Remove from recent projects…',
    ]);
  },
);

it('shows Qing welcome only after a successful empty read', async () => {
  const api = host({ listRecentProjects: async () => ({ status: 'ok', entries: [] }) });
  function Main() {
    const actions = useDesktopRecentProjectsController(api, vi.fn());
    return <DesktopRecentProjectsPage actions={actions} onCreate={vi.fn()} />;
  }
  const { container } = render(
    <LocaleProvider locale="en-US">
      <ToastProvider>
        <MemoryRouter>
          <QingEmptyContext.Provider value={true}>
            <Main />
          </QingEmptyContext.Provider>
        </MemoryRouter>
      </ToastProvider>
    </LocaleProvider>,
  );
  expect(container.querySelector('[data-qing-empty]')).toBeNull();
  await screen.findByRole('heading', { name: 'No recent projects' });
  expect(container.querySelector('[data-qing-empty="welcome"]')).toBeTruthy();
  expect(container.querySelector('[data-open-project]')).toBeEnabled();
});
