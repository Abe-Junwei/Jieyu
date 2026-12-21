import type { CreationCatalogLanguage } from './creationCatalogTypes';
import type { DesktopReadHost } from './projectReadHost';

/** Merge suggestions into project identities; existing orthography IDs always win. */
export function mergeCreationCatalogLanguage(
  known: CreationCatalogLanguage,
  candidate: CreationCatalogLanguage,
): CreationCatalogLanguage {
  if (
    known.draftId !== candidate.draftId &&
    (known.iso6393 === null || known.iso6393 !== candidate.iso6393)
  )
    return known;
  const signature = (item: CreationCatalogLanguage['orthographies'][number]) =>
    JSON.stringify([
      Object.entries(item.definition.name).sort(([a], [b]) => a.localeCompare(b)),
      item.definition.scriptTag,
      item.definition.sourceType,
    ]);
  const orthographies = [...known.orthographies];
  for (const item of candidate.orthographies) {
    if (
      !orthographies.some(
        (row) => row.draftId === item.draftId || signature(row) === signature(item),
      )
    )
      orthographies.push({
        ...item,
        // The same reference scheme can be offered to independent nodes sharing one ISO.
        draftId: JSON.stringify([known.draftId, item.draftId]),
        definition: { ...item.definition, languageId: known.draftId },
      });
  }
  return { ...known, orthographies };
}

export async function completeCreationCatalog(
  host: Pick<DesktopReadHost, 'searchCreationLanguages'>,
  entries: CreationCatalogLanguage[],
  selectedIds: string[],
  locale: string,
): Promise<CreationCatalogLanguage[]> {
  const search = host.searchCreationLanguages;
  if (!search) return entries;
  const selected = new Set(selectedIds);
  return Promise.all(
    entries.map(async (known) => {
      if (!selected.has(known.draftId) || known.iso6393 === null) return known;
      const page = await search({ query: known.iso6393, locale });
      const candidate = page.entries.find((row) => row.iso6393 === known.iso6393);
      return candidate ? mergeCreationCatalogLanguage(known, candidate) : known;
    }),
  );
}
