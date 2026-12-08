import { CreationFiles, UUID } from './projectCreationFiles';
import { CreationHistory } from './projectCreationHistory';
import { FreshCreationLanguageError } from '../../db/desktop/projectLanguages';
import { ProjectCreation, CreationTargetExistsError } from './projectCreation';
import type { CreationAuthority, CreationAction, CreationReply } from '../projectCreationTypes';

/** Private worker dispatcher, also exercised directly with the production storage driver. */
export function executeProjectCreation(
  root: string | undefined,
  request: { action: CreationAction; input: unknown; authority?: CreationAuthority },
): CreationReply {
  let reply: CreationReply;
  try {
    {
      if (!root) throw new Error('missing private root');
      const engine = new ProjectCreation(root);
      const { action, input, authority } = request;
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
            action === 'read-history' &&
            typeof value.operationId === 'string' &&
            UUID.test(value.operationId)
          ) {
            const record = history.read(review, value.operationId);
            reply = {
              state: 'history-request',
              input: record.input,
              parentIdentity: record.parentIdentity,
            };
          } else if (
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
      error instanceof CreationTargetExistsError
        ? { state: 'rejected', code: 'target-exists' }
        : error instanceof FreshCreationLanguageError
          ? { state: 'rejected', code: 'invalid-request' }
          : error instanceof Error && error.message === 'creation generation expired'
            ? { state: 'expired' }
            : { state: 'unknown', reason: 'unverified' };
  }
  return reply;
}
