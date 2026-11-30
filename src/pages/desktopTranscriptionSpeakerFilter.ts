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
      }[]
    | undefined,
  durationMs: number | null,
): readonly DesktopPlaybackUnit[] {
  const rows = units ?? [];
  const spans = placeSegments(rows, durationMs);
  const byId = new Map(rows.map((unit) => [unit.id, unit]));
  return spans.flatMap((span) => {
    const unit = byId.get(span.id);
    if (unit === undefined) return [];
    return [
      {
        id: unit.id,
        startTime: span.startTime,
        endTime: span.endTime,
        text: unit.text,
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
  const spans = new Map<string, DesktopPlaybackUnit>();
  for (const layer of layers ?? []) {
    if (layer.tierType === 'symbolic-association') continue;
    for (const unit of playbackUnits(layer.units, placement)) spans.set(unit.id, unit);
  }
  return playbackUnits(units, placement).map((unit) => {
    const span = spans.get(unit.id);
    return span === undefined
      ? unit
      : {
          ...unit,
          startTime: span.startTime,
          endTime: span.endTime,
          ...(span.pendingGroup ? { pendingGroup: span.pendingGroup } : {}),
          ...(span.timed === undefined ? {} : { timed: span.timed }),
        };
  });
}

/** Display extent across independent rows; associated text never changes its owner's width. */
export function textDocumentSpan(
  units: readonly DisplayUnit[] | undefined,
  layers: readonly { tierType?: string; units: readonly DisplayUnit[] }[] | undefined,
): number {
  const placement = { hasAudio: false, playbackSeconds: 0 };
  return laneSeconds(false, 0, [
    ...layerPlaybackUnits(units, layers, placement),
    ...(layers ?? [])
      .filter((layer) => layer.tierType !== 'symbolic-association')
      .flatMap((layer) => playbackUnits(layer.units, placement)),
  ]);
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

export function laneSeconds(
  hasAudio: boolean,
  playbackSeconds: number,
  units: readonly { endTime: number }[],
): number {
  return Math.max(
    hasAudio ? playbackSeconds : 0,
    units.reduce((max, unit) => Math.max(max, unit.endTime), 0),
  );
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
) {
  return main.some((unit) => unit.id === unitId)
    ? main
    : placement === undefined
      ? playbackUnits(
          layers?.find((layer) => layer.units.some((unit) => unit.id === unitId))?.units,
        )
      : layerPlaybackUnits(
          layers?.find((layer) => layer.units.some((unit) => unit.id === unitId))?.units,
          layers,
          placement,
        );
}
