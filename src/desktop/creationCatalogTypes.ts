import type { InlineLanguage, InlineOrthography } from '../db/desktop/projectLanguages';
export interface CreationCatalogLanguage extends InlineLanguage {
  label: string;
  english: string;
  iso6393: string | null;
  orthographies: (InlineOrthography & { label: string })[];
}
export interface CreationCatalogPage {
  entries: CreationCatalogLanguage[];
  total: number;
  next: number | null;
}
