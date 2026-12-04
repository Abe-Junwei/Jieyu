import { expect, it } from 'vitest';
import path from 'node:path';
import { CreationCatalog } from './creationCatalog';
const catalog = new CreationCatalog(path.resolve('public/data/language-support'));
it('browses the full shipped language catalog in bounded pages and searches names, aliases and codes', async () => {
  const page = await catalog.search({ query: '', locale: 'en-US' });
  expect(page.total).toBeGreaterThan(7000);
  expect(page.entries).toHaveLength(40);
  expect(page.next).toBe(40);
  const english = (await catalog.search({ query: '英语', locale: 'zh-CN' })).entries.find(
    (row) => row.iso6393 === 'eng',
  );
  expect(english?.definition.iso6393).toBe('eng');
  expect(english?.orthographies.length).toBeGreaterThan(0);
  expect((await catalog.search({ query: 'jpn', locale: 'en-US' })).entries[0]?.iso6393).toBe('jpn');
  const second = await catalog.search({ query: '', locale: 'en-US', offset: page.next });
  expect(second.entries[0]?.draftId).not.toBe(page.entries[0]?.draftId);
});
it('refuses path-like locales and invalid pagination before reading assets', async () => {
  await expect(catalog.search({ query: '', locale: '../../private' })).rejects.toThrow(
    'invalid catalog',
  );
  await expect(catalog.search({ query: '', locale: 'en-US', offset: -1 })).rejects.toThrow(
    'invalid catalog',
  );
});
