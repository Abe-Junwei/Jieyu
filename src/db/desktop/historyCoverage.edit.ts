import { captureCoverage } from './historyCoverage.cases';
import type { HistoryScope } from './sessionHistory';
import { expect } from 'vitest';
import type { fixture } from './historyCoverage.fixture';
export function edit<T>(
  f: ReturnType<typeof fixture>,
  params: object,
  read: () => T,
  value: T,
  scopes: HistoryScope[] = [f.projectScope],
  kind:
    | 'fieldworkBatch'
    | 'metadata'
    | 'projectAsset'
    | 'participant'
    | 'notes'
    | 'lexicon'
    | 'projectRecord'
    | 'create'
    | 'analysis' = 'lexicon',
) {
  const before = read(),
    operationId = 'edit',
    input = { ...params, operationId },
    capture = () => captureCoverage(f.db, read(), f.histories());
  expect(before).not.toEqual(value);
  return {
    effect: {
      input,
      capture,
      db: f.db,
      sessionId: f.sessionId,
      expected: { value, scopes, kind, operationId },
    },
    check(retry: () => unknown) {
      const saved = capture();
      retry();
      expect(capture()).toEqual(saved);
      f.call('history.undo', f.request(scopes.at(-1)!, 'undo', 'undo-edit'));
      expect(read()).toEqual(before);
      f.call('history.redo', f.request(scopes[0]!, 'redo', 'redo-edit'));
      expect(read()).toEqual(value);
      f.reopen();
      expect(read()).toEqual(value);
    },
  };
}
