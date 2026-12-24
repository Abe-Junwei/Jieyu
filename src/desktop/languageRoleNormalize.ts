export type LanguageParentMap = ReadonlyMap<string, string | null | undefined>;

export function languageAncestors(id: string, parentById: LanguageParentMap): string[] {
  const ancestors: string[] = [];
  const seen = new Set<string>([id]);
  let parent = parentById.get(id) ?? null;
  while (parent) {
    if (seen.has(parent)) break;
    ancestors.push(parent);
    seen.add(parent);
    parent = parentById.get(parent) ?? null;
  }
  return ancestors;
}

export function isLanguageAncestor(
  ancestorId: string,
  nodeId: string,
  parentById: LanguageParentMap,
): boolean {
  return languageAncestors(nodeId, parentById).includes(ancestorId);
}

/** Keep only the most specific node on a path. Different branches stay. */
export function mostSpecificRoleMembers<T extends { languageId: string }>(
  members: readonly T[],
  parentById: LanguageParentMap,
): T[] {
  return members.filter(
    (member) =>
      !members.some(
        (other) =>
          other.languageId !== member.languageId &&
          isLanguageAncestor(member.languageId, other.languageId, parentById),
      ),
  );
}

export function hasChildLanguage(
  id: string,
  parentById: LanguageParentMap,
  removedIds: ReadonlySet<string> = new Set(),
): boolean {
  for (const [child, parent] of parentById)
    if (parent === id && !removedIds.has(child)) return true;
  return false;
}

/**
 * Object languages are only the lowest nodes, so one chain counts as one language.
 * Working languages keep whatever was chosen, including an ancestor.
 */
export function roleMembers<T extends { languageId: string }>(
  role: 'object' | 'working',
  members: readonly T[],
  parentById: LanguageParentMap,
  removedIds?: ReadonlySet<string>,
): T[] {
  if (role === 'working') return [...members];
  return members.filter((row) => !hasChildLanguage(row.languageId, parentById, removedIds));
}

export function directoryLanguageIds(
  roleIds: Iterable<string>,
  parentById: LanguageParentMap,
): Set<string> {
  const ids = new Set<string>();
  for (const id of roleIds) {
    ids.add(id);
    for (const ancestor of languageAncestors(id, parentById)) ids.add(ancestor);
  }
  return ids;
}

/** Project directory: role nodes, their ancestors, and every variety registered below them. */
export function projectDirectoryLanguageIds(
  roleIds: Iterable<string>,
  parentById: LanguageParentMap,
): Set<string> {
  const ids = directoryLanguageIds(roleIds, parentById);
  for (let grew = true; grew;) {
    grew = false;
    for (const [id, parent] of parentById)
      if (parent && ids.has(parent) && !ids.has(id)) {
        ids.add(id);
        grew = true;
      }
  }
  return ids;
}

export function parentMapFromNodes(
  nodes: Iterable<{ id: string; parentId?: string | null }>,
): Map<string, string | null> {
  return new Map([...nodes].map((node) => [node.id, node.parentId ?? null]));
}

export function parentMapFromDrafts(
  drafts: Iterable<{ draftId: string; parentId?: string }>,
): Map<string, string | null> {
  return new Map([...drafts].map((draft) => [draft.draftId, draft.parentId ?? null]));
}

/** Adding a child moves the parent's object role onto that child. */
export function moveRolesToChild<T extends { languageId: string }>(
  members: readonly T[],
  parentId: string,
  child: T,
): T[] {
  if (!members.some((row) => row.languageId === parentId)) return [...members];
  return [...members.filter((row) => row.languageId !== parentId), child];
}

/** Registering a child moves an ancestor role onto that child. */
export function moveRolesOntoNewChildren<T extends { languageId: string }>(
  members: readonly T[],
  children: Iterable<{ draftId: string; parentId?: string | null }>,
  parentById: LanguageParentMap,
  makeChild: (child: { draftId: string; parentId?: string | null }) => T,
): T[] {
  const rows = [...members];
  const assigned = new Set(rows.map((row) => row.languageId));
  const ordered = [...children].sort(
    (left, right) =>
      languageAncestors(left.draftId, parentById).length -
      languageAncestors(right.draftId, parentById).length,
  );
  for (const child of ordered) {
    if (assigned.has(child.draftId)) continue;
    const ancestors = languageAncestors(child.draftId, parentById);
    if (!ancestors.some((id) => assigned.has(id))) continue;
    rows.push(makeChild(child));
    assigned.add(child.draftId);
  }
  return mostSpecificRoleMembers(rows, parentById);
}

/** One save can remove nodes and add children; roll back first, then hand on to the new ones. */
export function replanRole<T extends { languageId: string }>(
  role: 'object' | 'working',
  members: readonly T[],
  removedIds: ReadonlySet<string>,
  nodes: readonly { id: string; parentId?: string | null }[],
  added: readonly { draftId: string; parentId?: string }[],
  make: (languageId: string) => T,
): T[] {
  const existing = parentMapFromNodes(nodes);
  const rows = rollbackRoleAfterRemoval(role, members, removedIds, existing, make);
  if (role === 'working') return rows;
  return moveRolesOntoNewChildren(
    rows,
    added,
    new Map([...existing, ...parentMapFromDrafts(added)]),
    (child) => make(child.draftId),
  );
}

/** Choosing a subdivided language as object means its lowest subdivisions. */
export function lowestLanguageIds(
  id: string,
  nodes: readonly { id: string; parentId?: string | null }[],
): string[] {
  const children = nodes.filter((node) => node.parentId === id);
  return children.length ? children.flatMap((node) => lowestLanguageIds(node.id, nodes)) : [id];
}

/**
 * After a node is removed, restore the role to the nearest remaining ancestor
 * unless another descendant of that ancestor still holds the role. The object
 * role also needs that ancestor to have no children left.
 */
export function rollbackRoleAfterRemoval<T extends { languageId: string }>(
  role: 'object' | 'working',
  members: readonly T[],
  removedIds: ReadonlySet<string>,
  parentById: LanguageParentMap,
  restore: (languageId: string) => T,
): T[] {
  const next = members.filter((row) => !removedIds.has(row.languageId));
  const held = new Set(next.map((row) => row.languageId));
  for (const removedId of removedIds) {
    if (!members.some((row) => row.languageId === removedId)) continue;
    for (const ancestor of languageAncestors(removedId, parentById)) {
      if (removedIds.has(ancestor) || held.has(ancestor)) continue;
      const blocked = [...held].some(
        (id) => id !== ancestor && isLanguageAncestor(ancestor, id, parentById),
      );
      if (blocked || (role === 'object' && hasChildLanguage(ancestor, parentById, removedIds)))
        break;
      next.push(restore(ancestor));
      held.add(ancestor);
      break;
    }
  }
  return next;
}
