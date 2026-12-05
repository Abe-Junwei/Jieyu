import { retargetAssetHistory } from './projectAssetHistory';
import { retargetMetadataHistory } from './projectMetadata';
import type Database from 'better-sqlite3';
import { getProjectIdentity } from './projectIdentity';
import { withEditReceipt } from './editReceipts';
import { applyUndo, applyRedo, retargetGeneration, StaleEditError } from './sessionEdit';
import {
  historyState,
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
      for (const scope of frame.scopeIds) assertScope(db, scope);
      try {
        const next =
          direction === 'undo'
            ? { value: applyUndo(db, frame.edit), edit: frame.edit }
            : applyRedo(db, frame.edit);
        moveHistoryFrame(sessionId, frame, direction, next.edit);
        if (frame.edit.kind === 'metadata') retargetMetadataHistory(db, sessionId, frame.scopeIds);
        if (frame.edit.kind === 'projectAsset')
          retargetAssetHistory(db, sessionId, frame.edit.undo.id);
        for (const scope of frame.scopeIds) {
          if (scope.startsWith('manuscript/')) retargetGeneration(db, sessionId, scope.slice(11));
        }
        return {
          frameId: frame.frameId,
          value: next.value,
          state: historyState(sessionId, input.scopeId),
        };
      } catch (error) {
        if (error instanceof Error && error.message.endsWith('is stale'))
          throw new StaleEditError(error.message);
        throw error;
      }
    },
  );
}
