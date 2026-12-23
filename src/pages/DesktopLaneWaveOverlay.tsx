import { createPortal } from 'react-dom';
import { DesktopDensityBands, type DensityActions } from './DesktopDensityBands';
import { DesktopWaveformEdges } from './DesktopWaveformEdges';
import type { DesktopTranscriptionLaneProps } from './desktopTranscriptionLaneProps';
import type { DesktopPlaybackUnit } from './desktopPlaybackPreferences';
import type { DensityProjection } from './desktopDensity';
import type { SelectionModifiers } from './useDesktopTranscriptionSelectionController';
import type { useDesktopTranscriptionEdgeController } from './useDesktopTranscriptionEdgeController';
import { keepTimed } from './desktopTimeWindow';

type Timed = { id: string; startMs: number; endMs: number };
type Edges = ReturnType<typeof useDesktopTranscriptionEdgeController>;

function visibleWaveEdges(
  props: Pick<DesktopTranscriptionLaneProps, 'units' | 'timeWindow' | 'selectedUnitId'>,
  timedUnits: Timed[],
  density: DensityProjection<DesktopPlaybackUnit>,
  preview: Edges['ui']['preview'],
) {
  const shownIds = new Set(props.units.map((unit) => unit.id));
  return timedUnits.filter(
    (unit) =>
      shownIds.has(unit.id) &&
      !density.hidden.has(unit.id) &&
      keepTimed(
        props.timeWindow,
        { id: unit.id, startTime: unit.startMs / 1000, endTime: unit.endMs / 1000 },
        props.selectedUnitId,
        preview,
      ),
  );
}

export function DesktopLaneWaveOverlay(
  props: Pick<
    DesktopTranscriptionLaneProps,
    | 'waveStage'
    | 'timeWindow'
    | 'zoomPxPerSec'
    | 'layerId'
    | 'selectedUnitId'
    | 'scrollLeftPx'
    | 'selectedUnitIds'
    | 'onSeek'
    | 'onWaveSegmentMenu'
  > & {
    metadata: NonNullable<DesktopTranscriptionLaneProps['lanes']>['metadata'];
    timedUnits: Timed[];
    preview: Edges['ui']['preview'];
    beginDrag: Edges['beginDrag'];
    beginMove: Edges['beginMove'];
    bands: DensityProjection<DesktopPlaybackUnit>['bands'];
    densityActions: DensityActions | undefined;
    pickUnit: (id: string, modifiers?: SelectionModifiers) => void;
  },
) {
  const { timedUnits, densityActions, pickUnit } = props;
  return props.waveStage
    ? createPortal(
        <>
          <DesktopDensityBands
            bands={props.bands}
            scale={props.zoomPxPerSec}
            range={props.timeWindow}
            layer={props.layerId ?? ''}
            actions={densityActions}
            selected={props.selectedUnitId}
            waveOffset={props.scrollLeftPx}
          />
          <DesktopWaveformEdges
            metadata={props.metadata}
            units={timedUnits}
            preview={props.preview}
            zoomPxPerSec={props.zoomPxPerSec}
            scrollLeftPx={props.scrollLeftPx}
            selectedUnitId={props.selectedUnitId}
            selectedUnitIds={props.selectedUnitIds}
            onEdge={(unitId, edge, event) => {
              pickUnit(unitId);
              props.beginDrag(unitId, edge, event);
            }}
            onMove={(unitId, event, seekSec) =>
              props.beginMove(unitId, event, () => {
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

export function laneWaveOverlay(
  props: DesktopTranscriptionLaneProps,
  timedUnits: Timed[],
  edges: Edges,
  density: DensityProjection<DesktopPlaybackUnit>,
  densityActions: DensityActions | undefined,
  pickUnit: (id: string, modifiers?: SelectionModifiers) => void,
) {
  return (
    props.waveStage &&
    props.hasAudio &&
    props.zoomPxPerSec > 0 && (
      <DesktopLaneWaveOverlay
        waveStage={props.waveStage}
        timeWindow={props.timeWindow}
        zoomPxPerSec={props.zoomPxPerSec}
        layerId={props.layerId}
        selectedUnitId={props.selectedUnitId}
        selectedUnitIds={props.selectedUnitIds}
        scrollLeftPx={props.scrollLeftPx}
        onSeek={props.onSeek}
        onWaveSegmentMenu={props.onWaveSegmentMenu}
        metadata={props.lanes?.metadata}
        timedUnits={visibleWaveEdges(props, timedUnits, density, edges.ui.preview)}
        bands={density.bands}
        preview={edges.ui.preview}
        beginDrag={edges.beginDrag}
        beginMove={edges.beginMove}
        {...{ densityActions, pickUnit }}
      />
    )
  );
}
