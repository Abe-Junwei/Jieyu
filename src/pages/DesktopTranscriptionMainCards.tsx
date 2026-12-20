import { nativeTextEdit } from '../desktop/nativeTextEdit';
import { textFlowFrameKey } from '../utils/timelineTextFlowLayout';
import { textFrameVisible } from './desktopTextDocumentLayout';
import type { DesktopTextViewport } from './useDesktopTextLayout';
import { retainedTimeLabel } from './desktopRetainedTime';
import { DesktopTranscriptionSegmentAdd } from './DesktopTranscriptionSegmentAdd';
import { DesktopUntimedPendingGroups } from './DesktopUntimedPendingGroups';
import type { UntimedGroup } from './desktopUntimedGroups';
import type { DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';
import type { SelectionModifiers } from './useDesktopTranscriptionSelectionController';
import { useRef, type ComponentProps } from 'react';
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
  navigation,
  edges,
  duration,
  editing,
  focus,
  openEdit,
  resetMainFocus,
  stopEdit,
  commitBody,
  excludedIds,
  textLayout,
}: {
  navigation: import('./useDesktopTimelineNavigation').TimelineNavigation;
  excludedIds: ReadonlySet<string>;
  textLayout?: DesktopTextViewport | undefined;
  props: Pick<
    ComponentProps<typeof DesktopTranscriptionLane>,
    | 'sourceAlign'
    | 'units'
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
  const draggedId = useRef<string | null>(null);
  const mainCard = (unitId: string) => ({ layerId: props.layerId ?? '', unitId });
  const keyOf = (unitId: string) =>
    props.layerId === null ? unitId : textKey(props.layerId, unitId);
  return (
    <>
      {props.units
        .filter((unit) => !excludedIds.has(unit.id))
        .map((unit, index) => {
          const shown = playbackWithPreview(unit, edges.ui.preview);
          const pixelFrame = textLayout?.frames.get(textFlowFrameKey(props.layerId ?? '', unit.id));
          if (
            textLayout &&
            !textFrameVisible(
              pixelFrame,
              textLayout.scrollLeft,
              textLayout.viewportWidth,
              sameCard(editing, mainCard(unit.id)) ||
                unit.id === props.selectedUnitId ||
                navigation(props.layerId ?? '', unit.id, true)?.tabIndex === 0,
            )
          )
            return null;
          const frame =
            pixelFrame ??
            desktopSegmentFrame(shown, duration, index, props.units.length, props.zoomPxPerSec);
          const shared = edges.ui.edge?.edge === 'shared';
          const selected = unit.id === props.selectedUnitId && !shared;
          const active = selected && sameCard(editing, mainCard(unit.id));
          const showTimeHandles = !(active && props.sourceAlign?.gesture);
          const shownSelected = props.selectedUnitIds.includes(unit.id) && focus === null;
          const draft =
            props.bodyDraft?.unitId === keyOf(unit.id) ? props.bodyDraft.text : unit.text;
          const painted = mainAnnotationStyle(props.layers, props.layerId);
          return (
            <DesktopTranscriptionSegmentAdd
              key={unit.id}
              pixelLayout={!!textLayout}
              disabled={props.addDisabled === true}
              onAdd={
                props.onAddUntimed && props.layerId
                  ? () => props.onAddUntimed?.(props.layerId!, unit.id)
                  : undefined
              }
            >
              <TimelineAnnotationItem
                textFlow={textLayout ? 'wrap' : undefined}
                editorDisabled={props.bodyDisabled === true}
                key={unit.id}
                unitId={unit.id}
                navigation={navigation(props.layerId ?? '', unit.id)}
                left={frame.left ?? 0}
                width={frame.width ?? 0}
                isSelected={shownSelected}
                isSelectionMember={!selected}
                isActive={active}
                isCompact={props.view.compact}
                skipProcessing={unit.skipProcessing === true}
                rangeReviewRequired={unit.sourceRangeReviewRequired === true}
                title={unit.text}
                draft={draft}
                {...(typeof unit.confidence === 'number' ? { confidence: unit.confidence } : {})}
                {...(painted === undefined ? {} : { layerStyle: painted })}
                {...(props.layerId === null
                  ? {}
                  : speakerPaint(
                      props.lanes,
                      props.layerId,
                      unit.id,
                      true,
                      unit.speakerId ?? null,
                      textLayout ? 'text' : 'time',
                    ))}
                onAlignmentPointerDown={
                  props.sourceAlign?.gesture && editing === null && unit.timed !== false
                    ? (event) => {
                        draggedId.current = null;
                        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey)
                          return;
                        if (
                          event.target instanceof Element &&
                          event.target.closest(
                            'input, textarea, [contenteditable], button, a, audio, [role="button"], .timeline-annotation-resize-handle',
                          )
                        )
                          return;
                        event.stopPropagation();
                        edges.beginMove(unit.id, event, ignoreAnnotationEvent, () => {
                          draggedId.current = unit.id;
                        });
                      }
                    : undefined
                }
                onClick={(event) => {
                  if (event.detail > 0 && draggedId.current === unit.id) {
                    draggedId.current = null;
                    return;
                  }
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
                retainedTime={textLayout ? retainedTimeLabel(unit) : undefined}
                resizable={!textLayout && unit.timed !== false}
                onResizeStartPointerDown={
                  showTimeHandles ? (event) => edges.beginDrag(unit.id, 'start', event) : undefined
                }
                onResizeEndPointerDown={
                  showTimeHandles ? (event) => edges.beginDrag(unit.id, 'end', event) : undefined
                }
                onChange={(event) =>
                  props.onEditBody(
                    keyOf(unit.id),
                    event.target.value,
                    unit.text,
                    nativeTextEdit(event),
                  )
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
  navigation,
  groups,
  onPick,
  onCommit,
  openMenu,
  editing,
  onStartEdit,
  onStopEdit,
}: {
  source: ComponentProps<typeof DesktopTranscriptionLane>;
  navigation: import('./useDesktopTimelineNavigation').TimelineNavigation;
  groups: readonly UntimedGroup[];
  editing: LayerCardRef | null;
  onStartEdit: (card: LayerCardRef, text: string) => void;
  onStopEdit: () => void;
  onPick: (unit: DesktopPlaybackUnit, event: SelectionModifiers) => void;
  onCommit: () => void;
  openMenu: ReturnType<typeof useDesktopTranscriptionEdgeController>['openMenu'];
}) {
  return source.layerId && groups.length ? (
    <DesktopUntimedPendingGroups
      navigation={navigation}
      metadata={source.lanes?.metadata}
      speakerName={source.lanes?.nameOf}
      locale={source.locale}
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
      onAdd={source.onAddUntimed}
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
  includeComplete = false,
) {
  const pending = units.filter((unit) => unit.timed === false).length;
  return hasAudio && (pending > 0 || (includeComplete && units.length > 0)) ? (
    <span className="desktop-tx-alignment-summary">
      {tf(locale, 'app.desktopTranscription.alignmentSummary', {
        aligned: units.length - pending,
        pending,
      })}
    </span>
  ) : null;
}

export function segmentPlace(units: readonly { id: string }[], selectedId: string | null) {
  return selectedId === null
    ? null
    : { index: units.findIndex((unit) => unit.id === selectedId) + 1, total: units.length };
}
