import { releaseProofRedo } from './participantProofFiles';
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { SessionEdit } from './sessionEdit';

type SqliteDatabase = InstanceType<typeof Database>;
export type HistoryScope = `project/${string}` | `manuscript/${string}`;
export interface HistoryFrame {
  sources?: Map<string, import('./manuscriptDirectTextHistory').SourceTransition>;
  frameId: string;
  mergeable: boolean;
  segment?: number;
  scopeIds: HistoryScope[];
  edit: SessionEdit;
  groupId: string | null;
  operationIds: string[];
}
export interface HistoryBook {
  interruption?: { method: string; scopes: HistoryScope[]; revision: number };
  undo: HistoryFrame[];
  redo: HistoryFrame[];
  revision: number;
}
interface HistoryState {
  books: Map<string, Map<HistoryScope, HistoryBook>>;
  lastManuscript: Map<string, string>;
  redoSweepDue: boolean;
}
const empty = (): HistoryState => ({
  books: new Map(),
  lastManuscript: new Map(),
  redoSweepDue: false,
});
let committed = empty();
let candidate: HistoryState | undefined;
let transactionDepth = 0;
let afterCommit: Array<() => void> = [];
let rollback: Array<() => void> = [];
export function onHistoryRollback(action: () => void) {
  if (!historyInTransaction()) throw Error('history transaction required');
  rollback.push(action);
}
export function afterHistoryCommit(action: () => void) {
  if (historyInTransaction()) afterCommit.push(action);
  else action();
}
let activityDatabase: SqliteDatabase | undefined;
let firstNumberProject: string | undefined;

// A savepoint may still roll back the allocation before the outer history transaction ends.
export function noteFirstNumber(db: SqliteDatabase, projectId: string) {
  if (db === activityDatabase) firstNumberProject = projectId;
}
function expireShortCodeFrames(db: SqliteDatabase) {
  if (
    firstNumberProject === undefined ||
    db.prepare('SELECT 1 FROM identifier_counters WHERE high_water>0 LIMIT 1').get() === undefined
  )
    return;
  const scope: HistoryScope = `project/${firstNumberProject}`;
  for (const [sessionId, books] of readHistory().books) {
    const book = books.get(scope);
    if (!book) continue;
    const ids = new Set(
      [...book.undo, ...book.redo]
        .filter(({ edit }) => edit.kind === 'metadata' && edit.undo.shortCode !== undefined)
        .map((frame) => frame.frameId),
    );
    removeFrames(sessionId, ids);
  }
}
let recordContext: { groupId?: string; operationId?: string } = {};
export const manuscriptScope = (id: string): HistoryScope => `manuscript/${id}`;
export const historyInTransaction = () => transactionDepth > 0;
export const readHistory = () => candidate ?? committed;
export const readCommittedHistory = () => committed;

/** ponytail: first mutation copies the whole session; use touched-frame copies if representative save latency exceeds E04.
 * Copy on first mutation. Readers and failed operations never clone the session's payloads. */
export function editHistory(): HistoryState {
  if (transactionDepth > 0 && candidate === undefined) candidate = structuredClone(committed);
  return readHistory();
}
export function historyHoldsIds(
  sessionId: string,
  scope: HistoryScope,
  ids: ReadonlySet<string>,
  excluding?: object | string,
): boolean {
  const book = readHistory().books.get(sessionId)?.get(scope);
  if (!book) return false;
  const mentionsId = (value: unknown): boolean => {
    if (typeof value === 'string') return ids.has(value);
    return (
      value !== null &&
      typeof value === 'object' &&
      (Object.keys(value).some((key) => ids.has(key)) || Object.values(value).some(mentionsId))
    );
  };
  return [...book.undo, ...book.redo].some(
    ({ edit, frameId }) => frameId !== excluding && edit.undo !== excluding && mentionsId(edit),
  );
}

export function resetHistory(): void {
  for (const session of committed.books.values())
    for (const book of session.values())
      for (const frame of book.redo) releaseProofRedo(frame, afterHistoryCommit);
  committed = empty();
  candidate = undefined;
}

function runHistoryActions(actions: Array<() => void>) {
  const failures: unknown[] = [];
  for (const action of actions) {
    try {
      action();
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) throw new AggregateError(failures, 'history cleanup incomplete');
}

/** The SQL commit happens before the candidate is published, with no await between them. */
export function withHistoryTransaction<T>(
  db: SqliteDatabase,
  run: () => T,
  context: typeof recordContext = {},
): T {
  if (transactionDepth > 0) return run();
  const external = db.inTransaction;
  const actions = afterCommit;
  let result: T;
  transactionDepth = 1;
  activityDatabase = db;
  recordContext = context;
  try {
    result = db.transaction(() => {
      const result = run();
      expireShortCodeFrames(db);
      if (external && candidate) throw new Error('history requires the outermost transaction');
      return result;
    })();
    if (candidate) committed = candidate;
  } catch (error) {
    runHistoryActions(rollback.reverse());
    throw error;
  } finally {
    rollback = [];
    candidate = undefined;
    afterCommit = [];
    transactionDepth = 0;
    activityDatabase = undefined;
    firstNumberProject = undefined;
    recordContext = {};
  }
  runHistoryActions(actions);
  return result;
}

export function historyBook(sessionId: string, scope: HistoryScope): HistoryBook {
  const state = editHistory();
  let session = state.books.get(sessionId);
  if (!session) {
    session = new Map();
    state.books.set(sessionId, session);
  }
  let book = session.get(scope);
  if (!book) {
    book = { undo: [], redo: [], revision: 0 };
    session.set(scope, book);
  }
  return book;
}

/** A shared redo branch is invalidated in every participating scope together. */
export function removeFrames(sessionId: string, frames: ReadonlySet<string>): void {
  if (frames.size === 0) return;
  const state = editHistory();
  for (const book of state.books.get(sessionId)?.values() ?? []) {
    const undo = book.undo.filter((frame) => !frames.has(frame.frameId));
    const redo = book.redo.filter((frame) => !frames.has(frame.frameId));
    if (undo.length !== book.undo.length || redo.length !== book.redo.length) {
      state.redoSweepDue = true;
      for (const frame of book.redo)
        if (frames.has(frame.frameId)) releaseProofRedo(frame, afterHistoryCommit);
      book.undo = undo;
      book.redo = redo;
      book.revision += 1;
    }
  }
}

/** Content edits, including undo/redo of deletions, advance activity in the same SQL transaction. */
function touchActivity(scopes: readonly HistoryScope[]): void {
  if (!activityDatabase) return;
  const write = activityDatabase.prepare('UPDATE manuscripts SET updated_at=? WHERE id=?');
  const now = new Date().toISOString();
  for (const scope of scopes) if (scope.startsWith('manuscript/')) write.run(now, scope.slice(11));
}

export function rememberHistoryFrame(
  sessionId: string,
  edit: SessionEdit,
  scopes: HistoryScope[],
  options: {
    groupId?: string;
    operationId?: string;
    merge?: (before: SessionEdit, after: SessionEdit) => SessionEdit | null;
  } = {},
): void {
  options = { ...recordContext, ...options };
  if (scopes.length === 1 && scopes[0]!.startsWith('manuscript/'))
    editHistory().lastManuscript.set(sessionId, scopes[0]!.slice(11));
  const scopeIds = [...new Set(scopes)];
  if (scopeIds.length === 0) throw new Error('history scope is empty');
  // A batch advances only its explicit targets. Other scopes are replay guards.
  if (edit.kind !== 'fieldworkBatch') touchActivity(scopeIds);
  const books = scopeIds.map((scope) => historyBook(sessionId, scope));
  removeFrames(
    sessionId,
    new Set(books.flatMap((book) => book.redo.map((frame) => frame.frameId))),
  );
  const prior = books[0]!.undo.at(-1);
  const merged =
    options.groupId !== undefined &&
    prior?.groupId === options.groupId &&
    prior.mergeable &&
    prior.scopeIds.length === scopeIds.length &&
    books.every((book) => book.undo.at(-1)?.frameId === prior.frameId)
      ? options.merge?.(prior.edit, edit)
      : null;
  if (merged && prior) {
    prior.edit = merged;
    if (options.operationId !== undefined) prior.operationIds.push(options.operationId);
    for (const book of books) book.revision += 1;
    return;
  }
  // Keep the ordinal at edit time, even after undo removes the segment or changes its order.
  const unitId =
    'unitId' in edit.undo
      ? edit.undo.unitId
      : edit.kind === 'skip' && edit.undo.units.length === 1
        ? edit.undo.units[0]?.id
        : undefined;
  const position =
    typeof unitId === 'string'
      ? (activityDatabase?.prepare('SELECT sort_order FROM units WHERE id = ?').get(unitId) as
          { sort_order: number } | undefined)
      : undefined;
  const frame: HistoryFrame = {
    ...(position ? { segment: position.sort_order + 1 } : {}),
    frameId: randomUUID(),
    mergeable: true,
    scopeIds,
    edit,
    groupId: options.groupId ?? null,
    operationIds: options.operationId !== undefined ? [options.operationId] : [],
  };
  for (const book of books) {
    book.undo.push(frame);
    book.revision += 1;
  }
}

export interface HistoryRequest {
  scopeId: HistoryScope;
  frameId: string;
  revisions: Record<string, number>;
}
export function historyState(sessionId: string, scope: HistoryScope) {
  const book = readHistory().books.get(sessionId)?.get(scope);
  const describe = ({ edit, frameId, segment, scopeIds, groupId, operationIds }: HistoryFrame) => ({
    frameId,
    ...(segment === undefined ? {} : { segment }),
    scopeIds,
    groupId,
    operationIds,
    kind: edit.kind,
  });
  return {
    scopeId: scope,
    revision: book?.revision ?? 0,
    undo: (book?.undo ?? []).map(describe),
    redo: (book?.redo ?? []).map(describe),
  };
}
export function requireHistoryFrame(
  sessionId: string,
  request: HistoryRequest,
  stack: 'undo' | 'redo',
): HistoryFrame {
  const state = editHistory();
  const frame = state.books.get(sessionId)?.get(request.scopeId)?.[stack].at(-1);
  if (!frame || frame.frameId !== request.frameId) throw new Error('history step is stale');
  if (Object.keys(request.revisions).length !== frame.scopeIds.length)
    throw new Error('history revision is stale');
  for (const scope of frame.scopeIds) {
    const book = state.books.get(sessionId)?.get(scope);
    if (
      book?.revision !== request.revisions[scope] ||
      book?.[stack].at(-1)?.frameId !== frame.frameId
    )
      throw new Error('history revision is stale');
  }
  return frame;
}
export function moveHistoryFrame(
  sessionId: string,
  frame: HistoryFrame,
  from: 'undo' | 'redo',
  nextEdit?: SessionEdit,
): void {
  if (frame.edit.kind !== 'fieldworkBatch') touchActivity(frame.scopeIds);
  if (nextEdit) frame.edit = nextEdit;
  frame.mergeable = false;
  for (const scope of frame.scopeIds) {
    const book = historyBook(sessionId, scope);
    if (book[from].at(-1)?.frameId !== frame.frameId) throw new Error('history step is stale');
    book[from].pop();
    // Source and lifecycle replays advance the counter even when they restore the original content.
    if (
      activityDatabase &&
      scope.startsWith('manuscript/') &&
      [
        'attachMedia',
        'retime',
        'detachMedia',
        'sourceAlignmentComplete',
        'mediaLifecycle',
        'manuscriptLifecycle',
        'manuscriptCreate',
      ].includes(frame.edit.kind)
    ) {
      const id = scope.slice(11);
      const row = activityDatabase
        .prepare('SELECT lifecycle_generation FROM manuscripts WHERE id=?')
        .get(id) as { lifecycle_generation: number } | undefined;
      if (row) {
        for (let i = book[from].length - 1; i >= 0; i--) {
          const prior = book[from][i]!.edit;
          if (prior.kind === 'retime') {
            prior.undo.manuscriptGeneration = row.lifecycle_generation;
            break;
          }
          if (prior.kind === 'manuscriptCreate') {
            prior.undo.lifecycleGeneration = row.lifecycle_generation;
            break;
          }
          if (prior.kind === 'mediaLifecycle' || prior.kind === 'manuscriptLifecycle') {
            const expected = from === 'undo' ? prior.undo.after : prior.undo.before;
            const linked = expected.linked.find((item) => item.id === id);
            if (linked) linked.lifecycle_generation = row.lifecycle_generation;
            break;
          }
        }
      }
    }
    book[from === 'undo' ? 'redo' : 'undo'].push(frame);
    book.revision += 1;
  }
}
export function dropHistoryFrame(
  sessionId: string,
  scope: HistoryScope,
  stack: 'undo' | 'redo',
): boolean {
  const frame = readHistory().books.get(sessionId)?.get(scope)?.[stack].at(-1);
  if (!frame) return false;
  removeFrames(sessionId, new Set([frame.frameId]));
  return true;
}
/** Each stack ends at the nearest missing shared step, including transitive dependencies. */
export function interruptHistory(
  sessionId: string,
  scopes: readonly HistoryScope[],
  method: string,
): void {
  if (scopes.length === 0) return;
  const state = editHistory();
  const books = state.books.get(sessionId);
  const affected = new Set(scopes);
  for (const direction of ['undo', 'redo'] as const) {
    const pending = scopes.map((scope) => ({
      scope,
      end: books?.get(scope)?.[direction].length ?? 0,
    }));
    const cuts = new Map<HistoryScope, number>();
    for (const { scope, end } of pending) {
      const start = cuts.get(scope) ?? 0;
      if (end <= start) continue;
      cuts.set(scope, end);
      const stack = books!.get(scope)![direction];
      for (const frame of stack.slice(start, end)) {
        for (const peer of frame.scopeIds) {
          if (peer === scope) continue;
          const index = books?.get(peer)?.[direction].indexOf(frame) ?? -1;
          if (index < 0) throw new Error('shared history step is missing');
          pending.push({ scope: peer, end: index + 1 });
        }
      }
    }
    for (const [scope, count] of cuts) {
      const removed = books!.get(scope)![direction].splice(0, count);
      if (direction === 'redo')
        for (const frame of removed) releaseProofRedo(frame, afterHistoryCommit);
      affected.add(scope);
      state.redoSweepDue = true;
    }
  }
  for (const scope of affected) {
    const book = historyBook(sessionId, scope);
    book.revision += 1;
    book.interruption = { method, scopes: [...affected], revision: book.revision };
  }
  const last = state.lastManuscript.get(sessionId);
  if (last !== undefined && scopes.includes(manuscriptScope(last)))
    state.lastManuscript.delete(sessionId);
}

export function clearHistory(sessionId?: string): void {
  const state = editHistory();
  for (const [id, session] of state.books) {
    if (sessionId !== undefined && id !== sessionId) continue;
    for (const book of session.values()) {
      if (book.undo.length > 0 || book.redo.length > 0) state.redoSweepDue = true;
      delete book.interruption;
      book.undo = [];
      for (const frame of book.redo) releaseProofRedo(frame, afterHistoryCommit);
      book.redo = [];
      book.revision += 1;
    }
    state.lastManuscript.delete(id);
  }
}

/** A history consumer can require an asset record even when another record owns the same bytes. */
export function sessionHeldAssetId(assetId: string): boolean {
  for (const books of readCommittedHistory().books.values())
    for (const book of books.values())
      for (const { edit } of [...book.undo, ...book.redo]) {
        if (
          edit.kind === 'fieldworkBatch' &&
          edit.undo.targets.some(
            (target) => target.material.target.kind === 'asset' && target.id === assetId,
          )
        )
          return true;
        if (
          edit.kind === 'attachMedia' &&
          [edit.undo.beforeAssetId, edit.undo.afterAssetId].includes(assetId)
        )
          return true;
        if (
          edit.kind === 'participant' &&
          [edit.undo.before, edit.undo.after].some(
            (state) => state?.data.evidence.some((entry) => entry.assetId === assetId) === true,
          )
        )
          return true;
        if (edit.kind === 'detachMedia' && edit.undo.assetId === assetId) return true;
        if (
          (edit.kind === 'sourceAlignment' || edit.kind === 'sourceAlignmentComplete') &&
          (edit.undo.originalAssetId === assetId || edit.undo.targetAssetId === assetId)
        )
          return true;
      }
  return false;
}
