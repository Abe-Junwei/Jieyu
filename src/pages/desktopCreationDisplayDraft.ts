import type { LanguageDisplay } from '../desktop/languageDisplay';
import { languagePaths, languagePathSeparator } from '../desktop/languagePaths';
import {
  creationDirectoryIds,
  creationParentMap,
  creationRoleMemberIds,
  creationRootId,
  moveObjectOntoChild,
  varietyLanguage,
  type CreationLanguageDraft,
} from './desktopLanguageRoleDraft';
import type { CreationRole, CreationVariety } from './desktopProjectCreationDraft';

export function creationDisplayDraft(
  { lists, varieties }: CreationLanguageDraft,
  values: ReadonlyMap<string, string>,
) {
  const members = [...lists.object, ...lists.working];
  const paths = languagePaths(
    members.map(({ language }) => ({
      id: language.draftId,
      label: language.label,
      iso6393: language.iso6393,
      glottocode: language.definition.glottocode ?? null,
      parentId: language.parentId ?? null,
    })),
  );
  const active = (role: CreationRole) => {
    const ids = new Set(creationRoleMemberIds(lists, varieties, role));
    return lists[role].filter(({ language }) => ids.has(language.draftId));
  };
  const rows = { object: active('object'), working: active('working') };
  const visible = new Set(
    [...rows.object, ...rows.working].map(({ language }) => language.draftId),
  );
  const displays: LanguageDisplay[] = [];
  const invalid = new Set<string>();
  const defaults = new Map<string, string>();
  for (const [languageId, node] of paths) {
    const own = node.parts.at(-1)!;
    defaults.set(languageId, own);
    const value = values.get(languageId)?.trim().normalize('NFC');
    if (value === undefined || value === own) continue;
    if (!/[^\s\p{Cc}\p{Cf}]/u.test(value) || /[\0\p{Cs}]/u.test(value)) {
      if (visible.has(languageId)) invalid.add(languageId);
      continue;
    }
    const path = node.parts.join(languagePathSeparator);
    displays.push(
      value === path
        ? { languageId, mode: 'path', customValue: null }
        : { languageId, mode: 'custom', customValue: value },
    );
  }
  return { paths, rows, displays, invalid, defaults };
}

// Keep the ancestors in each role's draft for rollback, never in the submitted role.
export function chooseCreationChild(
  previous: CreationLanguageDraft,
  role: CreationRole,
  rootId: string,
  item: CreationVariety,
): CreationLanguageDraft {
  const rows = previous.lists[role];
  const root = rows.find(({ language }) => language.draftId === rootId)?.language;
  const parentId = item.dialectId ?? rootId;
  if (!root || !rows.some(({ language }) => language.draftId === parentId)) return previous;
  if (rows.some(({ language }) => language.draftId === item.draftId)) return previous;
  const entries = previous.varieties[rootId] ?? [];
  const shared = [...previous.lists.object, ...previous.lists.working].find(
    ({ language }) => language.draftId === item.draftId,
  );
  const language = shared?.language ?? {
    ...varietyLanguage(root, item.draftId, item.name),
    parentId,
    iso6393: null,
  };
  const lists = { ...previous.lists, [role]: [...rows, { language, orthographyId: null }] };
  const varieties = shared
    ? previous.varieties
    : { ...previous.varieties, [rootId]: [...entries, item] };
  return {
    lists: moveObjectOntoChild(lists, creationParentMap(varieties), parentId, {
      language,
      orthographyId: null,
    }),
    varieties,
  };
}

export function removeCreationMember(
  previous: CreationLanguageDraft,
  role: CreationRole,
  id: string,
): CreationLanguageDraft {
  if (!creationRoleMemberIds(previous.lists, previous.varieties, role).includes(id))
    return previous;
  const rest = previous.lists[role].filter(({ language }) => language.draftId !== id);
  // A hidden ancestor left with no chosen node would pass validation and re-expand later.
  const chosen = new Set(
    creationRoleMemberIds({ ...previous.lists, [role]: rest }, previous.varieties, role).map(
      (row) => creationRootId(row, previous.varieties),
    ),
  );
  const lists = {
    ...previous.lists,
    [role]: rest.filter(({ language }) =>
      chosen.has(creationRootId(language.draftId, previous.varieties)),
    ),
  };
  const used = creationDirectoryIds(lists, previous.varieties);
  const varieties = Object.fromEntries(
    Object.entries(previous.varieties)
      .filter(([root]) => used.has(root))
      .map(([root, children]) => [root, children?.filter((item) => used.has(item.draftId)) ?? []]),
  );
  return { lists, varieties };
}
