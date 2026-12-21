import fs from 'node:fs';
import path from 'node:path';
import {
  buildBaselineLanguageCatalogRuntimeCacheFromPublicRecords,
  primeLanguageCatalogRuntimeCacheForSession,
} from '../data/languageCatalogRuntimeCache';
import type { LanguageDisplayCoreEntry } from '../data/languageNameTypes';
import { hydrateIso6393SeedsFromRows, type Iso639_3SeedRow } from '../data/iso6393Seed';

let loaded = false;
let catalogRoot = path.resolve('public/data/language-support');

export function setImportLanguageCatalogRoot(root: string): void {
  catalogRoot = root;
  loaded = false;
}

// Load only on the first EAF preview/import. Never continue with a partial catalog.
export function ensureImportLanguageCatalog(): void {
  if (loaded) return;
  function read<T>(name: string): T {
    return JSON.parse(fs.readFileSync(path.join(catalogRoot, name), 'utf8')) as T;
  }
  const isoRows = read<Iso639_3SeedRow[]>('iso6393-seed-rows.json');

  const displayPayload = read<{ languages: Record<string, LanguageDisplayCoreEntry> }>(
    'language-display-names.core.json',
  );
  const aliasPayload = read<{
    aliasToCode: Record<string, string>;
    aliasesByCode: Record<string, readonly string[]>;
  }>('language-query-aliases.json');

  if (
    !Array.isArray(isoRows) ||
    !isoRows.length ||
    !displayPayload.languages ||
    !aliasPayload.aliasToCode ||
    !aliasPayload.aliasesByCode
  )
    throw Error('invalid shipped language catalog');
  hydrateIso6393SeedsFromRows(isoRows);
  primeLanguageCatalogRuntimeCacheForSession(
    buildBaselineLanguageCatalogRuntimeCacheFromPublicRecords(
      displayPayload.languages,
      aliasPayload.aliasToCode,
      aliasPayload.aliasesByCode,
    ),
  );
  loaded = true;
}
