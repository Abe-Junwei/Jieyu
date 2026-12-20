import { seekMenuPoint } from './desktopTranscriptionPointOps';
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useToast } from '../contexts/ToastContext';
import { bindPointDrag } from './desktopTranscriptionPointDrag';
import { onPointKeyDown } from './desktopTranscriptionPointKeys';
import {
  createPointAt,
  pointFailureText,
  removePoint,
  savePointLabel,
  savePointMove,
  sortedLayerPoints,
  type PointDragPreview,
  type PointControllerInput,
  type PointMenuState,
  type PointRef,
  type PointView,
} from './desktopTranscriptionPointOps';

/** Point selection/create/label/move/delete; kept apart from unit selection. */
export function useDesktopTranscriptionPointController(input: PointControllerInput) {
  const toast = useToast();
  const scopeKey = `${input.sessionId ?? ''}\0${input.manuscriptId ?? ''}\0${input.suspended === true}`;
  const live = useRef({ ...input, scopeKey });
  live.current = { ...input, scopeKey };
  const [selected, setSelected] = useState<PointRef | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [drag, setDrag] = useState<PointDragPreview | null>(null);
  const [menu, setMenu] = useState<PointMenuState | null>(null);
  const dragOrigin = useRef<{ pointId: string; layerId: string; timeMs: number } | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  const keyboardPoint = useRef<PointRef | null>(null);
  const editVersion = useRef(0);

  useEffect(() => {
    setSelected(null);
    setEditingId(null);
    setMenu(null);
    return () => {
      stopDrag.current?.();
    };
  }, [scopeKey]);

  useEffect(() => {
    setSelected((current) => {
      if (current === null) return current;
      const still = sortedLayerPoints(live.current.layers ?? [], current.layerId).some(
        (point) => point.id === current.pointId,
      );
      if (still) return current;
      setEditingId(null);
      setMenu(null);
      return null;
    });
  }, [input.layers]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (live.current.suspended) return;
      onPointKeyDown(event, {
        fromNavigation: selected !== null && keyboardPoint.current === selected,
        layers: live.current.layers,
        selected,
        editingId,
        menuOpen: menu !== null,
        dragging: dragOrigin.current !== null || drag !== null,
        clearDrag: () => {
          stopDrag.current?.();
        },
        cancelEdit,
        clearMenu: () => setMenu(null),
        clearSelection: () => setSelected(null),
        pick,
        beginEdit,
        createAtPlayhead: (layerId) =>
          void createAt(layerId, Math.round(live.current.playheadSec() * 1000), true),
        erase: (pointId) => void erase(pointId),
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function pick(ref: PointRef, timeMs?: number) {
    live.current.clearUnitSelection();
    keyboardPoint.current = timeMs === undefined ? ref : null;
    setSelected(ref);
    setMenu(null);
    if (timeMs !== undefined) live.current.seekTo(timeMs / 1000);
  }

  function cancelEdit() {
    editVersion.current += 1;
    setEditingId(null);
    setDraft('');
  }

  function beginEdit(pointId: string, label: string) {
    editVersion.current += 1;
    setEditingId(pointId);
    setDraft(label);
    setMenu(null);
  }

  function fail(caught: unknown) {
    toast.showToast(pointFailureText(live.current.locale, caught), 'error');
  }

  async function createAt(layerId: string, timeMs: number, edit: boolean) {
    if (live.current.suspended) return;
    const current = live.current;
    if (current.sessionId === null || current.desktopCall === undefined) return;
    try {
      const point = await createPointAt({
        sessionId: current.sessionId,
        desktopCall: current.desktopCall,
        layerId,
        timeMs,
        durationSec: current.durationSec,
      });
      if (current.scopeKey !== live.current.scopeKey) return;
      await current.reload();
      if (current.scopeKey !== live.current.scopeKey) return;
      pick({ layerId, pointId: point.id }, point.timeMs);
      if (edit) beginEdit(point.id, '');
    } catch (caught) {
      if (current.scopeKey === live.current.scopeKey) fail(caught);
    }
  }

  async function commitLabel() {
    const current = live.current;
    const pointId = editingId;
    if (current.sessionId === null || current.desktopCall === undefined || pointId === null) return;
    const label = draft;
    const version = editVersion.current;
    try {
      await savePointLabel({
        sessionId: current.sessionId,
        desktopCall: current.desktopCall,
        pointId,
        label,
      });
      if (current.scopeKey !== live.current.scopeKey) return;
      await current.reload();
      if (current.scopeKey === live.current.scopeKey && version === editVersion.current)
        setEditingId(null);
      return current.scopeKey === live.current.scopeKey && version === editVersion.current;
    } catch (caught) {
      if (current.scopeKey === live.current.scopeKey && version === editVersion.current)
        fail(caught);
      return false;
    }
  }

  async function commitMove(pointId: string, timeMs: number) {
    const current = live.current;
    if (current.suspended || current.sessionId === null || current.desktopCall === undefined)
      return;
    try {
      await savePointMove({
        sessionId: current.sessionId,
        desktopCall: current.desktopCall,
        pointId,
        timeMs,
        durationSec: current.durationSec,
      });
      if (current.scopeKey !== live.current.scopeKey) return;
      await current.reload();
    } catch (caught) {
      if (current.scopeKey === live.current.scopeKey) fail(caught);
    }
  }

  async function erase(pointId: string) {
    const current = live.current;
    if (current.suspended || current.sessionId === null || current.desktopCall === undefined)
      return;
    setMenu(null);
    setEditingId(null);
    try {
      await removePoint({
        sessionId: current.sessionId,
        desktopCall: current.desktopCall,
        pointId,
      });
      if (current.scopeKey !== live.current.scopeKey) return;
      setSelected((shown) => (shown?.pointId === pointId ? null : shown));
      await current.reload();
    } catch (caught) {
      if (current.scopeKey === live.current.scopeKey) fail(caught);
    }
  }

  return {
    selected,
    navigatePoint: (ref: PointRef) => {
      if (!live.current.suspended) pick(ref);
    },
    editingId,
    draft,
    drag,
    menu,
    setDraft: (value: string) => {
      editVersion.current += 1;
      setDraft(value);
    },
    clearSelection: () => {
      editVersion.current += 1;
      stopDrag.current?.();
      setSelected(null);
      setEditingId(null);
      setMenu(null);
    },
    onTrackPointerDown(
      event: ReactPointerEvent<HTMLElement>,
      layerId: string,
      msAt: (clientX: number) => number,
    ) {
      if (live.current.suspended) return;
      if (event.button !== 0 || (event.target as Element).closest('[data-point-id]')) return;
      event.preventDefault();
      void createAt(layerId, msAt(event.clientX), true);
    },
    onPointPointerDown(
      event: ReactPointerEvent<HTMLElement>,
      layerId: string,
      point: PointView,
      msAt: (clientX: number) => number,
    ) {
      if (event.button !== 0) return;
      const target = event.target;
      if (target instanceof Element && target.closest('.desktop-tx-pin__label')) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.querySelector<HTMLButtonElement>('button')?.focus();
      pick({ layerId, pointId: point.id }, point.timeMs);
      if (live.current.suspended) return;
      stopDrag.current?.();
      stopDrag.current = bindPointDrag({
        event,
        point,
        layerId,
        msAt,
        durationSec: () => live.current.durationSec,
        dragOrigin,
        setDrag,
        commitMove: (pointId, timeMs) => void commitMove(pointId, timeMs),
      });
    },
    /** A1 edit gate: first click selects; re-click label enters edit. */
    onLabelPointerDown(event: ReactPointerEvent<HTMLElement>, layerId: string, point: PointView) {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget
        .closest('[data-point-id]')
        ?.querySelector<HTMLButtonElement>('button')
        ?.focus();
      if (selected?.layerId === layerId && selected.pointId === point.id && editingId === null) {
        beginEdit(point.id, point.label);
        return;
      }
      pick({ layerId, pointId: point.id }, point.timeMs);
    },
    onPointContextMenu(event: ReactMouseEvent<HTMLElement>, layerId: string, point: PointView) {
      event.preventDefault();
      event.stopPropagation();
      pick({ layerId, pointId: point.id }, point.timeMs);
      setMenu({ layerId, pointId: point.id, x: event.clientX, y: event.clientY });
    },
    closeMenu: () => setMenu(null),
    editPoint: (pointId: string, label: string) => beginEdit(pointId, label),
    movePoint: commitMove,
    deletePoint: erase,
    seekSelected() {
      seekMenuPoint(menu, live.current.layers ?? [], live.current.seekTo);
      setMenu(null);
    },
    deleteSelected: () => {
      if (menu !== null) void erase(menu.pointId);
    },
    commitLabel: () => commitLabel(),
    cancelEdit,
    shownTimeMs: (point: PointView, layerId: string) =>
      drag?.pointId === point.id && drag.layerId === layerId ? drag.timeMs : point.timeMs,
  };
}

export type DesktopPointTrackApi = ReturnType<typeof useDesktopTranscriptionPointController>;
