import { expect } from 'vitest';
import type Database from 'better-sqlite3';
import type { HistoryScope, historyState } from './sessionHistory';
import type { DesktopOperations } from './operationContract';
import manifest from '../../../scripts/desktop-history-coverage.json';
import type { MediaTrash } from './mediaCleanup';
import { callDesktopSession, callDesktopSessionWithVerifiedFiles } from './desktopCall';

// Every method stays independently registered while existing methods migrate by domain.
export const historyCoverageMethods = manifest.methods satisfies Record<
  keyof DesktopOperations,
  string | string[]
>;

type RegisteredKey = keyof typeof manifest.cases;
type RegisteredMethod = RegisteredKey extends `${infer Method}|${string}|${string}`
  ? Method
  : never;
type RegisteredPolicy = DesktopOperations[RegisteredMethod]['undo'];

type State = ReturnType<typeof historyState>;
export interface CoverageSnapshot<T> {
  changes: number;
  value: T;
  histories: Record<HistoryScope, State>;
}

interface CoverageEffect<T> {
  db: InstanceType<typeof Database>;
  sessionId: string;
  input: unknown;
  capture: () => CoverageSnapshot<T>;
  trash?: MediaTrash;
  remaining?: CoverageSnapshot<T>['histories'];
  move?: { direction: 'undo' | 'redo'; drop: boolean; count: number };
  expected: { value: T; scopes: HistoryScope[]; kind: string; operationId: string };
}
export type VerifyCoverageEffect = <T>(effect: CoverageEffect<T>) => unknown;

export function assertSupportedPolicy(entry: {
  expectedPolicy: string;
}): asserts entry is { expectedPolicy: RegisteredPolicy } {
  if (
    !['read', 'undoable', 'replace-on-success', 'history', 'preserve'].includes(
      entry.expectedPolicy,
    )
  )
    throw new Error(`history coverage policy needs a dedicated executor: ${entry.expectedPolicy}`);
}

/** Every registered scenario must pass its primary call through this shared check. */
export function runCoverageEffect<T>(
  policy: RegisteredPolicy,
  method: keyof DesktopOperations,
  effect: CoverageEffect<T>,
): unknown {
  const before = effect.capture();
  const queryOnly = effect.db.pragma('query_only') as { query_only: number }[];
  if (policy === 'read') effect.db.pragma('query_only = ON');
  const restore = () => {
    if (policy === 'read') effect.db.pragma(`query_only = ${queryOnly[0]!.query_only}`);
  };
  let pending = false;
  try {
    const result = effect.trash
      ? callDesktopSessionWithVerifiedFiles(effect.sessionId, method, effect.input, effect.trash)
      : callDesktopSession(effect.sessionId, method, effect.input);
    if (result instanceof Promise) {
      if (policy === 'preserve' || (effect.trash && policy === 'history' && effect.remaining)) {
        return result.then((value) => {
          const after = effect.capture();
          expect(after.changes).toBeGreaterThan(before.changes);
          expect(after.histories).toEqual(
            policy === 'preserve' ? before.histories : effect.remaining,
          );
          expect(after.value).toEqual(effect.expected.value);
          return value;
        });
      }
      if (policy === 'undoable')
        return result.then((value) => {
          expectIndependentEdit(before, effect.capture(), effect.expected, method);
          return value;
        });
      if (policy !== 'read') throw new Error('async history coverage needs a coordinated case');
      pending = true;
      return result
        .then((value) => {
          expect(effect.capture()).toEqual(before);
          return value;
        })
        .finally(restore);
    }
    const after = effect.capture();
    if (policy === 'read') {
      expect(after.changes, 'read-only operation must not write SQLite').toBe(before.changes);
      expect(after.histories, 'read-only operation must not change history').toEqual(
        before.histories,
      );
      expect(after.value).toEqual(effect.expected.value);
    } else if (policy === 'preserve') {
      expect(after.changes).toBeGreaterThan(before.changes);
      expect(after.histories).toEqual(before.histories);
      expect(after.value).toEqual(effect.expected.value);
    } else if (
      policy === 'history' &&
      (method === 'manuscripts.purge' || method === 'customFields.purgeDefinition')
    ) {
      expect(after.changes).toBeGreaterThan(before.changes);
      expect(after.histories).toEqual(effect.remaining);
      expect(after.value).toEqual(effect.expected.value);
    } else if (policy === 'history') {
      if (!effect.move) throw new Error('missing expected history movement');
      const { direction, drop, count } = effect.move;
      const target = structuredClone(before.histories);
      for (const scope of effect.expected.scopes) {
        const state = target[scope]!;
        const moved = state[direction].splice(-count).reverse();
        expect(moved).toHaveLength(count);
        if (!drop) state[direction === 'undo' ? 'redo' : 'undo'].push(...moved);
        state.revision += count;
      }
      expect(after.histories).toEqual(target);
      expect(after.value).toEqual(effect.expected.value);
      if (!drop) expect(after.changes).toBeGreaterThan(before.changes);
    } else if (
      method === 'manuscripts.saveSourceAlignment' ||
      method === 'manuscripts.completeSourceAlignment'
    ) {
      const scope = effect.expected.scopes[0]!;
      const book = before.histories[scope]!;
      const index = book.undo.findIndex((frame) => frame.kind === 'sourceAlignment');
      expect(index).toBeGreaterThanOrEqual(0);
      if (method === 'manuscripts.saveSourceAlignment') {
        book.undo[index]!.operationIds.push(effect.expected.operationId);
        book.revision++;
        expect(after.histories).toEqual(before.histories);
        expect(after.value).toEqual(effect.expected.value);
        expect(after.changes).toBeGreaterThan(before.changes);
      } else {
        book.undo.splice(index, 1);
        expectIndependentEdit(before, after, effect.expected, method);
      }
    } else if (effect.expected.kind === 'manuscriptCreate') {
      const added = (Object.keys(after.histories) as HistoryScope[]).filter(
        (scope) => !(scope in before.histories),
      );
      expect(added).toHaveLength(1);
      const scopeId = added[0]!;
      expect(scopeId).toMatch(/^manuscript\//);
      before.histories[scopeId] = { scopeId, revision: 0, undo: [], redo: [] };
      expectIndependentEdit(
        before,
        after,
        { ...effect.expected, scopes: [...effect.expected.scopes, ...added] },
        method,
      );
    } else expectIndependentEdit(before, after, effect.expected, method);
    return result;
  } finally {
    if (!pending) restore();
  }
}

/** Test expectations come from the fixture, never from the operation's declared policy. */
export function captureCoverage<T>(
  db: InstanceType<typeof Database>,
  value: T,
  histories: Record<HistoryScope, State>,
): CoverageSnapshot<T> {
  const row = db.prepare('SELECT total_changes() AS changes').get() as { changes: number };
  return structuredClone({ changes: row.changes, value, histories });
}

/** A first, independent edit. Grouping and history-control operations need separate cases. */
export function expectIndependentEdit<T>(
  before: CoverageSnapshot<T>,
  after: CoverageSnapshot<T>,
  expected: { value: T; scopes: HistoryScope[]; kind: string; operationId: string },
  method?: keyof DesktopOperations,
): void {
  expect(after.changes, 'effective edit must reach SQLite').toBeGreaterThan(before.changes);
  expect(after.value, 'business readback').toEqual(expected.value);
  expect(Object.keys(after.histories)).toEqual(Object.keys(before.histories));
  const identities = new Set<string>();
  for (const [scope, prior] of Object.entries(before.histories)) {
    const current = after.histories[scope as HistoryScope]!;
    if (!expected.scopes.includes(scope as HistoryScope)) {
      expect(current, 'unrelated history must remain unchanged').toEqual(prior);
      continue;
    }
    expect(current.undo, 'effective edit must register a frame').toHaveLength(
      prior.undo.length + 1,
    );
    expect(current.undo.slice(0, -1), 'prior undo steps must survive').toEqual(prior.undo);
    expect(current.redo).toEqual([]);
    expect(current.revision).toBeGreaterThan(prior.revision);
    const frame = current.undo.at(-1)!;
    if (method === 'units.updateBoundary')
      expect(frame).toMatchObject({ kind: 'boundary', operationIds: [] });
    else expect(frame).toMatchObject({ kind: expected.kind, operationIds: [expected.operationId] });
    expect([...frame.scopeIds].sort(), 'frame must name every participant').toEqual(
      [...expected.scopes].sort(),
    );
    expect([...prior.undo, ...prior.redo].some((row) => row.frameId === frame.frameId)).toBe(false);
    identities.add(frame.frameId);
  }
  expect(expected.scopes.length).toBeGreaterThan(0);
  expect(expected.scopes.every((scope) => scope in before.histories)).toBe(true);
  expect(identities.size, 'participants must share one frame identity').toBe(1);
}
