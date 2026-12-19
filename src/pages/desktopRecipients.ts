import { featureFlags } from '../ai/config/featureFlags';
import { speakerAssignmentBasis, type AssignmentSpeaker } from '../desktop/speakerAssignmentBasis';
import { segmentMenuTargets } from './desktopTranscriptionSegmentMenu';
import type { AssignmentChange, AssignmentUnit } from '../desktop/speakerAssignmentBasis';
import type { RecipientMenu } from './desktopTranscriptionSpeakerMenuItem';
export function recipientMenu(
  targets: readonly string[],
  layers: readonly {
    units: readonly ({ id: string; parentUnitId?: string | null } & Partial<AssignmentUnit>)[];
  }[],
  apply: (change: AssignmentChange) => void,
): RecipientMenu {
  const units = new Map(layers.flatMap((l) => l.units.map((u) => [u.id, u] as const)));
  const rows = targets.map((id) => units.get(id));
  const counts = new Map<string, number>();
  for (const row of rows)
    for (const id of row?.recipientIds ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
  return {
    counts,
    total: targets.length,
    reflects: (written) =>
      written.every((next) => {
        const row = units.get(next.id);
        return (
          row !== undefined &&
          row.updatedAt === next.updatedAt &&
          row.interlocutorRevision === next.interlocutorRevision &&
          row.speakerId === next.speakerId &&
          (row.audience ?? null) === (next.audience ?? null) &&
          JSON.stringify(row.recipientIds ?? []) === JSON.stringify(next.recipientIds ?? [])
        );
      }),
    inherited: rows.some((row) => !!row?.parentUnitId),
    ranges: {
      everyone: rows.filter((row) => row?.audience === 'everyone').length,
      unknown: rows.filter((row) => row?.audience === 'unknown').length,
    },
    active: counts.size > 0 || rows.some((row) => row?.audience),
    current: rows.every((row) => row?.audience === rows[0]?.audience)
      ? (rows[0]?.audience ?? null)
      : null,
    toggle: (id) =>
      apply({
        recipientIds: [id],
        audience: null,
        recipientAction: counts.get(id) === targets.length ? 'remove' : 'add',
      }),
    scope: (audience) =>
      apply({
        recipientIds: [],
        audience: rows.every((row) => row?.audience === audience) ? null : audience,
      }),
  };
}

export interface AssignmentInput {
  manuscriptId: string | null;
  selectedUnitIds: readonly string[];
  speakers: readonly (AssignmentSpeaker & { name?: string })[];
  beforeMetadata?: ((ids: readonly string[], go: () => void) => void) | undefined;
  layers: readonly {
    id: string;
    units: readonly {
      id: string;
      startMs?: number | null;
      endMs?: number | null;
      layerId?: string;
      parentUnitId?: string | null;
      speakerId: string | null;
      updatedAt: string;
      recipientIds?: string[];
      audience?: 'everyone' | 'unknown' | null;
      interlocutorRevision?: number;
    }[];
  }[];
}
export function assignmentSelection(
  input: AssignmentInput,
  unitId: string,
  frozenIds: readonly string[] | undefined,
  change: AssignmentChange | null,
) {
  if (!input.manuscriptId) return;
  const layer = input.layers.find((row) => row.units.some((unit) => unit.id === unitId));
  const unitIds = segmentMenuTargets(
    unitId,
    featureFlags.desktopTranscriptionBatchEditingEnabled
      ? (frozenIds ?? input.selectedUnitIds)
      : [unitId],
    layer?.units.map((unit) => unit.id) ?? [],
  );
  const person = (id: string) => input.speakers.find((p) => p.id === id);
  const speaker =
    change && 'recipientIds' in change
      ? change.recipientIds.map((id) => person(id)!)
      : change
        ? person(change.speakerId)
        : undefined;
  if (
    !unitIds.length ||
    (change && (!speaker || (Array.isArray(speaker) && speaker.some((s) => !s))))
  )
    return;
  const units = input.layers.flatMap((row) =>
    row.units.map((unit) => ({
      ...unit,
      layerId: unit.layerId ?? row.id,
      parentUnitId: unit.parentUnitId ?? null,
      speakerId: unit.speakerId,
      updatedAt: unit.updatedAt,
    })),
  );
  return {
    unitIds,
    assignmentBasis: speakerAssignmentBasis(
      input.manuscriptId,
      unitIds,
      units,
      speaker,
      input.speakers,
    ),
  };
}

/** The failed RPC already checked the frozen selection. Count physical roots only. */
export function assignmentConflicts(
  input: AssignmentInput,
  ids: readonly string[],
  change: AssignmentChange,
) {
  const targets = new Set(ids);
  const seen = new Set<string>();
  return input.layers.flatMap((layer) =>
    layer.units.flatMap((row, index) => {
      if (!targets.has(row.id) || seen.has(row.id) || row.parentUnitId) return [];
      seen.add(row.id);
      const conflict =
        'speakerId' in change
          ? row.recipientIds?.includes(change.speakerId)
          : change.recipientAction !== 'remove' &&
            row.speakerId !== null &&
            change.recipientIds.includes(row.speakerId);
      return conflict
        ? [
            {
              index: index + 1,
              id: row.id,
              startTime: (row.startMs ?? 0) / 1000,
              endTime: (row.endMs ?? 0) / 1000,
            },
          ]
        : [];
    }),
  );
}
