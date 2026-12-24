import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import {
  directoryLanguageIds,
  mostSpecificRoleMembers,
  moveRolesOntoNewChildren,
  parentMapFromDrafts,
  rollbackRoleAfterRemoval,
  roleMembers,
} from '../desktop/languageRoleNormalize';
import type {
  CreationLanguageLists,
  CreationRole,
  CreationVarieties,
  CreationVariety,
  SelectedCreationLanguage,
} from './desktopProjectCreationDraft';

export function creationParentMap(varieties: CreationVarieties) {
  return parentMapFromDrafts(
    Object.entries(varieties).flatMap(([rootId, entries]) => [
      { draftId: rootId },
      ...(entries ?? []).map((entry) => ({
        draftId: entry.draftId,
        parentId: entry.dialectId ?? rootId,
      })),
    ]),
  );
}

export function creationRootId(languageId: string, varieties: CreationVarieties): string {
  if (varieties[languageId]) return languageId;
  for (const [rootId, entries] of Object.entries(varieties))
    if (entries?.some((entry) => entry.draftId === languageId)) return rootId;
  return languageId;
}

export function creationRoleRoots(
  lists: CreationLanguageLists,
  varieties: CreationVarieties,
  role: CreationRole,
  catalog: SelectedCreationLanguage[],
): SelectedCreationLanguage[] {
  const roots: SelectedCreationLanguage[] = [];
  const seen = new Set<string>();
  for (const member of lists[role]) {
    const rootId = creationRootId(member.language.draftId, varieties);
    if (seen.has(rootId)) continue;
    seen.add(rootId);
    const roleMember = lists[role].find((row) => row.language.draftId === rootId);
    const known =
      roleMember ??
      catalog.find((row) => row.language.draftId === rootId) ??
      [...lists.object, ...lists.working].find((row) => row.language.draftId === rootId);
    if (!known) continue;
    roots.push({
      language: known.language,
      orthographyId: roleMember?.orthographyId ?? known.orthographyId,
    });
  }
  return roots;
}

export function varietyLanguage(
  root: CreationCatalogLanguage,
  draftId: string,
  name: string,
): CreationCatalogLanguage {
  return {
    ...root,
    draftId,
    label: name,
    orthographies: [],
    definition: { name: { und: name }, sourceType: 'user-custom' },
  };
}

export function addVarietyToCreationRole(
  lists: CreationLanguageLists,
  varieties: CreationVarieties,
  role: CreationRole,
  parentId: string,
  child: SelectedCreationLanguage,
): CreationLanguageLists {
  const parentById = creationParentMap(varieties);
  const current = mostSpecificRoleMembers(
    lists[role].map((row) => ({ ...row, languageId: row.language.draftId })),
    parentById,
  );
  const moved = moveRolesOntoNewChildren(
    current,
    [{ draftId: child.language.draftId, parentId }],
    parentById,
    () => ({ ...child, languageId: child.language.draftId }),
  );
  const members = moved.some((row) => row.languageId === child.language.draftId)
    ? moved
    : mostSpecificRoleMembers(
        [...moved, { ...child, languageId: child.language.draftId }],
        parentById,
      );
  return retainCreationRoleRoots(
    lists,
    moveObjectOntoChild(
      {
        ...lists,
        [role]: members.map(({ languageId: _languageId, ...row }) => row),
      },
      parentById,
      parentId,
      child,
    ),
    varieties,
  );
}

/** A child added from the working card also takes the parent's object role. */
export function moveObjectOntoChild(
  lists: CreationLanguageLists,
  parentById: ReturnType<typeof creationParentMap>,
  parentId: string,
  child: SelectedCreationLanguage,
): CreationLanguageLists {
  if (lists.object.some((row) => row.language.draftId === child.language.draftId)) return lists;
  const held = mostSpecificRoleMembers(
    lists.object.map((row) => ({ languageId: row.language.draftId })),
    parentById,
  ).some((row) => row.languageId === parentId);
  return held ? { ...lists, object: [...lists.object, { ...child, orthographyId: null }] } : lists;
}

export function creationRoleMemberIds(
  lists: CreationLanguageLists,
  varieties: CreationVarieties,
  role: CreationRole,
): string[] {
  const parentById = creationParentMap(varieties);
  return roleMembers(
    role,
    mostSpecificRoleMembers(
      lists[role].map((row) => ({ languageId: row.language.draftId })),
      parentById,
    ),
    parentById,
  ).map((row) => row.languageId);
}

function retainCreationRoleRoots(
  previous: CreationLanguageLists,
  next: CreationLanguageLists,
  varieties: CreationVarieties,
): CreationLanguageLists {
  const retain = (role: CreationRole) => {
    const present = new Set(next[role].map((row) => row.language.draftId));
    const roots = new Set(next[role].map((row) => creationRootId(row.language.draftId, varieties)));
    const kept = previous[role].filter(
      (row) =>
        row.language.draftId === creationRootId(row.language.draftId, varieties) &&
        roots.has(row.language.draftId) &&
        !present.has(row.language.draftId),
    );
    return [...kept, ...next[role]];
  };
  return { object: retain('object'), working: retain('working') };
}

export function removeVarietiesFromCreationRoles(
  lists: CreationLanguageLists,
  varieties: CreationVarieties,
  removedIds: ReadonlySet<string>,
  restore: (languageId: string) => SelectedCreationLanguage,
): CreationLanguageLists {
  const parentById = creationParentMap(varieties);
  const next = (role: CreationRole) =>
    rollbackRoleAfterRemoval(
      role,
      lists[role].map((row) => ({ ...row, languageId: row.language.draftId })),
      removedIds,
      parentById,
      (languageId) => ({ ...restore(languageId), languageId }),
    ).map(({ languageId: _languageId, ...row }) => row);
  return retainCreationRoleRoots(
    lists,
    { object: next('object'), working: next('working') },
    varieties,
  );
}

export function creationDirectoryIds(
  lists: CreationLanguageLists,
  varieties: CreationVarieties,
): Set<string> {
  return directoryLanguageIds(
    [...lists.object, ...lists.working].map((row) => row.language.draftId),
    creationParentMap(varieties),
  );
}

export type CreationLanguageDraft = {
  lists: CreationLanguageLists;
  varieties: CreationVarieties;
};

export function replaceCreationRole(
  previous: CreationLanguageDraft,
  role: CreationRole,
  members: CreationLanguageLists[CreationRole],
): CreationLanguageDraft {
  const nextRoots = new Set(members.map(({ language }) => language.draftId));
  const kept = previous.lists[role].filter((row) => {
    const rootId = creationRootId(row.language.draftId, previous.varieties);
    return nextRoots.has(rootId) && row.language.draftId !== rootId;
  });
  // Choosing a subdivided language as object means its subdivisions.
  const added =
    role === 'object'
      ? members.flatMap(({ language }) => {
          const entries = previous.varieties[language.draftId] ?? [];
          if (
            kept.some(
              (row) =>
                creationRootId(row.language.draftId, previous.varieties) === language.draftId,
            )
          )
            return [];
          return entries.map((entry) => ({
            language: previous.lists.working.find((row) => row.language.draftId === entry.draftId)
              ?.language ?? {
              ...varietyLanguage(language, entry.draftId, entry.name),
              parentId: entry.dialectId ?? language.draftId,
              iso6393: null,
            },
            orthographyId: null,
          }));
        })
      : [];
  const lists = { ...previous.lists, [role]: [...members, ...kept, ...added] };
  const selected = new Set(
    [...lists.object, ...lists.working].map(({ language }) =>
      creationRootId(language.draftId, previous.varieties),
    ),
  );
  return {
    lists,
    varieties: Object.fromEntries(
      Object.entries(previous.varieties).filter(([id]) => selected.has(id)),
    ),
  };
}

export function applyCreationScheme(
  lists: CreationLanguageLists,
  role: CreationRole,
  languageId: string,
  updated: CreationCatalogLanguage,
  draftId: string | null,
): CreationLanguageLists {
  const members = (key: CreationRole) =>
    lists[key].map((row) =>
      row.language.draftId === languageId
        ? { language: updated, orthographyId: key === role ? draftId : row.orthographyId }
        : row,
    );
  return { object: members('object'), working: members('working') };
}

export function appendCreationVariety(
  previous: CreationLanguageDraft,
  localLanguages: CreationCatalogLanguage[],
  languageId: string,
  item: CreationVariety,
  role: CreationRole,
): CreationLanguageDraft {
  const { dialectId } = item;
  const entries = previous.varieties[languageId] ?? [];
  if (dialectId && !entries.some((row) => !row.dialectId && row.draftId === dialectId))
    return previous;
  const varieties = { ...previous.varieties, [languageId]: [...entries, item] };
  const root =
    [...previous.lists.object, ...previous.lists.working].find(
      (row) => row.language.draftId === languageId,
    )?.language ?? localLanguages.find((row) => row.draftId === languageId);
  if (!root) return { ...previous, varieties };
  return {
    varieties,
    lists: addVarietyToCreationRole(previous.lists, varieties, role, dialectId ?? languageId, {
      language: varietyLanguage(root, item.draftId, item.name),
      orthographyId: null,
    }),
  };
}

export function dropCreationVariety(
  previous: CreationLanguageDraft,
  localLanguages: CreationCatalogLanguage[],
  languageId: string,
  draftId: string,
): CreationLanguageDraft {
  const removedIds = new Set(
    (previous.varieties[languageId] ?? [])
      .filter((entry) => entry.draftId === draftId || entry.dialectId === draftId)
      .map((entry) => entry.draftId),
  );
  const varieties = {
    ...previous.varieties,
    [languageId]: previous.varieties[languageId]?.filter(
      (entry) => entry.draftId !== draftId && entry.dialectId !== draftId,
    ),
  };
  const root =
    localLanguages.find((row) => row.draftId === languageId) ??
    [...previous.lists.object, ...previous.lists.working].find(
      (row) => row.language.draftId === languageId,
    )?.language;
  return {
    varieties,
    lists: removeVarietiesFromCreationRoles(
      previous.lists,
      previous.varieties,
      removedIds,
      (id) => ({
        language:
          id === languageId && root
            ? root
            : varietyLanguage(
                root ?? previous.lists.object[0]!.language,
                id,
                previous.varieties[languageId]?.find((entry) => entry.draftId === id)?.name ?? id,
              ),
        orthographyId: null,
      }),
    ),
  };
}

export function registerCreationRole(
  previous: CreationLanguageDraft,
  role: CreationRole,
  language: CreationCatalogLanguage,
): CreationLanguageDraft {
  const members = previous.lists[role];
  if (members.some((row) => row.language.draftId === language.draftId)) return previous;
  return {
    ...previous,
    lists: {
      ...previous.lists,
      [role]: [...members, { language, orthographyId: null }],
    },
  };
}
