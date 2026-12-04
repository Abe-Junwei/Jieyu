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
      if (result === 'committed') queue.succeeded(previous.draft);
      if (result === 'not-submitted') {
        current = previous.draft;
        retryId = previous.id;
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
  const submitted = retryId === undefined ? queue.forSave(current, state.draft.current) : current;
  const newer = state.draft.current;
  const outcome = await (async () => {
    if (retryId === undefined && newer?.unitId === current.unitId && newer.text !== current.text)
      await actions.stage({ unitId: current.unitId, rawInput: newer.text, baseBody: current.text });
    return normalizeSave(await actions.save(submitted, id));
  })()
    .catch(() => 'failed' as const)
    .finally(() => actions.busy(false));
  if (outcome === 'unknown') {
    if (actions.manualRetry) actions.clearTimers();
    state.unresolved.current = { draft: submitted, id };
    return false;
  }
  if (outcome === 'saved' || outcome === 'refresh-failed') queue.succeeded(current);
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
