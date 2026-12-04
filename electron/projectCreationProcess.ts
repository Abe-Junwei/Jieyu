import { utilityProcess } from 'electron';
import { fileURLToPath } from 'node:url';
import type { CreationHistorySnapshot } from '../src/desktop/skeleton/projectCreationHistory';
import type { CreationAuthority, CreationState } from '../src/desktop/skeleton/projectCreation';

export type CreationAction =
  | 'create'
  | 'resume'
  | 'inspect'
  | 'cancel'
  | 'abandon'
  | 'prepare-history'
  | 'list-history'
  | 'compact-history'
  | 'abandon-history'
  | 'clear-history';
export type CreationReply =
  | CreationState
  | { state: 'history-ready'; generation: string }
  | { state: 'history'; snapshot: CreationHistorySnapshot }
  | { state: 'history-compacted'; count: number }
  | { state: 'history-updated' | 'history-cleared' }
  | { state: 'rejected'; code: 'unsupported-format' | 'invalid-request' };

/** Main-process only; authority must come from a fresh native directory grant. No renderer IPC yet. */
export function runProjectCreation(
  userDataRoot: string,
  action: CreationAction,
  input: unknown,
  authority?: CreationAuthority,
): Promise<CreationReply> {
  return new Promise((resolve) => {
    const child = utilityProcess.fork(
      fileURLToPath(new URL('./projectCreationWorker.js', import.meta.url)),
      [userDataRoot],
      { stdio: 'ignore', serviceName: 'Jieyu project creation' },
    );
    let settled = false;
    const finish = (reply: CreationReply) => {
      if (settled) return;
      settled = true;
      resolve(reply);
    };
    child.once('spawn', () => {
      try {
        child.postMessage({ action, input, authority });
      } catch {
        finish({ state: 'rejected', code: 'invalid-request' });
        child.kill();
      }
    });
    child.once('message', (reply: CreationReply) => {
      finish(reply);
      child.kill();
    });
    child.once('exit', () => finish({ state: 'unknown', reason: 'unverified' }));
    // No automatic retry or timeout cleanup: a lost child acknowledgement requires inspection.
  });
}
