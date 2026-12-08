import { readCardFormSelection, type FormTextSelection } from '../utils/desktopFormTextSelection';
import { viewFailure } from './desktopTranscriptionViewHost';
import { contextTargetIds } from './desktopTranscriptionMenuContext';
import { featureFlags } from '../ai/config/featureFlags';
import { segmentMenuTargets } from './desktopTranscriptionSegmentMenu';
import type { Dispatch, PointerEvent as ReactPointerEvent, SetStateAction } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { UnitDeletePreview } from '../app/desktopProjectReadPageAccess';
import {
  cycleEdge,
  sharedEdge,
  type EdgeSelection,
  type TimeEdge,
  edgeRejectKind,
  type TimedEdgeUnit,
} from './desktopTranscriptionEdge';
import {
  applyNudge,
  commitSharedEdge,
  commitUnitEdge,
  commitUnitMove,
  dropEdgeStack,
  edgeFailureMessage,
  flushTypedEdge,
  NO_CONFLICTS,
  openEdgeCall,
  rebaseTimeDraft,
  runEdgeStack,
  type StoredTimes,
} from './desktopTranscriptionEdgeSession';
import { formatPlaybackTime } from './useDesktopTranscriptionMediaController';
import {
  startCreate,
  startEdgeDrag,
  startMoveDrag,
  type ShownPreview,
} from './desktopTranscriptionEdgePointer';
import {
  CREATE_MIN_MS,
  resolveCreateSourceLayer,
  routeCreate,
  type RouteLayer,
  type RouteLink,
} from './desktopTranscriptionCreateRoute';

const CREATE_REJECT = {
  short: 'createShort',
  'no-parent': 'noParent',
  'no-layer': 'noLayer',
} as const;

/** Where a drag creates: the row's layer and units (defaults: the main layer), and the lane's speaker. */
export interface CreateTarget {
  layerId?: string;
  units?: readonly TimedEdgeUnit[];
  speakerId?: string | null;
}

export type EdgeNoticeKind =
  | 'overlap'
  | 'outside'
  | 'outsideParent'
  | 'short'
  | 'createShort'
  | 'noParent'
  | 'hasChildren'
  | 'noLayer'
  | 'apart'
  | 'order'
  | 'unknown'
  | 'stale'
  | 'deleteFailed'
  | 'deleteRefreshFailed'
  | 'failed';

export interface EdgeControllerInput {
  sessionId: string | null;
  manuscriptId: string | null;
  layerId: string | null;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  units: readonly TimedEdgeUnit[];
  /** The other rows' timed units (a subdivision layer keeps its own segments); linked text rows reuse `units`. */
  otherRowUnits?: readonly (readonly TimedEdgeUnit[])[];
  hasMedia: boolean;
  snapEnabled?: boolean;
  zoomPxPerSec: number;
  selectedUnitId: string | null;
  selectedUnitIds: readonly string[];
  viewRevision?: number | undefined;
  createDisabledReason?: string | undefined;
  clearSelection: () => void;
  selectContextUnit?: (unitId: string, seek: boolean) => void;
  boundaryKeys?: boolean | undefined;
  beforeStack?: (go: () => void) => void;
  playheadMs: () => number | null;
  reload: () => Promise<void> | undefined;
  message: (kind: EdgeNoticeKind, time: string) => string;
  snapMessage: (kind: 'neighbor' | 'playhead', time: string) => string;
  draftSavedMessage: string;
  notify: (message: string, tone?: 'error' | 'info') => void;
  /** Gives keyboard focus back to the segment after the delete dialog closes. */
  focusUnit?: (unitId: string) => void;
  /** Every layer of the manuscript and its explicit host links; a create routes through these (ADR-0132). */
  createRoute?: { layers: readonly RouteLayer[]; links: readonly RouteLink[] };
  /** A drag that crosses existing segments selects them instead of creating one. */
  selectUnits?: (unitIds: string[]) => void;
  /** A click on empty time, without a drag. */
  onEmptyClick?: () => void;
  /** Whether this unit is marked to skip processing. */
  skipped: (unitId: string) => boolean;
  /** Whole-manuscript drag while a source alignment is pending. */
  sourceGesture?: {
    begin(clientX: number, zoomPxPerSec: number): void;
    move(clientX: number, zoomPxPerSec: number): void;
    end(): void;
    cancel(): void;
    nudge(deltaMs: number): void;
  } | null;
  /** Set for the whole pending alignment, including flag-off recovery. */
  timeEditsBlockedReason?: string | null;
  /** The top undo frame is the alignment itself, so ordinary undo must not be sent. */
  blockHistoryUndo?: boolean;
}

export interface EdgeUi {
  preview: ShownPreview | null;
  edge: EdgeSelection | null;
  menu: {
    unitId: string;
    x: number;
    y: number;
    layerId?: string;
    layerName?: string;
    /** A time-subdivision card: deleting removes only that child. */
    sub?: true;
    /** Hidden when the unit has no touching neighbor to share a boundary with. */
    canLink: boolean;
    paired?: boolean;
    skipped: boolean;
    targetCount?: number;
    unitIds?: readonly string[];
    selectionKey?: string;
    scopeKey?: string;
    invalidTargets?: boolean;
    audio?: boolean;
    canClearText?: boolean;
    splitTime?: number;
    formSelection?: FormTextSelection;
    formMenuAnchor?: HTMLElement;
  } | null;
  deletePrompt: {
    unitIds: string[];
    counts: UnitDeletePreview;
    textLayerId?: string;
    sessionId?: string;
    manuscriptId?: string | null;
  } | null;
  raw: { unitId: string } & StoredTimes;
  /** An undo/redo step that later edits made stale; it stays until dropped (ADR-0129 E04). */
  stale: { action: 'undo' | 'redo'; sessionId: string | null; manuscriptId: string | null } | null;
}

export const EMPTY_EDGE_UI: EdgeUi = {
  preview: null,
  edge: null,
  menu: null,
  deletePrompt: null,
  raw: { unitId: '', start: null, end: null, saved: false, conflicts: NO_CONFLICTS },
  stale: null,
};

type MenuEvent = {
  preventDefault(): void;
  clientX: number;
  clientY: number;
  target?: EventTarget | null;
  currentTarget?: EventTarget | null;
};

/** The edge controller's actions. They read the latest input and UI through refs. */
function trackSourceGesture(
  read: () => EdgeControllerInput,
  event: ReactPointerEvent<HTMLElement>,
  onClick?: () => void,
): boolean {
  const input = read();
  if (input.timeEditsBlockedReason && !input.sourceGesture) {
    input.notify(input.timeEditsBlockedReason);
    return true;
  }
  const gesture = input.sourceGesture;
  if (!gesture) return false;
  if (event.button !== 0 || event.isPrimary === false) return true;
  const originX = event.clientX;
  const id = event.pointerId;
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let moved = false;
  gesture.begin(originX, input.zoomPxPerSec);
  const cancel = () => {
    listeners.abort();
    gesture.cancel();
  };
  window.addEventListener(
    'pointermove',
    (next) => {
      if (next.pointerId !== id) return;
      if (Math.abs(next.clientX - originX) >= 3) moved = true;
      gesture.move(next.clientX, read().zoomPxPerSec);
    },
    options,
  );
  window.addEventListener(
    'pointerup',
    (next) => {
      if (next.pointerId !== id) return;
      listeners.abort();
      if (!moved && onClick) {
        gesture.cancel();
        onClick();
      } else {
        gesture.move(next.clientX, read().zoomPxPerSec);
        gesture.end();
      }
    },
    options,
  );
  window.addEventListener(
    'pointercancel',
    (next) => {
      if (next.pointerId === id) cancel();
    },
    options,
  );
  window.addEventListener('blur', cancel, options);
  window.addEventListener(
    'keydown',
    (key) => {
      if (key.key === 'Escape') cancel();
    },
    options,
  );
  return true;
}

export function createEdgeActions(ctx: {
  live: { current: EdgeControllerInput };
  uiRef: { current: EdgeUi };
  setUi: Dispatch<SetStateAction<EdgeUi>>;
  edited: { current: boolean };
}) {
  const { live, uiRef, setUi, edited } = ctx;
  const call = () => openEdgeCall(live.current.sessionId, live.current.desktopCall);
  const failed = (error?: unknown) =>
    live.current.notify(viewFailure(error, live.current.message('failed', '')));
  /** Waveform and text track share this write. */
  const toggleSkipUnit = (
    unitId: string,
    explicitSkip?: boolean,
    frozenIds?: readonly string[],
  ) => {
    const session = call();
    if (!session) return;
    const targets = featureFlags.desktopTranscriptionBatchEditingEnabled
      ? segmentMenuTargets(unitId, frozenIds ?? live.current.selectedUnitIds, menuIds(unitId))
      : [unitId];
    if (targets.length === 0) return;
    const skip = explicitSkip ?? !targets.every((id) => live.current.skipped(id));
    setUi((current) => ({ ...current, menu: null }));
    void (
      targets.length > 1
        ? session.api.setManyUnitSkipProcessing(session.sessionId, { unitIds: targets, skip })
        : session.api.setUnitSkipProcessing(session.sessionId, { unitId, skip })
    )
      // No success toast: the card shows the state, and a toast would cover cards under it.
      .then(() => live.current.reload())
      .catch((error: unknown) => failed(error));
  };
  const setPreview = (preview: ShownPreview | null) =>
    setUi((current) => ({ ...current, preview }));
  /** The row a unit sits in: neighbors, snapping and shared edges all come from that row. */
  const rowOf = (unitId: string): readonly TimedEdgeUnit[] => {
    const input = live.current;
    if (input.units.some((unit) => unit.id === unitId)) return input.units;
    return (
      input.otherRowUnits?.find((row) => row.some((unit) => unit.id === unitId)) ?? input.units
    );
  };

  const menuIds = (unitId: string) =>
    live.current.createRoute?.layers
      .find((layer) => layer.units.some((unit) => unit.id === unitId))
      ?.units.map((unit) => unit.id) ?? rowOf(unitId).map((unit) => unit.id);

  function reject(error: unknown, timeMs: number) {
    const message = edgeFailureMessage(error, timeMs, live.current.message);
    setUi((current) => ({ ...current, preview: null }));
    live.current.notify(message);
  }

  async function afterWrite(work: () => Promise<void>, timeMs: number) {
    try {
      await work();
      edited.current = false;
      setUi((current) => ({
        ...current,
        preview: null,
        raw: { ...EMPTY_EDGE_UI.raw, unitId: current.raw.unitId },
      }));
      await live.current.reload();
    } catch (error) {
      reject(error, timeMs);
    }
  }

  async function nudge(selected: EdgeSelection, delta: number) {
    const gesture = live.current.sourceGesture;
    if (gesture) {
      gesture.nudge(delta);
      return;
    }
    if (live.current.timeEditsBlockedReason) {
      live.current.notify(live.current.timeEditsBlockedReason);
      return;
    }
    const current = call();
    if (!current) return;
    const result = await applyNudge({
      call: current,
      units: rowOf(selected.unitId),
      selected,
      delta,
    });
    if (result?.failed) reject(result.error, result.time);
    else if (result) await afterWrite(async () => undefined, 0);
  }

  async function runStack(action: 'undo' | 'redo') {
    if (action === 'undo' && live.current.blockHistoryUndo) return;
    const current = call();
    if (!current) return;
    const { sessionId, manuscriptId } = live.current;
    const result = await runEdgeStack(current, manuscriptId, action);
    if (sessionId !== live.current.sessionId || manuscriptId !== live.current.manuscriptId) return;
    if (result === 'done') {
      edited.current = false;
      setUi((state) => ({ ...state, stale: null }));
      await live.current.reload();
      return;
    }
    if (result === 'stale') {
      setUi((state) => ({ ...state, stale: { action, sessionId, manuscriptId } }));
      live.current.notify(live.current.message('stale', ''));
    }
    if (result === 'unknown') live.current.notify(live.current.message('unknown', ''));
    if (result === 'failed') failed();
  }

  async function dropStale() {
    const stale = uiRef.current.stale;
    const current = call();
    if (
      !stale ||
      !current ||
      stale.sessionId !== live.current.sessionId ||
      stale.manuscriptId !== live.current.manuscriptId
    )
      return;
    try {
      await dropEdgeStack(current, stale.manuscriptId, stale.action);
      if (
        stale.sessionId !== live.current.sessionId ||
        stale.manuscriptId !== live.current.manuscriptId
      )
        return;
      setUi((state) => ({ ...state, stale: null }));
      await live.current.reload();
    } catch {
      failed();
    }
  }

  async function askDelete(
    unitId: string,
    explicitTextLayerId?: string | null,
    frozenIds?: readonly string[],
  ) {
    const manuscriptId = live.current.manuscriptId;
    const current = call();
    if (!current) return;
    try {
      const unitIds = segmentMenuTargets(
        unitId,
        frozenIds ?? live.current.selectedUnitIds,
        menuIds(unitId),
      );
      if (unitIds.length === 0) return;
      const active = live.current.createRoute?.layers.find(
        (layer) => layer.id === live.current.layerId,
      );
      const textLayerId =
        explicitTextLayerId === null
          ? undefined
          : (explicitTextLayerId ??
            (active?.tierType === 'symbolic-association' ? active.id : undefined));
      const counts =
        unitIds.length > 1
          ? await current.api.previewUnitsDelete(current.sessionId, unitIds, textLayerId)
          : await current.api.previewUnitDelete(current.sessionId, unitId, textLayerId);
      if (
        live.current.sessionId !== current.sessionId ||
        live.current.manuscriptId !== manuscriptId
      )
        return;
      setUi((state) => ({
        ...state,
        menu: null,
        deletePrompt: {
          unitIds,
          counts,
          sessionId: current.sessionId,
          manuscriptId,
          ...(textLayerId === undefined ? {} : { textLayerId }),
        },
      }));
    } catch {
      failed();
    }
  }

  function closeDelete(unitId: string, deleted: boolean) {
    setUi((current) => ({
      ...current,
      deletePrompt: null,
      edge: deleted ? null : current.edge,
    }));
    if (deleted) live.current.clearSelection();
    if (!deleted) window.setTimeout(() => live.current.focusUnit?.(unitId), 0);
  }

  function refuse(kind: EdgeNoticeKind, timeMs: number) {
    const message = live.current.message(kind, formatPlaybackTime(timeMs / 1000));
    setUi((current) => ({ ...current, preview: null }));
    live.current.notify(message);
  }

  function writeUnit(
    layerId: string,
    startMs: number,
    endMs: number,
    speakerId: string | null,
    parentUnitId: string | null,
  ) {
    const session = call();
    if (!session) return;
    void session.api
      .createUnit(session.sessionId, { layerId, startMs, endMs, text: '', speakerId, parentUnitId })
      .then(() => live.current.reload())
      .catch((error: unknown) => reject(error, endMs));
  }

  /** `speakerId` is the text-track lane under the press; the waveform passes nothing. */
  function create(
    event: ReactPointerEvent<HTMLElement>,
    msAt: (clientX: number) => number,
    target: CreateTarget = {},
  ) {
    const targetLayerId = target.layerId ?? live.current.layerId;
    const speakerId = target.speakerId;
    const source = resolveCreateSourceLayer(
      targetLayerId,
      live.current.createRoute?.layers ?? [],
      live.current.createRoute?.links ?? [],
    );
    const speakerUnits =
      speakerId === undefined
        ? null
        : new Set(
            source?.units.filter((unit) => unit.speakerId === speakerId).map((unit) => unit.id),
          );
    startCreate({
      event,
      msAt,
      zoomPxPerSec: live.current.zoomPxPerSec,
      units: (target.units ?? live.current.units).filter(
        (unit) => speakerUnits === null || speakerUnits.has(unit.id),
      ),
      playheadMs: () => live.current.playheadMs(),
      snapEnabled: () => live.current.snapEnabled !== false,
      snapMessage: (kind, time) => live.current.snapMessage(kind, time),
      setPreview,
      minMs: CREATE_MIN_MS,
      tooShort: (endMs) => refuse('createShort', endMs),
      onEmptyClick: () => live.current.onEmptyClick?.(),
      commit: (startMs, endMs) => {
        const route = routeCreate({
          targetLayerId,
          layers: live.current.createRoute?.layers ?? [],
          links: live.current.createRoute?.links ?? [],
          startMs,
          endMs,
          speakerId,
        });
        if (route.kind === 'select') {
          live.current.selectUnits?.(route.unitIds);
          return;
        }
        if (route.kind === 'reject') {
          refuse(CREATE_REJECT[route.reason], endMs);
          return;
        }
        if (live.current.createDisabledReason) {
          live.current.notify(live.current.createDisabledReason);
          return;
        }
        void writeUnit(route.layerId, startMs, endMs, route.speakerId, route.parentUnitId);
      },
    });
  }

  async function flush(edge: TimeEdge) {
    if (live.current.timeEditsBlockedReason) {
      live.current.notify(live.current.timeEditsBlockedReason);
      return;
    }
    const current = live.current;
    const unit = rowOf(current.selectedUnitId ?? '').find(
      (item) => item.id === current.selectedUnitId,
    );
    const raw = edge === 'start' ? uiRef.current.raw.start : uiRef.current.raw.end;
    const session = call();
    if (!unit || raw === null || !session) return;
    try {
      const result = await flushTypedEdge({
        call: session,
        unit,
        edge,
        raw,
        onDraft: () => {
          setUi((state) => ({ ...state, raw: { ...state.raw, saved: true } }));
          live.current.notify(live.current.draftSavedMessage, 'info');
        },
      });
      if (result === 'commit') await afterWrite(async () => undefined, 0);
    } catch (error) {
      reject(error, edge === 'start' ? unit.startMs : unit.endMs);
    }
  }

  async function rebaseDraft(edge: TimeEdge) {
    const current = live.current;
    const unit = rowOf(current.selectedUnitId ?? '').find(
      (item) => item.id === current.selectedUnitId,
    );
    const conflict = uiRef.current.raw.conflicts[edge];
    const session = call();
    if (!unit || !conflict || !session) return;
    try {
      const result = await rebaseTimeDraft({ call: session, unit, edge, raw: conflict.rawInput });
      if (result.committed) {
        await afterWrite(async () => undefined, 0);
        return;
      }
      setUi((state) => ({
        ...state,
        raw: { ...state.raw, saved: true, conflicts: { ...state.raw.conflicts, [edge]: null } },
      }));
      reject(result.error, result.time);
    } catch {
      failed();
    }
  }

  async function discardDraft(edge: TimeEdge) {
    const unitId = live.current.selectedUnitId;
    const session = call();
    if (unitId === null || !session) return;
    try {
      await session.api.discardTimeDraft(session.sessionId, unitId, edge);
      setUi((state) => ({
        ...state,
        raw: {
          ...state.raw,
          [edge]: null,
          saved: false,
          conflicts: { ...state.raw.conflicts, [edge]: null },
        },
      }));
    } catch {
      failed();
    }
  }

  return {
    nudge,
    runStack,
    dropStale,
    askDelete,
    flush,
    rebaseDraft,
    discardDraft,
    cycle(unitId: string) {
      const next = cycleEdge(rowOf(unitId), unitId, uiRef.current.edge);
      if (next) setUi((current) => ({ ...current, edge: next }));
    },
    beginDrag(unitId: string, edge: TimeEdge, event: ReactPointerEvent<HTMLElement>) {
      if (trackSourceGesture(() => live.current, event)) return;
      startEdgeDrag({
        unitId,
        edge,
        event,
        units: rowOf(unitId),
        readZoom: () => live.current.zoomPxPerSec,
        playheadMs: () => live.current.playheadMs(),
        snapEnabled: () => live.current.snapEnabled !== false,
        snapMessage: (kind, time) => live.current.snapMessage(kind, time),
        setPreview,
        select: (next) => setUi((current) => ({ ...current, menu: null, edge: next })),
        linked:
          uiRef.current.edge?.edge === 'shared' &&
          (uiRef.current.edge.unitId === unitId || uiRef.current.edge.otherId === unitId),
        commit: (shared, time, originMs) => {
          const session = call();
          if (time === originMs || !session) return;
          const work = shared
            ? commitSharedEdge(session, shared.leftId, shared.rightId, time)
            : commitUnitEdge(session, unitId, edge, time);
          void afterWrite(() => work, time);
        },
      });
    },
    /** Waveform segment grip: drag the whole segment (children shift too); a plain press selects. */
    beginMove(unitId: string, event: ReactPointerEvent<HTMLElement>, onClick: () => void) {
      if (trackSourceGesture(() => live.current, event, onClick)) return;
      startMoveDrag({
        unitId,
        event,
        units: rowOf(unitId),
        readZoom: () => live.current.zoomPxPerSec,
        playheadMs: () => live.current.playheadMs(),
        snapEnabled: () => live.current.snapEnabled !== false,
        snapMessage: (kind, time) => live.current.snapMessage(kind, time),
        setPreview,
        commit: (delta) => {
          const session = call();
          if (!session) return;
          const unit = rowOf(unitId).find((item) => item.id === unitId);
          const time = (unit?.startMs ?? 0) + delta;
          void afterWrite(() => commitUnitMove(session, unitId, delta), time);
        },
        onClick,
      });
    },
    /** Lane track: only a press on the empty track itself; `speakerId` is that lane's speaker. */
    beginCreate(event: ReactPointerEvent<HTMLElement>, target?: CreateTarget) {
      if (live.current.timeEditsBlockedReason) {
        live.current.notify(live.current.timeEditsBlockedReason);
        return;
      }
      if (event.target !== event.currentTarget) return;
      const origin = event.currentTarget;
      create(
        event,
        (clientX) =>
          ((clientX - origin.getBoundingClientRect().left) / live.current.zoomPxPerSec) * 1000,
        target,
      );
    },
    /** Waveform: a press inside an existing segment is ignored; a short press stays a click. */
    beginWaveCreate(
      event: ReactPointerEvent<HTMLElement>,
      msAt: (clientX: number) => number,
      layerId?: string | null,
    ) {
      create(event, msAt, layerId == null ? {} : { layerId });
    },
    /** `layerId` is set on a linked row: its menu may clear only that layer's body text. */
    openMenu(
      unitId: string,
      event: MenuEvent,
      layerId?: string,
      layerName?: string,
      sub?: boolean,
      paired = false,
    ) {
      event.preventDefault();
      const formSelection = readCardFormSelection(event.target, event.currentTarget);
      const formMenuAnchor = event.currentTarget;
      const selected = contextTargetIds(unitId, live.current.selectedUnitIds);
      const targets = segmentMenuTargets(unitId, selected, menuIds(unitId));
      if (!live.current.selectedUnitIds.includes(unitId))
        live.current.selectContextUnit?.(unitId, !paired);
      setUi((current) => ({
        ...current,
        menu: {
          unitId,
          x: event.clientX,
          y: event.clientY,
          canLink: !paired && sharedEdge(rowOf(unitId), unitId) !== null,
          paired,
          splitTime: (live.current.playheadMs() ?? 0) / 1000,
          ...(formSelection === undefined ? {} : { formSelection }),
          ...(formMenuAnchor instanceof HTMLElement ? { formMenuAnchor } : {}),
          audio:
            live.current.createRoute?.layers.find((layer) => layer.id === layerId)?.modality ===
            'audio',
          canClearText: targets.some(
            (id) =>
              !!live.current.createRoute?.layers
                .find((layer) => layer.id === layerId)
                ?.units.find((unit) => unit.id === id)?.text,
          ),
          skipped: featureFlags.desktopTranscriptionBatchEditingEnabled
            ? targets.every((id) => live.current.skipped(id))
            : live.current.skipped(unitId),
          targetCount: selected.length,
          unitIds: selected,
          invalidTargets: targets.length === 0,
          selectionKey: JSON.stringify(selected),
          scopeKey: `${live.current.sessionId}/${live.current.manuscriptId}/${live.current.layerId}/${live.current.viewRevision ?? 0}`,
          ...(layerId === undefined ? {} : { layerId, layerName: layerName ?? '' }),
          ...(sub === true ? { sub: true as const } : {}),
        },
      }));
    },
    toggleSkip(skip?: boolean) {
      const menu = uiRef.current.menu;
      if (!menu) return;
      toggleSkipUnit(menu.unitId, skip, menu.unitIds);
    },
    toggleSkipUnit,
    clearLayerText() {
      const menu = uiRef.current.menu;
      if (menu?.layerId) void askDelete(menu.unitId, menu.layerId, menu.unitIds);
    },
    closeMenu() {
      setUi((current) => ({ ...current, menu: null }));
    },
    linkShared() {
      const menu = uiRef.current.menu;
      if (!menu) return;
      const next = sharedEdge(rowOf(menu.unitId), menu.unitId);
      if (!next) {
        const message = live.current.message('apart', '');
        setUi((current) => ({ ...current, menu: null }));
        live.current.notify(message);
        return;
      }
      setUi((current) => ({ ...current, menu: null, edge: next }));
    },
    cancelDelete() {
      const prompt = uiRef.current.deletePrompt;
      if (prompt?.unitIds[0]) closeDelete(prompt.unitIds[0], false);
    },
    confirmDelete() {
      const prompt = uiRef.current.deletePrompt;
      const session = call();
      const firstId = prompt?.unitIds[0];
      if (
        !prompt ||
        !session ||
        firstId === undefined ||
        (prompt.sessionId !== undefined && prompt.sessionId !== session.sessionId) ||
        (prompt.manuscriptId !== undefined && prompt.manuscriptId !== live.current.manuscriptId)
      )
        return;
      const clear =
        prompt.textLayerId === undefined
          ? undefined
          : {
              textLayerId: prompt.textLayerId,
              fingerprint: prompt.counts.fingerprint ?? '',
            };
      const deleting =
        prompt.unitIds.length > 1
          ? session.api.deleteUnits(session.sessionId, prompt.unitIds, clear)
          : session.api.deleteUnit(session.sessionId, firstId, clear);
      void deleting
        .then(() => {
          closeDelete(firstId, true);
          return Promise.resolve(live.current.reload()).catch(() => {
            live.current.notify(live.current.message('deleteRefreshFailed', ''));
          });
        })
        .catch((error: unknown) => {
          const text = error instanceof Error ? error.message : '';
          const kind = edgeRejectKind(text);
          live.current.notify(
            viewFailure(error, live.current.message(kind === 'failed' ? 'deleteFailed' : kind, '')),
          );
        });
    },
  };
}

export type EdgeActions = ReturnType<typeof createEdgeActions>;
