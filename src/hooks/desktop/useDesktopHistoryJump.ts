import { useEffect, useRef, useState } from 'react';
import {
  EDIT_OUTCOME_UNKNOWN,
  type JumpBlocked,
  type HistoryTarget,
  type HistoryScope,
} from '../../app/desktopProjectReadPageAccess';
import { emitDesktopDomainEvent } from '../../desktop/desktopDomainEvents';
import {
  historyPlan,
  type Client,
  type Plan,
  type useDesktopHistorySummary,
} from './useDesktopHistorySummary';

type Attempt = { plan: Plan; id: string };
type State =
  | { kind: 'idle' | 'busy' | 'failed' | 'refresh' | 'dropped' }
  | { kind: 'confirm'; plan: Plan }
  | { kind: 'unknown'; attempt: Attempt }
  | { kind: 'blocked'; block: JumpBlocked; plan: Plan; drop?: boolean };

export function useDesktopHistoryJump(
  client: Client,
  sessionId: string,
  summary: ReturnType<typeof useDesktopHistorySummary>,
  refresh?: () => Promise<unknown>,
) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const live = useRef(false);
  const lock = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const { book, load } = summary;
  const run = async (task: () => Promise<State>) => {
    if (!live.current || lock.current) return;
    lock.current = true;
    setState({ kind: 'busy' });
    try {
      const next = await task();
      if (live.current) setState(next);
    } catch {
      if (live.current) setState({ kind: 'failed' });
    } finally {
      lock.current = false;
    }
  };
  const reload = async (dropped = false): Promise<State> => {
    const ok = await emitDesktopDomainEvent({ type: 'history.moved', sessionId });
    if (!live.current) return { kind: 'idle' };
    try {
      await refresh?.();
      if (live.current && (await load()) && ok) return { kind: dropped ? 'dropped' : 'idle' };
    } catch {
      return { kind: 'refresh' };
    }
    return { kind: 'refresh' };
  };
  const execute = (plan: Plan) =>
    run(async () => {
      const id = crypto.randomUUID();
      try {
        const result = await client.jumpHistory(sessionId, plan.request, id);
        if (result.status === 'blocked') return { kind: 'blocked', block: result, plan };
        return reload();
      } catch (e) {
        if (e instanceof Error && e.message.includes(EDIT_OUTCOME_UNKNOWN))
          return { kind: 'unknown', attempt: { plan, id } };
        return { kind: 'failed' };
      }
    });
  const choose = (target: HistoryTarget) => {
    if (!book || lock.current) return;
    const plan = historyPlan(book, target);
    if (!plan) return;
    if (plan.scopes.length > 1) setState({ kind: 'confirm', plan });
    else void execute(plan);
  };
  const check = () =>
    state.kind === 'unknown' &&
    run(async () => {
      const { plan, id } = state.attempt;
      try {
        const receipt = await client.inspectHistoryJump(sessionId, plan.request, id);
        if (receipt.status === 'committed') return reload();
        if (receipt.status === 'not-submitted') return { kind: 'failed' };
      } catch {
        return state;
      }
      return state;
    });
  const drop = () => {
    if (
      !book ||
      state.kind !== 'blocked' ||
      state.block.reason !== 'stale' ||
      state.block.safeSteps !== 0
    )
      return;
    if (!state.drop) {
      setState({ ...state, drop: true });
      return;
    }
    const row = book.rows.find((r) => r.frameId === state.block.frameId);
    if (!row) return;
    void run(async () => {
      await client.dropHistory(sessionId, {
        scopeId: book.scopeId,
        epoch: book.epoch,
        frameId: row.frameId,
        direction: state.plan.direction,
        revisions: Object.fromEntries(row.scopeIds.map((s) => [s, book.revisions[s]!])),
      });
      return reload(true);
    });
  };
  const change = (scope?: HistoryScope) => {
    if (lock.current || state.kind === 'unknown') return;
    setState({ kind: 'idle' });
    void load(scope);
  };
  return {
    state,
    choose,
    change,
    drop,
    check,
    cancel: () => setState({ kind: 'idle' }),
    confirm: () => state.kind === 'confirm' && execute(state.plan),
    retry: () => run(() => reload()),
  };
}
