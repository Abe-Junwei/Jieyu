import type { MetadataSnapshot } from '../app/desktopProjectReadPageAccess';
import type { Locale } from '../i18n';
import { parentMapFromNodes, projectDirectoryLanguageIds } from '../desktop/languageRoleNormalize';
import { projectLanguagePaths, type ProjectLanguageOption } from './projectLanguagePaths';

export function languageDirectoryOptions(
  nodes: ProjectLanguageOption[],
  snapshot: MetadataSnapshot | null,
  selected: string,
  catalog: boolean,
  locale: Locale,
) {
  const members = projectDirectoryLanguageIds(
    [...(snapshot?.objectLanguages ?? []), ...(snapshot?.workingLanguages ?? [])].map(
      (row) => row.languageId,
    ),
    parentMapFromNodes(nodes),
  );
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const paths = projectLanguagePaths(nodes, locale);
  const options = [...byId.values()]
    .filter((node) => catalog || members.has(node.id))
    .map((node) => ({
      ...paths.get(node.id)!,
      id: node.id,
      parent: node.parentId ?? null,
      terms: [
        ...Object.values(node.name),
        node.iso6393 ?? '',
        node.glottocode ?? '',
        ...(node.aliases ?? []).map((row) => row.alias),
      ],
    }))
    .sort((a, b) => a.path.localeCompare(b.path, locale));
  const current =
    options.find((o) => o.id === selected) ??
    options.find((o) => o.id === snapshot?.objectLanguages[0]?.languageId) ??
    options[0];
  return {
    options,
    parts: current?.parts ?? [],
    id: current?.id ?? '',
    root: current?.root ?? '',
    inDirectory: !!current && members.has(current.id),
  };
}

/** One row per language: lowest nodes, plus upper nodes listed in `keep`
 * (those holding a role of their own, or currently open). */
export function listedLanguages<T extends { id: string; parent: string | null }>(
  options: readonly T[],
  keep: ReadonlySet<string>,
) {
  const parents = new Set(options.map((o) => o.parent));
  return options.filter((o) => !parents.has(o.id) || keep.has(o.id));
}

/** A missing membership differs from a role without a default (null). */
export function bindingChanges(
  model: import('./DesktopLanguageDirectory').DirectoryContext['model'],
  id: string,
) {
  const changes = (['object', 'working'] as const).map((role) => {
    const saved = model.snapshot?.[`${role}Languages`].find((row) => row.languageId === id);
    const draft = model.lists[role].find((row) => row.language.draftId === id);
    return { saved, draft };
  });
  return {
    assigned: changes.some(({ saved }) => !!saved),
    rolesChanged: changes.some(({ saved, draft }) => !!saved !== !!draft),
    defaultsChanged: changes.some(
      ({ saved, draft }) => saved?.orthographyId !== draft?.orthographyId,
    ),
    uses: (schemeId: string) => changes.some(({ draft }) => draft?.orthographyId === schemeId),
  };
}
