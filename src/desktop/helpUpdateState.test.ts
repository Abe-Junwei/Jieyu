import { describe, expect, it } from 'vitest';
import {
  confirmHelpUpdates,
  helpUpdateSnapshot,
  initialHelpUpdatePreferences,
  parseHelpUpdatePreferences,
  type HelpUpdateCatalog,
} from './helpUpdateState';
import { makeHelpUpdateReceipt, parseHelpUpdateAction } from './helpUpdateReceipt';
const catalog: HelpUpdateCatalog = {
  schema: 1,
  batches: [
    {
      id: 'first',
      sequence: 1,
      version: '1.1.0',
      date: '2026-11-29',
      changes: [
        {
          id: 'practice',
          kind: 'tutorial',
          title: 'Practice',
          summary: 'Import',
          articleId: 'getting-started',
          url: '/getting-started.html#import',
          featureId: 'quick-start-guide',
        },
      ],
    },
  ],
};
const existing = { schema: 1 as const, baselineIds: [], viewedIds: [], openedFeatureIds: [] };
describe('help update state', () => {
  it('first users baseline current content without either kind of reminder', () => {
    expect(helpUpdateSnapshot(catalog, initialHelpUpdatePreferences(catalog))).toEqual({
      unreadIds: [],
      newFeatureIds: [],
      persistenceFailed: false,
    });
  });
  it('summary confirmation does not imply opening a feature, and vice versa', () => {
    const seen = confirmHelpUpdates(catalog, existing, ['practice', 'spoof'], []);
    expect(helpUpdateSnapshot(catalog, seen)).toMatchObject({
      unreadIds: [],
      newFeatureIds: ['quick-start-guide'],
    });
    const opened = confirmHelpUpdates(catalog, existing, [], ['quick-start-guide', 'spoof']);
    expect(helpUpdateSnapshot(catalog, opened)).toMatchObject({
      unreadIds: ['practice'],
      newFeatureIds: [],
    });
    expect(opened.openedFeatureIds).toEqual(['quick-start-guide']);
  });
  it('same-version batches aggregate; confirming an old snapshot leaves later changes unseen', () => {
    const upgraded: HelpUpdateCatalog = {
      schema: 1,
      batches: [
        ...catalog.batches,
        {
          id: 'second',
          sequence: 2,
          version: '1.1.0',
          date: '2026-11-29',
          changes: [
            {
              id: 'fix',
              kind: 'fixed',
              title: 'Fix',
              summary: 'Save',
              articleId: 'save-recovery',
              url: '/save-recovery.html#save-failed',
            },
          ],
        },
      ],
    };
    const viewed = confirmHelpUpdates(upgraded, existing, ['practice'], []);
    expect(helpUpdateSnapshot(upgraded, viewed)).toMatchObject({
      unreadIds: ['fix'],
      newFeatureIds: [],
    });
    expect(helpUpdateSnapshot(catalog, viewed).unreadIds).toEqual([]);
    expect(parseHelpUpdatePreferences(JSON.parse(JSON.stringify(viewed)))).toEqual(viewed);
  });
  it('rejects damaged preferences, preserves rollback history, and notices later available content', () => {
    expect(parseHelpUpdatePreferences({ ...existing, viewedIds: [2] })).toBeNull();
    expect(parseHelpUpdatePreferences(null)).toBeNull();
    const empty: HelpUpdateCatalog = { schema: 1, batches: [] };
    const baseline = initialHelpUpdatePreferences(empty);
    expect(helpUpdateSnapshot(catalog, baseline).unreadIds).toEqual(['practice']);
    const viewed = confirmHelpUpdates(catalog, baseline, ['practice'], []);
    expect(helpUpdateSnapshot(empty, viewed).unreadIds).toEqual([]);
    expect(helpUpdateSnapshot(catalog, viewed).unreadIds).toEqual([]);
  });
});

it('accepts acknowledgements only for the matching loaded snapshot and target page', () => {
  const receipt = makeHelpUpdateReceipt('token', catalog, helpUpdateSnapshot(catalog, existing));
  const seen = 'jieyu-help://local/__updates_viewed__?receipt=token&ids=practice';
  expect(parseHelpUpdateAction(seen, 'jieyu-help://local/updates.html', receipt)).toEqual({
    seen: ['practice'],
    features: [],
  });
  for (const source of [
    'jieyu-help://local/',
    'other://local/updates.html',
    'https://evil.invalid/updates.html',
  ])
    expect(parseHelpUpdateAction(seen, source, receipt)).toBeNull();
  expect(
    parseHelpUpdateAction(
      seen.replace('token', 'stale'),
      'jieyu-help://local/updates.html',
      receipt,
    ),
  ).toBeNull();
  expect(
    parseHelpUpdateAction(
      seen.replace('practice', 'future'),
      'jieyu-help://local/updates.html',
      receipt,
    ),
  ).toBeNull();
  const feature = 'jieyu-help://local/__feature_opened__?receipt=token&feature=quick-start-guide';
  expect(
    parseHelpUpdateAction(feature, 'jieyu-help://local/getting-started.html#import', receipt)
      ?.features,
  ).toEqual(['quick-start-guide']);
  expect(
    parseHelpUpdateAction(feature, 'jieyu-help://local/getting-started.html', receipt),
  ).toBeNull();
});
