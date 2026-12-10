import { expect, it } from 'vitest';
import type { AssetUseView } from '../app/desktopProjectReadPageAccess';
import { groupAssetUses } from './desktopAssetAssociationDisplay';

it('counts and groups every use even when the current page cannot display every row', () => {
  const make = (origin: AssetUseView['origin'], id: string): AssetUseView => ({
    origin,
    id,
    location: null,
    sourceLabel: null,
    link: null,
  });
  const attachment = {
    ...make('link', 'attach'),
    link: {
      id: 'attach',
      asset_id: 'asset',
      manuscript_id: 'manuscript',
      lexeme_id: null,
      revision: 0,
      purpose_note: null,
      additional_restriction: null,
      created_at: '',
      updated_at: '',
    },
  } satisfies AssetUseView;
  const entries = [
    make('source', 'import'),
    make('unitAudio', 'audio'),
    make('recording', 'record'),
    make('unitText', 'text'),
    attachment,
    make('link', 'legacy-link'),
    make('lexemeSource', 'lexeme'),
  ];
  const groups = groupAssetUses(entries, 3);
  expect(
    groups.map(({ key, total, entries: shown }) => [key, total, shown.map((e) => e.id)]),
  ).toEqual([
    ['recording', 1, ['record']],
    ['attachment', 1, ['attach']],
    ['segment', 2, ['audio']],
    ['source', 1, []],
    ['lexicon', 2, []],
  ]);
  expect(groups.reduce((count, group) => count + group.total, 0)).toBe(entries.length);
  expect(groupAssetUses(entries, entries.length).flatMap((group) => group.entries)).toHaveLength(
    entries.length,
  );
});
