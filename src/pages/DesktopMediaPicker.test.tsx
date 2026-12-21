// @vitest-environment jsdom
import {
  rememberOpenProjectSession,
  forgetOpenProjectSession,
} from '../desktop/openProjectSession';
import { useDesktopAssetImportPicker } from './useDesktopAssetImportPicker';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  renderHook,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { QingEmptyContext } from '../components/QingEmpty';
import { DesktopAssetPreview } from './DesktopAssetPreview';
import { DesktopMediaPicker } from './DesktopMediaPicker';
afterEach(cleanup);
afterEach(forgetOpenProjectSession);
const date = '2026-12-06T00:00:00.000Z';
const items: AssetCatalogItem[] = Array.from({ length: 102 }, (_, i) => ({
  asset: {
    id: String(i + 1),
    display_name: `Recording ${String(i + 1).padStart(3, '0')}`,
    media_id: `media-${i}`,
    file_id: null,
    source_file_id: null,
    media_qualification_status: 'ready',
    description: null,
    source_text: null,
    license_text: null,
    access_text: null,
    metadata_revision: 0,
    lifecycle_generation: 0,
    created_at: date,
    updated_at: date,
    deleted_at: null,
    retain_until: null,
    reminder_shown_at: null,
  },
  content: {
    status: 'present',
    kind: 'audio',
    mimeType: 'audio/wav',
    byteSize: 1024,
    durationSec: 5,
    sha256: 'identical',
  },
}));
const host: DesktopReadHost = {
  projectReadEnabled: true,
  chooseDesktopFolder: async () => ({ cancelled: true }),
  desktopMediaUrl: async () => ({ url: '' }),
  desktopCall: async (_session, method) => {
    if (method === 'assets.catalog') return items;
    if (method === 'assets.reminders') return [];
    throw new Error(method);
  },
};
function Picker({ replacing, source = host }: { replacing: boolean; source?: DesktopReadHost }) {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <DesktopMediaPicker
      host={source}
      sessionId="picker"
      selectedId={selected}
      onSelect={(item) => setSelected(item.asset.id)}
      onConfirm={() => {}}
      onClose={() => {}}
      busy={false}
      frozen={false}
      canConfirm={selected !== null}
      error=""
      {...(replacing ? { excludedAssetId: '1', title: 'Link new recording…' } : {})}
    />
  );
}
it.each([false, true])(
  'limits the shared media picker to 100 then searches and selects result 102 (replacing=%s)',
  async (replacing) => {
    await preloadLocaleDictionary('en-US');
    render(
      <LocaleProvider locale="en-US">
        <QueryClientProvider client={new QueryClient()}>
          <Picker replacing={replacing} />
        </QueryClientProvider>
      </LocaleProvider>,
    );
    await screen.findByRole('radio', { name: replacing ? /Recording 002/ : /Recording 001/ });
    expect(screen.getAllByRole('radio')).toHaveLength(100);
    expect(screen.queryByRole('radio', { name: /Recording 102/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    fireEvent.click(screen.getByRole('radio', { name: /Recording 102/ }));
    expect(screen.getByRole('radio', { name: /Recording 102/ })).toBeChecked();
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: '102' } });
    await waitFor(() => expect(screen.getAllByRole('radio')).toHaveLength(1));
    expect(screen.getByRole('radio', { name: /Recording 102/ })).toBeChecked();
    fireEvent.change(search, { target: { value: '' } });
    await waitFor(() => expect(screen.getAllByRole('radio')).toHaveLength(100));
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.getByRole('radio', { name: /Recording 102/ })).toBeChecked();
  },
);

it.each(['failed', 'silent', 'cancelled', 'ready'])(
  'clears the previous creation source while binding a saved import (%s)',
  async (outcome) => {
    rememberOpenProjectSession('picker');
    const { promise, resolve, reject } = Promise.withResolvers<AssetCatalogItem[]>();
    const pickerHost = { ...host, desktopCall: async () => promise };
    const { result } = renderHook(() => {
      const [source, setSource] = useState<AssetCatalogItem | null>(items[0]!);
      return { source, ...useDesktopAssetImportPicker(pickerHost, 'picker', setSource) };
    });
    const next = items[1]!;
    act(() => result.current.bindSaved({ asset: next.asset, links: [] }));
    expect(result.current.source).toBeNull();
    expect(result.current.choosing).toBe(true);
    if (outcome === 'cancelled') act(() => result.current.cancelChoose());
    await act(async () => {
      if (outcome === 'failed') reject(new Error('catalog unavailable'));
      else
        resolve(
          outcome === 'silent'
            ? [{ ...next, asset: { ...next.asset, media_qualification_status: 'no-audio' } }]
            : [next],
        );
    });
    expect(result.current.source).toEqual(outcome === 'ready' ? next : null);
    expect(result.current.choosing).toBe(false);
    expect(result.current.chooseFailed).toBe(outcome === 'failed' || outcome === 'silent');
  },
);

it('discards the late native candidate after cancelling a selection and starting another', async () => {
  rememberOpenProjectSession('picker');
  const candidate = {
    candidateId: 'late',
    filename: 'late.wav',
    sha256: 'a'.repeat(64),
    byteSize: 12,
    kind: 'audio' as const,
    mimeType: 'audio/wav',
    duplicates: [],
    mediaQualification: null,
  };
  const first = Promise.withResolvers<typeof candidate>();
  const pending = new Set(['late', 'current']);
  let initial = true;
  const pickerHost: DesktopReadHost = {
    ...host,
    chooseProjectAsset: async () => {
      if (initial) {
        initial = false;
        return first.promise;
      }
      return { ...candidate, candidateId: 'current' };
    },
    desktopCall: async (_session, method, input) => {
      if (method !== 'assets.cancelImport') throw new Error(method);
      pending.delete((input as { candidateId: string }).candidateId);
      return null;
    },
  };
  const { result } = renderHook(() => useDesktopAssetImportPicker(pickerHost, 'picker'));
  await act(async () => {
    const choosing = result.current.choose();
    result.current.cancelChoose();
    await result.current.choose();
    first.resolve(candidate);
    await choosing;
  });
  expect(result.current.candidate?.candidateId).toBe('current');
  expect([...pending]).toEqual(['current']);
});

it('keeps catalog failures separate from empty results and retries in place', async () => {
  await preloadLocaleDictionary('en-US');
  let offline = true;
  const source: DesktopReadHost = {
    ...host,
    desktopCall: async (session, method, args) => {
      if (offline && method === 'assets.catalog') throw new Error('offline');
      return host.desktopCall(session, method, args);
    },
  };
  render(
    <LocaleProvider locale="en-US">
      <QueryClientProvider client={new QueryClient()}>
        <Picker replacing={false} source={source} />
      </QueryClientProvider>
    </LocaleProvider>,
  );
  expect((await screen.findByRole('alert')).textContent).toMatch(/Could not load/);
  offline = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByRole('radio', { name: /Recording 001/ });
  expect(screen.queryByRole('alert')).toBeNull();
});

it.each(['missing', 'corrupt'] as const)(
  'illustrates only confirmed missing originals and keeps reconnect available (%s)',
  async (status) => {
    await preloadLocaleDictionary('en-US');
    rememberOpenProjectSession('preview');
    let reconnected = false;
    render(
      <LocaleProvider locale="en-US">
        <QingEmptyContext.Provider value={true}>
          <DesktopAssetPreview
            host={{ ...host, desktopCall: async () => ({ ...items[0]!.content, status }) }}
            sessionId="preview"
            item={items[0]!}
            onClose={() => {}}
            onInfo={() => {}}
            onReconnect={() => {
              reconnected = true;
            }}
          />
        </QingEmptyContext.Provider>
      </LocaleProvider>,
    );
    expect(document.querySelector('[data-qing-empty]')).toBeNull();
    await screen.findByRole('alert');
    expect(Boolean(document.querySelector('[data-qing-empty="missing"]'))).toBe(
      status === 'missing',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect original file' }));
    expect(reconnected).toBe(true);
  },
);
