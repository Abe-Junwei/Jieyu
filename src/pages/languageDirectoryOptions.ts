import type { ProjectLanguage, MetadataSnapshot } from '../app/desktopProjectReadPageAccess';
import type { Locale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';

export function languageDirectoryOptions(
  nodes: Pick<ProjectLanguage, 'id' | 'name' | 'parentId'>[],
  snapshot: MetadataSnapshot | null,
  selected: string,
  catalog: boolean,
  locale: Locale,
) {
  const members = new Set(
    [...(snapshot?.objectLanguages ?? []), ...(snapshot?.workingLanguages ?? [])].map(
      (row) => row.languageId,
    ),
  );
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const options = (catalog ? nodes : nodes.filter((n) => members.has(n.id)))
    .map((node) => {
      const label = dashboardTitle(node.name, locale);
      const parts = [label];
      const seen = new Set([node.id]);
      let root = node;
      while (root.parentId && !seen.has(root.parentId)) {
        const parent = byId.get(root.parentId);
        if (!parent) break;
        seen.add(parent.id);
        root = parent;
        parts.unshift(dashboardTitle(parent.name, locale));
      }
      return {
        id: node.id,
        label,
        parent: node.parentId ?? null,
        root: root.id,
        parts,
        path: parts.join(' / '),
      };
    })
    .sort((a, b) => a.path.localeCompare(b.path, locale));
  const current =
    options.find((o) => o.id === selected) ??
    options.find((o) => o.id === snapshot?.objectLanguages[0]?.languageId) ??
    options[0];
  return { options, parts: current?.parts ?? [], id: current?.id ?? '', root: current?.root ?? '' };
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
