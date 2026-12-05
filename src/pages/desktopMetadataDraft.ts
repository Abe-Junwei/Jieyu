import type {
  ProjectLanguage,
  ProjectOrthography,
  MetadataSnapshot,
  MetadataLanguageUse,
} from '../app/desktopProjectReadPageAccess';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import { creationFields, type CreationLanguageLists } from './desktopProjectCreationDraft';
import { dashboardTitle } from './desktopDashboardDisplay';
import { tf, type Locale } from '../i18n';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { completeCreationCatalog } from '../desktop/creationCatalogSelection';

export async function metadataCatalog(
  languages: ProjectLanguage[],
  orthographies: ProjectOrthography[],
  locale: string,
  host: DesktopReadHost,
  selectedIds: string[],
): Promise<CreationCatalogLanguage[]> {
  const entries: CreationCatalogLanguage[] = languages.map((language) => ({
    draftId: language.id,
    label: dashboardTitle(language.name, locale),
    english: language.name.en ?? language.name['en-US'] ?? dashboardTitle(language.name, locale),
    iso6393: language.iso6393,
    ...(language.dialects?.length ? { dialects: language.dialects } : {}),
    ...(language.vernaculars?.length ? { vernaculars: language.vernaculars } : {}),
    definition: {
      name: language.name,
      sourceType: language.sourceType,
      ...(language.iso6393 === null ? {} : { iso6393: language.iso6393 }),
      ...(language.glottocode === null ? {} : { glottocode: language.glottocode }),
      aliases: language.aliases.map(({ alias, aliasType }) => ({ alias, aliasType })),
    },
    orthographies: orthographies
      .filter((item) => item.languageId === language.id)
      .map((item) => ({
        draftId: item.id,
        persisted: true,
        label: dashboardTitle(item.name, locale),
        definition: {
          languageId: item.languageId,
          name: item.name,
          scriptTag: item.scriptTag,
          sourceType: item.sourceType,
        },
      })),
  }));
  return completeCreationCatalog(host, entries, selectedIds, locale);
}
export function metadataLists(
  snapshot: MetadataSnapshot,
  catalog: CreationCatalogLanguage[],
): CreationLanguageLists {
  const role = (members: MetadataSnapshot['objectLanguages']) =>
    members.map((member) => {
      const language = catalog.find((entry) => entry.draftId === member.languageId);
      if (!language) throw new Error('metadata language missing');
      const { languageId: _languageId, ...metadata } = member;
      return { language, ...metadata };
    });
  return { object: role(snapshot.objectLanguages), working: role(snapshot.workingLanguages) };
}
export function existingCreationFields(
  name: string,
  lists: CreationLanguageLists,
  catalog: CreationCatalogLanguage[],
) {
  const fields = creationFields(name.trim().normalize('NFC'), lists);
  const knownLanguages = new Set(catalog.map((entry) => entry.draftId));
  const knownOrthographies = new Set(
    catalog.flatMap((entry) =>
      entry.orthographies.filter((item) => item.persisted).map((item) => item.draftId),
    ),
  );
  return {
    ...fields,
    newLanguages: fields.newLanguages.filter((item) => !knownLanguages.has(item.draftId)),
    newOrthographies: (fields.newOrthographies ?? []).filter(
      (item) => !knownOrthographies.has(item.draftId),
    ),
  };
}

export function formatMetadataLanguageUses(
  uses: MetadataLanguageUse[],
  catalog: CreationCatalogLanguage[],
  locale: Locale,
): string {
  return uses
    .map((use) =>
      tf(
        locale,
        use.layerName === null
          ? 'app.metadata.languageUseManuscript'
          : 'app.metadata.languageUseLayer',
        {
          language:
            catalog.find((language) => language.draftId === use.languageId)?.label ??
            use.languageId,
          manuscript: dashboardTitle(use.manuscriptTitle, locale),
          layer: use.layerName === null ? '' : dashboardTitle(use.layerName, locale),
        },
      ),
    )
    .join(locale === 'zh-CN' ? '；' : '; ');
}
