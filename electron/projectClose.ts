import {
  beginDesktopSessionClose,
  closeDesktopSession,
  desktopSessionBusy,
  desktopSessionClosing,
  desktopSessionEpoch,
  expireAndSweepAttachments,
  lastClosedDesktopSession,
  liveDesktopSession,
} from '../src/db/desktop/projectSession';
import { attachmentSweepSettled, type AttachmentTrash } from '../src/db/desktop/attachments';
import { readCommittedHistory } from '../src/db/desktop/sessionHistory';
import type { ProjectCloseInspection, ProjectCloseResult } from '../src/desktop/projectReadHost';
import { releaseDesktopMediaSession } from '../src/desktop/skeleton/desktopMediaGrant';
import { stopLocalWhisper } from '../src/desktop/localWhisper';
import { resetProjectTranscriptions } from '../src/desktop/projectTranscription';
import { stopProjectMedia } from './projectMedia';

type Phase = 'media' | 'transcription' | 'attachments' | 'database';
type Flight = { sessionId: string; result: Promise<ProjectCloseResult> };
let flight: Flight | undefined;
let tasks = 0;
let phase: Phase = 'media';

// One writer session. Count the whole IPC operation, including native dialogs,
// hashing, queued writes, subprocesses and post-commit file work.
export async function runProjectTask<T>(work: () => T): Promise<T> {
  if (flight || desktopSessionClosing()) throw new Error('project session closing');
  tasks++;
  try {
    return await work();
  } finally {
    tasks--;
  }
}

// A replacement window has no renderer state. Wait for the previous window's
// release, then hand it the retry target without running startup on a closed DB.
export async function runStartupProjectTask<T>(work: () => T) {
  if (flight) await flight.result;
  const live = liveDesktopSession();
  if (live && desktopSessionClosing())
    return { status: 'release-pending' as const, sessionId: live.sessionId };
  return runProjectTask(work);
}

export function projectTask<A extends unknown[], T>(handler: (...args: A) => T) {
  return (...args: A) => runProjectTask(() => handler(...args));
}

function inspect(sessionId: string): ProjectCloseInspection {
  const live = liveDesktopSession();
  if (live?.sessionId !== sessionId) {
    const closed = !live && lastClosedDesktopSession() === sessionId;
    return { state: closed ? 'closed' : 'stale', hasHistory: false };
  }
  if (desktopSessionClosing()) return { state: 'partial', hasHistory: false };
  const books = readCommittedHistory().books.get(sessionId);
  const hasHistory = Array.from(books?.values() ?? []).some(
    ({ undo, redo }) => undo.length > 0 || redo.length > 0,
  );
  const busy = tasks > 0 || desktopSessionBusy(sessionId);
  return { state: busy ? 'busy' : 'ready', hasHistory };
}

export async function inspectProjectClose(sessionId: string): Promise<ProjectCloseInspection> {
  // Lost replies must not send the user back to editing during a release.
  if (flight?.sessionId === sessionId) await flight.result;
  return inspect(sessionId);
}

export function pendingProjectClose() {
  return flight?.result;
}

async function release(sessionId: string, trash: AttachmentTrash): Promise<void> {
  if (phase === 'media') {
    releaseDesktopMediaSession(sessionId);
    await stopProjectMedia();
    phase = 'transcription';
  }
  if (phase === 'transcription') {
    resetProjectTranscriptions();
    await stopLocalWhisper();
    phase = 'attachments';
  }
  if (phase === 'attachments') {
    await expireAndSweepAttachments(trash, sessionId);
    phase = 'database';
  }
  closeDesktopSession(sessionId);
}

async function attempt(
  sessionId: string,
  allowHistory: boolean,
  trash: AttachmentTrash,
): Promise<ProjectCloseResult> {
  try {
    const first = inspect(sessionId);
    if (first.state === 'ready') {
      const epoch = desktopSessionEpoch();
      await attachmentSweepSettled();
      if (epoch !== desktopSessionEpoch()) return { state: 'stale' };
      const final = inspect(sessionId);
      if (final.state !== 'ready' || (final.hasHistory && !allowHistory)) return { state: 'busy' };
      beginDesktopSessionClose(sessionId);
      phase = 'media';
    } else if (first.state !== 'partial') {
      return { state: first.state };
    }
    await release(sessionId, trash);
    return { state: 'closed' };
  } catch {
    if (lastClosedDesktopSession() === sessionId) return { state: 'closed' };
    if (liveDesktopSession()?.sessionId !== sessionId) return { state: 'stale' };
    if (desktopSessionClosing()) return { state: 'partial' };
    // A preflight fault is recoverable only if the connection is still usable.
    try {
      return { state: desktopSessionBusy(sessionId) ? 'busy' : 'failed' };
    } catch {
      beginDesktopSessionClose(sessionId);
      phase = 'media';
      return { state: 'partial' };
    }
  }
}

export function closeProjectSession(
  sessionId: string,
  allowHistory: boolean,
  trash: AttachmentTrash,
): Promise<ProjectCloseResult> {
  if (flight) {
    if (flight.sessionId === sessionId) return flight.result;
    return Promise.resolve({ state: 'stale' });
  }
  const result = attempt(sessionId, allowHistory, trash).finally(() => {
    flight = undefined;
  });
  flight = { sessionId, result };
  return result;
}
