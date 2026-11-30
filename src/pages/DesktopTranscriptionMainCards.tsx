import { DesktopTranscriptionSegmentAdd } from './DesktopTranscriptionSegmentAdd';
import { DesktopUntimedGroups } from './DesktopUntimedPendingGroups';
import type { UntimedGroup } from './desktopUntimedGroups';
import {
  formatPlaybackTime,
  type DesktopPlaybackUnit,
} from './useDesktopTranscriptionMediaController';
import type { SelectionModifiers } from './useDesktopTranscriptionSelectionController';
import type { ComponentProps, ReactNode } from 'react';
import { tf, type Locale } from '../i18n';
import { featureFlags } from '../ai/config/featureFlags';
import { TimelineAnnotationItem } from '../components/TimelineAnnotationItem';
import type { DesktopTranscriptionLane } from './DesktopTranscriptionLane';
import {
  mainAnnotationStyle,
  ignoreAnnotationEvent,
  sameCard,
  restoreBody,
  type LayerCardRef,
} from './DesktopTranscriptionLayerRows';
import { playbackWithPreview, desktopSegmentFrame } from './desktopTranscriptionEdgeView';
import { speakerPaint, metadataPaint } from './desktopSpeakerLanes';
import type { useDesktopTranscriptionEdgeController } from './useDesktopTranscriptionEdgeController';
import { textKey } from './desktopTranscriptionTextKey';

/** Main text cards own their draft surface, selection gestures and keyboard adaptation. */
export function DesktopTranscriptionMainCards({
  props,
  edges,
  duration,
  editing,
  focus,
  openEdit,
  resetMainFocus,
  stopEdit,
  commitBody,
  excludedIds,
}: {
  excludedIds: ReadonlySet<string>;
  props: Pick<
    ComponentProps<typeof DesktopTranscriptionLane>,
    | 'units'
    | 'hasAudio'
    | 'selectedUnitId'
    | 'selectedUnitIds'
    | 'bodyDraft'
    | 'layerId'
    | 'layers'
    | 'zoomPxPerSec'
    | 'view'
    | 'lanes'
    | 'onSelectUnit'
    | 'onLeave'
    | 'onEditBody'
    | 'onComposeBody'
    | 'onNextBody'
    | 'bodyDisabled'
    | 'onAddUntimed'
    | 'addDisabled'
  >;
  edges: ReturnType<typeof useDesktopTranscriptionEdgeController>;
  duration: number;
  editing: LayerCardRef | null;
  focus: LayerCardRef | null;
  openEdit: (card: LayerCardRef, text: string) => void;
  resetMainFocus: () => void;
  stopEdit: () => void;
  commitBody: () => void;
}) {
  const showAlignedTime =
    props.hasAudio &&
    featureFlags.desktopTranscriptionUntimedEnabled &&
    props.units.some((unit) => unit.timed === false);
  const mainCard = (unitId: string) => ({ layerId: props.layerId ?? '', unitId });
  const keyOf = (unitId: string) =>
    props.layerId === null ? unitId : textKey(props.layerId, unitId);
  return (
    <>
      {props.units
        .filter((unit) => !excludedIds.has(unit.id))
        .map((unit, index) => {
          const shown = playbackWithPreview(unit, edges.ui.preview);
          const frame = desktopSegmentFrame(
            shown,
            duration,
            index,
            props.units.length,
            props.zoomPxPerSec,
          );
          const shared = edges.ui.edge?.edge === 'shared';
          const selected = unit.id === props.selectedUnitId && !shared;
          const active = selected && sameCard(editing, mainCard(unit.id));
          const shownSelected = props.selectedUnitIds.includes(unit.id) && focus === null;
          const draft =
            props.bodyDraft?.unitId === keyOf(unit.id) ? props.bodyDraft.text : unit.text;
          const painted = mainAnnotationStyle(props.layers, props.layerId);
          return (
            <DesktopTranscriptionSegmentAdd
              key={unit.id}
              disabled={props.addDisabled === true}
              timeLabel={
                showAlignedTime && unit.timed !== false
                  ? formatPlaybackTime(unit.startTime) + '–' + formatPlaybackTime(unit.endTime)
                  : undefined
              }
              onAdd={
                props.onAddUntimed && props.layerId
                  ? () => props.onAddUntimed?.(props.layerId!, unit.id)
                  : undefined
              }
            >
              <TimelineAnnotationItem
                editorDisabled={props.bodyDisabled === true}
                key={unit.id}
                unitId={unit.id}
                left={frame.left ?? 0}
                width={frame.width ?? 0}
                isSelected={shownSelected}
                isActive={active}
                isCompact={props.view.compact}
                skipProcessing={unit.skipProcessing === true}
                title={unit.text}
                draft={draft}
                {...(typeof unit.confidence === 'number' ? { confidence: unit.confidence } : {})}
                {...(painted === undefined ? {} : { layerStyle: painted })}
                {...(props.layerId === null
                  ? {}
                  : speakerPaint(props.lanes, props.layerId, unit.id))}
                onClick={(event) => {
                  if (
                    event.target instanceof Element &&
                    event.target.closest('input, textarea, [contenteditable="true"]')
                  )
                    return;
                  if (
                    featureFlags.desktopTranscriptionBatchEditingEnabled &&
                    (event.metaKey || event.ctrlKey || event.shiftKey)
                  ) {
                    props.onSelectUnit(unit, event);
                    return;
                  }
                  if (selected && focus === null && props.selectedUnitIds.length === 1) {
                    openEdit(mainCard(unit.id), unit.text);
                    return;
                  }
                  if (selected) {
                    props.onLeave(() => {
                      resetMainFocus();
                      props.onSelectUnit(unit);
                    });
                    return;
                  }
                  props.onSelectUnit(unit);
                }}
                {...metadataPaint(props.lanes, props.layerId, unit.id)}
                onContextMenu={(event) => edges.openMenu(unit.id, event)}
                onDoubleClick={ignoreAnnotationEvent}
                resizable={unit.timed !== false}
                onResizeStartPointerDown={(event) => edges.beginDrag(unit.id, 'start', event)}
                onResizeEndPointerDown={(event) => edges.beginDrag(unit.id, 'end', event)}
                onChange={(event) =>
                  props.onEditBody(keyOf(unit.id), event.target.value, unit.text)
                }
                onCompositionStart={() => props.onComposeBody(true)}
                onCompositionEnd={() => props.onComposeBody(false)}
                onBlur={commitBody}
                onKeyDown={(event) =>
                  restoreBody(
                    props.onEditBody,
                    keyOf(unit.id),
                    unit,
                    event,
                    () => stopEdit(),
                    props.onNextBody && props.layerId
                      ? () =>
                          props.onNextBody?.(
                            props.layerId!,
                            unit.id,
                            event.currentTarget.value,
                            unit.text,
                          )
                      : undefined,
                  )
                }
              />
            </DesktopTranscriptionSegmentAdd>
          );
        })}
    </>
  );
}

export function DesktopTranscriptionMainPendingGroups({
  source,
  groups,
  header,
  onPick,
  onCommit,
  openMenu,
  editing,
  onStartEdit,
  onStopEdit,
}: {
  source: ComponentProps<typeof DesktopTranscriptionLane>;
  groups: readonly UntimedGroup[];
  header: ReactNode;
  editing: LayerCardRef | null;
  onStartEdit: (card: LayerCardRef, text: string) => void;
  onStopEdit: () => void;
  onPick: (unit: DesktopPlaybackUnit, event: SelectionModifiers) => void;
  onCommit: () => void;
  openMenu: ReturnType<typeof useDesktopTranscriptionEdgeController>['openMenu'];
}) {
  return source.layerId && groups.length ? (
    <DesktopUntimedGroups
      locale={source.locale}
      header={header}
      layerId={source.layerId}
      groups={groups}
      selectedIds={source.selectedUnitIds}
      allUnits={source.units}
      layers={source.layers ?? []}
      editing={editing}
      onStartEdit={onStartEdit}
      onStopEdit={onStopEdit}
      onRelatedMenu={(card, name, event) => openMenu(card.unitId, event, card.layerId, name, false)}
      {...(source.audioTools ? { audioTools: source.audioTools } : {})}
      disabled={source.bodyDisabled === true}
      draft={source.bodyDraft}
      onPick={onPick}
      onEdit={source.onEditBody}
      onCommit={onCommit}
      onCompose={source.onComposeBody}
      onNext={source.onNextBody}
      onAssign={source.hasAudio ? source.onAssignTime : undefined}
      onMenu={(id, event) => openMenu(id, event)}
    />
  ) : null;
}

/** Footer count uses stored timing flags, never interpolated display spans. */
export function alignmentSummary(
  locale: Locale,
  hasAudio: boolean,
  units: readonly DesktopPlaybackUnit[],
) {
  const pending = units.filter((unit) => unit.timed === false).length;
  return hasAudio && pending ? (
    <span className="desktop-tx-alignment-summary">
      {tf(locale, 'app.desktopTranscription.alignmentSummary', {
        aligned: units.length - pending,
        pending,
      })}
    </span>
  ) : null;
}
