// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { DesktopAssetCollection } from './DesktopAssetCollection';
import { dashboardAssets } from './desktopAssetDisplay';

afterEach(cleanup);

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

it('groups every type and lays out one filtered type without headings', async () => {
  await preloadLocaleDictionary('en-US');
  const date = '2026-01-01T00:00:00.000Z';
  const item = (
    id: string,
    kind: AssetCatalogItem['content']['kind'],
    mimeType: string,
  ): AssetCatalogItem => ({
    asset: {
      id,
      display_name: id,
      media_id: null,
      file_id: 'file',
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
    content: { status: 'present', kind, mimeType, byteSize: null, durationSec: null },
  });
  const items = [
    item('plate', 'image', 'image/png'),
    item('clip', 'audio', 'audio/wav'),
    item('film', 'other', 'video/mp4'),
  ];
  const { rerender } = render(
    <LocaleProvider locale="en-US">
      <DesktopAssetCollection
        items={items}
        view="list"
        grouped
        onOpen={() => {}}
        showMenu={() => {}}
      />
    </LocaleProvider>,
  );
  const headings = screen.getAllByRole('heading').map((node) => node.textContent);
  expect(headings).toEqual(['Audio1', 'Video1', 'Images1']);
  expect(screen.getAllByRole('listitem').map((node) => node.getAttribute('data-asset-id'))).toEqual(
    ['clip', 'film', 'plate'],
  );
  rerender(
    <LocaleProvider locale="en-US">
      <DesktopAssetCollection
        items={items.filter((row) => row.content.kind === 'image')}
        view="list"
        onOpen={() => {}}
        showMenu={() => {}}
      />
    </LocaleProvider>,
  );
  expect(screen.queryByRole('heading')).toBeNull();
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
});

it('shows direct create-manuscript action only on available media items', async () => {
  await preloadLocaleDictionary('en-US');
  const date = '2026-01-01T00:00:00.000Z';
  const baseAsset = {
    file_id: null,
    source_file_id: null,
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
  };
  const readyAudio: AssetCatalogItem = {
    asset: {
      ...baseAsset,
      id: 'ready-audio',
      display_name: 'Ready clip',
      media_id: 'media-1',
      media_qualification_status: 'ready',
    },
    content: {
      status: 'present',
      kind: 'audio',
      mimeType: 'audio/wav',
      byteSize: 1024,
      durationSec: 12,
    },
  };
  const unavailableAudio: AssetCatalogItem = {
    asset: {
      ...baseAsset,
      id: 'unavail-audio',
      display_name: 'Pending clip',
      media_id: null,
      file_id: 'file-1',
      media_qualification_status: 'unavailable',
    },
    content: {
      status: 'present',
      kind: 'audio',
      mimeType: 'audio/wav',
      byteSize: 1024,
      durationSec: null,
    },
  };
  const created: string[] = [];
  render(
    <LocaleProvider locale="en-US">
      <DesktopAssetCollection
        items={[readyAudio, unavailableAudio]}
        view="cards"
        onOpen={() => {}}
        onCreate={(item) => created.push(item.asset.id)}
        showMenu={() => {}}
      />
    </LocaleProvider>,
  );
  const buttons = screen.getAllByRole('button', { name: 'Create manuscript from this asset…' });
  expect(buttons).toHaveLength(1);
  fireEvent.click(buttons[0]!);
  expect(created).toEqual(['ready-audio']);
});
