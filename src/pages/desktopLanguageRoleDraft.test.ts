import { describe, expect, it } from 'vitest';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import {
  appendCreationVariety,
  creationRoleMemberIds,
  creationRoleRoots,
  dropCreationVariety,
  replaceCreationRole,
} from './desktopLanguageRoleDraft';
import { chooseCreationChild, removeCreationMember } from './desktopCreationDisplayDraft';
import { creationFields } from './desktopProjectCreationDraft';

const karang: CreationCatalogLanguage = {
  draftId: 'karang',
  label: 'Karang',
  english: 'Karang',
  iso6393: null,
  orthographies: [],
  definition: { name: { und: 'Karang' }, sourceType: 'user-custom' },
};

const river: CreationCatalogLanguage = {
  draftId: 'river',
  label: 'River',
  english: 'River',
  iso6393: null,
  orthographies: [],
  definition: { name: { und: 'River' }, sourceType: 'user-custom' },
};

const root = { language: karang, orthographyId: null };
const riverRoot = { language: river, orthographyId: null };

describe('desktopLanguageRoleDraft', () => {
  it('drops the hidden ancestor when its last chosen object node is removed', () => {
    const added = appendCreationVariety(
      { lists: { object: [root], working: [root] }, varieties: {} },
      [karang],
      'karang',
      { draftId: 'hegu', name: 'River Valley' },
      'working',
    );
    const removed = removeCreationMember(added, 'object', 'hegu');
    expect(removed.lists.object).toEqual([]);
    expect(creationRoleMemberIds(removed.lists, removed.varieties, 'working')).toEqual(['hegu']);
  });

  it('moves a creation role onto the new child and keeps the root card', () => {
    const withDialect = appendCreationVariety(
      { lists: { object: [root], working: [root] }, varieties: {} },
      [karang],
      'karang',
      { draftId: 'hegu', name: 'River Valley' },
      'object',
    );
    expect(withDialect.lists.object.map((row) => row.language.draftId)).toEqual(['karang', 'hegu']);
    expect(withDialect.lists.working.map((row) => row.language.draftId)).toEqual(['karang']);
    expect(creationRoleRoots(withDialect.lists, withDialect.varieties, 'object', [])).toEqual([
      root,
    ]);
    expect(creationRoleMemberIds(withDialect.lists, withDialect.varieties, 'object')).toEqual([
      'hegu',
    ]);
    const withLeaf = appendCreationVariety(
      withDialect,
      [karang],
      'karang',
      { draftId: 'shiqiao', name: 'Stone Bridge', dialectId: 'hegu' },
      'object',
    );
    expect(withLeaf.lists.object.map((row) => row.language.draftId)).toEqual(['karang', 'shiqiao']);
    expect(creationRoleMemberIds(withLeaf.lists, withLeaf.varieties, 'object')).toEqual([
      'shiqiao',
    ]);
    expect(
      creationFields('Field', withLeaf.lists, withLeaf.varieties).objectLanguages.map(
        (row) => row.languageId,
      ),
    ).toEqual(['shiqiao']);
  });

  it('keeps the root card name and writing scheme after the role moves down', () => {
    const scheme = {
      draftId: 'field',
      label: 'Field writing',
      definition: {
        languageId: 'karang',
        name: { und: 'Field writing' },
        scriptTag: 'Latn',
        sourceType: 'user-custom' as const,
      },
    };
    const selected = {
      language: { ...karang, orthographies: [scheme] },
      orthographyId: 'field',
    };
    const drafted = appendCreationVariety(
      { lists: { object: [selected], working: [root] }, varieties: {} },
      [karang],
      'karang',
      { draftId: 'hegu', name: 'River Valley' },
      'object',
    );
    expect(creationRoleRoots(drafted.lists, drafted.varieties, 'object', [])).toEqual([selected]);
    const updated = replaceCreationRole(drafted, 'object', [{ ...selected, orthographyId: null }]);
    expect(
      creationRoleRoots(updated.lists, updated.varieties, 'object', [])[0]?.orthographyId,
    ).toBe(null);
    expect(updated.lists.object.map((row) => row.language.draftId)).toEqual(['karang', 'hegu']);
  });

  it('assigns the card role to a local variety added under a working-only dialect', () => {
    const withEast = appendCreationVariety(
      { lists: { object: [root], working: [root] }, varieties: {} },
      [karang],
      'karang',
      { draftId: 'east', name: 'East' },
      'object',
    );
    const withWest = appendCreationVariety(
      withEast,
      [karang],
      'karang',
      { draftId: 'west', name: 'West' },
      'working',
    );
    const withLeaf = appendCreationVariety(
      withWest,
      [karang],
      'karang',
      { draftId: 'stoneford', name: 'Stoneford', dialectId: 'west' },
      'object',
    );
    expect(creationRoleMemberIds(withLeaf.lists, withLeaf.varieties, 'object')).toEqual([
      'east',
      'stoneford',
    ]);
    expect(creationRoleMemberIds(withLeaf.lists, withLeaf.varieties, 'working')).toEqual(['west']);
    expect(withLeaf.varieties.karang?.map((row) => row.draftId)).toEqual([
      'east',
      'west',
      'stoneford',
    ]);
    expect(
      creationFields('Field', withLeaf.lists, withLeaf.varieties).objectLanguages.map(
        (row) => row.languageId,
      ),
    ).toEqual(['east', 'stoneford']);
  });

  it('assigns the section role to a new dialect after that role has moved onto another branch', () => {
    const withEast = appendCreationVariety(
      { lists: { object: [root], working: [root] }, varieties: {} },
      [karang],
      'karang',
      { draftId: 'east', name: 'East' },
      'object',
    );
    const withLeaf = appendCreationVariety(
      withEast,
      [karang],
      'karang',
      { draftId: 'stoneford', name: 'Stoneford', dialectId: 'east' },
      'object',
    );
    const withWest = appendCreationVariety(
      withLeaf,
      [karang],
      'karang',
      { draftId: 'west', name: 'West' },
      'object',
    );
    expect(creationRoleMemberIds(withWest.lists, withWest.varieties, 'object')).toEqual([
      'stoneford',
      'west',
    ]);
    expect(creationRoleMemberIds(withWest.lists, withWest.varieties, 'working')).toEqual([
      'karang',
    ]);
  });

  it('rolls a creation role back when the last child on that path is removed', () => {
    const drafted = appendCreationVariety(
      { lists: { object: [root], working: [root] }, varieties: {} },
      [karang],
      'karang',
      { draftId: 'hegu', name: 'River Valley' },
      'object',
    );
    const restored = dropCreationVariety(drafted, [karang], 'karang', 'hegu');
    expect(restored.lists.object.map((row) => row.language.draftId)).toEqual(['karang']);
    expect(restored.varieties.karang).toEqual([]);
  });

  it('drops varieties when a root language leaves both roles', () => {
    const drafted = appendCreationVariety(
      { lists: { object: [root], working: [root] }, varieties: {} },
      [karang],
      'karang',
      { draftId: 'hegu', name: 'River Valley' },
      'object',
    );
    const withoutObject = replaceCreationRole(drafted, 'object', []);
    expect(withoutObject.lists.object).toEqual([]);
    expect(withoutObject.varieties.karang).toHaveLength(1);
    const cleared = replaceCreationRole(withoutObject, 'working', []);
    expect(cleared.varieties).toEqual({});
  });

  it('omits a leftover dialect from the creation request after its object role is removed', () => {
    const drafted = appendCreationVariety(
      {
        lists: { object: [root, riverRoot], working: [root] },
        varieties: {},
      },
      [karang, river],
      'karang',
      { draftId: 'east', name: 'East' },
      'object',
    );
    const withoutKarangObject = replaceCreationRole(drafted, 'object', [riverRoot]);
    expect(withoutKarangObject.varieties.karang).toHaveLength(1);
    const fields = creationFields(
      'Field',
      withoutKarangObject.lists,
      withoutKarangObject.varieties,
      [],
      [{ languageId: 'east', mode: 'custom', customValue: 'East speech' }],
    );
    expect(fields.objectLanguages.map((row) => row.languageId)).toEqual(['river']);
    expect(fields.workingLanguages.map((row) => row.languageId)).toEqual(['karang']);
    expect(fields.newLanguages.map((row) => row.draftId)).toEqual(['river', 'karang']);
    expect(fields.languageDisplays).toBeUndefined();
  });

  it('defaults a working-card dialect or local variety to an object language', () => {
    const first = appendCreationVariety(
      { lists: { object: [root], working: [root] }, varieties: {} },
      [karang],
      'karang',
      { draftId: 'east', name: 'East' },
      'working',
    );
    expect(creationRoleMemberIds(first.lists, first.varieties, 'object')).toEqual(['east']);
    expect(creationRoleMemberIds(first.lists, first.varieties, 'working')).toEqual(['east']);
    const withEast = appendCreationVariety(
      { lists: { object: [root], working: [root] }, varieties: {} },
      [karang],
      'karang',
      { draftId: 'east', name: 'East' },
      'object',
    );
    const sibling = appendCreationVariety(
      withEast,
      [karang],
      'karang',
      { draftId: 'west', name: 'West' },
      'working',
    );
    expect(creationRoleMemberIds(sibling.lists, sibling.varieties, 'object')).toEqual([
      'east',
      'west',
    ]);
    expect(creationRoleMemberIds(sibling.lists, sibling.varieties, 'working')).toEqual(['west']);
    const withLeaf = appendCreationVariety(
      withEast,
      [karang],
      'karang',
      { draftId: 'stoneford', name: 'Stoneford', dialectId: 'east' },
      'object',
    );
    const parallelLeaf = appendCreationVariety(
      withLeaf,
      [karang],
      'karang',
      { draftId: 'ford', name: 'Ford', dialectId: 'east' },
      'working',
    );
    expect(creationRoleMemberIds(parallelLeaf.lists, parallelLeaf.varieties, 'object')).toEqual([
      'stoneford',
      'ford',
    ]);
    expect(creationRoleMemberIds(parallelLeaf.lists, parallelLeaf.varieties, 'working')).toEqual([
      'ford',
    ]);
    const displaySibling = chooseCreationChild(withEast, 'working', 'karang', {
      draftId: 'west',
      name: 'West',
    });
    expect(creationRoleMemberIds(displaySibling.lists, displaySibling.varieties, 'object')).toEqual(
      ['east', 'west'],
    );
    expect(
      creationRoleMemberIds(displaySibling.lists, displaySibling.varieties, 'working'),
    ).toEqual(['west']);
  });
});
