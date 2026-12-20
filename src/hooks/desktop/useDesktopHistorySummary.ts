import { useEffect, useRef, useState } from 'react';
import {
  createDesktopClient,
  type HistoryScope,
  type HistoryTarget,
} from '../../app/desktopProjectReadPageAccess';

export type Client = ReturnType<typeof createDesktopClient>;
export type Summary = Awaited<ReturnType<Client['readHistorySummary']>>;

// Only send revisions for scopes crossed by this particular jump.
export function historyPlan(book: Summary, target: HistoryTarget) {
  const index = (id: string | null) =>
    id === null ? -1 : book.rows.findIndex((row) => row.frameId === id);
  const start = index(book.current),
    end = index(target.kind === 'initial' ? null : target.frameId);
  if (start === end || (target.kind === 'after' && end < 0)) return null;
  const rows = book.rows.slice(Math.min(start, end) + 1, Math.max(start, end) + 1);
  const scopes = [...new Set([book.scopeId, ...rows.flatMap((row) => row.scopeIds)])];
  const revisions = Object.fromEntries(scopes.map((scope) => [scope, book.revisions[scope]!]));
  const direction = start > end ? ('undo' as const) : ('redo' as const);
  return {
    scopes,
    direction,
    count: rows.length,
    request: { scopeId: book.scopeId, epoch: book.epoch, target, revisions },
  };
}
export type Plan = NonNullable<ReturnType<typeof historyPlan>>;

export function useDesktopHistorySummary(client: Client, sessionId: string, initial: HistoryScope) {
  const [book, setBook] = useState<Summary | null>(null);
  const [error, setError] = useState(false);
  const pending = useRef<object | null>(null);
  const scope = useRef(initial);
  const load = async (next = scope.current, refreshing = false) => {
    scope.current = next;
    const token = {};
    pending.current = token;
    setError(false);
    // Keep the full stack mounted for a same-scope reload, including a failed refresh.
    setBook((previous) => (refreshing && previous?.scopeId === next ? previous : null));
    try {
      const result = await client.readHistorySummary(sessionId, next);
      if (token !== pending.current) return false;
      if (result.sessionId !== sessionId || result.scopeId !== next) {
        setError(true);
        return false;
      }
      setBook(result);
      return true;
    } catch {
      if (token === pending.current) setError(true);
      return false;
    }
  };
  useEffect(() => {
    void load();
    return () => {
      pending.current = null;
    };
    // The entry is keyed by session. Scope changes explicitly call load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { book, error, load };
}
