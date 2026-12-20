import { readCommittedHistory } from './sessionHistory';
import { sweepExpiredProjectAssets } from './projectAssetPurge';
import { resetAssetPreviews } from './projectAssetPreviews';
import { randomUUID } from 'node:crypto';
import { resetAssetCandidates } from './projectAssetCandidates';
import { resetRestoredProjectGrant } from '../../desktop/restoredProjectGrant';
import { releaseDesktopMediaSession } from '../../desktop/skeleton/desktopMediaGrant';
import { isAllowedProjectFolder } from '../../desktop/skeleton/desktopSecurity';
import { saveDailyProjectBackup } from './dailyBackup';
import { openProject, type DesktopProject } from './openProject';
import { ensureProjectIdentity } from './projectIdentity';
import {
  attachmentSweepSettled,
  sweepUnheldAttachments,
  type AttachmentTrash,
} from './attachments';
import { detachRecordingTextParents } from './recordingTarget';
import { bindSessionEdit, expireSessionEdit } from './sessionEdit';
import { resetSourceAlignmentBackupSessionState } from './sourceAlignmentBackup';

type Session = {
  id: string;
  folder: string;
  project: DesktopProject;
};

let current: Session | undefined;
let sessionEpoch = 0;

/** Includes open/close cycles that return to an empty session while an async request waits. */
export function desktopSessionEpoch(): number {
  return sessionEpoch;
}

export type OpenDesktopSessionResult = {
  sessionId: string;
  /** Set when the open-time daily backup was skipped so a valid project can still open (#405). */
  backupSkipped?: string;
};

export function openDesktopSession(
  folder: string,
  allowed: readonly string[],
  backup?: { dir: string; now?: Date },
  fieldValues?: Record<string, unknown>,
): OpenDesktopSessionResult {
  if (!isAllowedProjectFolder(folder, allowed)) throw new Error('project folder refused');
  const previous = current;
  resetAssetPreviews();
  resetAssetCandidates();
  sessionEpoch += 1;
  current = undefined;
  previous?.project.close();
  if (previous !== undefined) releaseDesktopMediaSession(previous.id);
  expireSessionEdit();
  resetRestoredProjectGrant();
  resetSourceAlignmentBackupSessionState();
  const project = openProject(folder);
  try {
    ensureProjectIdentity(project.db, folder, fieldValues);
    detachRecordingTextParents(project.db);
  } catch (error) {
    project.close();
    throw error;
  }
  const backupSkipped = skippedBackup(project, folder, backup);
  const id = randomUUID();
  sessionEpoch += 1;
  current = { id, folder, project };
  bindSessionEdit(id);
  return backupSkipped === undefined ? { sessionId: id } : { sessionId: id, backupSkipped };
}

/** Opens the folder before closing the live session. A failed prepare leaves that session in place. */
export function openPreparedDesktopSession(
  folder: string,
  allowed: readonly string[],
  backup?: { dir: string; now?: Date },
  expectedProjectId?: string,
): OpenDesktopSessionResult {
  if (!isAllowedProjectFolder(folder, allowed)) throw new Error('project folder refused');
  const prepared = openProject(folder, undefined, expectedProjectId);
  try {
    ensureProjectIdentity(prepared.db, folder);
    detachRecordingTextParents(prepared.db);
  } catch (error) {
    prepared.close();
    throw error;
  }
  const backupSkipped = skippedBackup(prepared, folder, backup);
  const previous = current;
  expireSessionEdit();
  resetRestoredProjectGrant();
  resetSourceAlignmentBackupSessionState();
  const id = randomUUID();
  resetAssetPreviews();
  resetAssetCandidates();
  sessionEpoch += 1;
  current = { id, folder, project: prepared };
  bindSessionEdit(id);
  if (previous !== undefined) {
    previous.project.close();
    releaseDesktopMediaSession(previous.id);
  }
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
  current.project.close();
  resetAssetPreviews();
  resetAssetCandidates();
  sessionEpoch += 1;
  current = undefined;
  expireSessionEdit();
  resetRestoredProjectGrant();
  resetSourceAlignmentBackupSessionState();
  return id;
}

export function closeDesktopSession(sessionId: string): void {
  if (current?.id !== sessionId) return;
  current.project.close();
  resetAssetPreviews();
  resetAssetCandidates();
  sessionEpoch += 1;
  current = undefined;
  expireSessionEdit();
  resetRestoredProjectGrant();
  resetSourceAlignmentBackupSessionState(sessionId);
}

export function requireDesktopSession(sessionId: string): DesktopProject {
  if (current?.id !== sessionId) throw new Error('project session expired');
  return current.project;
}

export function liveDesktopSession(): { sessionId: string; folder: string } | null {
  return current === undefined ? null : { sessionId: current.id, folder: current.folder };
}

export function desktopSessionFolder(sessionId: string): string {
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
      project.close();
      throw error;
    }
    sessionEpoch += 1;
    current = { id: sessionId, folder, project };
  } catch (error) {
    expireSessionEdit();
    resetRestoredProjectGrant();
    throw error;
  }
}

/** Book is already empty. Pending files that undo no longer cites can leave. */
export async function expireAndSweepAttachments(trash: AttachmentTrash): Promise<void> {
  await attachmentSweepSettled();
  const live = current;
  expireSessionEdit();
  if (live === undefined) return;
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
  current?.project.close();
  resetAssetPreviews();
  resetAssetCandidates();
  sessionEpoch += 1;
  current = undefined;
  expireSessionEdit();
  resetRestoredProjectGrant();
  resetSourceAlignmentBackupSessionState();
}
