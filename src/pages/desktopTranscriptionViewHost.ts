import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { UnitViewGuard, UnitViewScope } from '../app/desktopProjectReadPageAccess';
import { VIEW_BLOCKED_METHODS, VIEW_EDIT_METHODS } from '../desktop/transcriptionViewMethods';
import { t, type Locale } from '../i18n';
export interface TranscriptionViewContext {
  scope: UnitViewScope | null;
  revision: number;
  key: string;
  locale: Locale;
  visibleUnitIds?: ReadonlySet<string>;
}
export class TranscriptionViewError extends Error {
  readonly editNotSubmitted = true;
}
export function viewFailure(error: unknown, fallback: string): string {
  return error instanceof TranscriptionViewError ? error.message : fallback;
}
function fail(locale: Locale, reason: 'changed' | 'hidden' | 'restore'): never {
  throw new TranscriptionViewError(
    t(
      locale,
      reason === 'changed'
        ? 'app.desktopTranscription.speakerFilterChanged'
        : reason === 'hidden'
          ? 'app.desktopTranscription.speakerFilterHidden'
          : 'app.desktopTranscription.speakerFilterRestore',
    ),
  );
}
function signature(value: unknown): string {
  const body =
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'operationId'))
      : value;
  return JSON.stringify(body, (_key, item: unknown) =>
    item !== null && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : item,
  );
}

interface Pending {
  context: TranscriptionViewContext;
  method: string;
  signature: string;
  guard?: UnitViewGuard;
  dispatched: boolean;
  settled?: boolean;
}
const PREVIEWS = new Set([
  'units.mergePreview',
  'manuscripts.detachMediaPreview',
  'manuscripts.attachMediaPreview',
  'units.splitPreview',
  'units.clearAlignmentPreview',
  'units.untimedInsertPreview',
  'units.deletePreview',
  'units.deleteManyPreview',
]);
const HISTORY = new Set([
  'units.undo',
  'units.redo',
  'history.jump',
  'history.undo',
  'history.redo',
]);
const STRUCTURE = new Set([
  'manuscripts.createText',
  'layers.delete',
  'layers.setHosts',
  'layers.clearHosts',
  'layers.reparent',
  'recordings.attach',
  'recordings.detach',
  'modelRuns.create',
  'modelRuns.accept',
]);
/** One workbench bridge: serialize preparations, freeze receipted payloads, and cancel unsent old views. */
export function createTranscriptionViewHost(
  host: DesktopReadHost,
  current: () => TranscriptionViewContext,
): DesktopReadHost {
  // Keep bindings for this mounted workbench so a lost reply can be inspected after changing its filter.
  const pending = new Map<string, Pending>();
  let queue: Promise<unknown> = Promise.resolve();
  const settled = (binding: string | null, entry: Pending) => {
    if (binding === null || pending.get(binding) !== entry) return;
    // Evict in completion order: inspection may outlast many later edits.
    pending.delete(binding);
    pending.set(binding, entry);
    entry.settled = true;
    // Retain recent receipt bindings for replay, but never evict unresolved writes.
    const completed = [...pending].filter(([, value]) => value.settled);
    for (const [key] of completed.slice(0, Math.max(0, completed.length - 128)))
      pending.delete(key);
  };
  // A negative receipt permits a retry, never a broader selection for the same speaker intent.
  function unsubmitted(key: string, entry: Pending) {
    if (entry.method.startsWith('speakers.')) {
      entry.dispatched = false;
      settled(key, entry);
    } else pending.delete(key);
  }
  const sameView = (seen: TranscriptionViewContext) => {
    const now = current();
    if (seen.key !== now.key || seen.revision !== now.revision) fail(seen.locale, 'changed');
  };
  return {
    ...host,
    desktopCall: async (sessionId, method, raw) => {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
        return host.desktopCall(sessionId, method, raw);
      const input = raw as Record<string, unknown>;
      const seen = current();
      if (method === 'units.inspectEdit' && typeof input.operationId === 'string') {
        const binding = `${sessionId}/${input.operationId}`;
        const entry = pending.get(binding);
        if (entry && signature(input.payload) === entry.signature) {
          if (!entry.guard) {
            unsubmitted(binding, entry);
            return { status: 'not-submitted' };
          }
          const payload = { ...(input.payload as Record<string, unknown>), ...entry.guard };
          const result = (await host.desktopCall(sessionId, method, { ...input, payload })) as {
            status: string;
          };
          if (result.status === 'not-submitted') unsubmitted(binding, entry);
          else if (result.status === 'committed') settled(binding, entry);
          return result;
        }
      }
      if (PREVIEWS.has(method)) {
        const result = await host.desktopCall(sessionId, method, input);
        sameView(seen);
        return result;
      }
      const key =
        typeof input.operationId === 'string' ? `${sessionId}/${input.operationId}` : null;
      let entry = key === null ? undefined : pending.get(key);
      if (!entry && (!seen.scope || (method.startsWith('history.') && seen.scope.kind === 'all')))
        return host.desktopCall(sessionId, method, input);
      if (
        !entry?.dispatched &&
        seen.scope?.kind === 'units' &&
        (VIEW_BLOCKED_METHODS.has(method) || STRUCTURE.has(method))
      )
        fail(seen.locale, 'restore');
      if (!VIEW_EDIT_METHODS.has(method) && !HISTORY.has(method))
        return host.desktopCall(sessionId, method, input);
      if (entry && (entry.method !== method || entry.signature !== signature(input)))
        throw new Error('operation id conflict');
      if (!entry) {
        entry = { context: { ...seen }, method, signature: signature(input), dispatched: false };
        if (key !== null) pending.set(key, entry);
      }
      const request = entry;
      if (!request.dispatched) request.settled = false;
      const execute = async () => {
        if (!request.dispatched) sameView(request.context);
        if (!request.guard) {
          if (request.context.scope?.kind === 'all' || HISTORY.has(method))
            request.guard = { viewScope: request.context.scope! };
          else {
            request.guard = (await host.desktopCall(sessionId, 'units.previewViewEdit', {
              method,
              input,
              scope: request.context.scope,
            })) as UnitViewGuard;
            sameView(request.context);
          }
        }
        if (
          !request.dispatched &&
          request.context.visibleUnitIds &&
          request.guard.expectedAffectedUnitIds?.some(
            (id) => !request.context.visibleUnitIds!.has(id),
          )
        )
          fail(request.context.locale, 'hidden');
        request.dispatched = true;
        const value = await host.desktopCall(sessionId, method, { ...input, ...request.guard });
        settled(key, request);
        return value;
      };
      const result = queue.then(execute, execute).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        const speaker = request.method.startsWith('speakers.');
        const stale = /view edit basis is stale|view targets do not belong/.test(message);
        const hidden = message.includes('view excludes hidden unit');
        if (
          key !== null &&
          pending.get(key) === request &&
          (!request.dispatched || (speaker && (stale || hidden)))
        )
          unsubmitted(key, request);
        if (speaker && stale) throw new TranscriptionViewError('speaker assignment is stale');
        if (hidden || stale) fail(request.context.locale, 'hidden');
        if (message.includes('restore all speakers')) fail(request.context.locale, 'restore');
        throw error;
      });
      queue = result.catch(() => undefined);
      return result;
    },
  };
}
