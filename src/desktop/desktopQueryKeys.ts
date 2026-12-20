import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { subscribeDesktopDomainEvents, type DesktopDomainEvent } from './desktopDomainEvents';

/** Every desktop key starts with the session, so switching projects can drop a whole session at once. */
export const desktopQueryKeys = {
  session: (sessionId: string) => ['desktop', sessionId] as const,
  languages: (sessionId: string) => ['desktop', sessionId, 'languages'] as const,
  projectReads: (sessionId: string) => ['desktop', sessionId, 'projectRead'] as const,
  project: (sessionId: string) => ['desktop', sessionId, 'project'] as const,
  location: (sessionId: string) => ['desktop', sessionId, 'location'] as const,
  assets: (sessionId: string) => ['desktop', sessionId, 'assets'] as const,
  overview: (sessionId: string) => ['desktop', sessionId, 'overview'] as const,
  projectRead: (
    sessionId: string,
    manuscriptId: string | null,
    layerId: string | null = null,
    includeMedia = true,
  ) =>
    [
      'desktop',
      sessionId,
      'projectRead',
      manuscriptId ?? '',
      layerId ?? '',
      includeMedia ? 'media' : 'noMedia',
    ] as const,
  unitNotes: (sessionId: string, manuscriptId: string | null) =>
    ['desktop', sessionId, 'projectRead', manuscriptId ?? '', 'notes'] as const,
};

/**
 * The only event→invalidation table. Pages do not invalidate desktop queries themselves.
 * Saving text also clears analysis inside the same transaction; analysis keys join here when a page reads them through Query.
 */
const invalidations: {
  [Type in DesktopDomainEvent['type']]: (event: DesktopDomainEvent) => QueryKey[];
} = {
  'unit.textSaved': (event) => [
    desktopQueryKeys.projectReads(event.sessionId),
    desktopQueryKeys.overview(event.sessionId),
  ],
  'project.metadataSaved': (event) => [desktopQueryKeys.session(event.sessionId)],
  'project.metadataObserved': (event) => [desktopQueryKeys.session(event.sessionId)],
  'project.contentsChanged': (event) => [desktopQueryKeys.session(event.sessionId)],
  'history.moved': (event) => [desktopQueryKeys.session(event.sessionId)],
};

export function desktopInvalidationsFor(event: DesktopDomainEvent): QueryKey[] {
  return invalidations[event.type](event);
}

export function connectDesktopInvalidation(queryClient: QueryClient): () => void {
  // These reads use the local desktop host. Pausing on disconnect would let
  // refetchQueries resolve with stale revision data after a successful edit.
  queryClient.setQueryDefaults(['desktop'], { networkMode: 'always' });
  return subscribeDesktopDomainEvents((event) =>
    Promise.all(
      desktopInvalidationsFor(event).map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    ),
  );
}
