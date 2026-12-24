import { beforeAll, expect, it } from 'vitest';
import { preloadLocaleDictionary } from '../i18n';
import { shownLanguageNames } from './shownLanguageNames';

const directory = {
  nodes: [
    { id: 'karang', name: { und: 'Karang' } },
    { id: 'stone', name: { und: 'Stone' }, parentId: 'karang' },
  ],
  displays: [{ languageId: 'karang', mode: 'custom' as const, customValue: 'Kareng' }],
};
beforeAll(() => preloadLocaleDictionary('en-US'));

it('names unsaved varieties by their own name and keeps saved custom names', () => {
  const names = shownLanguageNames(directory, ['karang', 'stone'], 'en-US');
  expect(names.get('karang')).toContain('Kareng');
  expect(names.get('stone')).toBe('Stone');
});
