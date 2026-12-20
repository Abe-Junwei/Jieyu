export type RecipientSelection = {
  recipientIds: string[];
  audience: 'everyone' | 'unknown' | null;
};

export type AssignmentChange = (
  { speakerId: string } | (RecipientSelection & { recipientAction?: 'add' | 'remove' })
) & { confirm?: true };

/** The renderer and SQLite compare physical units, not duplicate text-layer projections. */
export interface AssignmentUnit extends Partial<RecipientSelection> {
  id: string;
  layerId: string;
  parentUnitId: string | null;
  speakerId: string | null;
  updatedAt: string;
  interlocutorRevision?: number;
}

export interface AssignmentSpeaker {
  id: string;
  updatedAt: string;
  revisions: object;
  profileRevision: number;
}

function unitIdentity(row: AssignmentUnit) {
  return [
    row.id,
    row.layerId,
    row.parentUnitId,
    row.speakerId,
    row.updatedAt,
    row.interlocutorRevision ?? 0,
    row.audience ?? null,
    row.recipientIds ?? [],
  ];
}
function personIdentity(row: AssignmentSpeaker) {
  return [row.id, row.updatedAt, row.profileRevision, Object.entries(row.revisions).sort()];
}

export function speakerAssignmentBasis(
  manuscriptId: string,
  unitIds: readonly string[],
  units: readonly AssignmentUnit[],
  speaker?: AssignmentSpeaker | AssignmentSpeaker[],
  roster: readonly AssignmentSpeaker[] = [],
): string {
  const byId = new Map<string, AssignmentUnit>();
  const inconsistent = new Set<string>();
  const children = new Map<string, string[]>();
  for (const unit of units) {
    const seen = byId.get(unit.id);
    if (seen) {
      if (JSON.stringify(unitIdentity(seen)) !== JSON.stringify(unitIdentity(unit)))
        inconsistent.add(unit.id);
      continue;
    }
    byId.set(unit.id, unit);
    if (unit.parentUnitId === null) continue;
    const siblings = children.get(unit.parentUnitId) ?? [];
    siblings.push(unit.id);
    children.set(unit.parentUnitId, siblings);
  }
  const affected = new Set(unitIds);
  for (const id of affected) {
    for (const child of children.get(id) ?? []) affected.add(child);
  }
  const current = new Set<string>();
  const tree = [...affected].sort().map((id) => {
    const row = byId.get(id);
    if (!row || inconsistent.has(id)) throw new Error('speaker assignment is stale');
    if (row.speakerId !== null) current.add(row.speakerId);
    for (const id of row.recipientIds ?? []) current.add(id);
    return unitIdentity(row);
  });
  const person = Array.isArray(speaker)
    ? speaker.map(personIdentity)
    : speaker
      ? personIdentity(speaker)
      : null;
  const byPerson = new Map(roster.map((p) => [p.id, p]));
  const previous = [...current].sort().map((id) => {
    const row = byPerson.get(id);
    if (!row) throw new Error('speaker assignment is stale');
    return personIdentity(row);
  });
  return JSON.stringify([manuscriptId, unitIds, tree, person, previous]);
}
