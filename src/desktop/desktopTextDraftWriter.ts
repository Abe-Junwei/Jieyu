import {
  isSameTextDraft,
  normalizeSave,
  type DesktopTextDraft,
  type DraftStore,
  type TextSaveResult,
} from './desktopTextDraft';
import type { DesktopTextDraftQueue } from './desktopTextDraftQueue';

type Cell<T> = { current: T };
interface WriterState {
  draft: Cell<DesktopTextDraft | null>;
  operationId: Cell<string | null>;
  sent: Cell<{ id: string; text: string; unitId: string } | null>;
  used: Cell<{ id: string; text: string } | null>;
  flight: Cell<Promise<boolean> | null>;
  unresolved: Cell<{ draft: DesktopTextDraft; id: string } | null>;
  heldDraft: Cell<DesktopTextDraft | null>;
}
interface WriterActions {
  save: (draft: DesktopTextDraft, operationId: string) => Promise<boolean | TextSaveResult>;
  inspect: DraftStore['inspect'];
  stage: DraftStore['persist'];
  forSave?: DraftStore['forSave'];
  committedBasis?: DraftStore['committedBasis'];
  submittable: (draft: DesktopTextDraft) => boolean;
  held: (draft: DesktopTextDraft) => boolean;
  markHeld: (draft: DesktopTextDraft | null) => void;
  show: (draft: DesktopTextDraft | null) => void;
  busy: (value: boolean) => void;
  clearTimers: () => void;
  manualRetry: boolean;
  queue: DesktopTextDraftQueue;
  next: (draft: DesktopTextDraft) => Promise<boolean>;
}

function advanceQueuedBasis(
  state: WriterState,
  actions: WriterActions,
  submitted: DesktopTextDraft,
): void {
  const basis = actions.committedBasis?.(submitted.unitId);
  if (!basis) return;
  actions.queue.advance(submitted.unitId, basis);
  const latest = state.draft.current;
  if (
    latest?.unitId === submitted.unitId &&
    latest.text !== submitted.text &&
    latest.draftBasis !== undefined
  ) {
    const { replacement: _replacement, ...next } = latest;
    actions.show({ ...next, draftBasis: basis });
  }
}

/** Owns receipt uncertainty and drains completed input groups before the latest dirty text. */
export async function writeDesktopTextDraft(
  state: WriterState,
  actions: WriterActions,
  current: DesktopTextDraft,
): Promise<boolean> {
  const { queue } = actions;
  let retryId: string | undefined;
  if (state.unresolved.current !== null) {
    const previous = state.unresolved.current;
    actions.busy(true);
    try {
      const result = await actions.inspect?.(previous.draft, previous.id);
      if (result !== 'committed' && result !== 'not-submitted') return false;
      state.unresolved.current = null;
      if (result === 'committed') {
        queue.succeeded(previous.draft);
        advanceQueuedBasis(state, actions, previous.draft);
      }
      if (result === 'not-submitted') {
        const latest = state.draft.current;
        const successor =
          latest?.unitId === previous.draft.unitId && latest.text !== previous.draft.text
            ? latest.text
            : undefined;
        if (previous.draft.carryRawInput === successor) {
          current = previous.draft;
          retryId = previous.id;
        } else {
          // A negative inspection permits a new operation, never a mutated replay.
          const { carryRawInput: _old, draftBasis, ...original } = previous.draft;
          const { rawInput: _carry, ...basis } = draftBasis ?? {};
          current = draftBasis ? { ...original, draftBasis: basis as typeof draftBasis } : original;
          state.operationId.current = null;
        }
      } else current = queue.first(state.draft.current) ?? current;
      if (result === 'committed' && isSameTextDraft(current, previous.draft)) {
        state.operationId.current = null;
        actions.markHeld(current);
        return true;
      }
      if (result === 'committed') actions.markHeld(previous.draft);
    } catch {
      return false;
    } finally {
      actions.busy(false);
    }
  }
  if (!actions.submittable(current)) return false;
  const latest = isSameTextDraft(state.draft.current, current);
  const id =
    retryId ?? (latest ? (state.operationId.current ?? crypto.randomUUID()) : crypto.randomUUID());
  if (latest) state.operationId.current = id;
  state.sent.current = { id, text: current.text, unitId: current.unitId };
  state.used.current = state.sent.current;
  actions.busy(true);
  const queued = retryId === undefined ? queue.forSave(current, state.draft.current) : current;
  const submitted = retryId === undefined ? (actions.forSave?.(queued) ?? queued) : queued;
  const newer = state.draft.current;
  const outcome = await (async () => {
    if (retryId === undefined && newer?.unitId === current.unitId && newer.text !== current.text)
      await actions.stage({
        unitId: current.unitId,
        rawInput: newer.text,
        baseBody: submitted.draftBasis?.baseBody ?? current.text,
        ...(submitted.draftBasis ? { basis: submitted.draftBasis } : {}),
      });
    return normalizeSave(await actions.save(submitted, id));
  })()
    .catch(() => 'failed' as const)
    .finally(() => actions.busy(false));
  if (outcome === 'unknown') {
    if (actions.manualRetry) actions.clearTimers();
    state.unresolved.current = { draft: submitted, id };
    return false;
  }
  if (outcome === 'saved' || outcome === 'refresh-failed') {
    queue.succeeded(current);
    advanceQueuedBasis(state, actions, submitted);
  }
  const next = queue.first(state.draft.current);
  if (!isSameTextDraft(next, current)) {
    if (outcome === 'refresh-failed') actions.markHeld(current);
    state.sent.current = null;
    if (outcome === 'failed') return false;
    if (next === null || actions.held(next)) return true;
    if (!actions.submittable(next)) return false;
    state.flight.current = null;
    return actions.next(next);
  }
  if (outcome === 'failed') {
    if (actions.manualRetry) actions.clearTimers();
    state.sent.current = null;
    return false;
  }
  state.operationId.current = null;
  state.sent.current = null;
  state.used.current = null;
  actions.clearTimers();
  if (outcome === 'refresh-failed') {
    actions.markHeld(current);
    return true;
  }
  if (state.heldDraft.current?.unitId === current.unitId) actions.markHeld(null);
  actions.show(null);
  return true;
}
