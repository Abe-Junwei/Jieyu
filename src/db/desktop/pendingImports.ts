import type { DesktopBridge } from './client';
import type { ImportTicket, ImportOutcome, ImportMethod } from './importOutcome';

const prefix = 'jieyu.pending-import.v1/';
const key = (projectId: string, operationId: string) =>
  prefix + JSON.stringify([projectId, operationId]);
export type PendingImportStore = Pick<
  Storage,
  'key' | 'length' | 'getItem' | 'setItem' | 'removeItem'
>;
export function importStore(store?: PendingImportStore) {
  return store ?? (typeof window === 'undefined' ? undefined : window.localStorage);
}

// Persist only the host fingerprint. A candidate, source grant or request body must never be persisted.
export async function trackImport<T>(
  bridge: DesktopBridge,
  store: PendingImportStore | undefined,
  sessionId: string,
  method: ImportMethod,
  args: Record<string, unknown>,
  send: (ticket?: ImportTicket) => Promise<T>,
  unknownMessage: string,
) {
  if (!store) return send();
  const ticket = (await bridge.desktopCall(sessionId, 'imports.reconcile', {
    action: 'prepare',
    method,
    args,
  })) as ImportTicket | null;
  if (!ticket) return send();
  const name = key(ticket.projectId, ticket.operationId);
  if (store.getItem(name) !== null) throw Error(unknownMessage);
  const data = JSON.stringify(ticket);
  store.setItem(name, data);
  if (store.getItem(name) !== data) throw Error('cannot save pending import');
  let clear = false;
  try {
    const result = await send(ticket);
    clear = true;
    return result;
  } catch (error) {
    clear = error instanceof Error && error.message !== unknownMessage;
    throw error;
  } finally {
    if (clear) {
      try {
        if (store.getItem(name) === data) store.removeItem(name);
      } catch {
        /* A stale ticket can be reconciled without repeating a successful write. */
      }
    }
  }
}
export async function reconcileImports(
  bridge: DesktopBridge,
  store: PendingImportStore | undefined,
  sessionId: string,
) {
  const results: { ticket: ImportTicket; outcome: ImportOutcome }[] = [];
  if (!store) return results;
  const project = (await bridge.desktopCall(sessionId, 'project.get', {})) as { id: string } | null;
  if (!project) return results;
  const names = Array.from({ length: store.length }, (_, i) => store.key(i));
  for (const name of names) {
    if (name === null || !name.startsWith(prefix)) continue;
    const data = store.getItem(name);
    if (data === null) continue;
    let ticket: ImportTicket;
    try {
      ticket = JSON.parse(data) as ImportTicket;
    } catch {
      continue;
    }
    if (
      ticket == null ||
      typeof ticket.operationId !== 'string' ||
      ticket.operationId === '' ||
      !['assets.import', 'assets.reconnect', 'exchange.importFile'].includes(ticket.method) ||
      Object.keys(ticket).length !== 5 ||
      ![ticket.library, ticket.fingerprint].every(
        (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v),
      )
    )
      continue;
    if (ticket.projectId !== project.id || name !== key(project.id, ticket.operationId)) continue;
    const outcome = (await bridge.desktopCall(sessionId, 'imports.reconcile', {
      action: 'inspect',
      ticket,
    })) as ImportOutcome;
    results.push({ ticket, outcome });
  }
  return results;
}
export function acknowledgeImport(store: PendingImportStore | undefined, ticket: ImportTicket) {
  const name = key(ticket.projectId, ticket.operationId);
  if (store?.getItem(name) === JSON.stringify(ticket)) store.removeItem(name);
}
