import { validDesktopFields } from './desktopCustomFieldDraft';
import type {
  CustomFieldDefinition,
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
export const manuscriptLanguageLists = metadataLists;
export function existingCreationFields(
  name: string,
  lists: CreationLanguageLists,
  catalog: CreationCatalogLanguage[],
) {
  const fields = creationFields(name, lists);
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
function membershipOnly(rows: { languageId: string; orthographyId: string | null }[]) {
  return rows.map(({ languageId, orthographyId }) => ({ languageId, orthographyId }));
}
/** Manuscript membership has no dialect columns. Drop them even on a retry of an older payload. */
export function manuscriptMembership<
  T extends {
    objectLanguages: { languageId: string; orthographyId: string | null }[];
    workingLanguages: { languageId: string; orthographyId: string | null }[];
    layerLanguages?: { languageId: string; orthographyId: string | null }[];
  },
>(input: T): T {
  return {
    ...input,
    objectLanguages: membershipOnly(input.objectLanguages),
    workingLanguages: membershipOnly(input.workingLanguages),
    ...(input.layerLanguages === undefined
      ? {}
      : { layerLanguages: membershipOnly(input.layerLanguages) }),
  };
}
export function manuscriptCreationInput(
  name: string,
  lists: CreationLanguageLists,
  catalog: CreationCatalogLanguage[],
  fieldValues: Record<string, unknown>,
  mode: 'existing' | 'import' | 'none',
  assetId: string,
) {
  return manuscriptMembership({
    ...existingCreationFields(name, lists, catalog),
    fieldValues,
    encodingVersion: 1 as const,
    mode: mode === 'none' ? ('text' as const) : ('recording' as const),
    assetId: mode === 'none' ? null : assetId,
  });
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

export function metadataFieldsChanged(
  snapshot: MetadataSnapshot,
  languages: ReturnType<typeof existingCreationFields>,
  fieldValues: Record<string, unknown>,
) {
  return (
    JSON.stringify(languages.objectLanguages) !== JSON.stringify(snapshot.objectLanguages) ||
    JSON.stringify(languages.workingLanguages) !== JSON.stringify(snapshot.workingLanguages) ||
    JSON.stringify(fieldValues) !== JSON.stringify(snapshot.fieldValues)
  );
}

export function mergeDirectoryLists(
  snapshot: MetadataSnapshot,
  next: MetadataSnapshot,
  entries: CreationCatalogLanguage[],
  lists: CreationLanguageLists,
  setConflict: (value: MetadataSnapshot) => void,
) {
  const saved = metadataLists(next, entries);
  const merged: CreationLanguageLists = { object: [], working: [] };
  for (const role of ['object', 'working'] as const) {
    const original = snapshot[role === 'object' ? 'objectLanguages' : 'workingLanguages'];
    const prior = new Map(original.map((row) => [row.languageId, row.orthographyId]));
    const latest = new Map(saved[role].map((row) => [row.language.draftId, row]));
    const local = new Map(lists[role].map((row) => [row.language.draftId, row]));
    // Absent membership and a present role with no default (null) are distinct edits.
    for (const id of new Set([...prior.keys(), ...local.keys(), ...latest.keys()])) {
      const before = prior.get(id),
        draft = local.get(id)?.orthographyId,
        fresh = latest.get(id)?.orthographyId;
      if (draft !== before && fresh !== before && draft !== fresh) {
        setConflict(next);
        return lists;
      }
    }
    for (const [id, row] of local) {
      const fresh = latest.get(id);
      if (prior.get(id) === row.orthographyId) {
        if (fresh) merged[role].push(fresh);
      } else merged[role].push(fresh ? { ...row, language: fresh.language } : row);
    }
    for (const [id, row] of latest) if (!prior.has(id) && !local.has(id)) merged[role].push(row);
  }
  return merged;
}

export interface DirectoryData {
  nodes: ProjectLanguage[];
  schemes: ProjectOrthography[];
}
export async function readDirectory(
  client: ReturnType<typeof import('../app/desktopProjectReadPageAccess').createDesktopClient>,
  sessionId: string,
  languages: ProjectLanguage[],
  next: MetadataSnapshot,
  host: DesktopReadHost,
  locale: Locale,
) {
  const orthographies = (
    await Promise.all(languages.map((language) => client.listOrthographies(sessionId, language.id)))
  ).flat();
  const entries = await metadataCatalog(
    languages,
    orthographies,
    locale,
    host,
    [...next.objectLanguages, ...next.workingLanguages].map((row) => row.languageId),
  );

  return { orthographies, entries };
}

export function metadataUpdateInput(
  snapshot: MetadataSnapshot,
  languageFields: ReturnType<typeof existingCreationFields>,
  name: string,
  description: string,
  fieldValues: Record<string, unknown>,
) {
  const { id, kind } = snapshot;
  return {
    id,
    expectedRevision: snapshot.revision,
    ...(kind === 'manuscript' ? { expectedGeneration: snapshot.lifecycleGeneration! } : {}),
    patch: {
      ...languageFields,
      description: description.trim() ? description : null,
      title: name,
      fieldValues: {
        ...Object.fromEntries(Object.keys(snapshot.fieldValues).map((key) => [key, null])),
        ...fieldValues,
      },
    },
  };
}

export function registerMetadataLanguage(
  model: Pick<import('./ProjectInfoWorkspace').InfoModel, 'catalog' | 'setLists'>,
  registration: keyof CreationLanguageLists,
  language: CreationCatalogLanguage,
) {
  const known =
    model.catalog.find(
      (entry) =>
        entry.draftId === language.draftId ||
        (entry.iso6393 !== null && entry.iso6393 === language.iso6393),
    ) ?? language;
  model.setLists((previous) => ({
    ...previous,
    [registration]: previous[registration].some((row) => row.language.draftId === known.draftId)
      ? previous[registration]
      : [...previous[registration], { language: known, orthographyId: null }],
  }));
}

export function invalidMetadataSection(
  name: string,
  lists: CreationLanguageLists,
  definitions: CustomFieldDefinition[],
  fields: Record<string, unknown>,
) {
  if (!name.trim()) return 'basic';
  if (!lists.object.length || !lists.working.length) return 'languages';
  if (!validDesktopFields(definitions, fields)) return 'custom';
  return undefined;
}

export async function languageUseError(
  client: ReturnType<typeof import('../app/desktopProjectReadPageAccess').createDesktopClient>,
  sessionId: string,
  { id, patch }: ReturnType<typeof metadataUpdateInput>,
  catalog: CreationCatalogLanguage[],
  locale: Locale,
) {
  const uses = await client.getMetadataLanguageUses(sessionId, 'manuscript', {
    id,
    objectLanguages: patch.objectLanguages,
    workingLanguages: patch.workingLanguages,
  });
  return uses.length
    ? tf(locale, 'app.metadata.languageInUse', {
        uses: formatMetadataLanguageUses(uses, catalog, locale),
      })
    : null;
}
