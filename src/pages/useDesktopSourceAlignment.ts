import { useEffect, useMemo, useReducer, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import {
  dragOffset,
  errorMentions,
  keyboardOffset,
  type SourceAlignmentGesture,
} from './desktopSourceAlignment';

type Client = ReturnType<typeof createDesktopClient>;
type Row = NonNullable<Awaited<ReturnType<Client['readSourceAlignment']>>>;
interface OffsetWrite {
  offsetMs: number;
  operationId: string;
  expectedRevision?: number;
}

function workspace() {
  return {
    row: null as Row | null,
    queue: [] as OffsetWrite[],
    flight: null as Promise<void> | null,
    drag: null as { x: number; base: number; offset: number } | null,
    /** Newer offset kept on screen while the head operation's outcome is still unknown. */
    follow: null as number | null,
    failed: false,
    finishing: false,
    history: null as string | null,
    /** The history read failed, so the top frame is unknown and ordinary undo must not replay. */
    historyUnknown: false,
    version: 0,
  };
}

export function useDesktopSourceAlignment(input: {
  enabled: boolean;
  sessionId: string | null;
  manuscriptId: string | null;
  host: DesktopReadHost | null;
  refresh: () => Promise<unknown>;
  watch: unknown;
}) {
  const { sessionId, manuscriptId, enabled } = input;
  const call = input.host?.desktopCall;
  const client = useMemo(() => call && createDesktopClient({ desktopCall: call }), [call]);
  // Each pending write retains the session and manuscript that accepted the gesture.
  const state = useMemo(workspace, [sessionId, manuscriptId, client]);
  const [, render] = useReducer((n: number) => n + 1, 0);
  const [reload, requestRead] = useReducer((n: number) => n + 1, 0);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId || !manuscriptId || !client) return;
    let active = true;
    const version = state.version;
    void client
      .readSourceAlignment(sessionId, manuscriptId)
      .then((row) => {
        if (!active || state.version !== version || state.queue.length || state.finishing) return;
        if (state.row && row?.id === state.row.id && row.revision < state.row.revision) return;
        state.row = row?.manuscriptId === manuscriptId ? row : null;
        setActionError((current) => (current === 'read' ? null : current));
        render();
      })
      .catch(() => {
        if (active) setActionError('read');
      });
    void client
      .getHistory(sessionId, `manuscript/${manuscriptId}`)
      .then((history) => {
        if (!active || version !== state.version) return;
        state.history = history.undo.at(-1)?.kind ?? null;
        state.historyUnknown = false;
        render();
      })
      .catch(() => {
        if (active) {
          state.history = null;
          state.historyUnknown = true;
          render();
        }
      });
    return () => {
      active = false;
    };
  }, [client, sessionId, manuscriptId, input.watch, reload, state]);

  function drain() {
    if (state.flight || !client || !sessionId || !state.row) return;
    const owner = state.row;
    const id = sessionId;
    async function save() {
      while (state.queue.length) {
        const next = state.queue[0]!;
        next.expectedRevision ??= owner.revision;
        try {
          const saved = await client!.saveSourceAlignment(
            id,
            {
              manuscriptId: owner.manuscriptId,
              alignmentId: owner.id,
              offsetMs: next.offsetMs,
              expectedRevision: next.expectedRevision,
            },
            next.operationId,
          );
          Object.assign(owner, saved);
          setActionError((e) => (e === 'read' || e === 'saveRejected' ? null : e));
          state.queue.shift();
          state.version++;
        } catch (error) {
          // A known rejection will fail the same way forever; only an unknown outcome is retried with its id.
          if (errorMentions(error, 'stale') || errorMentions(error, 'missing')) {
            state.queue.length = 0;
            state.follow = null;
            state.version++;
            setActionError('saveRejected');
          } else state.failed = true;
          break;
        }
        if (!state.queue.length && state.follow !== null && state.follow !== owner.offsetMs) {
          state.queue.push({ offsetMs: state.follow, operationId: crypto.randomUUID() });
          state.follow = null;
        }
      }
    }
    state.flight = save().finally(() => {
      state.flight = null;
      render();
      if (!state.failed) requestRead();
    });
  }

  function offset() {
    return (
      state.drag?.offset ?? state.follow ?? state.queue.at(-1)?.offsetMs ?? state.row?.offsetMs ?? 0
    );
  }
  function enqueue(value: number) {
    if (!state.row || state.finishing || value === offset()) return;
    setActionError((error) => (error === 'read' ? error : null));
    // An unknown outcome keeps its operation id. Later steps stay on screen until that id resolves.
    if (state.failed) {
      state.follow = value === state.queue[0]?.offsetMs ? null : value;
      render();
      return;
    }
    state.follow = null;
    state.queue.push({ offsetMs: value, operationId: crypto.randomUUID() });
    state.version++;
    drain();
    render();
  }
  function cancelGesture() {
    state.drag = null;
    render();
  }
  const gesture: SourceAlignmentGesture | null =
    state.row && enabled
      ? {
          begin(x) {
            if (state.finishing) return;
            const base = offset();
            state.drag = { x, base, offset: base };
            render();
          },
          move(x, zoom) {
            if (state.drag) {
              state.drag.offset = dragOffset(state.drag.base, state.drag.x, x, zoom);
              render();
            }
          },
          end() {
            if (!state.drag) return;
            const value = state.drag.offset;
            state.drag = null;
            enqueue(value);
            render();
          },
          cancel: cancelGesture,
          nudge(delta) {
            if (!state.drag) enqueue(keyboardOffset(offset(), delta));
          },
        }
      : null;
  const dragging = state.drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        state.drag = null;
        render();
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [state, dragging]);

  function holding() {
    return !!(state.drag || state.follow !== null || state.queue.length || state.finishing);
  }
  async function finish(kind: 'complete' | 'cancel') {
    const row = state.row;
    // Cancelling discards the unsaved offset, so it stays available after a failed save.
    if (kind === 'cancel' && state.failed && !state.drag && !state.finishing) {
      state.queue.length = 0;
      state.follow = null;
      state.failed = false;
    }
    if (
      !row ||
      !client ||
      !sessionId ||
      holding() ||
      state.failed ||
      (kind === 'complete' && !enabled)
    )
      return;
    state.finishing = true;
    state.version++;
    setActionError(null);
    render();
    try {
      const args = {
        manuscriptId: row.manuscriptId,
        alignmentId: row.id,
        expectedRevision: row.revision,
      };
      if (kind === 'complete') await client.completeSourceAlignment(sessionId, args);
      else await client.cancelSourceAlignment(sessionId, args);
      state.row = null;
      await input.refresh();
    } catch (error) {
      setActionError(
        kind === 'cancel' && !errorMentions(error, 'stale')
          ? 'cancel'
          : error instanceof Error
            ? error.message
            : 'complete',
      );
    } finally {
      state.finishing = false;
      requestRead();
    }
  }
  return {
    pending: !!state.row,
    recoveryOnly: !!state.row && !enabled,
    alignment: state.row,
    displayOffsetMs: offset(),
    dragging,
    unsaved: holding(),
    saveFailed: state.failed,
    actionError,
    holding,
    leave(go: () => void, cancel?: () => void) {
      if (state.drag) {
        const value = state.drag.offset;
        state.drag = null;
        enqueue(value);
      }
      void (state.flight ?? Promise.resolve()).then(() => {
        if (holding() || state.failed) cancel?.();
        else go();
      });
    },
    undoBlocked: state.history === 'sourceAlignment' || state.historyUnknown,
    canUndo: state.history !== null && state.history !== 'sourceAlignment',
    gesture,
    retry() {
      if (!state.failed) return;
      state.failed = false;
      drain();
      render();
    },
    async undo() {
      if (
        !client ||
        !sessionId ||
        !manuscriptId ||
        !state.history ||
        state.history === 'sourceAlignment' ||
        holding()
      )
        return;
      try {
        await client.undoStep(sessionId, manuscriptId);
        await input.refresh();
        setActionError(null);
      } catch {
        setActionError('undo');
      }
      requestRead();
    },
    cancelAlignment: () => finish('cancel'),
    completeAlignment: () => finish('complete'),
  };
}
