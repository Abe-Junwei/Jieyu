import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import type { LanguageDisplay } from '../desktop/languageDisplay';
import { mostSpecificRoleMembers, roleMembers } from '../desktop/languageRoleNormalize';
import type { ProjectCreationFields } from '../desktop/projectCreationTypes';
import {
  creationDirectoryIds,
  creationParentMap,
  creationRootId,
} from './desktopLanguageRoleDraft';
export type CreationRole = 'object' | 'working';
export interface SelectedCreationLanguage {
  language: CreationCatalogLanguage;
  orthographyId: string | null;
}
export type CreationLanguageLists = Record<CreationRole, SelectedCreationLanguage[]>;
export type CreationVariety = {
  draftId: string;
  name: string;
  dialectId?: string;
};
export type CreationVarieties = Partial<Record<string, CreationVariety[]>>;

export function creationFields(
  name: string,
  lists: CreationLanguageLists,
  varieties: CreationVarieties = {},
  catalog: CreationCatalogLanguage[] = [],
  languageDisplays?: LanguageDisplay[],
): ProjectCreationFields {
  const parentById = creationParentMap(varieties);
  const select = (role: CreationRole) => {
    const rows = lists[role].map((row) => ({
      languageId: row.language.draftId,
      orthographyId: row.orthographyId,
    }));
    // Creation drafts keep the card's ancestors for rollback; they are never submitted.
    return roleMembers(role, mostSpecificRoleMembers(rows, parentById), parentById);
  };
  const objectLanguages = select('object');
  const workingLanguages = select('working');
  const directoryIds = creationDirectoryIds(lists, varieties);
  const members = [...lists.object, ...lists.working];
  const known = [...catalog, ...members.map((row) => row.language)];
  const roots = [...new Set([...directoryIds].map((id) => creationRootId(id, varieties)))];
  const languages = roots.flatMap((rootId) => {
    const language = known.find((row) => row.draftId === rootId);
    return language ? [language] : [];
  });
  const orthographies = [
    ...new Map(
      members.flatMap((row) =>
        row.language.orthographies
          .filter(
            (item) =>
              item.draftId === row.orthographyId && directoryIds.has(item.definition.languageId),
          )
          .map((item) => [item.draftId, item] as const),
      ),
    ).values(),
  ];
  const displays = languageDisplays?.filter((row) => directoryIds.has(row.languageId));
  return {
    title: { und: name },
    objectLanguages,
    workingLanguages,
    ...(displays?.length ? { languageDisplays: displays } : {}),
    newLanguages: languages.flatMap(({ draftId: parentId, definition }) => [
      { draftId: parentId, definition },
      ...(varieties[parentId] ?? [])
        .filter(({ draftId }) => directoryIds.has(draftId))
        .map(({ draftId, name, dialectId }) => ({
          draftId,
          parentId: dialectId ?? parentId,
          varietyKind: dialectId ? ('vernacular' as const) : ('dialect' as const),
          definition: { name: { und: name }, sourceType: 'user-custom' as const },
        })),
    ]),
    ...(orthographies.length
      ? {
          newOrthographies: orthographies.map(({ draftId, definition }) => ({
            draftId,
            definition,
          })),
        }
      : {}),
    fieldValues: {},
  };
}
