// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { DesktopAssetCollection } from './DesktopAssetCollection';
import { dashboardAssets, transcriptionAssetAvailable } from './desktopAssetDisplay';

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

it.each([
  ['video/webm', true],
  ['video/x-blackmagic-raw', false],
  ['video/x-red-r3d', false],
] as const)('checks silent video eligibility without a proxy for %s', (mime, eligible) => {
  const clip = item('clip', 'other', mime);
  clip.asset.media_id = 'media';
  clip.asset.file_id = null;
  clip.asset.media_qualification_status = 'ready-video-only';
  expect(transcriptionAssetAvailable(clip)).toBe(eligible);
  clip.content.status = 'missing';
  expect(transcriptionAssetAvailable(clip)).toBe(false);
});

it('groups every type and lays out one filtered type without headings', async () => {
  await preloadLocaleDictionary('en-US');
  const items = [
    item('plate', 'image', 'image/png'),
    item('clip', 'audio', 'audio/wav'),
    item('film', 'other', 'video/mp4'),
  ];
  items[2]!.asset.media_qualification_status = 'unsupported-or-damaged';
  items[2]!.content.hasAudioTrack = false;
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
  expect(screen.getByText('No usable audio track')).toBeVisible();
  expect(screen.queryByText('Damaged or unsupported file')).toBeNull();
  const headings = screen.getAllByRole('heading').map((node) => node.textContent);
  expect(headings).toEqual(['Audio1', 'Video1', 'Images1']);
  expect(screen.getAllByRole('listitem').map((node) => node.getAttribute('data-asset-id'))).toEqual(
    ['clip', 'film', 'plate'],
  );
  const unavailableVideo = item('offline', 'other', 'video/mp4');
  unavailableVideo.asset.media_qualification_status = 'ready-video-only';
  unavailableVideo.content.status = 'missing';
  rerender(
    <LocaleProvider locale="en-US">
      <DesktopAssetCollection
        items={[unavailableVideo]}
        view="cards"
        onOpen={() => {}}
        showMenu={() => {}}
      />
    </LocaleProvider>,
  );
  expect(screen.getByText('offline')).toBeVisible();
  expect(screen.queryByText('Ready for video annotation')).toBeNull();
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

it('reveals an imported asset beyond the first hundred grouped entries', async () => {
  await preloadLocaleDictionary('en-US');
  const items = [
    item('target', 'image', 'image/png'),
    ...Array.from({ length: 100 }, (_, n) => item('clip' + n, 'audio', 'audio/wav')),
  ];
  render(
    <LocaleProvider locale="en-US">
      <DesktopAssetCollection
        items={items}
        view="list"
        grouped
        onOpen={() => {}}
        showMenu={() => {}}
        target="target"
      />
    </LocaleProvider>,
  );
  expect((await screen.findByRole('button', { name: 'target' })).closest('li')).toHaveAttribute(
    'data-just-imported',
    'true',
  );
});
