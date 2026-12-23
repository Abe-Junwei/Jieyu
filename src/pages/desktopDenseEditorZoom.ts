import type { DesktopTranscriptionLaneProps } from './desktopTranscriptionLaneProps';
import type { LayerCardRef } from './DesktopTranscriptionLayerRows';

// Request zoom in the same update as opening the editor. A layout effect here
// would first render the whole lane at the old scale, then render it again.
export function zoomDenseEditor(card: LayerCardRef, props: DesktopTranscriptionLaneProps) {
  if (!props.timeWindow || !props.zoomToUnit || props.atMaxZoom || !(props.zoomPxPerSec > 0))
    return;
  const unit = (props.allLayers ?? props.layers)
    ?.find((l) => l.id === card.layerId)
    ?.units.find((u) => u.id === card.unitId);
  if (unit?.startMs == null || unit.endMs == null || unit.endMs <= unit.startMs) return;
  if ((unit.endMs - unit.startMs) * props.zoomPxPerSec < 12000)
    props.zoomToUnit(unit.startMs / 1000, unit.endMs / 1000);
}
