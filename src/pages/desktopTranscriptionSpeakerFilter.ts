import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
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
        startMs: number | null;
        endMs: number | null;
        text: string;
        confidence?: number | null;
        skipProcessing?: boolean;
      }[]
    | undefined,
): readonly DesktopPlaybackUnit[] {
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
        [...model.units, ...model.layers.flatMap((layer) => layer.units)]
          .filter((unit) => unit.startMs !== null && unit.endMs !== null)
          .map((unit) => unit.id),
      ),
    ],
  };
}

export function selectionRow(
  unitId: string,
  main: readonly DesktopPlaybackUnit[],
  layers: DesktopProjectRead['layers'] | undefined,
) {
  return main.some((unit) => unit.id === unitId)
    ? main
    : playbackUnits(layers?.find((layer) => layer.units.some((unit) => unit.id === unitId))?.units);
}
