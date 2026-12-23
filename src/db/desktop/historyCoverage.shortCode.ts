import { expect, vi } from 'vitest';
import * as projectFiles from './openProject';
import { DESKTOP_PROJECT_SCHEMA_SQL } from './schema';
import { identifierSchema } from '../../test/identifierSchema';
import { project } from '../../test/projectIdentifierFixture';
import { tempFolder } from './historyCoverage.fixture';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import { closeDesktopSession, openDesktopSession, requireDesktopSession } from './projectSession';
import { historyState, type HistoryScope } from './sessionHistory';
import { callDesktopSession } from './desktopCall';
import type { ProjectSnapshot } from './projectMetadata';
import type { readHistorySummary } from './historyJump';

const scopeId = 'project/p';
export function shortCodeFixture() {
  const folder = tempFolder('jieyu-code-');
  const sql = identifierSchema(DESKTOP_PROJECT_SCHEMA_SQL);
  const original = projectFiles.openProject;
  const initial = original(folder, sql);
  try {
    project(initial.db);
  } finally {
    initial.close();
  }
  vi.spyOn(projectFiles, 'openProject').mockImplementation((dir, _, id, held) =>
    original(dir, sql, id, held),
  );
  let { sessionId } = openDesktopSession(folder, [folder]);
  const db = requireDesktopSession(sessionId).db;
  const call = (method: string, input: unknown) => callDesktopSession(sessionId, method, input);
  const read = () => call('project.metadata.get', { id: 'p' }) as ProjectSnapshot;
  const book = (scope: HistoryScope = scopeId) => historyState(sessionId, scope);
  const summary = () =>
    call('history.readSummary', { scopeId }) as ReturnType<typeof readHistorySummary>;
  const move = (direction: 'undo' | 'redo', operationId: string, scope: HistoryScope = scopeId) => {
    const frame = book(scope)[direction].at(-1)!;
    return call('history.' + direction, {
      operationId,
      scopeId: scope,
      frameId: frame.frameId,
      revisions: Object.fromEntries(frame.scopeIds.map((key) => [key, book(key).revision])),
    });
  };
  const input = {
    projectId: 'p',
    expectedMetadataRevision: 0,
    shortCode: 'fN4',
    operationId: 'change-code',
  };
  const set = (patch: object = {}) => call('project.updateShortCode', { ...input, ...patch });
  return {
    input,
    set,
    db,
    book,
    call,
    read,
    move,
    summary,
    sessionId,
    reopen() {
      closeDesktopSession(sessionId);
      sessionId = openDesktopSession(folder, [folder]).sessionId;
    },
  };
}

export const coverageScenarios = {
  'project.updateShortCode|shortCode|desktop:call': (
    verify: VerifyCoverageEffect,
    endpoint: 'edit' | 'undo' | 'redo' | 'jump' = 'jump',
  ) => {
    const f = shortCodeFixture();
    const capture = () =>
      captureCoverage(f.db, f.read().numberState, {
        [scopeId]: f.book(),
        'manuscript/unrelated': f.book('manuscript/unrelated'),
      });
    const result = verify({
      db: f.db,
      input: f.input,
      sessionId: f.sessionId,
      capture,
      expected: {
        value: { shortCode: 'fN4', locked: false },
        operationId: f.input.operationId,
        scopes: [scopeId],
        kind: 'metadata',
      },
    });
    const after = capture();
    expect(f.summary().rows).toMatchObject([{ change: 'projectShortCode' }]);
    expect(f.set()).toEqual(result);
    expect(capture()).toEqual(after);
    if (endpoint !== 'edit') {
      f.move('undo', 'undo');
      expect(f.read()).toMatchObject({ revision: 2, numberState: { shortCode: 'Fn' } });
    }
    if (endpoint === 'redo' || endpoint === 'jump') {
      f.move('redo', 'redo');
      expect(f.read()).toMatchObject({ revision: 3, numberState: { shortCode: 'fN4' } });
    }
    if (endpoint === 'jump') {
      const { epoch, revisions } = f.summary();
      f.call('history.jump', {
        scopeId,
        epoch,
        revisions,
        target: { kind: 'initial' },
        operationId: 'jump',
      });
      expect(f.read()).toMatchObject({ revision: 4, numberState: { shortCode: 'Fn' } });
    }
    const snapshot = f.read();
    f.reopen();
    expect(f.read()).toEqual(snapshot);
    expect(f.book()).toMatchObject({ undo: [], redo: [] });
    expect(f.set()).toEqual(result);
    expect(f.read()).toEqual(snapshot);
  },
};
