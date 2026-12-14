import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import type { ProjectCreationFields } from '../desktop/projectCreationTypes';
export type CreationRole = 'object' | 'working';
export interface SelectedCreationLanguage {
  language: CreationCatalogLanguage;
  orthographyId: string | null;
  catalogDraftId?: string;
}
export type CreationLanguageLists = Record<CreationRole, SelectedCreationLanguage[]>;
export function creationFields(name: string, lists: CreationLanguageLists): ProjectCreationFields {
  const members = [...lists.object, ...lists.working];
  const languages = [
    ...new Map(members.map((row) => [row.language.draftId, row.language])).values(),
  ];
  const orthographies = [
    ...new Map(
      members.flatMap((row) =>
        row.language.orthographies
          .filter((item) => item.draftId === row.orthographyId)
          .map((item) => [item.draftId, item] as const),
      ),
    ).values(),
  ];
  const select = (role: CreationRole) =>
    lists[role].map((row) => ({
      languageId: row.language.draftId,
      orthographyId: row.orthographyId,
    }));
  return {
    title: { und: name },
    objectLanguages: select('object'),
    workingLanguages: select('working'),
    newLanguages: languages.map(({ draftId, definition, parentId }) => ({
      draftId,
      definition,
      ...(parentId !== undefined ? { parentId } : {}),
    })),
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
