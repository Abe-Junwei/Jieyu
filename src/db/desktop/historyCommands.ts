import { beginSourceReplay } from './manuscriptDirectTextHistory';
import { historyPath, type HistoryJumpRequest, type HistoryTarget } from './historyJump';
import { retargetEditAssetHistory } from './projectAssetHistory';
import { metadataScope, retargetMetadataHistory } from './projectMetadata';
import type Database from 'better-sqlite3';
import { getProjectIdentity } from './projectIdentity';
import { withEditReceipt } from './editReceipts';
import { applyUndo, applyRedo, retargetGeneration, StaleEditError } from './sessionEdit';
import {
  historyState,
  editHistory,
  readHistory,
  dropHistoryFrame,
  type HistoryFrame,
  requireHistoryFrame,
  moveHistoryFrame,
  type HistoryRequest,
  type HistoryScope,
} from './sessionHistory';

type SqliteDatabase = InstanceType<typeof Database>;
function assertScope(db: SqliteDatabase, scope: HistoryScope): void {
  const slash = scope.indexOf('/');
  const id = scope.slice(slash + 1);
  if (scope.startsWith('project/')) {
    if (getProjectIdentity(db)?.id !== id) throw new Error('history project is missing');
  } else if (db.prepare('SELECT id FROM manuscripts WHERE id=?').get(id) === undefined) {
    throw new Error('history manuscript is missing');
  }
}
export function readSessionHistory(db: SqliteDatabase, sessionId: string, scope: HistoryScope) {
  assertScope(db, scope);
  return historyState(sessionId, scope);
}
export function replaySessionHistory(
  db: SqliteDatabase,
  sessionId: string,
  input: HistoryRequest & { operationId: string },
  direction: 'undo' | 'redo',
) {
  return withEditReceipt(
    db,
    {
      operationId: input.operationId,
      kind: direction === 'undo' ? 'historyUndo' : 'historyRedo',
      payload: { ...input },
      manuscriptId: () =>
        input.scopeId.startsWith('manuscript/') ? input.scopeId.slice(11) : null,
    },
    () => {
      const frame = requireHistoryFrame(sessionId, input, direction);
      const value = replayStep(db, sessionId, frame, direction);
      return { frameId: frame.frameId, value, state: historyState(sessionId, input.scopeId) };
    },
  );
}

function replayStep(
  db: SqliteDatabase,
  sessionId: string,
  frame: HistoryFrame,
  direction: 'undo' | 'redo',
) {
  for (const scope of frame.scopeIds) assertScope(db, scope);
  try {
    const finish = beginSourceReplay(db, sessionId, frame, direction);
    const next =
      direction === 'undo'
        ? {
            value: applyUndo(db, frame.edit, { sessionId, frameId: frame.frameId }),
            edit: frame.edit,
          }
        : applyRedo(db, frame.edit, { sessionId, frameId: frame.frameId });
    moveHistoryFrame(sessionId, frame, direction, next.edit);
    finish?.();
    if (
      frame.edit.kind === 'metadata' ||
      frame.edit.kind === 'fieldValue' ||
      frame.edit.kind === 'fieldDefinition'
    )
      retargetMetadataHistory(
        db,
        sessionId,
        frame.edit.kind === 'metadata' ? frame.edit.undo.after.map(metadataScope) : frame.scopeIds,
      );
    retargetEditAssetHistory(db, sessionId, next.edit);
    for (const scope of frame.scopeIds) {
      if (scope.startsWith('manuscript/'))
        retargetGeneration(db, sessionId, scope.slice(11), next.edit.kind);
    }
    return next.value;
  } catch (error) {
    if (error instanceof Error && error.message.endsWith('is stale'))
      throw new StaleEditError(error.message);
    throw error;
  }
}

export interface JumpBlocked {
  status: 'blocked';
  reason: 'shared' | 'stale' | 'alignment' | 'proofReferenced' | 'filenameConflict';
  scopeId: HistoryScope;
  frameId: string;
  safeSteps: number;
  safeTarget: HistoryTarget | null;
}

export class HistoryBlockedError extends Error {
  constructor(readonly result: JumpBlocked) {
    super('history jump blocked');
  }
}

export function jumpHistory(
  db: SqliteDatabase,
  sessionId: string,
  epoch: number,
  input: HistoryJumpRequest & { operationId: string },
):
  | JumpBlocked
  | {
      status: 'committed' | 'unchanged';
      moved: number;
      target: HistoryTarget;
      revisions: Record<string, number>;
    } {
  assertScope(db, input.scopeId);
  const { frames, scopes, direction } = historyPath(
    readHistory().books.get(sessionId),
    epoch,
    input,
  );
  if (frames.length === 0)
    return { status: 'unchanged', moved: 0, target: input.target, revisions: input.revisions };
  return withEditReceipt(
    db,
    {
      operationId: input.operationId,
      kind: 'historyJump',
      payload: { ...input },
      manuscriptId: () =>
        input.scopeId.startsWith('manuscript/') ? input.scopeId.slice(11) : null,
    },
    () => {
      const books = editHistory().books.get(sessionId)!;
      for (const [index, step] of frames.entries()) {
        const frame = books.get(input.scopeId)![direction].at(-1);
        if (!frame || frame.frameId !== step.frameId) throw new Error('history step is stale');
        const blocked = (reason: JumpBlocked['reason'], scopeId: HistoryScope) => {
          const previous = books.get(input.scopeId)!.undo.at(-1);
          return new HistoryBlockedError({
            status: 'blocked',
            reason,
            scopeId,
            frameId: frame.frameId,
            safeSteps: index,
            safeTarget:
              index === 0
                ? null
                : previous
                  ? { kind: 'after', frameId: previous.frameId }
                  : { kind: 'initial' },
          });
        };
        for (const scope of frame.scopeIds) {
          if (books.get(scope)?.[direction].at(-1) !== frame) throw blocked('shared', scope);
        }
        if (frame.edit.kind === 'sourceAlignment') throw blocked('alignment', input.scopeId);
        try {
          replayStep(db, sessionId, frame, direction);
        } catch (error) {
          if (error instanceof Error && error.message === 'participant proof referenced')
            throw blocked('proofReferenced', input.scopeId);
          if (error instanceof Error && error.message === 'naming filename conflict')
            throw blocked('filenameConflict', input.scopeId);
          if (error instanceof StaleEditError) throw blocked('stale', input.scopeId);
          throw error;
        }
      }
      return {
        status: 'committed' as const,
        moved: frames.length,
        target: input.target,
        revisions: Object.fromEntries(
          [...scopes].map((scope) => [scope, books.get(scope)!.revision]),
        ),
      };
    },
  );
}

export type HistoryDropRequest = HistoryRequest & { epoch: number; direction: 'undo' | 'redo' };
export function staleHistoryStep(
  sessionId: string,
  epoch: number,
  scopeId: HistoryScope,
  direction: HistoryDropRequest['direction'],
): HistoryDropRequest | null {
  const books = readHistory().books.get(sessionId);
  const frame = books?.get(scopeId)?.[direction].at(-1);
  if (!books || !frame || frame.edit.kind === 'sourceAlignment') return null;
  const revisions: Record<string, number> = {};
  for (const scope of frame.scopeIds) {
    const book = books.get(scope);
    if (!book || book[direction].at(-1) !== frame) return null;
    revisions[scope] = book.revision;
  }
  return { scopeId, direction, epoch, frameId: frame.frameId, revisions };
}

export function dropHistory(sessionId: string, epoch: number, input: HistoryDropRequest) {
  if (input.epoch !== epoch) throw new Error('history session is stale');
  const frame = requireHistoryFrame(sessionId, input, input.direction);
  if (frame.edit.kind === 'sourceAlignment')
    throw new Error('manuscript source alignment is pending');
  return dropHistoryFrame(sessionId, input.scopeId, input.direction);
}
