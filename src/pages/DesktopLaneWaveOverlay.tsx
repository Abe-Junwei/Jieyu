import { createPortal } from 'react-dom';
import { DesktopDensityBands, type DensityActions } from './DesktopDensityBands';
import { DesktopWaveformEdges } from './DesktopWaveformEdges';
import type { DesktopTranscriptionLaneProps } from './desktopTranscriptionLaneProps';
import type { DesktopPlaybackUnit } from './desktopPlaybackPreferences';
import type { DensityProjection } from './desktopDensity';
import type { SelectionModifiers } from './useDesktopTranscriptionSelectionController';
import type { useDesktopTranscriptionEdgeController } from './useDesktopTranscriptionEdgeController';
import { keepTimed } from './desktopTimeWindow';

export function DesktopLaneWaveOverlay({
  props,
  timedUnits,
  edges,
  density,
  densityActions,
  pickUnit,
}: {
  props: DesktopTranscriptionLaneProps;
  timedUnits: { id: string; startMs: number; endMs: number }[];
  edges: ReturnType<typeof useDesktopTranscriptionEdgeController>;
  density: DensityProjection<DesktopPlaybackUnit>;
  densityActions: DensityActions | undefined;
  pickUnit: (id: string, modifiers?: SelectionModifiers) => void;
}) {
  const shownIds = new Set(props.units.map((unit) => unit.id));
  return props.waveStage && props.hasAudio && props.zoomPxPerSec > 0
    ? createPortal(
        <>
          <DesktopDensityBands
            bands={density.bands}
            scale={props.zoomPxPerSec}
            range={props.timeWindow}
            layer={props.layerId ?? ''}
            actions={densityActions}
            selected={props.selectedUnitId}
            waveOffset={props.scrollLeftPx}
          />
          <DesktopWaveformEdges
            metadata={props.lanes?.metadata}
            units={timedUnits.filter(
              (unit) =>
                shownIds.has(unit.id) &&
                !density.hidden.has(unit.id) &&
                keepTimed(
                  props.timeWindow,
                  { id: unit.id, startTime: unit.startMs / 1000, endTime: unit.endMs / 1000 },
                  props.selectedUnitId,
                  edges.ui.preview,
                ),
            )}
            preview={edges.ui.preview}
            zoomPxPerSec={props.zoomPxPerSec}
            scrollLeftPx={props.scrollLeftPx}
            selectedUnitId={props.selectedUnitId}
            selectedUnitIds={props.selectedUnitIds}
            onEdge={(unitId, edge, event) => {
              pickUnit(unitId);
              edges.beginDrag(unitId, edge, event);
            }}
            onMove={(unitId, event, seekSec) =>
              edges.beginMove(unitId, event, () => {
                if (
                  unitId === props.selectedUnitId &&
                  !event.metaKey &&
                  !event.ctrlKey &&
                  !event.shiftKey
                ) {
                  props.onSeek(seekSec);
                  pickUnit(unitId);
                } else pickUnit(unitId, event);
              })
            }
            onContextMenu={props.onWaveSegmentMenu}
          />
        </>,
        props.waveStage,
      )
    : null;
}
