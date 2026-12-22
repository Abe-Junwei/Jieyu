import { keepTimed } from './desktopTimeWindow';
import { nativeTextEdit } from '../desktop/nativeTextEdit';
import { textFlowFrameKey } from '../utils/timelineTextFlowLayout';
import { textFrameVisible } from './desktopTextDocumentLayout';
import type { DesktopTextViewport } from './useDesktopTextLayout';
import { retainedTimeLabel } from './desktopRetainedTime';
import type { AlignmentDraft } from './desktopUntimedGroups';
import { DesktopTranscriptionSegmentAdd } from './DesktopTranscriptionSegmentAdd';
import { DesktopRetainedPoints } from './DesktopRetainedPoints';
import { pendingLayout } from './desktopUntimedGroups';
import { DesktopUntimedPendingGroups } from './DesktopUntimedPendingGroups';
import type { ComponentProps } from 'react';
import type { DesktopTranscriptionLane } from './DesktopTranscriptionLane';
import type { SelectionModifiers } from './useDesktopTranscriptionSelectionController';
import { featureFlags } from '../ai/config/featureFlags';
import {
  Fragment,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { TimelineAnnotationItem } from '../components/TimelineAnnotationItem';
import { desktopAnnotationStyle, desktopSegmentMetrics } from '../utils/layerDisplayStyle';
import {
  layerStyleFields,
  styleMenuProps,
  type LayerCreateActions,
  type LayerStyleChange,
} from './DesktopTranscriptionLayerStyleMenu';
import { t, tf, type Locale } from '../i18n';
import { DesktopTranscriptionCreatePreview } from './DesktopTranscriptionCreatePreview';
import { DesktopTranscriptionLaneResize } from './DesktopTranscriptionLaneResize';
import type { LayerCommandId, LayerCommandItem } from './desktopTranscriptionLayerCommands';
import {
  DesktopTranscriptionFoldedStrip,
  DesktopTranscriptionLayerLabel,
} from './DesktopTranscriptionLayerLabel';
import type { LayerTreeRow } from './desktopTranscriptionLayerTree';
import type { TimedEdgeUnit } from './desktopTranscriptionEdge';
import {
  desktopSegmentFrame,
  alignmentPreviewFrame,
  joinSeconds,
  playbackWithPreview,
  seamLeft,
} from './desktopTranscriptionEdgeView';
import type { ShownPreview } from './desktopTranscriptionEdgePointer';
import { layerPlaybackUnits } from './desktopTranscriptionSpeakerFilter';
import { textKey } from './desktopTranscriptionTextKey';
import type { DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';
import {
  timelineDragProps,
  type DesktopLayerDrag,
} from './useDesktopTranscriptionLayerDragController';
import {
  laneLabelProps,
  lanePaintHeight,
  speakerPaint,
  metadataPaint,
  type SpeakerLaneChrome,
} from './desktopSpeakerLanes';
import { DesktopTranscriptionPointTrack } from './DesktopTranscriptionPointTrack';
import type { DesktopPointTrackApi } from './useDesktopTranscriptionPointController';

export interface LayerRowLayer {
  contentType?: string;
  tierType?: string;
  id: string;
  name: Record<string, string>;
  sortOrder?: number;
  laneHeight?: number | null;
  languageId?: string | null;
  orthographyId?: string | null;
  orthographyName?: Record<string, string> | null;
  orthographyScriptTag?: string | null;
  orthographyFont?: string;
  displayFont?: string | null;
  displayFontSize?: number | null;
  displayBold?: boolean;
  displayItalic?: boolean;
  modality?: string;
  units: readonly {
    id: string;
    sortOrder?: number;
    startMs: number | null;
    endMs: number | null;
    text: string;
    speakerId?: string | null;
    parentUnitId?: string | null;
    confidence?: number | null;
    skipProcessing?: boolean;
  }[];
  points?: readonly { id: string; timeMs: number; label: string }[];
}

/** A card in some layer row: `layerId` + the unit id that row lists. */
export interface LayerCardRef {
  layerId: string;
  unitId: string;
}

/**
 * The manuscript's layers as a tree (`tree` is the visible rows in order; the main layer's own
 * row comes from `renderMain`). Cards of the same time unit line up; text is that layer's own.
 * Click selects, a second click edits, a drag on the empty track creates there.
 */
export function DesktopTranscriptionLayerRows(props: {
  navigation?: import('./useDesktopTimelineNavigation').TimelineNavigation;
  locale: Locale;
  textLayout?: DesktopTextViewport | undefined;
  alignmentPreview?: AlignmentDraft | undefined;
  layers: readonly LayerRowLayer[];
  tree: readonly LayerTreeRow[];
  mainLayerId: string | null;
  originalLayers?: readonly LayerRowLayer[] | undefined;
  mainPending?: Pick<
    ComponentProps<typeof DesktopUntimedPendingGroups>,
    'groups' | 'allUnits' | 'onPick' | 'onMenu' | 'onRelatedMenu'
  >;
  renderMain: (row: LayerTreeRow, groupContinues: boolean) => ReactNode;
  onToggleGroup: (layerId: string) => void;
  onCollapse: (layerId: string) => void;
  onExpand: (layerId: string) => void;
  compact: boolean;
  hasAudio?: boolean;
  mediaDuration?: number;
  duration: number;
  zoomPxPerSec: number;
  menuUnitId?: string | undefined;
  timeWindow?: import('./desktopTimeWindow').TimeWindow | undefined;
  scrollLeftPx: number;
  focus: LayerCardRef | null;
  selectedUnitIds?: readonly string[];
  editing: LayerCardRef | null;
  createLayerId: string | null;
  createFrame: CSSProperties | null;
  bodyDraft: { unitId: string; text: string } | null;
  /** Live drag preview of an edge; rows shift the matching card with it. */
  preview: ShownPreview | null;
  onRowMenu: (card: LayerCardRef, name: string, event: ReactMouseEvent<Element>) => void;
  onRowResize: (
    unitId: string,
    edge: 'start' | 'end',
    event: ReactPointerEvent<HTMLElement>,
  ) => void;
  onPick: (card: LayerCardRef, unit: DesktopPlaybackUnit, modifiers?: SelectionModifiers) => void;
  onEditBody: (
    unitId: string,
    text: string,
    savedText: string,
    native?: import('../desktop/nativeTextEdit').NativeTextEdit,
  ) => void;
  onComposeBody: (composing: boolean) => void;
  onCommitBody: () => void;
  onAssignTime?: (id: string) => void;
  bodyDisabled?: boolean;
  onAddUntimed?: (layerId: string, unitId?: string) => void;
  addDisabled?: boolean;
  onNextBody?: (layerId: string, unitId: string, text: string, savedText: string) => void;
  onStopEdit: () => void;
  onStartEdit?: (card: LayerCardRef, saved: string) => void;
  onCreate: (
    event: ReactPointerEvent<HTMLElement>,
    layerId: string,
    units: readonly TimedEdgeUnit[],
  ) => void;
  onLaneHeight?: (layerId: string, height: number) => void;
  onLayerStyle?: (layerId: string, change: LayerStyleChange) => void;
  loadOrthographies?: (
    languageId: string,
  ) => Promise<{ id: string; name: Record<string, string>; scriptTag: string }[]>;
  onSelectLayer?: (layerId: string) => void;
  drag?: DesktopLayerDrag;
  layerCommands?: (layerId: string) => readonly LayerCommandItem[];
  onLayerCommand?: (layerId: string, command: LayerCommandId) => void;
  layerCreate?: LayerCreateActions;
  /** Record, play, and delete for a modality=audio card. Text layers ignore it. */
  audioTools?: (layerId: string, unitId: string) => ReactNode;
  lanes?: SpeakerLaneChrome;
  pointsApi?: DesktopPointTrackApi;
  pointCreateDisabledReason?: string | undefined;
}) {
  const mainInTree = props.tree.some((row) => row.layerId === props.mainLayerId);
  const mainExists =
    props.mainLayerId !== null && props.layers.some((layer) => layer.id === props.mainLayerId);
  const mainRow: LayerTreeRow = {
    layerId: props.mainLayerId ?? '',
    depth: 0,
    hostId: null,
    childCount: 0,
    lastChild: false,
    groupCollapsed: false,
    folded: false,
    guides: [],
    lanes: [],
    moreHosts: 0,
    otherHostIds: [],
  };
  const rows = props.tree.flatMap((row) => {
    const layer = props.layers.find((item) => item.id === row.layerId);
    return layer ? [{ row, layer }] : [];
  });
  const pendingBodies: ReactNode[] = [];
  // A spelling switch changes the active lane, never the host queue's React parent or key.
  function queue(
    layerId: string,
    name: string,
    groups: ComponentProps<typeof DesktopUntimedPendingGroups>['groups'],
    units: readonly { id: string }[],
    main?: typeof props.mainPending,
  ) {
    if (groups.length)
      pendingBodies.push(
        <DesktopUntimedPendingGroups
          navigation={props.navigation}
          metadata={props.lanes?.metadata}
          speakerName={props.lanes?.nameOf}
          key={layerId}
          locale={props.locale}
          layerId={layerId}
          groups={groups}
          allUnits={props.originalLayers?.find((layer) => layer.id === layerId)?.units ?? units}
          layers={props.layers}
          editing={props.editing}
          onStartEdit={(card, saved) => props.onStartEdit?.(card, saved)}
          onStopEdit={props.onStopEdit}
          onRelatedMenu={main?.onRelatedMenu ?? props.onRowMenu}
          {...(props.audioTools ? { audioTools: props.audioTools } : {})}
          selectedIds={props.selectedUnitIds ?? []}
          onAdd={props.onAddUntimed}
          disabled={props.bodyDisabled === true}
          draft={props.bodyDraft}
          onPick={
            main?.onPick ??
            ((unit, event) => props.onPick({ layerId, unitId: unit.id }, unit, event))
          }
          onEdit={props.onEditBody}
          onCommit={props.onCommitBody}
          onCompose={props.onComposeBody}
          onNext={props.onNextBody}
          onAssign={props.hasAudio ? props.onAssignTime : undefined}
          onMenu={
            main?.onMenu ?? ((id, event) => props.onRowMenu({ layerId, unitId: id }, name, event))
          }
        />,
      );
  }
  const body = rows.map(({ row, layer }, index) => {
    const next = rows[index + 1]?.row;
    const groupContinues = next !== undefined && (next.depth > 0 || next.hostId !== null);
    if (layer.id === props.mainLayerId)
      return <Fragment key={layer.id}>{props.renderMain(row, groupContinues)}</Fragment>;
    const painted = annotationStyle(layer);
    const originals = new Map(layer.units.map((unit) => [unit.id, unit]));
    const units = layerPlaybackUnits(layer.units, props.layers, {
      hasAudio: props.hasAudio ?? true,
      playbackSeconds: props.mediaDuration ?? props.duration,
    }).map((unit) => ({ ...unit, parentUnitId: originals.get(unit.id)?.parentUnitId ?? null }));
    const { groups, groupedIds } = pendingLayout(
      units,
      props.zoomPxPerSec,
      props.hasAudio ?? true,
      layer.tierType,
      featureFlags.desktopTranscriptionUntimedEnabled,
    );
    const rendered = units.filter(
      (unit) =>
        !groupedIds.has(unit.id) &&
        (keepTimed(props.timeWindow, unit, props.focus?.unitId, props.preview) ||
          props.menuUnitId === unit.id ||
          props.editing?.unitId === unit.id ||
          props.navigation?.(layer.id, unit.id, true)?.tabIndex === 0),
    );
    const layerPreviewFrame =
      (props.createLayerId === layer.id ? props.createFrame : null) ??
      alignmentPreviewFrame(props.alignmentPreview, layer.units, props.zoomPxPerSec);
    const timed = layer.units.flatMap(timedOf);
    const label = layerLabel(layer.name, props.locale, '');
    const timeHost = props.layers.find((item) => item.id === row.hostId);
    const timeLabel =
      layer.contentType !== 'transcription'
        ? ''
        : layer.tierType === 'time-aligned'
          ? t(props.locale, 'app.desktopTranscription.timeOwner')
          : timeHost
            ? tf(props.locale, 'app.desktopTranscription.timeFrom', {
                name: layerLabel(timeHost.name, props.locale, timeHost.id),
              })
            : '';
    const name = label;
    const dragBits = timelineDragProps(props.drag, layer.id, row.folded);
    const header = (
      <DesktopTranscriptionLayerLabel
        locale={props.locale}
        name={name}
        timingLabel={timeLabel}
        row={row}
        focused={false}
        onToggleGroup={() => props.onToggleGroup(layer.id)}
        onCollapse={() => (row.folded ? props.onExpand(layer.id) : props.onCollapse(layer.id))}
        {...(props.onSelectLayer === undefined
          ? {}
          : { onSelect: () => props.onSelectLayer?.(layer.id) })}
        {...dragBits.label}
        {...(props.drag === undefined
          ? {}
          : { dragHint: t(props.locale, 'app.desktopTranscription.layerDragHold') })}
        {...(props.onLayerStyle === undefined || props.loadOrthographies === undefined
          ? {}
          : styleMenuProps(
              layerStyleFields(layer, props.locale),
              props.loadOrthographies,
              (change) => props.onLayerStyle?.(layer.id, change),
            ))}
        {...(props.onLayerCommand === undefined
          ? {}
          : {
              commands: props.layerCommands?.(layer.id) ?? [],
              onCommand: (command: LayerCommandId) => props.onLayerCommand?.(layer.id, command),
            })}
        {...(props.layerCreate === undefined ? {} : { create: props.layerCreate })}
        {...laneLabelProps(props.lanes, layer.id, !props.textLayout)}
      />
    );
    if (row.folded) {
      return (
        <DesktopTranscriptionFoldedStrip
          key={layer.id}
          layerId={layer.id}
          locale={props.locale}
          name={name}
          row={row}
          header={header}
          segmentCount={
            layer.contentType === 'point' ? (layer.points?.length ?? 0) : layer.units.length
          }
          onExpand={() => props.onExpand(layer.id)}
          {...(props.onSelectLayer === undefined
            ? {}
            : { onSelect: () => props.onSelectLayer?.(layer.id) })}
          className={dragBits.laneClass}
          style={dragBits.laneStyle}
        />
      );
    }
    const pointLane = layer.contentType === 'point';
    if (
      pointLane &&
      props.hasAudio === false &&
      props.pointsApi &&
      featureFlags.desktopTranscriptionUntimedEnabled
    )
      return (
        <section key={layer.id} data-layer-id={layer.id} className="desktop-tx-pending-group">
          <h3>{label}</h3>
          <DesktopRetainedPoints
            locale={props.locale}
            points={layer.points ?? []}
            api={props.pointsApi}
          />
        </section>
      );
    const rowCount = props.textLayout ? 1 : (props.lanes?.layoutOf(layer.id)?.rowCount ?? 1);
    const paintedHeight = pointLane ? (layer.laneHeight ?? 36) : layer.laneHeight;
    queue(layer.id, name, groups, units);
    return (
      <Fragment key={layer.id}>
        <div
          className={`desktop-tx-lane${groupContinues ? ' is-group-mid' : ''}${dragBits.laneClass}${
            pointLane ? ' is-point' : ''
          }`}
          data-layer-id={layer.id}
          data-drag-surface="timeline"
          style={{
            ...(laneHeightStyle(paintedHeight, rowCount) ?? {}),
            ...dragBits.laneStyle,
          }}
        >
          {header}
          <div
            className="desktop-tx-lane__body"
            data-text-layout={props.textLayout ? 'true' : undefined}
            data-text-size={
              props.textLayout && (layer.displayFontSize ?? 14) > 28 ? 'large' : undefined
            }
            ref={(body) => {
              if (body) body.scrollLeft = props.textLayout?.scrollLeft ?? props.scrollLeftPx;
            }}
          >
            {pointLane && props.pointsApi !== undefined ? (
              <DesktopTranscriptionPointTrack
                navigation={props.navigation}
                locale={props.locale}
                layerId={layer.id}
                points={layer.points ?? []}
                duration={props.duration}
                zoomPxPerSec={props.zoomPxPerSec}
                pointsApi={props.pointsApi}
                createDisabledReason={props.pointCreateDisabledReason}
              />
            ) : (
              <div
                className="desktop-tx-lane__track"
                style={
                  props.textLayout
                    ? { width: props.textLayout.contentWidthPx }
                    : props.zoomPxPerSec > 0 && props.duration > 0
                      ? { width: props.duration * props.zoomPxPerSec }
                      : undefined
                }
                onPointerDown={(event) => {
                  if (!props.textLayout) props.onCreate(event, layer.id, timed);
                }}
              >
                {rendered.map((rowUnit, index) => {
                  const unit = playbackWithPreview(rowUnit, props.preview, rowUnit.parentUnitId);
                  const pixelFrame = props.textLayout?.frames.get(
                    textFlowFrameKey(layer.id, rowUnit.id),
                  );
                  if (
                    props.textLayout &&
                    !textFrameVisible(
                      pixelFrame,
                      props.textLayout.scrollLeft,
                      props.textLayout.viewportWidth,
                      sameCard(props.editing, { layerId: layer.id, unitId: rowUnit.id }) ||
                        sameCard(props.focus, { layerId: layer.id, unitId: rowUnit.id }) ||
                        props.navigation?.(layer.id, rowUnit.id, true)?.tabIndex === 0,
                    )
                  )
                    return null;
                  const frame =
                    pixelFrame ??
                    desktopSegmentFrame(
                      unit,
                      props.duration,
                      index,
                      units.length,
                      props.zoomPxPerSec,
                    );
                  const key = textKey(layer.id, unit.id);
                  const card = { layerId: layer.id, unitId: unit.id };
                  const selected =
                    props.focus?.layerId === layer.id &&
                    (props.selectedUnitIds?.includes(unit.id) ?? sameCard(props.focus, card));

                  return (
                    <DesktopTranscriptionSegmentAdd
                      key={unit.id}
                      pixelLayout={!!props.textLayout}
                      disabled={props.addDisabled === true}
                      onAdd={
                        props.onAddUntimed &&
                        layer.modality !== 'audio' &&
                        ['time-aligned', 'time-subdivision'].includes(layer.tierType ?? '')
                          ? () => props.onAddUntimed?.(layer.id, unit.id)
                          : undefined
                      }
                    >
                      <TimelineAnnotationItem
                        textFlow={props.textLayout ? 'wrap' : undefined}
                        key={unit.id}
                        editorDisabled={props.bodyDisabled === true}
                        unitId={unit.id}
                        navigation={props.navigation?.(layer.id, unit.id)}
                        left={frame.left ?? 0}
                        width={frame.width ?? 0}
                        isSelected={selected}
                        isSelectionMember={!sameCard(props.focus, card)}
                        isActive={selected && sameCard(props.editing, card)}
                        isCompact={props.compact}
                        {...metadataPaint(props.lanes, layer.id, unit.id)}
                        skipProcessing={unit.skipProcessing === true}
                        title={unit.text}
                        draft={props.bodyDraft?.unitId === key ? props.bodyDraft.text : unit.text}
                        {...(typeof unit.confidence === 'number'
                          ? { confidence: unit.confidence }
                          : {})}
                        {...(props.audioTools !== undefined && layer.modality === 'audio'
                          ? { content: props.audioTools(layer.id, unit.id) }
                          : {})}
                        {...(painted === undefined ? {} : { layerStyle: painted })}
                        {...speakerPaint(
                          props.lanes,
                          layer.id,
                          unit.id,
                          layer.contentType !== 'translation',
                          unit.speakerId ?? null,
                          props.textLayout ? 'text' : 'time',
                        )}
                        onClick={(event) =>
                          props.onPick(
                            card,
                            unit,
                            featureFlags.desktopTranscriptionBatchEditingEnabled &&
                              (event.metaKey || event.ctrlKey || event.shiftKey)
                              ? {
                                  metaKey: event.metaKey,
                                  ctrlKey: event.ctrlKey,
                                  shiftKey: event.shiftKey,
                                }
                              : undefined,
                          )
                        }
                        onContextMenu={(event) => props.onRowMenu(card, name, event)}
                        onDoubleClick={ignore}
                        retainedTime={props.textLayout ? retainedTimeLabel(unit) : undefined}
                        resizable={!props.textLayout && unit.timed !== false}
                        onResizeStartPointerDown={(event) =>
                          props.onRowResize(unit.id, 'start', event)
                        }
                        onResizeEndPointerDown={(event) => props.onRowResize(unit.id, 'end', event)}
                        onChange={(event) =>
                          props.onEditBody(
                            key,
                            event.target.value,
                            unit.text,
                            nativeTextEdit(event),
                          )
                        }
                        onCompositionStart={() => props.onComposeBody(true)}
                        onCompositionEnd={() => props.onComposeBody(false)}
                        onBlur={() => props.onCommitBody()}
                        onKeyDown={(event) =>
                          restoreBody(
                            props.onEditBody,
                            key,
                            unit,
                            event,
                            props.onStopEdit,
                            props.onNextBody &&
                              (layer.tierType === 'time-subdivision' ||
                                layer.tierType === 'time-aligned')
                              ? () =>
                                  props.onNextBody?.(
                                    layer.id,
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

                <DesktopTranscriptionJoins
                  units={
                    props.textLayout
                      ? []
                      : rendered.map((unit) =>
                          playbackWithPreview(unit, props.preview, unit.parentUnitId),
                        )
                  }
                  duration={props.duration}
                  zoomPxPerSec={props.zoomPxPerSec}
                />
                {layerPreviewFrame ? (
                  <DesktopTranscriptionCreatePreview
                    className={`desktop-tx-create${props.alignmentPreview ? ' desktop-tx-alignment-layer-preview' : ''}`}
                    style={layerPreviewFrame}
                    radius={4}
                  />
                ) : null}
              </div>
            )}
          </div>
          {props.onLaneHeight === undefined ? null : (
            <DesktopTranscriptionLaneResize
              label={t(props.locale, 'app.desktopTranscription.layerHeight')}
              scriptTag={layer.orthographyScriptTag ?? null}
              onCommit={(height) => props.onLaneHeight?.(layer.id, height)}
            />
          )}
        </div>
      </Fragment>
    );
  });
  if (props.mainLayerId && props.mainPending) {
    const main = props.mainPending;
    queue(props.mainLayerId, '', main.groups, main.allUnits ?? [], main);
  }
  return (
    <>
      {props.drag?.rootZone && props.drag.surface === 'timeline' ? (
        <div
          className={
            props.drag.dropKind === 'root'
              ? 'desktop-tx-drop-root is-active'
              : 'desktop-tx-drop-root'
          }
          data-drop="root"
          data-drop-index="0"
          data-drag-surface="timeline"
        >
          {t(props.locale, 'app.desktopTranscription.layerHintRoot')}
        </div>
      ) : null}
      {mainInTree || !mainExists ? null : props.renderMain(mainRow, false)}
      {body}
      {pendingBodies}
      {props.drag?.surface === 'timeline' ? (
        <div
          className={
            props.drag.dropKind === 'line' && props.drag.dropLayerId === null
              ? 'desktop-tx-drop-tail is-active'
              : 'desktop-tx-drop-tail'
          }
          data-drop="tail"
          data-drag-surface="timeline"
        />
      ) : null}
    </>
  );
}

function ignore() {
  return undefined;
}

export function sameCard(a: LayerCardRef | null, b: LayerCardRef | null): boolean {
  return a !== null && b !== null && a.layerId === b.layerId && a.unitId === b.unitId;
}

export function restoreBody(
  onEditBody: (
    unitId: string,
    text: string,
    savedText: string,
    native?: import('../desktop/nativeTextEdit').NativeTextEdit,
  ) => void,
  key: string,
  unit: DesktopPlaybackUnit,
  event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  stop: () => void,
  next?: () => void,
) {
  if (
    featureFlags.desktopTranscriptionUntimedEnabled &&
    unit.timed === false &&
    next &&
    event.key === 'Enter' &&
    !event.shiftKey &&
    !event.nativeEvent.isComposing
  ) {
    event.preventDefault();
    next();
    return;
  }
  if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
  event.preventDefault();
  onEditBody(key, unit.text, unit.text);
  stop();
}

export function laneHeightStyle(
  height: number | null | undefined,
  rows = 1,
): CSSProperties | undefined {
  const painted = lanePaintHeight(height, rows) ?? height;
  if (painted == null) return undefined;
  return { '--lane-height': `${painted}px`, '--tx-speaker-rows': rows } as CSSProperties;
}

export function annotationStyle(layer: LayerRowLayer): CSSProperties | undefined {
  const style = desktopAnnotationStyle({
    displayFont: layer.displayFont ?? layer.orthographyFont ?? null,
    ...(layer.displayFontSize === undefined ? {} : { displayFontSize: layer.displayFontSize }),
    ...(layer.displayBold === undefined ? {} : { displayBold: layer.displayBold }),
    ...(layer.displayItalic === undefined ? {} : { displayItalic: layer.displayItalic }),
    ...(layer.orthographyScriptTag === undefined ? {} : { scriptTag: layer.orthographyScriptTag }),
    ...(layer.languageId === undefined ? {} : { languageId: layer.languageId }),
  });
  if (typeof style.fontSize === 'string')
    style.fontSize = `var(--tx-widget-preview-font, ${style.fontSize})`;
  return { ...desktopSegmentMetrics(layer.displayFontSize ?? 14).css, ...style };
}

export function layerLabel(
  name: Record<string, string> | undefined,
  locale: string,
  fallback: string,
): string {
  if (name === undefined) return fallback;
  const preferred = locale.startsWith('zh') ? name.zh : name.en;
  const label = (preferred ?? name.zh ?? name.en ?? Object.values(name)[0] ?? '').trim();
  return label.length > 0 ? label : fallback;
}

export function DesktopTranscriptionJoins(props: {
  units: readonly { startTime: number; endTime: number }[];
  duration: number;
  zoomPxPerSec: number;
}) {
  return joinSeconds(props.units).map((mark) => (
    <div
      key={mark}
      className="desktop-tx-join"
      style={{ left: seamLeft(mark, props.duration, props.zoomPxPerSec) }}
    />
  ));
}

export function mainAnnotationStyle(
  layers: readonly LayerRowLayer[] | undefined,
  layerId: string | null,
): CSSProperties | undefined {
  const layer = layers?.find((item) => item.id === layerId);
  return layer === undefined ? undefined : annotationStyle(layer);
}

export function timedOf(unit: { id: string; startMs: number | null; endMs: number | null }) {
  return unit.startMs === null || unit.endMs === null
    ? []
    : [{ id: unit.id, startMs: unit.startMs, endMs: unit.endMs }];
}

export function ignoreAnnotationEvent() {
  return undefined;
}

/** The non-linked row that holds `unitId`, with its units shaped for the edge controller. */
export function subdivisionRow(layers: readonly LayerRowLayer[] | undefined, unitId: string) {
  const layer = layers?.find((item) => item.units.some((unit) => unit.id === unitId));
  if (!layer) return undefined;
  const units = layer.units.flatMap((unit) =>
    unit.startMs === null || unit.endMs === null
      ? []
      : [
          {
            id: unit.id,
            startTime: unit.startMs / 1000,
            endTime: unit.endMs / 1000,
            text: unit.text,
          },
        ],
  );
  return { units, timed: layer.units.flatMap(timedOf) };
}

/** Main and folded rows use the same layer-bound menu and style bindings. */
export function DesktopTranscriptionMainHeader(props: {
  input: Pick<
    ComponentProps<typeof DesktopTranscriptionLane>,
    | 'locale'
    | 'hasAudio'
    | 'layers'
    | 'layerDrag'
    | 'onSelectLayer'
    | 'onLayerStyle'
    | 'loadOrthographies'
    | 'onLayerCommand'
    | 'lanes'
  >;
  row: LayerTreeRow;
  name: string;
  commands: readonly LayerCommandItem[];
  create: LayerCreateActions | undefined;
  onToggleGroup: () => void;
  onCollapse: () => void;
}) {
  const input = props.input;
  const layer = input.layers?.find((item) => item.id === props.row.layerId);
  const drag = timelineDragProps(input.layerDrag, props.row.layerId, props.row.folded);
  return (
    <DesktopTranscriptionLayerLabel
      locale={input.locale}
      name={props.name}
      row={props.row}
      focused
      timingLabel={
        layer?.tierType === 'time-aligned' && layer.contentType === 'transcription'
          ? t(input.locale, 'app.desktopTranscription.timeOwner')
          : ''
      }
      onToggleGroup={props.onToggleGroup}
      onCollapse={props.onCollapse}
      {...drag.label}
      {...(input.onSelectLayer ? { onSelect: () => input.onSelectLayer?.(props.row.layerId) } : {})}
      {...(input.onLayerStyle && input.loadOrthographies
        ? styleMenuProps(layerStyleFields(layer, input.locale), input.loadOrthographies, (change) =>
            input.onLayerStyle?.(props.row.layerId, change),
          )
        : {})}
      {...(input.onLayerCommand
        ? {
            commands: props.commands,
            onCommand: (command: LayerCommandId) =>
              input.onLayerCommand?.(props.row.layerId, command),
          }
        : {})}
      {...(props.create ? { create: props.create } : {})}
      {...laneLabelProps(input.lanes, props.row.layerId, input.hasAudio)}
    />
  );
}
