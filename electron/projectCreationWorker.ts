import { CreationFiles, UUID } from '../src/desktop/skeleton/projectCreationFiles';
import { CreationHistory } from '../src/desktop/skeleton/projectCreationHistory';
import { ProjectCreation } from '../src/desktop/skeleton/projectCreation';
import { DESKTOP_PROJECT_USER_VERSION } from '../src/db/desktop/schema';
import type { CreationAuthority } from '../src/desktop/skeleton/projectCreation';
import type { CreationAction, CreationReply } from './projectCreationProcess';

const port = process.parentPort;
if (!port) throw new Error('creation worker requires utility process');
port.once(
  'message',
  (event: { data: { action: CreationAction; input: unknown; authority?: CreationAuthority } }) => {
    let reply: CreationReply;
    try {
      if (DESKTOP_PROJECT_USER_VERSION < 37) {
        reply = { state: 'rejected', code: 'unsupported-format' };
      } else {
        const root = process.argv[2];
        if (!root) throw new Error('missing private root');
        const engine = new ProjectCreation(root);
        const { action, input, authority } = event.data;
        const history = new CreationHistory(new CreationFiles(root));
        if (action === 'prepare-history')
          reply = { state: 'history-ready', generation: history.prepare() };
        else if (action.endsWith('-history')) {
          const value = input as {
            generation?: unknown;
            revision?: unknown;
            operationId?: unknown;
            abandonUnknown?: unknown;
          };
          if (!value || typeof value.generation !== 'string' || !UUID.test(value.generation))
            throw new Error('invalid history request');
          if (action === 'list-history')
            reply = { state: 'history', snapshot: history.list(value.generation) };
          else if (action === 'compact-history')
            reply = { state: 'history-compacted', count: history.compact(value.generation) };
          else {
            if (typeof value.revision !== 'string' || !/^[0-9a-f]{64}$/.test(value.revision))
              throw new Error('invalid history review');
            const review = { generation: value.generation, revision: value.revision };
            if (
              action === 'abandon-history' &&
              typeof value.operationId === 'string' &&
              UUID.test(value.operationId)
            ) {
              history.abandon(review, value.operationId);
              reply = { state: 'history-updated' };
            } else if (
              action === 'clear-history' &&
              Array.isArray(value.abandonUnknown) &&
              value.abandonUnknown.every((key): key is string => typeof key === 'string')
            ) {
              history.clear(review, value.abandonUnknown);
              reply = { state: 'history-cleared' };
            } else reply = { state: 'rejected', code: 'invalid-request' };
          }
        } else {
          if (!authority) throw new Error('creation authority missing');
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
      }
    } catch (error) {
      // Do not expose local paths or assume a thrown write did not commit.
      reply =
        error instanceof Error && error.message === 'creation generation expired'
          ? { state: 'expired' }
          : { state: 'unknown', reason: 'unverified' };
    }
    port.postMessage(reply);
    process.exitCode = 0;
  },
);
