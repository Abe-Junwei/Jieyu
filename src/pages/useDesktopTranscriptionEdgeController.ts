import { useEffect, useRef, useState } from 'react';
import { useEdgeSaveTimer } from './useEdgeSaveTimer';
import type { TimeEdge } from './desktopTranscriptionEdge';
import { watchTimeDraft } from './desktopTranscriptionEdgeSession';
import { bindEdgeKeys, type ShownPreview } from './desktopTranscriptionEdgePointer';
import {
  createEdgeActions,
  EMPTY_EDGE_UI,
  type EdgeControllerInput,
  type EdgeUi,
} from './desktopTranscriptionEdgeActions';

export type { ShownPreview };

const runImmediately = (go: () => void) => go();

export function useDesktopTranscriptionEdgeController(input: EdgeControllerInput) {
  const live = useRef(input);
  live.current = input;
  const [ui, setUi] = useState<EdgeUi>(EMPTY_EDGE_UI);
  const uiRef = useRef(ui);
  uiRef.current = ui;
  const edited = useRef(false);
  const watchedUnit = useRef<string | null>(null);
  const [actions] = useState(() => createEdgeActions({ live, uiRef, setUi, edited }));
  const timer = useEdgeSaveTimer();
  const pendingTime = useRef<{ edge: TimeEdge; save?: Promise<boolean> } | null>(null);
  const selectionKey = JSON.stringify(input.selectedUnitIds);
  const scopeKey = `${input.sessionId}/${input.manuscriptId}/${input.layerId}/${input.viewRevision ?? 0}`;
  useEffect(() => {
    setUi((current) => {
      const staleMenu =
        current.menu &&
        ((current.menu.scopeKey !== undefined && current.menu.scopeKey !== scopeKey) ||
          (current.menu.selectionKey !== undefined && current.menu.selectionKey !== selectionKey));
      const prompt = current.deletePrompt;
      const stalePrompt =
        prompt &&
        ((prompt.sessionId !== undefined && prompt.sessionId !== live.current.sessionId) ||
          (prompt.manuscriptId !== undefined && prompt.manuscriptId !== live.current.manuscriptId));
      return staleMenu || stalePrompt
        ? {
            ...current,
            menu: staleMenu ? null : current.menu,
            deletePrompt: stalePrompt ? null : prompt,
          }
        : current;
    });
  }, [scopeKey, selectionKey]);

  useEffect(
    () =>
      bindEdgeKeys({
        selectedUnitId: () => live.current.selectedUnitId,
        edge: () => (live.current.boundaryKeys === false ? null : uiRef.current.edge),
        canCycle: () => live.current.boundaryKeys !== false,
        undo: () => {
          if (live.current.blockHistoryUndo) return;
          (live.current.beforeStack ?? runImmediately)(() => void actions.runStack('undo'));
        },
        redo: () =>
          (live.current.beforeStack ?? runImmediately)(() => void actions.runStack('redo')),
        remove: (id) => void actions.askDelete(id),
        cycle: (id) => actions.cycle(id),
        nudge: (selected, delta) => void actions.nudge(selected, delta),
        manuscriptNudge: (delta, target) => {
          if (!live.current.sourceGesture && !live.current.timeEditsBlockedReason) return false;
          // Arrow keys belong to other focused controls; only the page body or the alignment scope moves the manuscript.
          const element = target instanceof Element ? target : null;
          if (
            element &&
            element !== document.body &&
            !element.closest('[data-source-alignment-scope]')
          )
            return false;
          if (live.current.sourceGesture) live.current.sourceGesture.nudge(delta);
          else if (live.current.timeEditsBlockedReason)
            live.current.notify(live.current.timeEditsBlockedReason);
          return true;
        },
      }),
    [actions],
  );

  const selectedUnit = input.units.find((unit) => unit.id === input.selectedUnitId);
  const selectedStart = selectedUnit?.startMs ?? null;
  const selectedEnd = selectedUnit?.endMs ?? null;
  // Re-read the stored drafts when the selected unit's formal edges move (undo, redo, a
  // neighbor's shared move), so a draft typed against the old value shows as a conflict.
  useEffect(() => {
    const unitId = input.selectedUnitId;
    if (watchedUnit.current !== unitId) {
      pendingTime.current = null;
      watchedUnit.current = unitId;
      edited.current = false;
      setUi((current) => ({
        ...current,
        edge:
          current.edge && (current.edge.unitId === unitId || current.edge.otherId === unitId)
            ? current.edge
            : null,
        raw: { ...EMPTY_EDGE_UI.raw, unitId: unitId ?? '' },
      }));
    }
    return watchTimeDraft({
      sessionId: input.sessionId,
      desktopCall: input.desktopCall,
      unitId,
      stale: () => edited.current,
      apply: (raw) => setUi((current) => ({ ...current, raw: { unitId: unitId ?? '', ...raw } })),
    });
  }, [input.desktopCall, input.selectedUnitId, input.sessionId, selectedStart, selectedEnd]);

  function schedule(edge: TimeEdge) {
    pendingTime.current = { edge };
    timer.schedule(() => void saveTime(edge));
  }

  function saveTime(edge: TimeEdge) {
    const pending = pendingTime.current;
    if (!pending || pending.edge !== edge) return actions.flush(edge);
    pending.save ??= actions.flush(edge).then((ok) => {
      if (ok && pendingTime.current === pending) pendingTime.current = null;
      if (!ok) delete pending.save;
      return ok;
    });
    return pending.save;
  }

  return {
    ...actions,
    clearEdge: () => setUi((current) => (current.edge ? { ...current, edge: null } : current)),
    ui,
    hasMedia: input.hasMedia,
    async prepareHistory() {
      timer.cancel();
      const pending = pendingTime.current;
      if (!pending) return true;
      return (await saveTime(pending.edge)) && pendingTime.current === null;
    },
    editTime(edge: TimeEdge, value: string) {
      edited.current = true;
      setUi((current) => ({
        ...current,
        raw: {
          ...current.raw,
          unitId: live.current.selectedUnitId ?? '',
          [edge]: value,
          saved: false,
          conflicts: { ...current.raw.conflicts, [edge]: null },
        },
      }));
      schedule(edge);
    },
    flushTime(edge: TimeEdge) {
      timer.cancelIdle();
      void saveTime(edge);
    },
  };
}
