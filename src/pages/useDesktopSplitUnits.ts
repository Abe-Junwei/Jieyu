import { useMemo } from 'react';
import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
import {
  createPlaybackProjection,
  selectionRow,
  type layerPlaybackUnits,
  type PlaybackProjection,
} from './desktopTranscriptionSpeakerFilter';

type Layers = readonly {
  modality: string;
  tierType: string;
  units: Parameters<typeof layerPlaybackUnits>[0] & object;
}[];

/** Playback units plus the time-aligned text layers' units, which splitting can target. */
export function useDesktopSplitUnits(
  units: ReturnType<typeof layerPlaybackUnits>,
  layers: Layers | undefined,
  projectUnits: PlaybackProjection,
) {
  return useMemo(
    () => [
      ...units,
      ...(layers ?? [])
        .filter(
          (layer) =>
            layer.modality === 'text' &&
            ['time-aligned', 'time-subdivision'].includes(layer.tierType),
        )
        .flatMap((layer) => projectUnits(layer.units)),
    ],
    [units, layers, projectUnits],
  );
}

export function usePlaybackRows(
  model: DesktopProjectRead | null,
  hasAudio: boolean,
  playbackSeconds: number,
) {
  const layers = model?.layers;
  const projectUnits = useMemo(
    () => createPlaybackProjection(layers, { hasAudio, playbackSeconds }),
    [layers, hasAudio, playbackSeconds],
  );
  const units = projectUnits(model?.units);
  const splitUnits = useDesktopSplitUnits(units, layers, projectUnits);
  const rowFor = (id: string | null) =>
    id === null ? units : selectionRow(id, units, layers, undefined, projectUnits);
  return { units, splitUnits, projectUnits, rowFor };
}
