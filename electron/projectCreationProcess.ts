import { utilityProcess } from 'electron';
import { fileURLToPath } from 'node:url';
import type {
  CreationAction,
  CreationReply,
  CreationAuthority,
} from '../src/desktop/projectCreationTypes';
export type { CreationAction, CreationReply } from '../src/desktop/projectCreationTypes';

/** Main-process only; authority must come from a fresh native directory grant. Renderer calls use the host-held window/session grants. */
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
        finish(
          action === 'create' || action === 'prepare-history'
            ? { state: 'rejected', code: 'not-delivered' }
            : { state: 'rejected', code: 'invalid-request' },
        );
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
