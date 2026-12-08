import { useMemo } from 'react';
import { layerPlaybackUnits } from './desktopTranscriptionSpeakerFilter';

type Layers = readonly {
  modality: string;
  tierType: string;
  units: Parameters<typeof layerPlaybackUnits>[0] & object;
}[];

/** Playback units plus the time-aligned text layers' units, which splitting can target. */
export function useDesktopSplitUnits(
  units: ReturnType<typeof layerPlaybackUnits>,
  layers: Layers | undefined,
  hasAudio: boolean,
  playbackSeconds: number,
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
        .flatMap((layer) => layerPlaybackUnits(layer.units, layers, { hasAudio, playbackSeconds })),
    ],
    [units, layers, hasAudio, playbackSeconds],
  );
}
