import fs from 'node:fs/promises';
import path from 'node:path';
import { TOP50_REVIEWED_ORTHOGRAPHIES } from '../data/orthographyTop50Reviewed';
import { normalizeLanguageCatalogQuery as normalize } from '../utils/languageCatalogQuery';
import type { CreationCatalogPage, CreationCatalogLanguage } from './creationCatalogTypes';

interface Display {
  english: string;
  native?: string;
  byLocale?: Record<string, string>;
}
interface Generated {
  iso6393: string;
  orthographySeeds: { id: string; labelEn: string; scriptCode: string }[];
}
interface Data {
  rows: [string, string, ...unknown[]][];
  display: Record<string, Display>;
  aliases: Record<string, string[]>;
  generated: Generated[];
}
const LOCALES = new Set(['en-US', 'zh-CN', 'fr-FR', 'es-ES', 'de-DE']);

/** New-project catalog is shipped read-only data; no other project's catalog or legacy localStorage cache. */
export class CreationCatalog {
  private pending: Promise<Data> | undefined;
  constructor(private readonly root: string) {}
  private load(): Promise<Data> {
    if (!this.pending) {
      const read = async (name: string) =>
        JSON.parse(await fs.readFile(path.join(this.root, name), 'utf8'));
      this.pending = Promise.all([
        read('iso6393-seed-rows.json'),
        read('language-display-names.core.json'),
        read('language-query-aliases.json'),
        read('top500-language-orthography-seeds.json'),
      ])
        .then(([rows, display, aliases, generated]) => {
          if (
            !Array.isArray(rows) ||
            !rows.length ||
            !display.languages ||
            !aliases.aliasesByCode ||
            !Array.isArray(generated.languages)
          )
            throw new Error('invalid shipped language catalog');
          return {
            rows,
            display: display.languages,
            aliases: aliases.aliasesByCode,
            generated: generated.languages,
          };
        })
        .catch((error) => {
          this.pending = undefined;
          throw error;
        });
    }
    return this.pending;
  }
  async search(raw: unknown): Promise<CreationCatalogPage> {
    if (!raw || typeof raw !== 'object') throw new Error('invalid catalog query');
    const {
      query,
      locale,
      offset = 0,
    } = raw as { query?: unknown; locale?: unknown; offset?: unknown };
    if (
      typeof query !== 'string' ||
      query.length > 128 ||
      typeof locale !== 'string' ||
      !LOCALES.has(locale) ||
      !Number.isSafeInteger(offset) ||
      (offset as number) < 0
    )
      throw new Error('invalid catalog query');
    const data = await this.load();
    const q = normalize(query);
    const matches = data.rows
      .map(([code, english]) => {
        const display = data.display[code];
        const label = display?.byLocale?.[locale] ?? display?.english ?? english;
        const labels = [label, english, display?.native ?? '', ...(data.aliases[code] ?? [])].map(
          normalize,
        );
        const rank = !q
          ? 0
          : code === q
            ? 0
            : labels.includes(q)
              ? 1
              : code.startsWith(q)
                ? 2
                : labels.some((name) => name.startsWith(q))
                  ? 3
                  : labels.some((name) => name.includes(q))
                    ? 4
                    : -1;
        return { code, english, label, rank, display };
      })
      .filter((row) => row.rank >= 0)
      .sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label, locale));
    const start = offset as number;
    const entries: CreationCatalogLanguage[] = matches.slice(start, start + 40).map((row) => {
      const draftId = `catalog:${row.code}`;
      const reviewed = TOP50_REVIEWED_ORTHOGRAPHIES.filter((item) => item.languageId === row.code);
      const generated =
        data.generated.find((item) => item.iso6393 === row.code)?.orthographySeeds ?? [];
      const orthographies = reviewed.length
        ? reviewed.map((item) => ({
            draftId: `orthography:${item.id}`,
            label:
              item.name[locale === 'zh-CN' ? 'zho' : 'eng'] ??
              Object.values(item.name)[0] ??
              item.id,
            definition: {
              languageId: draftId,
              name: { und: item.name.eng ?? Object.values(item.name)[0]! },
              scriptTag: item.scriptTag ?? 'Zyyy',
              sourceType: 'built-in-reviewed',
            },
          }))
        : generated.map((item) => ({
            draftId: `orthography:${item.id}`,
            label: item.labelEn,
            definition: {
              languageId: draftId,
              name: { und: item.labelEn },
              scriptTag: item.scriptCode,
              sourceType: 'built-in-generated',
            },
          }));
      return {
        draftId,
        label: row.label,
        english: row.english,
        iso6393: row.code,
        orthographies,
        definition: {
          name: { und: row.label, en: row.english },
          iso6393: row.code,
          sourceType: 'built-in-reviewed',
        },
      };
    });
    return {
      entries,
      total: matches.length,
      next: start + entries.length < matches.length ? start + entries.length : null,
    };
  }
}
