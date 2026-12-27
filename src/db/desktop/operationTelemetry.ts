import { desktopOperations, isDesktopOperation } from './operationContract';
import { createHash } from 'node:crypto';

export type OperationEvent = {
  method: string;
  elapsedMs: number;
  outcome: 'ok' | 'failed' | 'blocked';
  operationHash?: string;
  category?: 'sqlite' | 'filesystem' | 'other';
};
let sink: ((event: OperationEvent) => void) | undefined;
export function setOperationSink(next?: typeof sink) {
  sink = next;
}

export function observeOperation<T>(method: string, args: unknown, run: () => T): T {
  const emit = sink;
  if (!emit || (isDesktopOperation(method) && desktopOperations[method].undo === 'read'))
    return run();
  const start = performance.now();
  function finish(outcome: OperationEvent['outcome'], error?: unknown) {
    try {
      const id = (args as { operationId?: unknown } | null)?.operationId;
      const code = (error as { code?: unknown } | null)?.code;
      const category =
        typeof code === 'string' && code.startsWith('SQLITE_')
          ? 'sqlite'
          : code === 'ENOENT' || code === 'EACCES' || code === 'ENOSPC'
            ? 'filesystem'
            : 'other';
      emit?.({
        method,
        elapsedMs: Math.round(performance.now() - start),
        outcome,
        ...(typeof id === 'string'
          ? { operationHash: createHash('sha256').update(id).digest('hex') }
          : {}),
        ...(outcome === 'failed' ? { category } : {}),
      });
    } catch {
      /* Telemetry must not affect receipts or error propagation. */
    }
  }
  function success<V>(value: V): V {
    finish(
      value !== null &&
        typeof value === 'object' &&
        (('status' in value && value.status === 'blocked') || 'stale' in value)
        ? 'blocked'
        : 'ok',
    );
    return value;
  }
  function failure(error: unknown): never {
    finish('failed', error);
    throw error;
  }
  try {
    const value = run();
    return value instanceof Promise ? (value.then(success, failure) as T) : success(value);
  } catch (error) {
    return failure(error);
  }
}
