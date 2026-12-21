import type { InlineLanguage, InlineOrthography } from '../db/desktop/projectLanguages';
export interface CreationCatalogLanguage extends InlineLanguage {
  persisted?: true;
  label: string;
  english: string;
  iso6393: string | null;
  orthographies: (InlineOrthography & { label: string; persisted?: true })[];
}
export interface CreationCatalogPage {
  entries: CreationCatalogLanguage[];
  total: number;
  next: number | null;
}
