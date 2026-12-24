// @vitest-environment jsdom
import { ToastProvider } from '../contexts/ToastContext';
import { beforeAll, afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { fixture } from '../db/desktop/historyCoverage.fixture';
import { getProjectAsset, registerProjectAsset } from '../db/desktop/projectAssets';
import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { connectDesktopInvalidation } from '../desktop/desktopQueryKeys';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { DesktopVideoProxyControls } from './DesktopVideoProxyControls';
import { useDesktopRecordingAttach } from './useDesktopRecordingAttach';

beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(cleanup);

it('refreshes the selected source and proxy confirmation on rename and history, with protected aliases hidden', async () => {
  const f = fixture();
  const manuscripts = f.call<DesktopProjectRead['manuscripts']>('manuscripts.list');
  const manuscriptId = manuscripts[0]!.id;
  const assetId = manuscripts[0]!.assetId!;
  const { asset } = getProjectAsset(f.db, assetId);
  const alias = registerProjectAsset(f.db, { kind: 'media', id: f.media.id }, 'other.wav');
  const { sessionId } = f;
  const host: DesktopReadHost = {
    projectReadEnabled: true,
    chooseDesktopFolder: async () => ({ cancelled: true }),
    desktopMediaUrl: vi.fn(async () => ({ url: '' })),
    desktopCall: async (_, method, input) => f.call(method, input),
  };
  const query = new QueryClient({
    defaultOptions: { queries: { staleTime: 5 * 60 * 1000, retry: 1 } },
  });
  const disconnect = connectDesktopInvalidation(query);
  function Source() {
    const { sourceControl, sourceName } = useDesktopRecordingAttach({
      host,
      sessionId,
      manuscriptId,
      locale: 'en-US',
      model: {
        manuscripts,
        manuscriptId,
        links: [],
        layers: [],
        units: [],
        layerId: null,
        audioUrl: 'unchanged',
      },
      view: { applied: false, revision: 0 },
      restoreFullView: vi.fn(),
      leave: vi.fn(),
      refresh: vi.fn(),
    });
    return (
      <>
        {sourceControl}
        <DesktopVideoProxyControls
          locale="en-US"
          failed={false}
          sourceName={sourceName}
          proxy={{
            state: { kind: 'idle', filename: 'stale.wav' },
            exchange: undefined,
            confirmation: true,
            ask: vi.fn(),
            dismiss: vi.fn(),
            generate: vi.fn(),
            cancel: vi.fn(),
            activate: vi.fn(),
            locate: vi.fn(),
            remove: vi.fn(),
          }}
        />
      </>
    );
  }
  const visible = async (name: string) => {
    await waitFor(() => expect(screen.getAllByText(name)).toHaveLength(2));
    expect(screen.getByTitle(name).textContent).toBe(name);
    expect(screen.queryByText('stale.wav')).toBeNull();
    expect(screen.queryByText('other.wav')).toBeNull();
  };
  try {
    render(
      <LocaleProvider locale="en-US">
        <QueryClientProvider client={query}>
          <ToastProvider>
            <Source />
          </ToastProvider>
        </QueryClientProvider>
      </LocaleProvider>,
    );
    await visible(asset.display_name);
    f.call('assets.patch', {
      assetId,
      assetExpectedRevision: asset.metadata_revision,
      assetExpectedGeneration: asset.lifecycle_generation,
      operationId: 'rename',
      patch: { displayName: 'interview.wav' },
    });
    await act(async () => {
      await emitDesktopDomainEvent({ sessionId, type: 'project.metadataSaved' });
    });
    await visible('interview.wav');
    for (const action of ['undo', 'redo'] as const) {
      f.call('history.' + action, f.request(f.projectScope, action, 'rename-' + action));
      await act(async () => {
        await emitDesktopDomainEvent({ sessionId, type: 'history.moved' });
      });
      await visible(action === 'undo' ? asset.display_name : 'interview.wav');
    }
    f.db
      .prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')")
      .run(alias);
    await act(async () => {
      await emitDesktopDomainEvent({ sessionId, type: 'project.metadataObserved' });
    });
    await visible('Transcription media');
    expect(screen.queryByText('interview.wav')).toBeNull();
    expect(host.desktopMediaUrl).not.toHaveBeenCalled();
  } finally {
    disconnect();
  }
});
