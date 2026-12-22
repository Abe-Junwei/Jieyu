// @vitest-environment jsdom
import { useRef } from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router-dom';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { CenterProject, ProjectCenterRequest } from '../desktop/projectCenterTypes';
import {
  forgetOpenProjectSession,
  readOpenProjectSession,
  readOpenedProjects,
  dismissOpenedProject,
} from '../desktop/openProjectSession';
import { useDesktopDraftLeaveGuard } from '../hooks/desktop/useDesktopDraftLeaveGuard';
import { SettingsBackupList } from './DesktopSettingsBackups';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  forgetOpenProjectSession();
});

function project(key: string): CenterProject {
  return {
    key,
    projectId: key,
    title: { und: 'Field' },
    location: '/' + key + '/field',
    status: 'ready',
    backupStatus: 'ready',
    deleted: [],
    backups: [
      {
        id: key,
        kind: 'backup',
        title: { und: 'snapshot' },
        retainUntil: null,
        createdAt: '2026-12-02T03:00:00Z',
      },
    ],
  };
}
function host(projectCenter: NonNullable<DesktopReadHost['projectCenter']>): DesktopReadHost {
  return {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopCall: async () => null,
    desktopMediaUrl: async () => ({ url: '' }),
    projectCenter,
  };
}
function list(api: DesktopReadHost) {
  return render(
    <LocaleProvider locale="en-US">
      <MemoryRouter>
        <SettingsBackupList host={api} onClose={() => undefined} />
      </MemoryRouter>
    </LocaleProvider>,
  );
}

it('intersects project and type, disambiguates names and resets both filters', async () => {
  const one = project('one');
  const two = project('two');
  two.backups.push({
    id: 'align',
    kind: 'backup',
    title: { und: 'pre' },
    backupType: 'source-alignment',
    backupLocation: '/snapshots/align',
    createdAt: '2026-12-04T01:00:00Z',
    retainUntil: null,
  });
  list(host(async () => ({ status: 'listed', snapshot: { projects: [one, two] } })));
  const rows = await screen.findAllByRole('article');
  expect(rows).toHaveLength(3);
  expect(rows[0]).toHaveTextContent('Pre-deletion');
  expect(screen.getByRole('option', { name: 'Field · two / field' })).toBeVisible();
  const [projects, types] = screen.getAllByRole('combobox');
  fireEvent.change(types!, { target: { value: 'source-alignment' } });
  expect(screen.getByRole('article')).toHaveTextContent('two / field');
  fireEvent.click(screen.getByRole('button', { name: 'Grid' }));
  expect(screen.getByRole('article').parentElement).toHaveAttribute('data-view', 'cards');
  fireEvent.click(within(screen.getByRole('article')).getByRole('button'));
  const confirm = screen.getByRole('dialog');
  expect(confirm).toHaveTextContent('/snapshots/align');
  expect(confirm).toHaveTextContent('latest three');
  fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
  fireEvent.change(projects!, { target: { value: 'one' } });
  expect(screen.queryByRole('article')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'View all projects' }));
  expect(types).toHaveValue('');
  expect(projects).toHaveValue('');
  expect(screen.getAllByRole('article')).toHaveLength(3);
});

it('keeps a verified result on partial failure and reloads without presenting failure as empty', async () => {
  const one = project('one');
  one.backupStatus = 'failed';
  one.status = 'missing';
  let reads = 0;
  list(
    host(async () => {
      if (++reads === 1) throw new Error('offline');
      return { status: 'listed', snapshot: { projects: [one] } };
    }),
  );
  await screen.findByRole('alert');
  expect(screen.queryByText('No backups yet')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByRole('article')).toBeVisible();
  expect(screen.getByText(/Some backups/)).toBeVisible();
  expect(screen.getByText(/Original project unavailable/)).toBeVisible();
});

it('waits for the real draft guard, preserves the copy on stay and retries only open', async () => {
  const calls: ProjectCenterRequest[] = [];
  const close = vi.fn();
  const api = host(async (input) => {
    calls.push(input);
    if (input.action === 'list')
      return {
        status: 'listed',
        snapshot: {
          projects: [],
          lastRestore: { token: 'grant', folder: '/copy', projectKey: 'one', backupId: 'one' },
        },
      };
    if (calls.length === 2) throw new Error('busy');
    return { status: 'opened', sessionId: 'new-session' };
  });
  function Workspace() {
    const draft = useRef({ unitId: 'u', text: 'dirty' });
    const guard = useDesktopDraftLeaveGuard(
      draft,
      () => false,
      () => false,
      async () => false,
    );
    return (
      <>
        <SettingsBackupList host={api} onClose={close} />
        {guard.prompt && (
          <>
            <button onClick={() => guard.finish(false)}>Stay</button>
            <button onClick={() => guard.finish(true)}>Discard</button>
          </>
        )}
      </>
    );
  }
  const router = createMemoryRouter([{ path: '*', element: <Workspace /> }], {
    initialEntries: ['/transcription'],
  });
  render(
    <LocaleProvider locale="en-US">
      <RouterProvider router={router} />
    </LocaleProvider>,
  );
  const open = await screen.findByRole('button', { name: 'Open restored copy' });
  fireEvent.click(open);
  fireEvent.click(await screen.findByText('Stay'));
  expect(calls.map((c) => c.action)).toEqual(['list']);
  expect(router.state.location.pathname).toBe('/transcription');
  expect(screen.getByText(/Restored to/)).toBeVisible();
  fireEvent.click(open);
  fireEvent.click(await screen.findByText('Discard'));
  expect(await screen.findByRole('alert')).toHaveTextContent('The restored copy did not open');
  fireEvent.click(open);
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(readOpenProjectSession()).toBe('new-session');
  expect(calls.map((c) => c.action)).toEqual(['list', 'open-restored', 'open-restored']);
  router.dispose();
});

it('keeps the new grant and project together when listing fails after restoring a different project', async () => {
  const a = project('a');
  a.title = { und: 'Original A' };
  const b = project('b');
  b.title = { und: 'Original B' };
  let restored = false;
  list(
    host(async (input) => {
      switch (input.action) {
        case 'list':
          if (restored) throw new Error('unreadable');
          return {
            status: 'listed',
            snapshot: {
              projects: [a, b],
              lastRestore: { token: 'old', folder: '/copy-a', projectKey: 'a', backupId: 'a' },
            },
          };
        case 'restore-backup':
          restored = true;
          return { status: 'restored', token: 'new', folder: '/copy-b' };
        case 'open-restored':
          if (input.token !== 'new') throw new Error('wrong token');
          return { status: 'opened', sessionId: 'b-session' };
        default:
          throw new Error('unexpected');
      }
    }),
  );
  const rows = await screen.findAllByRole('article');
  fireEvent.click(within(rows[1]!).getByRole('button'));
  fireEvent.click(screen.getByRole('button', { name: 'Choose empty folder…' }));
  expect(await screen.findByText(/Restored to \/copy-b/)).toBeVisible();
  expect(screen.getByText(/Original B ·/)).toBeVisible();
  expect(screen.queryByText(/Original A ·/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Open restored copy' }));
  await waitFor(() => expect(readOpenProjectSession()).toBe('b-session'));
  const copy = readOpenedProjects().find((p) => p.absolutePath === '/copy-b');
  expect(copy).toMatchObject({ projectId: 'b', restoredFrom: '/b/field' });
  if (copy) dismissOpenedProject(copy);
});

it('orders invalid backup dates at epoch zero without showing Invalid Date', async () => {
  const bad = project('bad');
  bad.backups[0]!.createdAt = 'bad timestamp';
  const old = project('old');
  old.backups[0]!.createdAt = '1969-01-01';
  list(
    host(async () => ({ status: 'listed', snapshot: { projects: [old, bad, project('new')] } })),
  );
  const rows = await screen.findAllByRole('article');
  expect(rows[0]).toHaveTextContent('new / field');
  expect(rows[1]).toHaveTextContent('bad / field');
  expect(rows[1]).not.toHaveTextContent('Invalid Date');
  expect(rows[2]).toHaveTextContent('old / field');
});

it.each(['daily', 'source-alignment'] as const)(
  'confirms %s, cancels safely, reselects a destination and reconciles a lost response once',
  async (kind) => {
    const entry = project('one');
    const item = entry.backups[0]!;
    item.backupType = kind;
    const lastRestore = {
      token: 'verified',
      folder: '/copy',
      projectKey: entry.key,
      backupId: item.id,
    };
    let attempts = 0;
    let reads = 0;
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    list(
      host(async (input) => {
        if (input.action === 'list') {
          reads++;
          return {
            status: 'listed',
            snapshot: { projects: [entry], ...(attempts === 3 ? { lastRestore } : {}) },
          };
        }
        expect(input).toEqual({
          action: 'restore-backup',
          projectKey: entry.key,
          backupId: item.id,
        });
        attempts++;
        if (attempts === 1) return { status: 'cancelled' };
        if (attempts === 2)
          return { status: 'rejected', reason: 'destination-not-empty', folder: '/busy' };
        await pending;
        throw new Error('reply lost after writing copy');
      }),
    );
    const restore = await screen.findByRole('button', { name: 'Restore as a copy' });
    fireEvent.click(restore);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Field');
    expect(dialog).toHaveTextContent(kind === 'daily' ? 'Daily backups' : 'Pre-deletion');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(attempts).toBe(0);
    fireEvent.click(restore);
    const choose = screen.getByRole('button', { name: 'Choose empty folder…' });
    fireEvent.click(choose);
    await waitFor(() => expect(choose).toBeEnabled());
    expect(attempts).toBe(1);
    fireEvent.click(choose);
    const retry = await screen.findByRole('button', { name: 'Choose another folder…' });
    expect(screen.getByRole('dialog')).toHaveTextContent('/busy');
    fireEvent.click(retry);
    expect(retry).toBeDisabled();
    fireEvent.click(retry);
    expect(attempts).toBe(3);
    release();
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('result could not be confirmed'),
    );
    expect(await screen.findByRole('button', { name: 'Open restored copy' })).toBeEnabled();
    expect(screen.getByText(/Restored to.*copy/)).toHaveTextContent('/copy');
    expect(reads).toBe(2);
    expect(attempts).toBe(3);
  },
);
