// @vitest-environment jsdom
import { QingEmptyContext } from '../components/QingEmpty';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import type { ProjectOverview } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import { DesktopDashboardPage } from './DesktopDashboardPage';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  cleanup();
  forgetOpenProjectSession();
});
const data: ProjectOverview = {
  revision: 'test',
  project: {
    id: 'p',
    title: { und: 'Synthetic fieldwork' },
    createdAt: '2026-01-01',
    metadataRevision: null,
    languages: null,
  },
  manuscripts: [
    {
      id: 'a',
      title: { und: 'Alpha', en: 'Alternate title' },
      kind: 'text',
      hasAttachments: true,
      createdAt: '2026-01-01',
      lastActivityAt: null,
      metadataRevision: null,
      languages: null,
      recording: null,
      progress: { state: 'known', layerId: 'tx', filled: 1, total: 2, percent: 50 },
    },
    {
      id: 'b',
      title: { und: 'Beta' },
      kind: 'recording-transcription',
      hasAttachments: false,
      createdAt: '2026-01-02',
      lastActivityAt: null,
      metadataRevision: null,
      languages: null,
      recording: { id: 'm', filename: 'take.wav', durationSeconds: 12, availability: 'missing' },
      progress: { state: 'known', layerId: 'tx-b', filled: 0, total: 0, percent: null },
    },
  ],
  recordings: {
    count: 1,
    missing: 1,
    unavailable: 0,
    durationSeconds: 12,
    knownDurationSeconds: 12,
    unknownDurations: 0,
  },
  progress: {
    state: 'complete',
    measuredManuscripts: 2,
    totalManuscripts: 2,
    counts: { filled: 1, total: 2, percent: 50 },
  },
  attachmentCount: null,
};
let seq = 0;
function Location() {
  const location = useLocation();
  return (
    <output>
      {location.pathname}
      {location.search}
    </output>
  );
}
function show(overrides: Partial<DesktopReadHost> = {}, qing = false) {
  const sessionId = `dashboard-${++seq}`;
  rememberOpenProjectSession(sessionId);
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: async () => ({ url: '' }),
    desktopCall: async (_id, method) => (method === 'project.overview' ? data : data.manuscripts),
    readWorkspaceView: async () => ({ view: 'cards', available: true }),
    writeWorkspaceView: async (view) => ({ view, available: true }),
    ...overrides,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const app = render(
    <QueryClientProvider client={client}>
      <LocaleProvider locale="en-US">
        <ToastProvider>
          <MemoryRouter>
            <Location />
            <QingEmptyContext.Provider value={qing}>
              <DesktopDashboardPage host={host} sessionId={sessionId} />
            </QingEmptyContext.Provider>
          </MemoryRouter>
        </ToastProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
  return { ...app, client, host, sessionId };
}
it('renders truthful types, missing recording and quantity progress from one overview', async () => {
  show();
  await screen.findByRole('heading', { name: 'Synthetic fieldwork' });
  expect(screen.getByRole('tab', { name: 'Project materials' })).toBeEnabled();
  expect(screen.getAllByText('Transcript')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'List' }));
  expect(screen.getByText('No recording attached')).toBeTruthy();
  expect(screen.getByText('take.wav · Recording file missing')).toBeTruthy();
  expect(screen.getByText('2 transcripts · 1 recordings', { exact: false })).toBeTruthy();
  expect(screen.getByText('Known duration under 1 min', { exact: false })).toBeTruthy();
  expect(screen.getByText('1/2 existing segments have text · 50%')).toBeTruthy();
  expect(screen.getByText('50% · 1/2')).toHaveAttribute(
    'title',
    'Transcribed 50% · 1/2 segments filled',
  );
  expect(screen.getByText('No segments yet')).toBeTruthy();
});
it('searches every title, preserves IME composition, clears with Escape and keeps the same matches in list view', async () => {
  show();
  await screen.findByText('Alpha');
  const input = screen.getByRole('textbox', { name: 'Search transcript titles' });
  fireEvent.change(input, { target: { value: ' ALTERNATE ' } });
  expect(screen.queryByText('Beta')).toBeNull();
  expect(screen.getByText('1/2 transcripts')).toBeTruthy();
  fireEvent.keyDown(input, { key: 'Escape' });
  fireEvent.compositionStart(input);
  fireEvent.change(input, { target: { value: 'Beta' } });
  expect(screen.getByText('Alpha')).toBeTruthy();
  fireEvent.compositionEnd(input, { data: 'Beta' });
  expect(screen.queryByText('Alpha')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'List' }));
  expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('Beta')).toBeTruthy();
  expect(screen.getByText('2 transcripts · 1 recordings', { exact: false })).toBeTruthy();
});
it('displays the same attachment marker in grid and list views', async () => {
  show();
  await screen.findByRole('img', { name: 'Has attachments' });
  fireEvent.click(screen.getByRole('button', { name: 'List' }));
  expect(screen.getAllByRole('img', { name: 'Has attachments' })).toHaveLength(1);
});

it('keeps a newer user view choice when a delayed preference read returns', async () => {
  let finish!: (value: { view: 'cards'; available: boolean }) => void;
  show({
    readWorkspaceView: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    writeWorkspaceView: async (view) => ({ view, available: false }),
  });
  await screen.findByText('Alpha');
  fireEvent.click(screen.getByRole('button', { name: 'List' }));
  finish({ view: 'cards', available: true });
  await screen.findByText('Could not save the view preference. Your selection is kept.');
  expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
});
it('distinguishes a failed first read from a confirmed empty collection', async () => {
  let fails = true;
  show({
    desktopCall: async (_id, method) => {
      if (method === 'project.overview' && fails) throw new Error('failed');
      return { ...data, manuscripts: [] };
    },
  });
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load project content.');
  expect(screen.queryByText('No transcripts yet')).toBeNull();
  fails = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('No transcripts yet')).toBeTruthy();
  expect(document.querySelector('[data-qing-empty]')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('preserves confirmed content after a refresh failure and retries without manufacturing an empty project', async () => {
  let fails = false;
  const app = show({
    desktopCall: async (_id, method) => {
      if (method === 'project.overview' && fails) throw new Error('failed');
      return data;
    },
  });
  await screen.findByText('Alpha');
  fails = true;
  await app.client.invalidateQueries();
  await screen.findByRole('alert');
  expect(screen.getByText('Alpha')).toBeTruthy();
  expect(screen.queryByText('No transcripts yet')).toBeNull();
  fails = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
});
it('opens the selected stable manuscript and ignores a late navigation after a project switch', async () => {
  const app = show();
  await screen.findByText('Beta');
  fireEvent.click(screen.getByRole('button', { name: 'Beta' }));
  await screen.findByText('/transcription?manuscriptId=b&layerId=tx-b');
  app.unmount();
  let finish!: (value: unknown) => void;
  show({
    desktopCall: async (_id, method) =>
      method === 'project.overview'
        ? data
        : new Promise((resolve) => {
            finish = resolve;
          }),
  });
  await screen.findByText('Alpha');
  fireEvent.click(screen.getByRole('button', { name: 'Alpha' }));
  rememberOpenProjectSession('different');
  finish(data.manuscripts);
  await Promise.resolve();
  expect(screen.queryByText('/transcription?manuscriptId=a&layerId=tx')).toBeNull();
});

it('closes a manuscript menu when a refreshed overview removes its target', async () => {
  let snapshot = data;
  const app = show({
    desktopCall: async (_id, method) =>
      method === 'project.overview' ? snapshot : snapshot.manuscripts,
  });
  await screen.findByText('Alpha');
  fireEvent.click(screen.getByRole('button', { name: 'Project actions Alpha' }));
  await screen.findByRole('menu');
  snapshot = { ...data, manuscripts: data.manuscripts.filter((item) => item.id !== 'a') };
  await app.client.invalidateQueries();
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  expect(screen.queryByText('Alpha')).toBeNull();
});

it.each([
  ['project', 0],
  ['transcript', 1],
] as const)(
  'shows the Qing %s illustration based on existing project materials',
  async (scene, image) => {
    const overview: ProjectOverview = {
      ...data,
      manuscripts: [],
      recordings: { ...data.recordings, count: 0, missing: 0 },
      contentCounts: { audio: 0, image, document: 0, other: 0, schemes: 1, places: 1 },
    };
    const { container } = show(
      {
        desktopCall: async (_id, method) => (method === 'project.overview' ? overview : []),
      },
      true,
    );
    expect(container.querySelector('[data-qing-empty]')).toBeNull();
    await waitFor(() =>
      expect(container.querySelector('[data-qing-empty]')).toHaveAttribute(
        'data-qing-empty',
        scene,
      ),
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Project materials' }));
    await waitFor(() => expect(container.querySelector('[data-qing-empty="assets"]')).toBeTruthy());
  },
);

it('keeps the match count and restores content on Escape in Qing', async () => {
  const { container } = show({}, true);
  await screen.findByText('Alpha');
  const input = screen.getByRole('textbox', { name: 'Search transcript titles' });
  fireEvent.change(input, { target: { value: 'unknown' } });
  expect(container.querySelector('[data-qing-empty="search"]')).toBeTruthy();
  expect(screen.getByText('0/2 transcripts')).toBeTruthy();
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(container.querySelector('[data-qing-empty]')).toBeNull();
  expect(screen.getByText('Alpha')).toBeTruthy();
});
