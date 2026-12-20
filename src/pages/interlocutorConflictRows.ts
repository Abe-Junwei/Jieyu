import type { AssignmentChange } from '../desktop/speakerAssignmentBasis';
import type { ConflictScreen } from './InterlocutorConflictDialog';
import { assignmentConflicts, type AssignmentInput } from './desktopRecipients';

export function conflictScreen(action: {
  source: AssignmentInput;
  change: AssignmentChange | null;
  edit: { unitIds: string[] };
}): ConflictScreen | undefined {
  const { source, change, edit } = action;
  if (!change || change.confirm) return;
  const speaker = 'speakerId' in change;
  const person = speaker ? change.speakerId : change.recipientIds[0];
  if (!person) return;
  const units = new Map(
    source.layers.flatMap((layer) => layer.units.map((u) => [u.id, u] as const)),
  );
  const rows = assignmentConflicts(source, edit.unitIds, change).map((row) => {
    const unit = units.get(row.id)!;
    const after = new Set(unit.recipientIds);
    if (speaker) after.delete(person);
    else after.add(person);
    return {
      ...row,
      timed: unit.startMs != null,
      previousId: unit.speakerId,
      afterIds: [...after],
    };
  });
  if (!rows.length) return;
  return { speaker, rows, personId: person, total: edit.unitIds.length };
}
export function selectedLocations(input: AssignmentInput, ids: readonly string[]) {
  const units = new Map(
    input.layers.flatMap((layer) => layer.units.map((u) => [u.id, u] as const)),
  );
  return ids.flatMap((id) => {
    const unit = units.get(id);
    return unit
      ? [{ id, startTime: (unit.startMs ?? 0) / 1000, endTime: (unit.endMs ?? 0) / 1000 }]
      : [];
  });
}
