import { afterEach, beforeAll, expect, it } from 'vitest';
import { featureFlags } from '../ai/config/featureFlags';
import { preloadLocaleDictionary } from '../i18n';
import { shownLanguageNames } from './shownLanguageNames';

const directory = {
  nodes: [
    { id: 'karang', name: { und: 'Karang' } },
    { id: 'stone', name: { und: 'Stone' }, parentId: 'karang' },
  ],
  displays: [{ languageId: 'karang', mode: 'custom' as const, customValue: 'Kareng' }],
};
const enabled = featureFlags.desktopLanguageDisplayEnabled;
beforeAll(() => preloadLocaleDictionary('en-US'));
afterEach(() => {
  Object.assign(featureFlags, { desktopLanguageDisplayEnabled: enabled });
});

it('with the entry off, changes only languages that have a saved setting', () => {
  Object.assign(featureFlags, { desktopLanguageDisplayEnabled: false });
  const names = shownLanguageNames(directory, ['karang', 'stone'], 'en-US');
  expect([...names.keys()]).toEqual(['karang']);
  expect(names.get('karang')).toContain('Kareng');
});

it('with the entry on, names unsaved varieties after their root', () => {
  Object.assign(featureFlags, { desktopLanguageDisplayEnabled: true });
  const names = shownLanguageNames(directory, ['stone'], 'en-US');
  expect(names.get('stone')).toBe('Karang');
});
