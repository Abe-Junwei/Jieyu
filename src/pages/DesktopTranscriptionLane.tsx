import { useDesktopWavePreferences } from './DesktopWavePreferences';
import { useDesktopLaneTextLayout } from './useDesktopTextLayout';
import { DesktopEmptyTextLayer } from './DesktopTranscriptionSegmentAdd';
import { groupUntimedUnits, type AlignmentDraft } from './desktopUntimedGroups';
import {
  DesktopTranscriptionMainCards,
  alignmentSummary,
  segmentPlace,
  DesktopTranscriptionMainPendingGroups,
} from './DesktopTranscriptionMainCards';
import { timedOf, subdivisionRow } from './DesktopTranscriptionLayerRows';
import { featureFlags } from '../ai/config/featureFlags';
import type { SelectionModifiers } from './useDesktopTranscriptionSelectionController';
import {
  useEffect, useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { DesktopTranscriptionFoldedStrip } from './DesktopTranscriptionLayerLabel';
import { buildLayerTree, type LayerTreeRow } from './desktopTranscriptionLayerTree';
import type { DesktopLayerView } from './useDesktopLayerView';
import { DesktopTranscriptionCreatePreview } from './DesktopTranscriptionCreatePreview';
import { DesktopTranscriptionLaneResize } from './DesktopTranscriptionLaneResize';
import { DesktopWaveformEdges } from './DesktopWaveformEdges';
import {
  type LayerCreateActions,
  type LayerStyleChange,
} from './DesktopTranscriptionLayerStyleMenu';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, tf, type Locale } from '../i18n';
import { getTranscriptionPlaybackClockSnapshot } from '../hooks/transcription/transcriptionPlaybackClock';
import { useToast } from '../contexts/ToastContext';
import { DesktopTranscriptionEdgeChrome } from './DesktopTranscriptionEdgeChrome';
import { segmentMenuActions } from './desktopTranscriptionSegmentMenu';
import {
  laneDuration,
  newSegmentPreviewFrame,
  alignmentPreviewFrame,
  edgeNotice,
  edgePreviewTip,
  playbackWithPreview,
  seamLeft,
  seamSeconds,
} from './desktopTranscriptionEdgeView';
import { useDesktopTranscriptionEdgeController } from './useDesktopTranscriptionEdgeController';
import type { DesktopPointTrackApi } from './useDesktopTranscriptionPointController';
import { edgeFocusKind } from './desktopTranscriptionEdge';
import { NO_CONFLICTS } from './desktopTranscriptionEdgeSession';
import type { RouteLayer, RouteLink } from './desktopTranscriptionCreateRoute';
import { splitTextKey, textKey } from './desktopTranscriptionTextKey';
import {
  DesktopTranscriptionJoins,
  DesktopTranscriptionLayerRows,
  DesktopTranscriptionMainHeader,
  laneHeightStyle,
  layerLabel,
  sameCard,
  type LayerCardRef,
  type LayerRowLayer,
} from './DesktopTranscriptionLayerRows';
import {
  formatPlaybackTime,
  type DesktopPlaybackUnit,
} from './useDesktopTranscriptionMediaController';
import { layerCommandItems, type LayerCommandId } from './desktopTranscriptionLayerCommands';
import {
  timelineDragProps,
  type DesktopLayerDrag,
} from './useDesktopTranscriptionLayerDragController';
import { laneCreateTarget } from './desktopSpeakerLanes';
import { speakerMenuProps, type SpeakerLaneChrome } from './desktopSpeakerLanes';
export type WaveSkip = (unitId: string, skip?: boolean, unitIds?: readonly string[]) => void;
export type WaveCreate = (
  event: ReactPointerEvent<HTMLElement>,
  msAt: (clientX: number) => number,
) => void;
export function DesktopTranscriptionLane(props: {
  locale: Locale;
  alignmentPreview?: AlignmentDraft | undefined;
  sessionId: string | null;
  manuscriptId: string | null;
  layerId: string | null;
  layers: readonly (RouteLayer & LayerRowLayer)[] | undefined;
  links: readonly RouteLink[] | undefined;
  view: DesktopLayerView;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  sourceUnits: readonly { id: string; startMs: number | null; endMs: number | null }[] | undefined;
  units: readonly DesktopPlaybackUnit[];
  hasAudio: boolean;
  duration: number;
  zoomPxPerSec: number;
  selectedUnitId: string | null;
  selectedUnitIds: readonly string[];
  bodyDraft: { unitId: string; text: string } | null;
  onEditBody: (unitId: string, text: string, savedText: string) => void;
  onComposeBody: (composing: boolean) => void;
  onCommitBody: () => void;
  finishBodyEditFor?: readonly string[] | undefined;
  editRequest?: { layerId: string; unitId: string; nonce: string } | null;
  bodyDisabled?: boolean;
  onAddUntimed?: (layerId: string, unitId?: string) => void;
  addDisabled?: boolean;
  onNextBody?: (layerId: string, unitId: string, text: string, savedText: string) => void;
  onPreserveBody?: () => Promise<boolean>;
  onSelectUnit: (unit: DesktopPlaybackUnit, modifiers?: SelectionModifiers, seek?: boolean) => void;
  onSelectUnits: (units: readonly DesktopPlaybackUnit[]) => void;
  onClearSelection: () => void;
  onSeek: (seconds: number) => void;
  reload: () => Promise<unknown>;
  tierRef: RefObject<HTMLDivElement | null>;
  scrollLeftPx: number;
  waveCreateRef: MutableRefObject<WaveCreate | null>;
  waveCreateEnabled: boolean;
  filterActive?: boolean | undefined;
  viewRevision?: number | undefined;
  allLayers?: readonly (LayerRowLayer & RouteLayer)[] | undefined;
  waveSkipRef: MutableRefObject<WaveSkip | null>;
  waveDeleteRef: MutableRefObject<WaveSkip | null>;
  /** The waveform stage: a waveform drag draws its create preview here. */
  waveStage: HTMLElement | null;
  /** Right-click on a waveform segment overlay (the highlighted body sits above the region). */
  onWaveSegmentMenu: (unitId: string, x: number, y: number) => void;
  segmentMenuRef?: RefObject<ReturnType<typeof useDesktopTranscriptionEdgeController>['openMenu'] | null>; paired?: boolean; pairedStatusHost?: HTMLDivElement | null;
  onSplit?: (unitId: string, time?: number) => void;
  splitDisabledReason?: (unitId: string, time?: number) => string | undefined;
  canMerge?: (unitId: string) => boolean;
  onMerge?: (unitId: string) => void;
  onAssignTime?: (unitId: string) => void;
  onClearTime?: (unitId: string) => void;
  /** Runs `go` once the open body draft is saved or dropped (the leave guard). */
  onLeave: (go: () => void) => void;
  /** Layer id of an open recording. Folding it away must ask first. */
  openAudioLayerId?: string | null;
  /** A body editor opened on `layerId`'s text of `unitId`: bring back its stored draft. */
  onOpenBody: (layerId: string, unitId: string, savedText: string) => void;
  onLaneHeight?: (layerId: string, height: number) => void;
  onLayerStyle?: (layerId: string, change: LayerStyleChange) => void;
  loadOrthographies?: (
    languageId: string,
  ) => Promise<{ id: string; name: Record<string, string>; scriptTag: string }[]>;
  layerDrag?: DesktopLayerDrag;
  /** Symbolic layers offer the hosts command when this is set. */
  layerHosts?: boolean;
  onLayerCommand?: (layerId: string, command: LayerCommandId) => void;
  onCreateLayer?: LayerCreateActions['onCreate'];
  onCreatePair?: LayerCreateActions['onCreatePair'];
  onSelectLayer?: (layerId: string) => void;
  audioTools?: (layerId: string, unitId: string) => ReactNode;
  onCreateTranscription: () => void;
  lanes?: SpeakerLaneChrome;
  pointsApi?: DesktopPointTrackApi;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState<LayerCardRef | null>(null);
  useEffect(() => {
    setEditing((current) =>
      current && props.finishBodyEditFor?.includes(current.unitId) ? null : current,
    );
  }, [props.finishBodyEditFor]);
  const [focus, setFocus] = useState<LayerCardRef | null>(null);
  const [createLayerId, setCreateLayerId] = useState<string | null>(null);
  const [waveDrag, setWaveDrag] = useState(false);
  const selectedId = props.selectedUnitId;
  useEffect(() => {
    const keep = (card: LayerCardRef | null) =>
      card !== null &&
      (card.unitId === selectedId ||
        props.layers
          ?.find((layer) => layer.id === card.layerId)
          ?.units.some((unit) => unit.id === selectedId))
        ? card
        : null;
    setEditing(keep);
    setFocus(keep);
  }, [selectedId, props.layers]);
  const childRow =
    selectedId === null || props.units.some((unit) => unit.id === selectedId)
      ? undefined
      : subdivisionRow(props.allLayers ?? props.layers, selectedId);
  const child = childRow?.units.find((unit) => unit.id === selectedId);
  const timedUnits = (props.sourceUnits ?? []).flatMap(timedOf);
  const { snap } = useDesktopWavePreferences();
  const edges = useDesktopTranscriptionEdgeController({
    sessionId: props.sessionId,
    manuscriptId: props.manuscriptId,
    layerId: props.layerId,
    desktopCall: props.desktopCall,
    units: timedUnits,
    otherRowUnits: (props.allLayers ?? props.layers ?? [])
      .filter((layer) => layer.id !== props.layerId)
      .map((layer) => layer.units.flatMap(timedOf)),
    hasMedia: props.hasAudio, snapEnabled: snap, boundaryKeys: !props.paired, beforeStack: props.onLeave,
    zoomPxPerSec: props.zoomPxPerSec,
    selectedUnitId: child?.id ?? props.selectedUnitId,
    selectedUnitIds: props.selectedUnitIds,
    viewRevision: props.viewRevision,
    createDisabledReason: props.filterActive
      ? t(props.locale, 'app.desktopTranscription.speakerFilterRestore')
      : undefined,
    clearSelection: props.onClearSelection,
    selectContextUnit: (unitId, seek) => {
      const unit = props.units.find((item) => item.id === unitId);
      if (unit) props.onSelectUnit(unit, undefined, seek);
      else {
        const row = props.layers?.find((layer) => layer.units.some((item) => item.id === unitId));
        const childUnit = subdivisionRow(props.layers, unitId)?.units.find(
          (item) => item.id === unitId,
        );
        if (row && childUnit) {
          setFocus({ layerId: row.id, unitId });
          setEditing(null);
          props.onSelectUnit(childUnit, undefined, seek);
        }
      }
    },
    playheadMs: () => {
      const sec = getTranscriptionPlaybackClockSnapshot();
      return Number.isFinite(sec) ? Math.round(sec * 1000) : null;
    },
    reload: () => props.reload().then(() => undefined),
    message: (kind, time) => edgeNotice(props.locale, kind, time),
    snapMessage: (kind, time) =>
      tf(
        props.locale,
        kind === 'neighbor'
          ? 'app.desktopTranscription.snapNeighbor'
          : 'app.desktopTranscription.snapPlayhead',
        { time },
      ),
    draftSavedMessage: t(props.locale, 'app.desktopTranscription.draftSaved'),
    notify: (message, tone) => toast.showToast(message, tone ?? 'error'),
    focusUnit: (unitId) =>
      props.tierRef.current
        ?.querySelector<HTMLElement>(`[data-unit-id="${CSS.escape(unitId)}"]`)
        ?.focus(),
    createRoute: { layers: props.allLayers ?? props.layers ?? [], links: props.links ?? [] },
    selectUnits: (unitIds) => {
      props.onSelectUnits(props.units.filter((unit) => unitIds.includes(unit.id)));
    },
    onEmptyClick: () => props.onLeave(() => props.onClearSelection()),
    skipped: (unitId) =>
      props.units.some((unit) => unit.id === unitId && unit.skipProcessing === true) ||
      (props.layers ?? []).some((layer) =>
        layer.units.some((unit) => unit.id === unitId && unit.skipProcessing === true),
      ),
  });
  useImperativeHandle(props.segmentMenuRef, () => edges.openMenu, [edges.openMenu]);
  const pendingGroups = featureFlags.desktopTranscriptionUntimedEnabled
    ? groupUntimedUnits(props.units, props.zoomPxPerSec, props.hasAudio)
    : [];
  const groupedIds = new Set(pendingGroups.flatMap((group) => group.units.map((unit) => unit.id)));
  const keyOf = (unitId: string) =>
    props.layerId === null ? unitId : textKey(props.layerId, unitId);
  const openEdit = (card: LayerCardRef, savedText: string) => {
    const main = card.layerId === (props.layerId ?? '');
    const go = () => {
      setFocus(main ? null : card);
      setEditing(card);
      if (!main) props.onOpenBody(card.layerId, card.unitId, savedText);
    };
    const key = main ? keyOf(card.unitId) : textKey(card.layerId, card.unitId);
    if (props.bodyDraft === null || props.bodyDraft.unitId === key) go();
    else props.onLeave(go);
  };
  const handledEditRequest = useRef<string | null>(null);
  useEffect(() => {
    const request = props.paired ? null : props.editRequest;
    if (
      !request ||
      handledEditRequest.current === request.nonce ||
      !(props.allLayers ?? props.layers ?? []).some(
        (layer) =>
          layer.id === request.layerId && layer.units.some((unit) => unit.id === request.unitId),
      )
    )
      return;
    handledEditRequest.current = request.nonce;
    setFocus(
      request.layerId === props.layerId
        ? null
        : { layerId: request.layerId, unitId: request.unitId },
    );
    setEditing({ layerId: request.layerId, unitId: request.unitId });
  }, [props.editRequest, props.allLayers, props.layers, props.layerId, props.paired]);
  const waveTarget = useRef<string | null>(null);
  waveTarget.current = props.layerId;
  const waveCreateEnabled = useRef(props.waveCreateEnabled);
  waveCreateEnabled.current = props.waveCreateEnabled;
  const waveCreateRef = props.waveCreateRef;
  const beginWaveCreate = edges.beginWaveCreate;
  useEffect(() => {
    waveCreateRef.current = (event, msAt) => {
      if (!waveCreateEnabled.current) {
        toast.showToast(
          t(
            props.locale,
            props.filterActive
              ? 'app.desktopTranscription.speakerFilterRestore'
              : 'app.desktopTranscription.layerSwitchPending',
          ),
          'info',
        );
        return;
      }
      if (waveTarget.current === null) return;
      setCreateLayerId(waveTarget.current);
      setWaveDrag(true);
      beginWaveCreate(event, msAt, waveTarget.current);
    };
    return () => {
      waveCreateRef.current = null;
    };
  }, [beginWaveCreate, waveCreateRef, toast, props.locale, props.filterActive]);
  const waveSkipRef = props.waveSkipRef;
  const toggleSkipUnit = edges.toggleSkipUnit;
  useEffect(() => {
    waveSkipRef.current = toggleSkipUnit;
    return () => {
      waveSkipRef.current = null;
    };
  }, [toggleSkipUnit, waveSkipRef]);
  const waveDeleteRef = props.waveDeleteRef;
  const askDelete = edges.askDelete;
  useEffect(() => {
    waveDeleteRef.current = (unitId, _skip, unitIds) => void askDelete(unitId, null, unitIds);
    return () => {
      waveDeleteRef.current = null;
    };
  }, [askDelete, waveDeleteRef]);
  const duration = laneDuration(props.duration, props.units);
  const previewFrame = newSegmentPreviewFrame(edges.ui.preview, duration, props.zoomPxPerSec);
  function commitBody() {
    if (
      featureFlags.desktopTranscriptionBatchEditingEnabled &&
      edges.ui.menu !== null &&
      props.onPreserveBody !== undefined
    )
      void props.onPreserveBody();
    else props.onCommitBody();
  }
  const followedTip = edgePreviewTip(props.locale, props.layers ?? [], edges.ui.preview);
  const mainSelected = props.units.find((unit) => unit.id === props.selectedUnitId) ?? null;
  const selected: DesktopPlaybackUnit | null = child ?? mainSelected;
  const edgeRow = childRow?.timed ?? timedUnits, statusRow = childRow?.units ?? props.units;
  const wavePreview =
    waveDrag && props.waveStage && edges.ui.preview?.unitId === null && props.zoomPxPerSec > 0
      ? createPortal(
          <DesktopTranscriptionCreatePreview
            style={{
              position: 'absolute',
              top: 0,
              height: '100%',
              left: (edges.ui.preview.startMs / 1000) * props.zoomPxPerSec - props.scrollLeftPx,
              width: Math.max(
                2,
                ((edges.ui.preview.endMs - edges.ui.preview.startMs) / 1000) * props.zoomPxPerSec,
              ),
              pointerEvents: 'none',
              zIndex: 'calc(var(--z-modal) - 50)',
            }}
          />,
          props.waveStage,
        )
      : null;
  const pickUnit = (unitId: string, modifiers?: SelectionModifiers) => {
    const hit = props.units.find((unit) => unit.id === unitId);
    if (hit) props.onSelectUnit(hit, modifiers);
  };
  const waveEdges =
    props.waveStage && props.hasAudio && props.zoomPxPerSec > 0
      ? createPortal(
          <DesktopWaveformEdges
            metadata={props.lanes?.metadata}
            units={timedUnits.filter((unit) => props.units.some((shown) => shown.id === unit.id))}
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
          />,
          props.waveStage,
        )
      : null;
  const seconds = seamSeconds(edges.ui.edge, edges.ui.preview, props.units);
  const tree = useMemo(
    () => buildLayerTree(props.layers ?? [], props.links ?? [], props.view.fold),
    [props.layers, props.links, props.view.fold],
  );
  const text = useDesktopLaneTextLayout(
    props,
    tree,
    editing,
    featureFlags.desktopTranscriptionUntimedEnabled,
  );
  const mainId = props.layerId ?? '';
  // A fold that hides the focused layer hands focus to its host and saves the draft first.
  const handOff = (hiddenIds: readonly string[], hostId: string | null, apply: () => void) => {
    const affects =
      (focus !== null && hiddenIds.includes(focus.layerId)) ||
      (editing !== null && hiddenIds.includes(editing.layerId)) ||
      (props.openAudioLayerId != null && hiddenIds.includes(props.openAudioLayerId));
    if (!affects) {
      apply();
      return;
    }
    props.onLeave(() => {
      setEditing(null);
      setFocus(
        hostId === null || hostId === mainId || selectedId === null
          ? null
          : { layerId: hostId, unitId: selectedId },
      );
      apply();
    });
  };
  const toggleGroup = (layerId: string) => {
    const hidden: string[] = [];
    const family = new Set([layerId]);
    for (const row of tree) {
      if (row.hostId !== null && family.has(row.hostId)) {
        family.add(row.layerId);
        hidden.push(row.layerId);
      }
    }
    if (props.view.fold.groups.includes(layerId)) props.view.toggleGroup(layerId);
    else handOff(hidden, layerId, () => props.view.toggleGroup(layerId));
  };
  const collapseLayer = (layerId: string) =>
    handOff([layerId], tree.find((row) => row.layerId === layerId)?.hostId ?? null, () =>
      props.view.toggleRow(layerId),
    );
  const mainName = layerLabel(
    props.layers?.find((layer) => layer.id === props.layerId)?.name,
    props.locale,
    t(props.locale, 'app.desktopTranscription.contextLayerTranscription'),
  );
  const layerCommands = (layerId: string) =>
    props.onLayerCommand === undefined
      ? []
      : layerCommandItems({
          locale: props.locale,
          layerId,
          layers: (props.layers ?? []).map((layer) => ({
            id: layer.id,
            name: layer.name,
            contentType: layer.contentType,
            modality: layer.modality,
            tierType: layer.tierType,
            ...(layer.sortOrder === undefined ? {} : { sortOrder: layer.sortOrder }),
          })),
          links: props.links ?? [],
          currentId: props.layerId,
          ...(props.layerDrag === undefined ? {} : { drag: props.layerDrag }),
          hosts: props.layerHosts === true,
        });
  const layerCreate: LayerCreateActions | undefined =
    props.onCreateLayer === undefined || props.onCreatePair === undefined
      ? undefined
      : {
          layers: props.layers ?? [],
          links: props.links ?? [],
          scopeKey: `${props.sessionId}/${props.manuscriptId}/${props.selectedUnitIds.join(',')}`,
          canCreatePoint: props.hasAudio && !props.filterActive,
          onCreate: props.onCreateLayer,
          onCreatePair: props.onCreatePair,
        };
  const renderMain = (row: LayerTreeRow, groupContinues = false) => {
    const mainPreviewFrame =
      (createLayerId === null ? previewFrame : null) ??
      alignmentPreviewFrame(props.alignmentPreview, props.units, props.zoomPxPerSec);
    const dragBits = timelineDragProps(props.layerDrag, row.layerId, row.folded);
    const header = (
      <DesktopTranscriptionMainHeader
        input={props}
        row={row}
        name={mainName}
        commands={layerCommands(row.layerId)}
        create={layerCreate}
        onToggleGroup={() => toggleGroup(row.layerId)}
        onCollapse={() =>
          row.folded ? props.view.toggleRow(row.layerId) : collapseLayer(row.layerId)
        }
      />
    );

    return props.hasAudio || (props.layers ?? []).length > 0 || props.units.length > 0 ? (
      <>
        {row.folded ? (
          <DesktopTranscriptionFoldedStrip
            layerId={row.layerId}
            locale={props.locale}
            name={mainName}
            row={row}
            header={header}
            segmentCount={props.units.length}
            onExpand={() => props.view.toggleRow(row.layerId)}
            {...(props.onSelectLayer === undefined
              ? {}
              : { onSelect: () => props.onSelectLayer?.(row.layerId) })}
          />
        ) : null}

        <div
          className={`desktop-tx-lane${row.folded ? ' is-folded' : ''}${groupContinues ? ' is-group-mid' : ''}${dragBits.laneClass}`}
          data-layer-id={row.layerId}
          data-drag-surface="timeline"
          data-testid="desktop-readonly-timeline"
          style={{
            ...(laneHeightStyle(
              props.layers?.find((layer) => layer.id === row.layerId)?.laneHeight,
              text.layout ? 1 : (props.lanes?.layoutOf(row.layerId)?.rowCount ?? 1),
            ) ?? {}),
            ...dragBits.laneStyle,
          }}
        >
          {header}
          <div
            ref={props.tierRef}
            className="desktop-tx-lane__body"
            data-text-layout={text.layout ? 'true' : undefined}
            data-text-size={
              text.layout &&
              (props.layers?.find((layer) => layer.id === row.layerId)?.displayFontSize ?? 14) > 28
                ? 'large'
                : undefined
            }
          >
            <div
              className="desktop-tx-lane__track"
              {...(props.layerId === null ? {} : { 'data-layer-id': props.layerId })}
              style={
                text.layout
                  ? { width: text.layout.contentWidthPx }
                  : props.zoomPxPerSec > 0 && duration > 0
                    ? { width: duration * props.zoomPxPerSec }
                    : undefined
              }
              onPointerDown={(event) => {
                setCreateLayerId(null);
                setWaveDrag(false);
                if (!text.layout)
                  edges.beginCreate(event, laneCreateTarget(props.lanes, props.layerId, event));
              }}
            >
              {!props.hasAudio && props.units.length === 0 ? (
                <DesktopEmptyTextLayer
                  layerId={props.layerId}
                  disabled={props.addDisabled === true}
                  onAdd={props.onAddUntimed}
                />
              ) : null}
              <DesktopTranscriptionMainCards
                props={props}
                textLayout={text.layout}
                excludedIds={groupedIds}
                edges={edges}
                duration={duration}
                editing={editing}
                focus={focus}
                openEdit={openEdit}
                commitBody={commitBody}
                resetMainFocus={() => {
                  setFocus(null);
                  setEditing(null);
                }}
                stopEdit={() => setEditing(null)}
              />
              <DesktopTranscriptionJoins
                units={(text.layout ? [] : props.units)
                  .filter((unit) => !groupedIds.has(unit.id))
                  .map((unit) => playbackWithPreview(unit, edges.ui.preview))}
                duration={duration}
                zoomPxPerSec={props.zoomPxPerSec}
              />
              {mainPreviewFrame ? (
                <DesktopTranscriptionCreatePreview
                  className={`desktop-tx-create${props.alignmentPreview ? ' desktop-tx-alignment-layer-preview' : ''}`}
                  style={mainPreviewFrame}
                  radius={4}
                />
              ) : null}
              {seconds === null ? null : (
                <div
                  className="desktop-tx-seam"
                  style={{ left: seamLeft(seconds, duration, props.zoomPxPerSec) }}
                  onPointerDown={(event) => {
                    const edge = edges.ui.edge;
                    if (edge?.edge !== 'shared') return;
                    const unit = props.units.find((item) => item.id === edge.unitId);
                    const other = props.units.find((item) => item.id === edge.otherId);
                    edges.beginDrag(
                      edge.unitId,
                      unit && other && unit.endTime === other.startTime ? 'end' : 'start',
                      event,
                    );
                  }}
                />
              )}
            </div>
          </div>
          {row.folded || props.onLaneHeight === undefined ? null : (
            <DesktopTranscriptionLaneResize
              label={t(props.locale, 'app.desktopTranscription.layerHeight')}
              scriptTag={
                props.layers?.find((layer) => layer.id === row.layerId)?.orthographyScriptTag ??
                null
              }
              onCommit={(height) => props.onLaneHeight?.(row.layerId, height)}
            />
          )}
        </div>
      </>
    ) : null;
  };
  const chrome = (<DesktopTranscriptionEdgeChrome
        footer={alignmentSummary(props.locale, props.hasAudio, props.units, props.paired) ?? (props.paired ? <></> : text.toolbar)}
        locale={props.locale}
        place={segmentPlace(statusRow, selected?.id ?? null)}
        start={edges.ui.raw.start ?? (selected ? formatPlaybackTime(selected.startTime) : '')}
        end={edges.ui.raw.end ?? (selected ? formatPlaybackTime(selected.endTime) : '')}
        hideTimes={props.paired || !props.hasAudio || selected?.timed === false}
        saved={
          (!props.paired && edges.ui.raw.saved && edges.ui.raw.unitId === selected?.id) ||
          (props.bodyDraft !== null &&
            selected !== null &&
            (props.paired ? splitTextKey(props.bodyDraft.unitId).unitId === selected.id : props.bodyDraft.unitId === keyOf(selected.id)) &&
            (props.paired || props.bodyDraft.text !== selected.text))
        }
        hasMedia={props.hasAudio}
        tip={props.paired ? null : followedTip}
        edgeFocus={
          !props.paired && edges.ui.edge !== null &&
          (edges.ui.edge.unitId === selected?.id || edges.ui.edge.otherId === selected?.id)
            ? edgeFocusKind(edgeRow, edges.ui.edge)
            : null
        }
        conflicts={!props.paired && edges.ui.raw.unitId === selected?.id ? edges.ui.raw.conflicts : NO_CONFLICTS}
        stale={edges.ui.stale?.sessionId === props.sessionId && edges.ui.stale.manuscriptId === props.manuscriptId ? edges.ui.stale : null}
        menu={edges.ui.menu}
        {...speakerMenuProps(
          props.lanes,
          props.layers,
          edges.ui.menu,
          edges.closeMenu,
          props.layerId,
        )}
        deletePrompt={edges.ui.deletePrompt ?? null}
        onRebase={(edge) => void edges.rebaseDraft(edge)}
        onDiscardDraft={(edge) => void edges.discardDraft(edge)}
        onDropStale={() => void edges.dropStale()}
        onEdit={edges.editTime}
        onFlush={edges.flushTime}
        onCloseMenu={edges.closeMenu}
        onLink={edges.linkShared}
        onClearText={edges.clearLayerText}
        onToggleSkip={edges.toggleSkip}
        onAskDelete={() => {
          const unitId = edges.ui.menu?.unitId;
          if (unitId) void edges.askDelete(unitId, null, edges.ui.menu?.unitIds);
        }}
        {...segmentMenuActions(edges.ui.menu, edges.closeMenu, props)}
        onCancelDelete={edges.cancelDelete}
        onConfirmDelete={edges.confirmDelete}
      />);
  return (
    <>
      {wavePreview}
      {waveEdges}
      {props.hasAudio && (props.layers ?? []).length === 0 ? (
        <div className="desktop-tx-no-layers" data-testid="desktop-no-layers">
          <div className="desktop-tx-no-layers__body">
            <h2>{t(props.locale, 'app.desktopTranscription.contextEmptyLayers')}</h2>
            <p>{t(props.locale, 'app.desktopTranscription.noLayerMessage')}</p>
            <button type="button" className="btn btn-primary" onClick={props.onCreateTranscription}>
              {t(props.locale, 'transcription.laneHeader.layer.createTranscription')}
            </button>
          </div>
        </div>
      ) : props.hasAudio || (props.layers ?? []).length > 0 || props.units.length > 0 ? (
        <DesktopTranscriptionLayerRows
          locale={props.locale}
          textLayout={text.layout}
          alignmentPreview={props.alignmentPreview}
          layers={props.layers ?? []}
          tree={tree}
          mainLayerId={props.layerId}
          renderMain={renderMain}
          pointCreateDisabledReason={
            props.filterActive
              ? t(props.locale, 'app.desktopTranscription.speakerFilterRestore')
              : undefined
          }
          onToggleGroup={toggleGroup}
          onCollapse={collapseLayer}
          onExpand={props.view.toggleRow}
          {...(props.onSelectLayer === undefined ? {} : { onSelectLayer: props.onSelectLayer })}
          {...(props.layerDrag === undefined ? {} : { drag: props.layerDrag })}
          {...(props.onLayerCommand === undefined
            ? {}
            : { layerCommands, onLayerCommand: props.onLayerCommand })}
          {...(layerCreate === undefined ? {} : { layerCreate })}
          {...(props.onLayerStyle === undefined ? {} : { onLayerStyle: props.onLayerStyle })}
          {...(props.loadOrthographies === undefined
            ? {}
            : { loadOrthographies: props.loadOrthographies })}
          compact={props.view.compact}
          hasAudio={props.hasAudio}
          mediaDuration={props.duration}
          duration={duration}
          zoomPxPerSec={props.zoomPxPerSec}
          scrollLeftPx={props.scrollLeftPx}
          focus={focus}
          selectedUnitIds={props.selectedUnitIds}
          editing={editing}
          createLayerId={createLayerId}
          createFrame={previewFrame}
          bodyDraft={props.bodyDraft}
          preview={edges.ui.preview}
          onRowMenu={(card, name, event) => {
            const linked = props.units.some((unit) => unit.id === card.unitId);
            edges.openMenu(card.unitId, event, card.layerId, name, !linked);
          }}
          onRowResize={(unitId, edge, event) => edges.beginDrag(unitId, edge, event)}
          onPick={(card, unit, modifiers) => {
            if (sameCard(focus, card) && !modifiers && props.selectedUnitIds.length === 1) {
              openEdit(card, unit.text);
              return;
            }
            const hit = props.units.find((item) => item.id === card.unitId);
            props.onLeave(() => {
              setFocus(card);
              setEditing(null);
              props.onSelectUnit(hit ?? unit, modifiers);
            });
          }}
          onEditBody={props.onEditBody}
          onComposeBody={props.onComposeBody}
          {...(props.onAssignTime ? { onAssignTime: props.onAssignTime } : {})}
          onCommitBody={commitBody}
          {...(props.onAddUntimed ? { onAddUntimed: props.onAddUntimed } : {})}
          addDisabled={props.addDisabled === true}
          bodyDisabled={props.bodyDisabled === true}
          {...(props.onNextBody ? { onNextBody: props.onNextBody } : {})}
          onStopEdit={() => setEditing(null)}
          onStartEdit={openEdit}
          {...(props.onLaneHeight === undefined ? {} : { onLaneHeight: props.onLaneHeight })}
          {...(props.audioTools === undefined ? {} : { audioTools: props.audioTools })}
          {...(props.lanes === undefined ? {} : { lanes: props.lanes })}
          {...(props.pointsApi === undefined ? {} : { pointsApi: props.pointsApi })}
          onCreate={(event, layerId, units) => {
            setCreateLayerId(layerId);
            setWaveDrag(false);
            edges.beginCreate(event, laneCreateTarget(props.lanes, layerId, event, units));
          }}
        />
      ) : null}
      <DesktopTranscriptionMainPendingGroups
        source={props}
        groups={pendingGroups}
        editing={editing}
        onStartEdit={openEdit}
        onStopEdit={() => setEditing(null)}
        onCommit={commitBody}
        onPick={(unit, event) =>
          props.onLeave(() => {
            setFocus(null);
            setEditing(null);
            props.onSelectUnit(unit, event);
          })
        }
        openMenu={edges.openMenu}
      />
      {props.paired && props.pairedStatusHost ? createPortal(chrome, props.pairedStatusHost) : chrome}
    </>
  );
}
