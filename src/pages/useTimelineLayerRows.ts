import { useMemo } from 'react';
import type { LayerRowLayer } from './DesktopTranscriptionLayerRows';
import type { LayerTreeRow } from './desktopTranscriptionLayerTree';
import { layerPlaybackUnits } from './desktopTranscriptionSpeakerFilter';

// Only source data and media placement determine the shared host spans.
// A focus change, keystroke or zoom should not rebuild them for every row.
export function useTimelineLayerRows({
  layers,
  tree,
  mainLayerId,
  hasAudio = true,
  mediaDuration,
  duration,
}: {
  layers: readonly LayerRowLayer[];
  tree: readonly LayerTreeRow[];
  mainLayerId: string | null;
  hasAudio?: boolean;
  mediaDuration?: number;
  duration: number;
}) {
  const playbackSeconds = mediaDuration ?? duration;
  return useMemo(
    () =>
      tree.flatMap((row) => {
        const layer = layers.find((item) => item.id === row.layerId);
        if (!layer) return [];
        if (layer.id === mainLayerId) return [{ row, layer, units: [] }];
        const originals = new Map(layer.units.map((unit) => [unit.id, unit]));
        const units = layerPlaybackUnits(layer.units, layers, { hasAudio, playbackSeconds }).map(
          (unit) => ({ ...unit, parentUnitId: originals.get(unit.id)?.parentUnitId ?? null }),
        );
        return [{ row, layer, units }];
      }),
    [layers, tree, mainLayerId, hasAudio, playbackSeconds],
  );
}
