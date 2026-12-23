import { featureFlags } from '../ai/config/featureFlags';
import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
import { placeSegments } from './desktopUntimedPlacement';
import type { DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';
export type SpeakerFilterIds = readonly (string | null)[] | null;
interface SpeakerUnit {
  id: string;
  speakerId?: string | null;
}
export function speakerMatches(unit: SpeakerUnit, ids: SpeakerFilterIds): boolean {
  return ids === null || ids.includes(unit.speakerId ?? null);
}
export function projectSpeakerView<
  T extends {
    units: readonly SpeakerUnit[];
    layers: readonly { units: readonly SpeakerUnit[]; points?: readonly unknown[] }[];
  },
>(model: T, ids: SpeakerFilterIds): T {
  if (ids === null) return model;
  return {
    ...model,
    units: model.units.filter((unit) => speakerMatches(unit, ids)),
    layers: model.layers.map((layer) => ({
      ...layer,
      units: layer.units.filter((unit) => speakerMatches(unit, ids)),
      points: [],
    })),
  };
}
export function playbackUnits(
  units:
    | readonly {
        id: string;
        sortOrder?: number;
        startMs: number | null;
        endMs: number | null;
        text: string;
        confidence?: number | null;
        skipProcessing?: boolean;
        sourceRangeReviewRequired?: boolean;
        speakerId?: string | null;
      }[]
    | undefined,
  placement?: { hasAudio: boolean; playbackSeconds: number },
): readonly DesktopPlaybackUnit[] {
  if (placement !== undefined && featureFlags.desktopTranscriptionUntimedEnabled) {
    return displayPlaybackUnits(
      (units ?? []).map((unit, index) => ({ ...unit, sortOrder: unit.sortOrder ?? index })),
      mediaDurationMs(placement.hasAudio, placement.playbackSeconds, units),
    );
  }
  return (units ?? []).flatMap((unit) =>
    unit.startMs === null || unit.endMs === null
      ? []
      : [
          {
            id: unit.id,
            startTime: unit.startMs / 1000,
            endTime: unit.endMs / 1000,
            text: unit.text,
            confidence: unit.confidence ?? null,
            skipProcessing: unit.skipProcessing === true,
            ...(unit.sourceRangeReviewRequired === true ? { sourceRangeReviewRequired: true } : {}),
          },
        ],
  );
}

/** Lane chips. Stored times stay stored; untimed spans are display-only. */
export function displayPlaybackUnits(
  units:
    | readonly {
        id: string;
        sortOrder: number;
        startMs: number | null;
        endMs: number | null;
        text: string;
        confidence?: number | null;
        skipProcessing?: boolean;
        sourceRangeReviewRequired?: boolean;
        speakerId?: string | null;
      }[]
    | undefined,
  durationMs: number | null,
): readonly DesktopPlaybackUnit[] {
  const rows = units ?? [];
  if (durationMs === null)
    return [...rows]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((unit) => ({
        ...unit,
        startTime: (unit.startMs ?? 0) / 1000,
        endTime: (unit.endMs ?? 0) / 1000,
        timed: unit.startMs !== null && unit.endMs !== null,
      }));
  const spans = placeSegments(rows, durationMs);
  const byId = new Map(rows.map((unit) => [unit.id, unit]));
  return spans.flatMap((span) => {
    const unit = byId.get(span.id);
    if (unit === undefined) return [];
    return [
      {
        id: unit.id,
        startMs: unit.startMs,
        endMs: unit.endMs,
        startTime: span.startTime,
        endTime: span.endTime,
        text: unit.text,
        speakerId: unit.speakerId ?? null,
        confidence: unit.confidence ?? null,
        skipProcessing: unit.skipProcessing === true,
        timed: span.timed,
        ...(span.pendingGroup ? { pendingGroup: span.pendingGroup } : {}),
      },
    ];
  });
}

type DisplayUnit = NonNullable<Parameters<typeof playbackUnits>[0]>[number];

/** Associated rows share unit identities and must use their owner's display spans. */
export function layerPlaybackUnits(
  units: readonly DisplayUnit[] | undefined,
  layers: readonly { tierType?: string; units: readonly DisplayUnit[] }[] | undefined,
  placement: { hasAudio: boolean; playbackSeconds: number },
): readonly DesktopPlaybackUnit[] {
  return createPlaybackProjection(layers, placement)(units);
}

export type PlaybackProjection = (
  units: readonly DisplayUnit[] | undefined,
) => readonly DesktopPlaybackUnit[];

/** One immutable layer snapshot and media placement. Never cache by unit ID alone. */
export function createPlaybackProjection(
  layers: Parameters<typeof layerPlaybackUnits>[1],
  placement: Parameters<typeof layerPlaybackUnits>[2],
): PlaybackProjection {
  const spans = new Map<string, DesktopPlaybackUnit>();
  const rows = new WeakMap<readonly DisplayUnit[], readonly DesktopPlaybackUnit[]>();
  for (const layer of layers ?? []) {
    if (layer.tierType === 'symbolic-association') continue;
    const projected = playbackUnits(layer.units, placement);
    rows.set(layer.units, projected);
    for (const unit of projected) spans.set(unit.id, unit);
  }
  return (units) => {
    if (!units) return [];
    const cached = rows.get(units);
    if (cached) return cached;
    const projected = playbackUnits(units, placement).map((unit) => {
      const span = spans.get(unit.id);
      if (!span) return unit;
      return {
        ...unit,
        startTime: span.startTime,
        endTime: span.endTime,
        ...(span.pendingGroup ? { pendingGroup: span.pendingGroup } : {}),
        ...(span.timed === undefined ? {} : { timed: span.timed }),
      };
    });
    rows.set(units, projected);
    return projected;
  };
}

/** Milliseconds of the recording, or the furthest stored end while duration is still 0. */
export function mediaDurationMs(
  hasAudio: boolean,
  playbackSeconds: number,
  units: readonly { endMs: number | null }[] | undefined,
): number | null {
  if (!hasAudio) return null;
  const played = Math.round(playbackSeconds * 1000);
  if (played > 0) return played;
  return (units ?? []).reduce((max, unit) => Math.max(max, unit.endMs ?? 0), 0);
}

export function transcriptionSelectionScope(
  sessionId: string | null,
  model: {
    manuscriptId: string | null;
    layerId: string | null;
    units: readonly { id: string; startMs: number | null; endMs: number | null }[];
    layers: readonly {
      units: readonly { id: string; startMs: number | null; endMs: number | null }[];
    }[];
  } | null,
) {
  if (model === null) return undefined;
  return {
    key: `${sessionId}/${model.manuscriptId}/${model.layerId}`,
    unitIds: [
      ...new Set(
        [...model.units, ...model.layers.flatMap((layer) => layer.units)].map((unit) => unit.id),
      ),
    ],
  };
}

export function selectionRow(
  unitId: string,
  main: readonly DesktopPlaybackUnit[],
  layers: DesktopProjectRead['layers'] | undefined,
  placement?: { hasAudio: boolean; playbackSeconds: number },
  projectUnits?: PlaybackProjection,
) {
  const row = () => layers?.find((layer) => layer.units.some((unit) => unit.id === unitId))?.units;
  return main.some((unit) => unit.id === unitId)
    ? main
    : projectUnits
      ? projectUnits(row())
      : placement === undefined
        ? playbackUnits(row())
        : layerPlaybackUnits(row(), layers, placement);
}
