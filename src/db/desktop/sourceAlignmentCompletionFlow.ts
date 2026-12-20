import { randomUUID } from 'node:crypto';
import { callDesktopSessionWithVerifiedFiles } from './desktopCall';
import { hasFieldDelivery, inspectEditReceipt } from './editReceipts';
import type { Manuscript } from './manuscripts';
import {
  assertInteractions,
  type SourceAlignmentBackupResult,
  type SourceAlignmentPreview,
} from './manuscriptSourceAlignment';
import { desktopSessionFolder, requireDesktopSession } from './projectSession';
import {
  createSourceAlignmentBackup,
  computeBackupFailureDigest,
  readSourceAlignmentBackupFailure,
  recordSourceAlignmentBackupFailure,
  validateSessionBackupWaiver,
  withProjectWriteBarrier,
} from './sourceAlignmentBackup';

export interface CompleteSourceAlignmentWithBackupInput {
  sessionId: string;
  backupDir: string;
  operationId: string;
  manuscriptId: string;
  alignmentId: string;
  expectedRevision: number;
  confirmedDigest: string;
  excludedUntimedIds?: string[];
  waiver?: { attemptId: string; failureDigest: string };
  probeMediaDuration?: (file: string) => Promise<number>;
  signal?: AbortSignal;
  /** Test seam forwarded to createSourceAlignmentBackup. */
  beforePublishHook?: (stagingDir: string) => Promise<void> | void;
}

export type CompleteSourceAlignmentWithBackupOutcome =
  | {
      status: 'completed';
      result: Manuscript & { backup: SourceAlignmentBackupResult };
      /** Older backups could not be pruned; extra copies remain on disk. */
      rotationIncomplete?: true;
    }
  | {
      status: 'backup-failed';
      operationId: string;
      attemptId: string;
      previewDigest: string;
      failureDigest: string;
      message: string;
    };

function completionReceiptPayload(
  input: CompleteSourceAlignmentWithBackupInput,
  confirmedDigest: string,
  backup: SourceAlignmentBackupResult,
): Record<string, unknown> {
  return {
    manuscriptId: input.manuscriptId,
    alignmentId: input.alignmentId,
    expectedRevision: input.expectedRevision,
    confirmedDigest,
    backup,
    ...(input.excludedUntimedIds !== undefined
      ? { excludedUntimedIds: input.excludedUntimedIds }
      : {}),
  };
}

/**
 * Orchestrates ADR-0174 §4 pre-deletion backup + completion under one project write barrier:
 * 1. Inspect existing edit receipt first (unknown outcome -> never re-backup or re-delete).
 * 2. Recompute preview and verify confirmedDigest.
 * 3. If physical deletes exist, either verify session-bound waiver or run pre-delete backup.
 * 4. On backup failure, release barrier and return structured failure for explicit user waiver.
 * 5. Still holding the barrier, run completeSourceAlignment (which re-verifies digest inside SQLite tx).
 */
export async function completeSourceAlignmentWithBackup(
  input: CompleteSourceAlignmentWithBackupInput,
): Promise<CompleteSourceAlignmentWithBackupOutcome> {
  assertInteractions();
  return withProjectWriteBarrier(input.sessionId, async () => {
    const project = requireDesktopSession(input.sessionId);
    const folder = desktopSessionFolder(input.sessionId);

    // 1. Check receipt first: if this operationId already committed, never re-backup or re-delete.
    // The same operationId with a different intent is rejected, never replayed.
    if (hasFieldDelivery(project.db, input.operationId)) throw new Error('operation id conflict');
    const existing = project.db
      .prepare('SELECT result_json AS resultJson FROM edit_receipts WHERE operation_id = ?')
      .get(input.operationId) as { resultJson: string } | undefined;
    if (existing !== undefined) {
      const stored = JSON.parse(existing.resultJson) as Manuscript & {
        backup: SourceAlignmentBackupResult;
      };
      const replay = inspectEditReceipt(project.db, {
        operationId: input.operationId,
        kind: 'sourceAlignmentComplete',
        payload: completionReceiptPayload(input, input.confirmedDigest, stored.backup),
      });
      if (replay.status !== 'committed') throw new Error('operation id conflict');
      return { status: 'completed', result: stored };
    }

    // 2. Preview under barrier and verify digest before any backup work.
    const preview = (await callDesktopSessionWithVerifiedFiles(
      input.sessionId,
      'manuscripts.previewSourceAlignmentCompletion',
      {
        manuscriptId: input.manuscriptId,
        alignmentId: input.alignmentId,
        expectedRevision: input.expectedRevision,
        excludedUntimedIds: input.excludedUntimedIds,
      },
      undefined,
      undefined,
      () => true,
      input.probeMediaDuration,
    )) as SourceAlignmentPreview;
    if (preview.hasTimeDraft) throw new Error('manuscript has a time draft');
    if (preview.previewDigest !== input.confirmedDigest) {
      throw new Error('source alignment preview is stale');
    }
    if (!preview.plan.valid) throw new Error('source alignment plan is invalid');
    if (!preview.plan.confirmable) throw new Error('source alignment has no timed text to confirm');

    // 3. Determine backup result (not-required, waived, or newly verified backup).
    let backup: SourceAlignmentBackupResult;
    let rotationIncomplete = false;
    if (!preview.backupRequired) {
      backup = { state: 'not-required' };
    } else if (input.waiver !== undefined) {
      const waived: Extract<SourceAlignmentBackupResult, { state: 'waived' }> = {
        state: 'waived',
        operationId: input.operationId,
        previewDigest: preview.previewDigest,
        attemptId: input.waiver.attemptId,
        failureDigest: input.waiver.failureDigest,
      };
      if (!validateSessionBackupWaiver(input.sessionId, waived)) {
        throw new Error('source alignment backup waiver is invalid or expired');
      }
      backup = waived;
    } else {
      const attemptId = randomUUID();
      try {
        backup = await createSourceAlignmentBackup({
          db: project.db,
          folder,
          backupDir: input.backupDir,
          sessionId: input.sessionId,
          operationId: input.operationId,
          alignmentId: input.alignmentId,
          expectedRevision: input.expectedRevision,
          previewDigest: preview.previewDigest,
          attemptId,
          ...(input.signal ? { signal: input.signal } : {}),
          ...(input.beforePublishHook ? { beforePublishHook: input.beforePublishHook } : {}),
          onRotationIncomplete: () => {
            rotationIncomplete = true;
          },
        });
      } catch (error) {
        let recorded = readSourceAlignmentBackupFailure(input.sessionId, input.operationId);
        const message =
          recorded?.message ?? (error instanceof Error ? error.message : String(error));
        if (!recorded) {
          // Failures before the backup's own try block (e.g. unwritable pool dir) must still be waivable.
          recorded = {
            operationId: input.operationId,
            attemptId,
            previewDigest: preview.previewDigest,
            failureDigest: computeBackupFailureDigest(message),
            message,
          };
          recordSourceAlignmentBackupFailure(input.sessionId, recorded);
        }
        return {
          status: 'backup-failed',
          operationId: input.operationId,
          attemptId: recorded.attemptId,
          previewDigest: preview.previewDigest,
          failureDigest: recorded.failureDigest,
          message,
        };
      }
    }

    // 4. Still holding the barrier, execute completion transaction (re-verifies digest & files).
    const args: Record<string, unknown> = {
      manuscriptId: input.manuscriptId,
      alignmentId: input.alignmentId,
      expectedRevision: input.expectedRevision,
      operationId: input.operationId,
      confirmedDigest: preview.previewDigest,
      backup,
      ...(input.excludedUntimedIds !== undefined
        ? { excludedUntimedIds: input.excludedUntimedIds }
        : {}),
    };
    const inspect = inspectEditReceipt(project.db, {
      operationId: input.operationId,
      kind: 'sourceAlignmentComplete',
      payload: completionReceiptPayload(input, preview.previewDigest, backup),
    });
    if (inspect.status === 'conflict') throw new Error('operation id conflict');
    if (inspect.status === 'committed') {
      return {
        status: 'completed',
        result: inspect.result as Manuscript & { backup: SourceAlignmentBackupResult },
      };
    }

    const result = (await callDesktopSessionWithVerifiedFiles(
      input.sessionId,
      'manuscripts.completeSourceAlignment',
      args,
      undefined,
      undefined,
      () => true,
      input.probeMediaDuration,
    )) as Manuscript & { backup: SourceAlignmentBackupResult };
    return {
      status: 'completed',
      result,
      ...(rotationIncomplete ? { rotationIncomplete: true as const } : {}),
    };
  });
}
