// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { DesktopMediaPicker } from './DesktopMediaPicker';
afterEach(cleanup);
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
function Picker({ replacing }: { replacing: boolean }) {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <DesktopMediaPicker
      host={host}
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
