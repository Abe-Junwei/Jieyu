import type { EdgeControllerInput } from './desktopTranscriptionEdgeActions';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { edgeKeyAction } from '../desktop/edgeKeys';
import { formatPlaybackTime } from './useDesktopTranscriptionMediaController';
import {
  neighborTargets,
  previewDrag,
  previewMove,
  snapEdgeMs,
  touchingPair,
  type EdgeSelection,
  type TimeEdge,
  type TimedEdgeUnit,
} from './desktopTranscriptionEdge';
export interface ShownPreview {
  unitId: string | null;
  startMs: number;
  endMs: number;
  otherId: string | null;
  otherStartMs: number | null;
  otherEndMs: number | null;
  tip: string | null;
  /** A whole-segment move: the children shift too, so no "children follow" tip. */
  moving?: true;
  x: number;
  y: number;
}

export function bindEdgeKeys(read: {
  selectedUnitId: () => string | null;
  edge: () => EdgeSelection | null;
  undo: () => void;
  redo: () => void;
  remove: (unitId: string) => void;
  cycle: (unitId: string) => void;
  canCycle?: () => boolean;
  nudge: (edge: EdgeSelection, delta: number) => void;
  /** When this returns true, the key moves the whole manuscript instead of one edge. */
  manuscriptNudge?: (delta: number, target: EventTarget | null) => boolean;
}): () => void {
  const onKey = (event: KeyboardEvent) => {
    const action = edgeKeyAction(event);
    if (action === null) return;
    if (action === 'undo' || action === 'redo') {
      event.preventDefault();
      if (event.repeat) return;
      if (action === 'undo') read.undo();
      else read.redo();
      return;
    }
    if (
      action !== 'deleteSegment' &&
      action !== 'cycleEdge' &&
      read.manuscriptNudge?.(
        (action.includes('Back') ? -1 : 1) * (action.endsWith('Coarse') ? 100 : 10),
        event.target,
      )
    ) {
      event.preventDefault();
      return;
    }
    if (action === 'deleteSegment' || action === 'cycleEdge') {
      const id = read.selectedUnitId();
      if (id === null || (action === 'cycleEdge' && read.canCycle?.() === false)) return;
      event.preventDefault();
      if (action === 'cycleEdge') read.cycle(id);
      else read.remove(id);
      return;
    }
    const selected = read.edge();
    if (selected === null) return;
    event.preventDefault();
    const step = action.endsWith('Coarse') ? 100 : 10;
    read.nudge(selected, (action.includes('Back') ? -1 : 1) * step);
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}

function listen(
  pointerId: number,
  cancel: () => void,
  onMove: (event: PointerEvent) => void,
  onUp: () => void,
) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const stop = () => {
    controller.abort();
    cancel();
  };
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerId === pointerId) onMove(e);
    },
    options,
  );
  window.addEventListener(
    'pointerup',
    (e) => {
      if (e.pointerId !== pointerId) return;
      controller.abort();
      onUp();
    },
    options,
  );
  window.addEventListener(
    'pointercancel',
    (e) => {
      if (e.pointerId === pointerId) stop();
    },
    options,
  );
  window.addEventListener('blur', stop, options);
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') stop();
    },
    options,
  );
}

export function startEdgeDrag(input: {
  unitId: string;
  edge: TimeEdge;
  event: ReactPointerEvent<HTMLElement>;
  units: readonly TimedEdgeUnit[];
  readZoom: () => number;
  playheadMs: () => number | null;
  snapEnabled?: () => boolean;
  snapMessage: (kind: 'neighbor' | 'playhead', time: string) => string;
  setPreview: (preview: ShownPreview | null) => void;
  select: (edge: EdgeSelection) => void;
  linked: boolean;
  commit: (
    shared: { leftId: string; rightId: string } | null,
    time: number,
    originMs: number,
  ) => void;
}) {
  const event = input.event;
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  const unit = input.units.find((item) => item.id === input.unitId);
  if (!unit) return;
  const shared =
    event.shiftKey || input.linked ? touchingPair(input.units, input.unitId, input.edge) : null;
  const originMs = shared ? shared.timeMs : input.edge === 'start' ? unit.startMs : unit.endMs;
  const originX = event.clientX;
  const dragZoom = input.readZoom();
  input.select({
    unitId: input.unitId,
    edge: shared ? 'shared' : input.edge,
    otherId: shared ? (input.edge === 'end' ? shared.rightId : shared.leftId) : null,
  });
  let time = originMs;
  listen(
    event.pointerId,
    () => input.setPreview(null),
    (pointer) => {
      const next = previewDrag({
        unit,
        edge: input.edge,
        shared,
        deltaPx: pointer.clientX - originX,
        zoomPxPerSec: dragZoom,
        units: input.units,
        playheadMs: input.playheadMs(),
        alt: pointer.altKey || input.snapEnabled?.() === false,
      });
      time = next.timeMs;
      const tip =
        next.kind === null
          ? null
          : input.snapMessage(next.kind, formatPlaybackTime(next.timeMs / 1000));
      input.setPreview({ ...next, tip, x: pointer.clientX, y: pointer.clientY });
    },
    () => {
      input.setPreview(null);
      input.commit(shared, time, originMs);
    },
  );
}

/** Drag a whole segment along the time axis; a press that never travels is a click. */
export function startMoveDrag(input: {
  unitId: string;
  event: ReactPointerEvent<HTMLElement>;
  units: readonly TimedEdgeUnit[];
  readZoom: () => number;
  playheadMs: () => number | null;
  snapEnabled?: () => boolean;
  snapMessage: (kind: 'neighbor' | 'playhead', time: string) => string;
  setPreview: (preview: ShownPreview | null) => void;
  commit: (deltaMs: number) => void;
  onClick: () => void;
}) {
  const event = input.event;
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  const unit = input.units.find((item) => item.id === input.unitId);
  if (!unit) return;
  const originX = event.clientX;
  const dragZoom = input.readZoom();
  let delta = 0;
  let moved = false;
  listen(
    event.pointerId,
    () => input.setPreview(null),
    (pointer) => {
      if (!moved && Math.abs(pointer.clientX - originX) <= CREATE_DRAG_PX) return;
      moved = true;
      const next = previewMove({
        unit,
        deltaPx: pointer.clientX - originX,
        zoomPxPerSec: dragZoom,
        units: input.units,
        playheadMs: input.playheadMs(),
        alt: pointer.altKey || input.snapEnabled?.() === false,
      });
      delta = next.startMs - unit.startMs;
      const tip =
        next.kind === null
          ? null
          : input.snapMessage(next.kind, formatPlaybackTime(next.timeMs / 1000));
      input.setPreview({ ...next, tip, moving: true, x: pointer.clientX, y: pointer.clientY });
    },
    () => {
      input.setPreview(null);
      if (!moved) input.onClick();
      else {
        swallowNextClick();
        if (delta !== 0) input.commit(delta);
      }
    },
  );
}

/** Under this horizontal travel a press stays a click (seek / select). */
export const CREATE_DRAG_PX = 4;

/** Eats the click the browser sends after a create drag, so the drag does not also seek. */
function swallowNextClick() {
  const swallow = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
}

/**
 * Press on empty time and drag to create a unit. Shared by the lane track and the waveform.
 * Snaps both ends like an edge drag (8px to neighbor edges and the playhead; Alt turns it off).
 */
export function startCreate(input: {
  event: ReactPointerEvent<HTMLElement>;
  msAt: (clientX: number) => number;
  zoomPxPerSec: number;
  units: readonly TimedEdgeUnit[];
  playheadMs: () => number | null;
  snapEnabled?: () => boolean;
  snapMessage: (kind: 'neighbor' | 'playhead', time: string) => string;
  setPreview: (preview: ShownPreview | null) => void;
  commit: (startMs: number, endMs: number) => void;
  tooShort: (endMs: number) => void;
  minMs: number;
  /** A press that never becomes a drag. The press is already known to miss every unit. */
  onEmptyClick?: () => void;
}) {
  const event = input.event;
  if (event.button !== 0 || !(input.zoomPxPerSec > 0)) return;
  const pressMs = Math.round(input.msAt(event.clientX));
  if (input.units.some((unit) => pressMs >= unit.startMs && pressMs < unit.endMs)) return;
  const zoom = input.zoomPxPerSec;
  const snap = (timeMs: number, alt: boolean) =>
    snapEdgeMs({
      timeMs,
      zoomPxPerSec: zoom,
      neighborMs: neighborTargets(input.units, []),
      playheadMs: input.playheadMs(),
      alt: alt || input.snapEnabled?.() === false,
    });
  const originX = event.clientX;
  let range: { startMs: number; endMs: number } | null = null;
  listen(
    event.pointerId,
    () => input.setPreview(null),
    (pointer) => {
      if (range === null && Math.abs(pointer.clientX - originX) <= CREATE_DRAG_PX) return;
      const start = snap(pressMs, pointer.altKey).timeMs;
      const end = snap(Math.round(input.msAt(pointer.clientX)), pointer.altKey);
      range = { startMs: Math.min(start, end.timeMs), endMs: Math.max(start, end.timeMs) };
      input.setPreview({
        unitId: null,
        ...range,
        otherId: null,
        otherStartMs: null,
        otherEndMs: null,
        tip:
          end.kind === null
            ? null
            : input.snapMessage(end.kind, formatPlaybackTime(end.timeMs / 1000)),
        x: pointer.clientX,
        y: pointer.clientY,
      });
    },
    () => {
      const done = range;
      if (done === null) {
        input.onEmptyClick?.();
        return;
      }
      input.setPreview(null);
      swallowNextClick();
      if (done.endMs - done.startMs < input.minMs) input.tooShort(done.endMs);
      else input.commit(done.startMs, done.endMs);
    },
  );
}

export function trackSourceGesture(
  read: () => Pick<
    EdgeControllerInput,
    'sourceGesture' | 'timeEditsBlockedReason' | 'notify' | 'zoomPxPerSec'
  >,
  event: ReactPointerEvent<HTMLElement>,
  onClick?: () => void,
  onDrag?: () => void,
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
      if (!moved && Math.abs(next.clientX - originX) >= 3) {
        moved = true;
        onDrag?.();
      }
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
