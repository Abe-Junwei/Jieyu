import type { MetadataSnapshot } from '../app/desktopProjectReadPageAccess';
import { replanRole } from '../desktop/languageRoleNormalize';

/** Role lists and registration for one new dialect or local variety. */
export function languageVarietyPatch({
  snapshot,
  nodes,
  parentId,
  kind,
  name,
  fieldValues,
  roles,
}: {
  snapshot: MetadataSnapshot;
  nodes: readonly { id: string; parentId?: string | null }[];
  parentId: string;
  kind: 'dialect' | 'vernacular';
  name: string;
  fieldValues?: Record<string, unknown> | undefined;
  roles: { object: boolean; working: boolean };
}) {
  const draftId = crypto.randomUUID();
  const make = (languageId: string) => ({ languageId, orthographyId: null });
  const members = (role: 'object' | 'working') => {
    const planned = replanRole<{ languageId: string; orthographyId: string | null }>(
      role,
      snapshot[`${role}Languages`],
      new Set(),
      nodes,
      [{ draftId, parentId }],
      make,
    );
    // New varieties start as object languages unless the form unchecked it.
    const rows = roles[role] ? planned : planned.filter((row) => row.languageId !== draftId);
    return roles[role] && !rows.some((row) => row.languageId === draftId)
      ? [...rows, make(draftId)]
      : rows;
  };
  return {
    objectLanguages: members('object'),
    workingLanguages: members('working'),
    newLanguages: [
      {
        draftId,
        parentId,
        varietyKind: kind,
        definition: {
          name: { und: name },
          sourceType: 'user-custom' as const,
          ...(fieldValues ? { fieldValues } : {}),
        },
      },
    ],
  };
}
