/** The renderer and SQLite compare the same physical units, not duplicate text-layer projections. */
export interface AssignmentUnit {
  id: string;
  layerId: string;
  parentUnitId: string | null;
  speakerId: string | null;
  updatedAt: string;
}

export interface AssignmentSpeaker {
  id: string;
  updatedAt: string;
  revisions: object;
}

export function speakerAssignmentBasis(
  manuscriptId: string,
  unitIds: readonly string[],
  units: readonly AssignmentUnit[],
  speaker?: AssignmentSpeaker,
): string {
  const byId = new Map<string, AssignmentUnit>();
  const inconsistent = new Set<string>();
  const children = new Map<string, string[]>();
  // Each text layer is queried separately. An intervening write can split their snapshots.
  for (const unit of units) {
    const seen = byId.get(unit.id);
    if (seen) {
      if (
        seen.layerId === unit.layerId &&
        seen.parentUnitId === unit.parentUnitId &&
        seen.speakerId === unit.speakerId &&
        seen.updatedAt === unit.updatedAt
      )
        continue;
      inconsistent.add(unit.id);
    } else byId.set(unit.id, unit);
    if (unit.parentUnitId === null) continue;
    const siblings = children.get(unit.parentUnitId) ?? [];
    siblings.push(unit.id);
    children.set(unit.parentUnitId, siblings);
  }
  const affected = new Set(unitIds);
  for (const id of affected) {
    for (const child of children.get(id) ?? []) affected.add(child);
  }
  const tree = [...affected].sort().map((id) => {
    const row = byId.get(id);
    if (!row || inconsistent.has(id)) throw new Error('speaker assignment is stale');
    return [id, row.layerId, row.parentUnitId, row.speakerId, row.updatedAt];
  });
  const person = speaker
    ? [speaker.id, speaker.updatedAt, Object.entries(speaker.revisions).sort()]
    : null;
  return JSON.stringify([manuscriptId, unitIds, tree, person]);
}
