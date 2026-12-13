import { describe, expect, it } from 'vitest';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import type { MetadataSnapshot } from '../app/desktopProjectReadPageAccess';
import { manuscriptCreationInput, manuscriptLanguageLists } from './desktopMetadataDraft';

const language: CreationCatalogLanguage = {
  draftId: 'bod',
  label: '藏语',
  english: 'Tibetan',
  iso6393: 'bod',
  dialects: ['康巴方言'],
  vernaculars: ['新都桥'],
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
      dialects: ['康巴方言'],
      vernaculars: ['新都桥'],
    },
  ],
  workingLanguages: [],
  fieldValues: {},
  definitionRevisions: {},
} as MetadataSnapshot;

describe('manuscriptLanguageLists', () => {
  it('keeps project languages and drops saved vernaculars', () => {
    const lists = manuscriptLanguageLists(snapshot, [language]);
    expect(lists.object.map((row) => row.language.label)).toEqual(['藏语']);
    expect(lists.object[0]).not.toHaveProperty('vernaculars');
    expect(lists.object[0]?.language).not.toHaveProperty('vernaculars');
    expect(lists.object[0]?.dialects).toEqual(['康巴方言']);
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
