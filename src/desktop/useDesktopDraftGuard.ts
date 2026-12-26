import { DesktopDraftRecovery } from './desktopDraftRecovery';
import { useDesktopDraftChannel, useDraftCommands } from './useDesktopDraftChannel';
import { nativeTextReplacement, type NativeTextEdit } from './nativeTextEdit';
import { writeDesktopTextDraft } from './desktopTextDraftWriter';
import { useDesktopDraftConflict } from './useDesktopDraftConflict';
import { useRef, type RefObject } from 'react';
import {
  useDesktopDraftLeaveGuard,
  type NavigationLeaveGate,
} from '../hooks/desktop/useDesktopDraftLeaveGuard';
import {
  persistStructuralDraft,
  textDraftRow,
  storedTextBasis,
  coalesceInFlightTextSave,
  isSameTextDraft,
  type DesktopTextDraft,
  type DraftStore,
  type StoredTextDraft,
  type TextSaveResult,
} from './desktopTextDraft';
import { useDesktopDraftTimers } from './useDesktopDraftTimers';

/** One unsaved text draft. Leave saves first when submittable; failed save / IME blocks leave. */
export function useDesktopDraftGuard(
  save: (draft: DesktopTextDraft, operationId: string) => Promise<boolean | TextSaveResult>,
  store?: DraftStore,
  navigationGate?: RefObject<NavigationLeaveGate>,
  manualRetry = false,
  local = false,
) {
  const conflict = useDesktopDraftConflict();
  const { draftRef, show, notifySaving, source } = useDesktopDraftChannel(local);
  const composing = useRef(false);
  const baseText = useRef('');
  const operationId = useRef<string | null>(null);
  const sent = useRef<{ id: string; text: string; unitId: string } | null>(null);
  const unresolved = useRef<{ draft: DesktopTextDraft; id: string } | null>(null);
  const used = useRef<{ id: string; text: string } | null>(null);
  const heldDraft = useRef<DesktopTextDraft | null>(null);
  const flying = useRef(false);
  const flight = useRef<Promise<boolean> | null>(null);
  const timers = useDesktopDraftTimers(() => flushRef.current());
  const saveRef = useRef(save);
  const storeRef = useRef(store);
  saveRef.current = save;
  storeRef.current = store;

  const markHeld = (next: DesktopTextDraft | null) => {
    heldDraft.current = next;
  };
  const held = (current: DesktopTextDraft | null) => isSameTextDraft(heldDraft.current, current);

  const recovery = useRef(new DesktopDraftRecovery()).current;
  const reset = (unitId: string | null) => {
    recovery.reverting = null;
    composing.current = false;
    operationId.current = null;
    sent.current = null;
    used.current = null;
    if (unitId === null || heldDraft.current?.unitId === unitId) markHeld(null);
    timers.clear();
    timers.queue.clear();
    conflict.clear();
    show(null);
  };

  const submittable = (_current: DesktopTextDraft) =>
    !composing.current && conflict.current.current === null;
  const staged = useRef<Promise<unknown> | null>(null);
  const persist = async (current: DesktopTextDraft) => {
    try {
      // Preserve the exact successor promised by a queued save until it is
      // dispatched. Later edits need not await its reply or query refresh.
      if (sent.current?.unitId === current.unitId) await staged.current?.catch(() => undefined);
      if (draftRef.current !== current || held(current)) return;
      await recovery.persist(storeRef.current, textDraftRow(current, baseText.current));
    } catch {
      if (draftRef.current === current && unresolved.current === null) leaving.fail();
    }
  };

  const trySave = (current: DesktopTextDraft): Promise<boolean> => {
    if (recovery.reverting === current)
      return recovery.revert(storeRef.current, current, (ok) => {
        if (draftRef.current !== current) return;
        if (ok) reset(current.unitId);
        else leaving.fail();
      });
    return coalesceInFlightTextSave(flight, held(current), () =>
      attempt(timers.queue.first(current)!),
    );
  };

  const attempt = (current: DesktopTextDraft): Promise<boolean> =>
    writeDesktopTextDraft(
      { draft: draftRef, operationId, sent, used, flight, unresolved, heldDraft },
      {
        queue: timers.queue,
        manualRetry,
        save: (draft, id) => recovery.afterWrites(() => saveRef.current(draft, id)),
        forSave: (draft) => storeRef.current?.forSave?.(draft) ?? draft,
        committedBasis: (unitId) => storeRef.current?.committedBasis?.(unitId),
        stage: (row) => (staged.current = recovery.persist(storeRef.current, row)),
        inspect: (draft, id) =>
          storeRef.current?.inspect?.(draft, id) ?? Promise.resolve('conflict'),
        submittable,
        held,
        markHeld,
        show,
        clearTimers: timers.clear,
        next: trySave,
        busy: (value) => {
          if (!value) staged.current = null;
          flying.current = value;
          notifySaving(value);
        },
      },
      current,
    );

  const flush = () => {
    const current = draftRef.current;
    if (current === null || flying.current || held(current)) return;
    if (recovery.reverting !== current) void persist(current);
    if (!submittable(current)) return;
    void trySave(current);
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const arm = () => {
    const current = draftRef.current;
    timers.arm(current === null || held(current));
  };

  const leaving = useDesktopDraftLeaveGuard(
    draftRef,
    held,
    (current) => unresolved.current !== null || submittable(current),
    trySave,
    navigationGate,
  );

  const actions = {
    conflict: conflict.value,
    textBasis: (unitId: string) =>
      draftRef.current?.unitId === unitId && draftRef.current.draftBasis
        ? draftRef.current.draftBasis
        : storeRef.current?.committedBasis?.(unitId),
    resolveConflict: async () => {
      const current = draftRef.current;
      if (current && storeRef.current?.prepare) {
        const basis = await storeRef.current.prepare(current.unitId);
        show({ ...current, draftBasis: basis });
      }
      return conflict.resolve(draftRef, show, trySave);
    },
    persistForStructure: () => {
      timers.clear();
      const current = draftRef.current;
      if (current && recovery.reverting === current)
        return trySave(current).then((ok) => ok && draftRef.current === null);
      return persistStructuralDraft(
        draftRef.current,
        flying.current || unresolved.current !== null,
        baseText.current,
        { persist: (row) => recovery.persist(storeRef.current, row) },
      );
    },
    structureCommitted: () => reset(null),
    prompt: leaving.prompt,
    unknown: unresolved.current !== null,
    edit: (unitId: string, text: string, savedText: string, native?: NativeTextEdit) => {
      const original =
        draftRef.current?.unitId === unitId ? draftRef.current.draftBasis : undefined;
      const replacement =
        !composing.current && draftRef.current === null
          ? nativeTextReplacement(savedText, text, native)
          : undefined;
      const next = {
        unitId,
        text,
        ...timers.group(unitId),
        ...(replacement ? { replacement } : {}),
        ...(original ? { draftBasis: original } : {}),
      };
      if (!recovery.reverting && timers.queue.boundary(draftRef.current, next, savedText))
        void trySave(draftRef.current!);
      const committed = heldDraft.current?.unitId === unitId ? heldDraft.current.text : null;
      const queryStale = committed !== null && committed !== savedText;
      baseText.current =
        conflict.current.current?.unitId === unitId
          ? conflict.current.current.baseBody
          : queryStale && committed !== null
            ? committed
            : savedText;
      const inflight = sent.current;
      const unitChanged = draftRef.current !== null && draftRef.current.unitId !== unitId;
      const awaitingDifferent =
        inflight !== null && (inflight.unitId !== unitId || inflight.text !== text);
      if (
        text === savedText &&
        conflict.current.current === null &&
        !queryStale &&
        !awaitingDifferent &&
        unresolved.current === null &&
        !timers.queue.hasPending
      ) {
        if (!storeRef.current) return reset(unitId);
        timers.clear();
        markHeld(null);
        recovery.reverting = next;
        show(next);
        void trySave(next);
        return;
      }
      recovery.reverting = null;
      const heldMoved = heldDraft.current?.unitId === unitId && heldDraft.current.text !== text;
      if (
        operationId.current === null ||
        awaitingDifferent ||
        unitChanged ||
        (used.current !== null && used.current.text !== text) ||
        heldMoved
      ) {
        operationId.current = crypto.randomUUID();
        if (used.current !== null && (used.current.text !== text || unitChanged)) {
          used.current = null;
        }
        if (heldMoved) markHeld(null);
      }
      if (conflict.current.current?.unitId === unitId)
        conflict.show({ ...conflict.current.current, rawInput: text });
      show(next, !heldMoved && conflict.current.current === null && unresolved.current === null);
      void persist(next);
      arm();
    },
    restore: (row: StoredTextDraft, savedText: string) => {
      if (draftRef.current !== null) return;
      conflict.restore(row, savedText);
      baseText.current = row.baseBody;
      operationId.current = crypto.randomUUID();
      if (
        heldDraft.current?.unitId === row.unitId &&
        (heldDraft.current.text !== row.rawInput ||
          row.matchesCurrent === false ||
          row.basisNeedsReview === true)
      ) {
        markHeld(null);
      }
      const basis = storedTextBasis(row);
      show({ unitId: row.unitId, text: row.rawInput, ...(basis ? { draftBasis: basis } : {}) });
      arm();
    },
    syncSaved: (unitId: string, savedText: string) => {
      const current = draftRef.current;
      if (
        conflict.current.current !== null ||
        timers.queue.hasPending ||
        unresolved.current !== null ||
        current === null ||
        recovery.reverting === current ||
        current.unitId !== unitId ||
        current.text !== savedText
      )
        return;
      reset(unitId);
    },
    setComposing: (value: boolean) => {
      composing.current = value;
      if (!value) flushRef.current();
    },
    flushForClose: async (): Promise<'saved' | 'failed' | 'blocked' | 'unknown'> => {
      const current = draftRef.current;
      if (current === null || held(current)) return 'saved';
      if (unresolved.current === null && !submittable(current)) return 'blocked';
      const ok = await trySave(current);
      if (unresolved.current !== null) return 'unknown';
      const latest = draftRef.current;
      if (latest !== null && !held(latest) && !submittable(latest)) return 'blocked';
      if (!ok || (latest !== null && !held(latest))) return 'failed';
      return 'saved';
    },
    commit: () => {
      const current = draftRef.current;
      if (
        current === null ||
        (unresolved.current === null && !submittable(current)) ||
        held(current)
      )
        return Promise.resolve(false);
      return trySave(current);
    },
    leave: (go: () => void, cancel?: () => void) => {
      if (composing.current && (draftRef.current === null || held(draftRef.current))) return;
      leaving.leave(go, cancel);
    },
    retry: leaving.retry,
    discard: async () => {
      if (flying.current || unresolved.current !== null) return false;
      const current = draftRef.current;
      try {
        if (current !== null) await recovery.discard(storeRef.current, current.unitId);
      } catch {
        leaving.fail();
        return false;
      }
      reset(current?.unitId ?? null);
      leaving.finish(true);
      return true;
    },
    stay: () => leaving.finish(false),
  };
  return useDraftCommands(actions, source, draftRef, held, flying);
}
