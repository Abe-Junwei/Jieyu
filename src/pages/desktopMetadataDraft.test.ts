import { mergeDirectoryLists, mergeProjectFields } from './useMetadataFormDraft';
import { describe, expect, it } from 'vitest';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import type { MetadataSnapshot } from '../app/desktopProjectReadPageAccess';
import {
  existingCreationFields,
  manuscriptCreationInput,
  manuscriptLanguageLists,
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

it('preserves only local changes after independent catalog saves and detects overlapping edits', () => {
  const before = { ...snapshot, fieldValues: { a: 'original', b: 1 } };
  const latest = { ...before, description: 'fresh', fieldValues: { a: 'original', b: 2 } };
  const draft = { name: 'Draft', description: '', fieldValues: { b: 1 } };
  expect(mergeProjectFields(before, latest, draft, 'zh-CN')).toEqual({
    name: 'Draft',
    description: 'fresh',
    fieldValues: { b: 2 },
  });
  expect(
    mergeProjectFields(before, { ...latest, fieldValues: { a: 'other', b: 2 } }, draft, 'zh-CN'),
  ).toBeNull();
  expect(
    mergeProjectFields(before, { ...latest, title: { und: 'other' } }, draft, 'zh-CN'),
  ).toBeNull();
});

it('does not register a removed language again when replaying a draft role addition', () => {
  const draft = manuscriptLanguageLists(snapshot, [language]);
  draft.working = [...draft.object];
  const latest = { ...snapshot, objectLanguages: [], revision: 2 };
  const conflicts: MetadataSnapshot[] = [];
  mergeDirectoryLists(snapshot, latest, [], draft, (value) => conflicts.push(value));
  expect(conflicts).toEqual([latest]);
});

it('does not recreate a deleted catalog node that was previously absent from both roles', () => {
  const original = { ...snapshot, objectLanguages: [] };
  const latest = { ...original, revision: 2 };
  const selection = manuscriptLanguageLists(snapshot, [{ ...language, persisted: true }]);
  const conflicts: MetadataSnapshot[] = [];
  mergeDirectoryLists(original, latest, [], selection, (v) => conflicts.push(v));
  expect(conflicts).toEqual([latest]);
  expect(existingCreationFields('Draft', selection, []).newLanguages).toEqual([]);
});
