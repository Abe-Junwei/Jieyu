import { expect } from 'vitest';
import type Database from 'better-sqlite3';
import type { HistoryScope, historyState } from './sessionHistory';

type State = ReturnType<typeof historyState>;
export interface CoverageSnapshot<T> {
  changes: number;
  value: T;
  histories: Record<HistoryScope, State>;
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
    expect(frame).toMatchObject({ kind: expected.kind, operationIds: [expected.operationId] });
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
