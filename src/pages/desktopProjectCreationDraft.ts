import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import type { ProjectCreationFields } from '../desktop/projectCreationTypes';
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
): ProjectCreationFields {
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
    lists[role].flatMap((row) => [
      { languageId: row.language.draftId, orthographyId: row.orthographyId },
      ...(varieties[row.language.draftId] ?? []).map(({ draftId }) => ({
        languageId: draftId,
        orthographyId: null,
      })),
    ]);
  return {
    title: { und: name },
    objectLanguages: select('object'),
    workingLanguages: select('working'),
    newLanguages: languages.flatMap(({ draftId: parentId, definition }) => [
      { draftId: parentId, definition },
      ...(varieties[parentId] ?? []).map(({ draftId, name, dialectId }) => ({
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
