import { describe, expect, it } from 'vitest';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import type { MetadataSnapshot } from '../app/desktopProjectReadPageAccess';
import {
  manuscriptCreationInput,
  manuscriptLanguageLists,
  mergeDirectoryLists,
} from './desktopMetadataDraft';

const language: CreationCatalogLanguage = {
  draftId: 'bod',
  label: '藏语',
  english: 'Tibetan',
  iso6393: 'bod',
  definition: { name: { und: '藏语' }, sourceType: 'user-custom' },
  orthographies: [],
};

const snapshot = {
  kind: 'project',
  id: 'project',
  title: { und: '测试' },
  revision: 1,
  lifecycleGeneration: null,
  description: null,
  objectLanguages: [
    {
      languageId: 'bod',
      orthographyId: null,
    },
  ],
  workingLanguages: [],
  fieldValues: {},
  definitionRevisions: {},
} as MetadataSnapshot;

describe('manuscriptLanguageLists', () => {
  it('keeps project language identities without legacy names', () => {
    const lists = manuscriptLanguageLists(snapshot, [language]);
    expect(lists.object.map((row) => row.language.label)).toEqual(['藏语']);
    expect(lists.object[0]).not.toHaveProperty('vernaculars');
    expect(lists.object[0]?.language).not.toHaveProperty('vernaculars');
    expect(lists.object[0]).not.toHaveProperty('dialects');
  });
});

describe('manuscriptCreationInput', () => {
  it('builds a text manuscript when there is no recording', () => {
    const lists = manuscriptLanguageLists(snapshot, [language]);
    const input = manuscriptCreationInput('稿', lists, [language], {}, 'none', 'media-1');
    expect(input.mode).toBe('text');
    expect(input.assetId).toBeNull();
    expect(input.objectLanguages[0]).toEqual({ languageId: 'bod', orthographyId: null });
    expect(input).not.toHaveProperty('layerName');
    expect(input).not.toHaveProperty('layerLanguages');
  });
});

it('protects a draft role removal when the directory sets a new default on that role', () => {
  const next = {
    ...snapshot,
    revision: 2,
    objectLanguages: [{ languageId: 'bod', orthographyId: 'new' }],
  };
  const draft = { object: [], working: [] };
  const conflicts: MetadataSnapshot[] = [];
  expect(mergeDirectoryLists(snapshot, next, [language], draft, (v) => conflicts.push(v))).toEqual(
    draft,
  );
  expect(conflicts).toEqual([next]);
});
it('merges independent role defaults without reviving a removed membership', () => {
  const before = { ...snapshot, workingLanguages: snapshot.objectLanguages };
  const next = {
    ...before,
    revision: 2,
    objectLanguages: [{ languageId: 'bod', orthographyId: 'object-only' }],
  };
  const draft = manuscriptLanguageLists(before, [language]);
  draft.working = [];
  const merged = mergeDirectoryLists(before, next, [language], draft, () => {
    throw Error('unexpected conflict');
  });
  expect(merged.object[0]?.orthographyId).toBe('object-only');
  expect(merged.working).toEqual([]);
});
