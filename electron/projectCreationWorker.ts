import { ProjectCreation } from '../src/desktop/skeleton/projectCreation';
import { DESKTOP_PROJECT_USER_VERSION } from '../src/db/desktop/schema';
import type { CreationAuthority } from '../src/desktop/skeleton/projectCreation';
import type { CreationAction, CreationReply } from './projectCreationProcess';

const port = process.parentPort;
if (!port) throw new Error('creation worker requires utility process');
port.once(
  'message',
  (event: { data: { action: CreationAction; input: unknown; authority: CreationAuthority } }) => {
    let reply: CreationReply;
    try {
      if (DESKTOP_PROJECT_USER_VERSION < 37) {
        reply = { state: 'rejected', code: 'unsupported-format' };
      } else {
        const root = process.argv[2];
        if (!root) throw new Error('missing private root');
        const engine = new ProjectCreation(root);
        const { action, input, authority } = event.data;
        switch (action) {
          case 'create':
            reply = engine.create(input, authority);
            break;
          case 'resume':
            reply = engine.create(input, authority, true);
            break;
          case 'inspect':
            reply = engine.inspect(input, authority);
            break;
          case 'cancel':
            reply = engine.cancel(input, authority);
            break;
          case 'abandon':
            reply = engine.abandon(input, authority);
            break;
          default:
            reply = { state: 'rejected', code: 'invalid-request' };
        }
      }
    } catch {
      // Do not expose local paths or assume a thrown write did not commit.
      reply = { state: 'unknown', reason: 'unverified' };
    }
    port.postMessage(reply);
    process.exitCode = 0;
  },
);
