import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createDesktopClient,
  loadDesktopProjectRead,
  type ContentNoteCategory,
  type DesktopProjectReadApi,
} from '../app/desktopProjectReadPageAccess';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import type { DesktopReadHost } from '../desktop/projectReadHost';

/** Local single-library reads: no retry, no focus refetch; writes refresh through the invalidation table or `refetch`. */
const DESKTOP_READ_QUERY = { staleTime: 0, retry: false, refetchOnWindowFocus: false } as const;

interface Picked {
  sessionId: string;
  locateKey: string;
  manuscriptId: string | undefined;
  layerId: string | undefined;
  /** A manuscript picked in the page falls back to the first one when it is gone (e.g. just deleted). */
  fallback: boolean;
  prepared?: boolean;
}

/** Project read model, shown notes, and title, each keyed by session so a slow old-session answer cannot land. */
export function useDesktopProjectReadQueries(
  host: DesktopReadHost | null,
  sessionId: string | null,
  includeMedia: boolean,
  locate: { manuscriptId: string | undefined; layerId: string | undefined },
) {
  const queryClient = useQueryClient();
  const locateKey = `${locate.manuscriptId ?? ''}\n${locate.layerId ?? ''}`;
  const [picked, setPicked] = useState<Picked | null>(null);
  const navigation = useRef(0);
  useLayoutEffect(() => {
    navigation.current++;
  }, [sessionId, locateKey, picked, includeMedia]);
  const selection =
    picked !== null && picked.sessionId === sessionId && picked.locateKey === locateKey
      ? picked
      : { manuscriptId: locate.manuscriptId, layerId: locate.layerId, fallback: false };
  const readKey = desktopQueryKeys.projectRead(
    sessionId ?? '',
    selection.manuscriptId ?? null,
    selection.layerId ?? null,
    includeMedia,
  );

  // Consume only the successful read prepared for this switch. Subsequent
  // switches, refreshes and domain invalidations keep their normal semantics.
  useEffect(() => {
    if (picked?.prepared)
      setPicked((current) => (current === picked ? { ...picked, prepared: false } : current));
  }, [picked]);
  const read = useQuery({
    ...DESKTOP_READ_QUERY,
    queryKey: readKey,
    staleTime: selection === picked && picked.prepared ? Infinity : 0,
    enabled: host !== null && sessionId !== null,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === sessionId ? previous : undefined,
    queryFn: async () => {
      const api = readApi(requireHost(host));
      const id = sessionId ?? '';
      try {
        return await loadDesktopProjectRead(
          api,
          id,
          selection.manuscriptId,
          includeMedia,
          selection.layerId,
        );
      } catch (error) {
        if (!(error instanceof Error) || error.message !== 'manuscript is missing') throw error;
        // A dashboard URL can temporarily point at a creation that was just undone. Preserve
        // the original key so redo reads that manuscript again, never a cached deleted model.
        if (!selection.fallback) {
          if (!selection.manuscriptId || selection.layerId) throw error;
          const scope = `manuscript/${selection.manuscriptId}` as const;
          const history = await createDesktopClient(requireHost(host))
            .readHistorySummary(id, scope)
            .catch(() => null);
          if (
            !history ||
            history.current !== null ||
            history.rows[0]?.kind !== 'manuscriptCreate' ||
            !history.scopes.some((row) => row.scopeId === scope && row.deleted)
          )
            throw error;
        }
        return loadDesktopProjectRead(api, id, undefined, includeMedia);
      }
    },
  });
  const manuscriptId = read.data?.manuscriptId ?? null;
  const notes = useQuery({
    ...DESKTOP_READ_QUERY,
    queryKey: desktopQueryKeys.unitNotes(sessionId ?? '', manuscriptId),
    enabled: host !== null && sessionId !== null && read.data !== undefined,
    queryFn: () => loadShownNotes(requireHost(host), sessionId ?? '', manuscriptId),
  });
  const project = useQuery({
    ...DESKTOP_READ_QUERY,
    queryKey: desktopQueryKeys.project(sessionId ?? ''),
    enabled: host !== null && sessionId !== null,
    queryFn: async () =>
      shownProjectTitle(
        (
          await createDesktopClient({ desktopCall: requireHost(host).desktopCall }).getProject(
            sessionId ?? '',
          )
        )?.title,
      ),
  });

  return {
    model: read.data ?? null,
    historyManuscriptId: manuscriptId ?? (read.data ? selection.manuscriptId : undefined),
    selectionPending:
      read.isPlaceholderData &&
      ((selection.manuscriptId !== undefined &&
        selection.manuscriptId !== read.data?.manuscriptId) ||
        (selection.layerId !== undefined && selection.layerId !== read.data?.layerId)),
    notes: notes.data ?? [],
    projectTitle: project.data ?? '',
    loadFailed: read.isError || notes.isError || project.isError,
    selectConvertedLayer: async (layerId: string, isCurrent: () => boolean) => {
      const origin = navigation.current;
      const current = () => origin === navigation.current && isCurrent();
      if (!sessionId || !manuscriptId || !host || !current()) return false;
      const scope = desktopQueryKeys.projectReads(sessionId);
      const key = desktopQueryKeys.projectRead(sessionId, manuscriptId, layerId, includeMedia);
      const cache = queryClient.getQueryCache();
      const old = cache.find({ queryKey: readKey, exact: true });
      const target = cache.find({ queryKey: key, exact: true });
      // Cancel pre-write work before reading the authoritative state. Notes share
      // the projectRead prefix, so the scoped refresh below includes them once.
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      await queryClient.invalidateQueries({ queryKey: scope, refetchType: 'none' });
      if (!current()) return false;
      const [model] = await Promise.all([
        queryClient.fetchQuery({
          ...DESKTOP_READ_QUERY,
          queryKey: key,
          queryFn: () =>
            loadDesktopProjectRead(readApi(host), sessionId, manuscriptId, includeMedia, layerId),
        }),
        queryClient.refetchQueries(
          {
            queryKey: scope,
            type: 'active',
            predicate: (q) => q !== target && (q !== old || q.getObserversCount() > 1),
          },
          { throwOnError: true },
        ),
      ]);
      if (!current()) return false;
      if (model.layerId !== layerId) throw new Error('converted layer unavailable');
      setPicked({ sessionId, locateKey, manuscriptId, layerId, fallback: true, prepared: true });
      return true;
    },
    selectManuscript: (id: string, layerId: string | undefined, nextSessionId?: string) => {
      navigation.current++;
      const seen = nextSessionId ?? sessionId;
      if (seen === null) return;
      setPicked({ sessionId: seen, locateKey, manuscriptId: id, layerId, fallback: true });
    },
    /**
     * After deleting the explicitly selected manuscript, drop that id from the query key
     * so React Query reloads (fallback to the first remaining manuscript) instead of
     * keeping the deleted cache.
     */
    forgetDeletedManuscript: (_deletedId: string) => {
      if (sessionId === null) return;
      // Drop every project-read for this session. The open/default key uses '' for
      // manuscriptId, so removing only the deleted id leaves that cache on screen (#486).
      queryClient.removeQueries({
        queryKey: desktopQueryKeys.projectReads(sessionId),
      });
      setPicked({
        sessionId,
        locateKey,
        manuscriptId: undefined,
        layerId: undefined,
        fallback: true,
      });
    },
    /** Re-reads this session's project reads; rejects when the read model fails. */
    refetch: async (seen: string) => {
      await Promise.all([
        queryClient.refetchQueries(
          { queryKey: desktopQueryKeys.projectReads(seen), type: 'active' },
          { throwOnError: true },
        ),
        queryClient.refetchQueries(
          { queryKey: desktopQueryKeys.unitNotes(seen, manuscriptId), type: 'active' },
          { throwOnError: true },
        ),
      ]);
    },
    refetchNotes: async (seen: string) => {
      await queryClient.refetchQueries(
        { queryKey: desktopQueryKeys.unitNotes(seen, manuscriptId), type: 'active' },
        { throwOnError: true },
      );
    },
    dropSession: (old: string | null) => {
      setPicked(null);
      if (old !== null) queryClient.removeQueries({ queryKey: desktopQueryKeys.session(old) });
    },
  };
}

export interface UnitNote {
  id: string;
  unitId: string | null;
  text: string;
  category: ContentNoteCategory | null;
  view: 'timeline' | 'waveform' | null;
}

const SHOWN_NOTE_KINDS = ['unit'] as const;

async function loadShownNotes(
  host: DesktopReadHost,
  sessionId: string,
  manuscriptId: string | null,
): Promise<UnitNote[]> {
  if (manuscriptId === null) return [];
  const rows = await createDesktopClient({ desktopCall: host.desktopCall }).listNotes(sessionId, {
    manuscriptId,
    attachment: 'active',
  });
  return rows
    .filter((row) => SHOWN_NOTE_KINDS.some((kind) => kind === row.anchorKind))
    .map((row) => ({
      id: row.id,
      unitId: row.unitId,
      text: row.content.default ?? '',
      category: row.category,
      view: row.view,
    }));
}

function requireHost(host: DesktopReadHost | null): DesktopReadHost {
  if (host === null) throw new Error('desktop host is missing');
  return host;
}

function readApi(host: DesktopReadHost): DesktopProjectReadApi {
  const client = createDesktopClient({ desktopCall: host.desktopCall });
  return {
    listManuscripts: (sessionId) => client.listManuscripts(sessionId),
    listLayers: (sessionId, manuscriptId) => client.listLayers(sessionId, manuscriptId),
    listLayerLinks: (sessionId, manuscriptId) => client.listLayerLinks(sessionId, manuscriptId),
    listUnits: (sessionId, layerId) => client.listUnits(sessionId, layerId),
    listPoints: (sessionId, manuscriptId) => client.listPoints(sessionId, { manuscriptId }),
    mediaPlayUrl: async (sessionId, mediaId, manuscriptId) =>
      (await host.desktopMediaUrl(sessionId, mediaId, manuscriptId)).url,
  };
}

function shownProjectTitle(title: Record<string, string> | undefined): string {
  if (title === undefined) return '';
  const und = title.und?.trim() ?? '';
  if (und.length > 0) return und;
  for (const value of Object.values(title)) {
    const text = value.trim();
    if (text.length > 0) return text;
  }
  return '';
}
