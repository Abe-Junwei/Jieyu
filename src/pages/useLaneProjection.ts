import { useMemo } from 'react';
import { densityProjection } from './desktopDensity';
import type { DesktopTranscriptionLaneProps } from './desktopTranscriptionLaneProps';
import { timedOf } from './DesktopTranscriptionLayerRows';

export function useLaneProjection(props: DesktopTranscriptionLaneProps) {
  const timedUnits = useMemo(() => (props.sourceUnits ?? []).flatMap(timedOf), [props.sourceUnits]);
  const edgeLayers = props.allLayers ?? props.layers;
  const otherRowUnits = useMemo(
    () =>
      (edgeLayers ?? [])
        .filter((layer) => layer.id !== props.layerId)
        .map((layer) => layer.units.flatMap(timedOf)),
    [edgeLayers, props.layerId],
  );
  const windowStart = props.timeWindow?.start;
  const windowEnd = props.timeWindow?.end;
  const density = useMemo(
    () =>
      densityProjection(
        props.units,
        props.zoomPxPerSec,
        windowStart === undefined || windowEnd === undefined
          ? undefined
          : { start: windowStart, end: windowEnd },
      ),
    [props.units, props.zoomPxPerSec, windowStart, windowEnd],
  );
  return { timedUnits, otherRowUnits, density };
}
