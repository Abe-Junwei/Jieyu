import type { InlineLanguage, InlineOrthography } from '../db/desktop/projectLanguages';
export interface CreationCatalogLanguage extends InlineLanguage {
  label: string;
  english: string;
  iso6393: string | null;
  dialects?: string[];
  vernaculars?: string[];
  orthographies: (InlineOrthography & { label: string; persisted?: true })[];
}
export interface CreationCatalogPage {
  entries: CreationCatalogLanguage[];
  total: number;
  next: number | null;
}
