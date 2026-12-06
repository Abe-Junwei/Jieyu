// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { DesktopAssetCollection } from './DesktopAssetCollection';
import { dashboardAssets } from './desktopAssetDisplay';

it('shows the first hundred across asset types after sorting the complete result', async () => {
  await preloadLocaleDictionary('en-US');
  const date = '2026-01-01T00:00:00.000Z';
  const items: AssetCatalogItem[] = Array.from({ length: 101 }, (_, index) => ({
    asset: {
      id: String(index),
      display_name: `Asset ${101 - index}`,
      media_id: null,
      file_id: 'synthetic-file',
      source_file_id: null,
      media_qualification_status: null,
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
      kind: index % 2 === 0 ? 'image' : 'document',
      mimeType: 'application/octet-stream',
      byteSize: null,
      durationSec: null,
    },
  }));
  render(
    <LocaleProvider locale="en-US">
      <DesktopAssetCollection
        items={dashboardAssets(items, '', { field: 'name', direction: 'ascending' }, 'en-US')}
        view="cards"
        deleted={false}
        onOpen={() => {}}
        showMenu={() => {}}
      />
    </LocaleProvider>,
  );
  expect(screen.getAllByRole('listitem')).toHaveLength(100);
  expect(screen.getByRole('button', { name: /^Asset 1$/ })).toBeVisible();
  expect(screen.queryByRole('button', { name: /^Asset 101$/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^Show more$/ }));
  expect(screen.getByRole('button', { name: /^Asset 101$/ })).toBeVisible();
});
