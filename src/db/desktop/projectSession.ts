import { observeOperation } from './operationTelemetry';
import { readCommittedHistory } from './sessionHistory';
import { sweepExpiredProjectAssets } from './projectAssetPurge';
import { resetAssetPreviews } from './projectAssetPreviews';
import { randomUUID } from 'node:crypto';
import { resetAssetCandidates } from './projectAssetCandidates';
import { resetExchangePathGrants } from '../../desktop/exchangePathGrant';
import { releaseDesktopMediaSession } from '../../desktop/skeleton/desktopMediaGrant';
import { isAllowedProjectFolder } from '../../desktop/skeleton/desktopSecurity';
import { saveDailyProjectBackup } from './dailyBackup';
import { openProject, type DesktopProject } from './openProject';
import { ensureProjectIdentity } from './projectIdentity';
import {
  attachmentSweepSettled,
  attachmentSweepPending,
  sweepUnheldAttachments,
  type AttachmentTrash,
} from './attachments';
import { detachRecordingTextParents } from './recordingTarget';
import { bindSessionEdit, expireSessionEdit } from './sessionEdit';
import {
  projectWriteBarrierActive,
  resetSourceAlignmentBackupSessionState,
} from './sourceAlignmentBackup';

type Session = {
  id: string;
  folder: string;
  project: DesktopProject;
  closing?: true;
};

let current: Session | undefined;
let sessionEpoch = 0;
let closedSession: string | null = null;

/** The UUID is a receipt for the last explicit close, never a folder or project identity. */
export function lastClosedDesktopSession() {
  return closedSession;
}

export function desktopSessionLeaseLost() {
  try {
    return current?.project.leaseLost() === true;
  } catch {
    // A transient storage error must not bypass normal discard confirmation.
    return false;
  }
}

export function desktopSessionClosing() {
  return current?.closing === true;
}

export function desktopSessionBusy(sessionId: string) {
  const { db } = requireDesktopSession(sessionId);
  return (
    attachmentSweepPending() ||
    projectWriteBarrierActive(sessionId) ||
    db.inTransaction ||
    db.prepare("SELECT 1 FROM model_runs WHERE status='running' LIMIT 1").get() !== undefined
  );
}

export function beginDesktopSessionClose(sessionId: string) {
  if (current?.id !== sessionId) throw new Error('project session expired');
  current.closing = true;
}

function assertAvailable() {
  if (current?.closing) throw new Error('project session closing');
}

/** Includes open/close cycles that return to an empty session while an async request waits. */
export function desktopSessionEpoch(): number {
  return sessionEpoch;
}

export type OpenDesktopSessionResult = {
  sessionId: string;
  /** Set when the open-time daily backup was skipped so a valid project can still open (#405). */
  backupSkipped?: string;
};

export { observedOpenDesktopSession as openDesktopSession };
function observedOpenDesktopSession(
  ...args: Parameters<typeof openDesktopSession>
): OpenDesktopSessionResult {
  return observeOperation('project.open', null, () => openDesktopSession(...args));
}

function openDesktopSession(
  folder: string,
  allowed: readonly string[],
  backup?: { dir: string; now?: Date },
  fieldValues?: Record<string, unknown>,
): OpenDesktopSessionResult {
  assertAvailable();
  if (!isAllowedProjectFolder(folder, allowed)) throw new Error('project folder refused');
  const previous = current;
  resetAssetPreviews();
  resetAssetCandidates();
  if (previous) observeOperation('project.close', null, () => previous.project.close('retire'));
  sessionEpoch += 1;
  current = undefined;
  if (previous !== undefined) releaseDesktopMediaSession(previous.id);
  expireSessionEdit();
  resetSourceAlignmentBackupSessionState();
  const project = openProject(folder);
  try {
    ensureProjectIdentity(project.db, folder, fieldValues);
    detachRecordingTextParents(project.db);
  } catch (error) {
    project.close('retire');
    throw error;
  }
  const backupSkipped = skippedBackup(project, folder, backup);
  const id = randomUUID();
  sessionEpoch += 1;
  current = { id, folder, project };
  closedSession = null;
  bindSessionEdit(id);
  return backupSkipped === undefined ? { sessionId: id } : { sessionId: id, backupSkipped };
}

/** Opens the folder before closing the live session. A failed prepare leaves that session in place. */
export { observedOpenPreparedDesktopSession as openPreparedDesktopSession };
function observedOpenPreparedDesktopSession(
  ...args: Parameters<typeof openPreparedDesktopSession>
): OpenDesktopSessionResult {
  return observeOperation('project.open', null, () => openPreparedDesktopSession(...args));
}

function openPreparedDesktopSession(
  folder: string,
  allowed: readonly string[],
  backup?: { dir: string; now?: Date },
  expectedProjectId?: string,
): OpenDesktopSessionResult {
  assertAvailable();
  if (!isAllowedProjectFolder(folder, allowed)) throw new Error('project folder refused');
  const prepared = openProject(folder, undefined, expectedProjectId);
  try {
    ensureProjectIdentity(prepared.db, folder);
    detachRecordingTextParents(prepared.db);
  } catch (error) {
    prepared.close('retire');
    throw error;
  }
  const backupSkipped = skippedBackup(prepared, folder, backup);
  const previous = current;
  const id = randomUUID();
  // Refuse a real database-close failure before publishing the new session.
  // Once disconnected, a retryable old lock cannot veto the switch.
  try {
    expireSessionEdit();
    resetSourceAlignmentBackupSessionState();
    resetAssetPreviews();
    resetAssetCandidates();
    if (previous) observeOperation('project.close', null, () => previous.project.close('retire'));
  } catch (error) {
    prepared.close('retire');
    throw error;
  }
  sessionEpoch += 1;
  current = { id, folder, project: prepared };
  closedSession = null;
  bindSessionEdit(id);
  if (previous !== undefined) releaseDesktopMediaSession(previous.id);
  return backupSkipped === undefined ? { sessionId: id } : { sessionId: id, backupSkipped };
}

function skippedBackup(
  project: DesktopProject,
  folder: string,
  backup: { dir: string; now?: Date } | undefined,
): string | undefined {
  if (backup === undefined) return undefined;
  try {
    // now stays off IPC. A session that stays open does not write another day.
    saveDailyProjectBackup({
      db: project.db,
      folder,
      backupDir: backup.dir,
      ...(backup.now === undefined ? {} : { now: backup.now }),
    });
    return undefined;
  } catch (error) {
    // Daily backup must not block opening a valid project (oversized / missing media / bad dir).
    return error instanceof Error ? error.message : 'daily backup failed';
  }
}

export function abandonDesktopSession(): string | null {
  const id = current?.id ?? null;
  if (current === undefined) return null;
  const project = current.project;
  observeOperation('project.close', null, () => project.close());
  resetAssetPreviews();
  resetAssetCandidates();
  sessionEpoch += 1;
  current = undefined;
  expireSessionEdit();
  resetSourceAlignmentBackupSessionState();
  return id;
}

export function closeDesktopSession(sessionId: string): void {
  if (current?.id !== sessionId) return;
  const project = current.project;
  observeOperation('project.close', null, () => project.close());
  resetAssetPreviews();
  resetAssetCandidates();
  resetExchangePathGrants();
  releaseDesktopMediaSession(sessionId);
  sessionEpoch += 1;
  current = undefined;
  closedSession = sessionId;
  expireSessionEdit();
  resetSourceAlignmentBackupSessionState(sessionId);
}

export function requireDesktopSession(sessionId: string): DesktopProject {
  assertAvailable();
  if (current?.id !== sessionId) throw new Error('project session expired');
  return current.project;
}

export function liveDesktopSession(): { sessionId: string; folder: string } | null {
  return current === undefined ? null : { sessionId: current.id, folder: current.folder };
}

export function desktopSessionFolder(sessionId: string): string {
  assertAvailable();
  if (current?.id !== sessionId) throw new Error('project session expired');
  return current.folder;
}

export function reopenDesktopSession(sessionId: string): void {
  const folder = desktopSessionFolder(sessionId);
  requireDesktopSession(sessionId).close();
  resetAssetPreviews();
  resetAssetCandidates();
  sessionEpoch += 1;
  current = undefined;
  try {
    // This refresh keeps history. Only the redo files owned by this live
    // session may survive its normal startup sweep.
    const held = new Set<string>();
    for (const book of readCommittedHistory().books.get(sessionId)?.values() ?? []) {
      for (const { edit } of book.redo)
        if (edit.kind === 'participant')
          for (const item of edit.undo.imports) if (item.redo) held.add(item.redo.relpath);
    }
    const project = openProject(folder, undefined, undefined, held);
    try {
      detachRecordingTextParents(project.db);
    } catch (error) {
      project.close('retire');
      throw error;
    }
    sessionEpoch += 1;
    current = { id: sessionId, folder, project };
  } catch (error) {
    expireSessionEdit();
    throw error;
  }
}

/** Book is already empty. Pending files that undo no longer cites can leave. */
export async function expireAndSweepAttachments(
  trash: AttachmentTrash,
  expectedSessionId?: string,
): Promise<void> {
  await attachmentSweepSettled();
  const live = current;
  if (expectedSessionId !== undefined && live?.id !== expectedSessionId)
    throw new Error('project session expired');
  if (live?.closing && expectedSessionId === undefined) return;
  expireSessionEdit();
  if (live === undefined || live.project.leaseLost()) return;
  await sweepUnheldAttachments(live.project.db, live.folder, trash);
}

/** Crash recovery: the new process has no undo book, so pending files are unheld. */
export async function sweepCurrentAttachments(trash: AttachmentTrash): Promise<void> {
  const live = current;
  if (live === undefined) return;
  const epoch = sessionEpoch;
  await sweepUnheldAttachments(live.project.db, live.folder, trash);
  if (sessionEpoch === epoch)
    await sweepExpiredProjectAssets(
      live.project.db,
      live.folder,
      live.id,
      trash,
      () => sessionEpoch === epoch,
    );
}

export function resetDesktopSessions(): void {
  closedSession = null;
  current?.project.close();
  resetAssetPreviews();
  resetAssetCandidates();
  sessionEpoch += 1;
  current = undefined;
  expireSessionEdit();
  resetSourceAlignmentBackupSessionState();
}
