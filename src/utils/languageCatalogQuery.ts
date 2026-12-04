/** Search spelling only; never apply compatibility normalization to language identities or saved names. */
export function normalizeLanguageCatalogQuery(value: string | undefined): string {
  return value?.normalize('NFKC').trim().toLowerCase() ?? '';
}
