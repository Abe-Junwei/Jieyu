import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { ProjectContentView } from '../desktop/workspaceView';
import type { OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import { useToast } from '../contexts/ToastContext';
import { t, useLocale } from '../i18n';
import { dashboardSearch, sortDashboardManuscripts } from './desktopDashboardDisplay';
import { defaultDashboardSort, type DashboardSort } from './dashboardSortOrder';
import { edgeKeyAction } from '../desktop/edgeKeys';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';

// Session-local UI state survives an editor round trip; switching projects discards it.
let rememberedSearch = { sessionId: '', value: '' };
const defaultSorts = { manuscripts: defaultDashboardSort, assets: defaultDashboardSort };
let rememberedSorts = { sessionId: '', value: defaultSorts };

export function useDesktopDashboardController(host: DesktopReadHost, sessionId: string) {
  const locale = useLocale();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [blockedProof, setBlockedProof] = useState(false);
  const [view, setView] = useState<ProjectContentView>('cards');
  const [input, setInput] = useState(() =>
    rememberedSearch.sessionId === sessionId ? rememberedSearch.value : '',
  );
  const [query, setQuery] = useState(input);
  const [sorts, setSorts] = useState(() =>
    rememberedSorts.sessionId === sessionId ? rememberedSorts.value : defaultSorts,
  );
  const chooseSort = (collection: keyof typeof defaultSorts, sort: DashboardSort) => {
    const value = { ...sorts, [collection]: sort };
    rememberedSorts = { sessionId, value };
    setSorts(value);
  };

  const composing = useRef(false);
  const preferenceEpoch = useRef(0);
  const live = useRef(false);
  const overview = useQuery({
    queryKey: desktopQueryKeys.overview(sessionId),
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: 'always',
    queryFn: () =>
      createDesktopClient({ desktopCall: host.desktopCall }).getProjectOverview(sessionId),
  });
  const projectId = overview.data?.project.id;
  useEffect(() => {
    let pending = false;
    let active = true;
    const onKey = (event: KeyboardEvent) => {
      const action = edgeKeyAction(event);
      if (
        (action !== 'undo' && action !== 'redo') ||
        !projectId ||
        document.querySelector('[role="dialog"]')
      )
        return;
      event.preventDefault();
      if (pending) return;
      pending = true;
      const manuscriptId = (
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('[data-manuscript-id]')
          : null
      )?.dataset.manuscriptId;
      const scope = manuscriptId
        ? (`manuscript/${manuscriptId}` as const)
        : (`project/${projectId}` as const);
      const client = createDesktopClient({ desktopCall: host.desktopCall });
      void (async () => {
        try {
          const book = await client.getHistory(sessionId, scope);
          const frame = book[action].at(-1);
          if (!frame || !active || readOpenProjectSession() !== sessionId) return;
          const books = await Promise.all(
            frame.scopeIds.map((id) => client.getHistory(sessionId, id)),
          );
          const request = {
            scopeId: scope,
            frameId: frame.frameId,
            revisions: Object.fromEntries(books.map((item) => [item.scopeId, item.revision])),
          };
          if (!active || readOpenProjectSession() !== sessionId) return;
          await (action === 'undo'
            ? client.undoHistory(sessionId, request)
            : client.redoHistory(sessionId, request));
          await emitDesktopDomainEvent({ type: 'history.moved', sessionId });
        } catch (error) {
          if (!live.current || !active || readOpenProjectSession() !== sessionId) return;
          if (String(error).includes('participant proof referenced')) setBlockedProof(true);
          else showToast(t(locale, 'app.metadata.failed'), 'error');
        } finally {
          pending = false;
        }
      })();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKey);
    };
  }, [host, sessionId, projectId, locale, showToast]);
  useEffect(() => {
    live.current = true;
    const seen = preferenceEpoch.current;
    void host
      .readWorkspaceView?.()
      .then((result) => {
        if (!live.current || seen !== preferenceEpoch.current) return;
        setView(result.view);
        if (!result.available) showToast(t(locale, 'app.workspace.viewReadWarning'), 'warning');
      })
      .catch(() => {
        if (live.current) showToast(t(locale, 'app.workspace.viewReadWarning'), 'warning');
      });
    return () => {
      live.current = false;
    };
  }, [host, locale, showToast]);
  const projectTitle = overview.data?.project.title;
  useEffect(() => {
    if (projectTitle === undefined || !host.rememberCurrentProject) return;
    let active = true;
    void host
      .rememberCurrentProject(sessionId, true)
      .then((result) => {
        if (active && result.status === 'unavailable')
          showToast(t(locale, 'app.workspace.recentTitleWarning'), 'warning');
      })
      .catch(() => {
        if (active) showToast(t(locale, 'app.workspace.recentTitleWarning'), 'warning');
      });
    return () => {
      active = false;
    };
  }, [host, sessionId, projectTitle, locale, showToast]);
  useEffect(() => {
    if (rememberedSearch.sessionId !== sessionId) {
      rememberedSearch = { sessionId, value: '' };
      setInput('');
      setQuery('');
    }
    if (rememberedSorts.sessionId !== sessionId) {
      rememberedSorts = { sessionId, value: defaultSorts };
      setSorts(defaultSorts);
    }
  }, [sessionId]);
  const commitSearch = (value: string) => {
    rememberedSearch = { sessionId, value };
    setQuery(value);
  };
  const chooseView = (next: ProjectContentView) => {
    setView(next);
    const seen = ++preferenceEpoch.current;
    void host
      .writeWorkspaceView?.(next)
      .then((result) => {
        if (live.current && seen === preferenceEpoch.current && !result.available)
          showToast(t(locale, 'app.workspace.viewWarning'), 'warning');
      })
      .catch(() => {
        if (live.current && seen === preferenceEpoch.current)
          showToast(t(locale, 'app.workspace.viewWarning'), 'warning');
      });
  };
  const open = async (item: OverviewManuscript) => {
    try {
      // Verify membership before navigation; an old card never opens in a newer project.
      const latest = await createDesktopClient({ desktopCall: host.desktopCall }).listManuscripts(
        sessionId,
      );
      if (!live.current || readOpenProjectSession() !== sessionId) return;
      if (!latest.some((row) => row.id === item.id)) throw new Error('missing manuscript');
      const search = new URLSearchParams({ manuscriptId: item.id });
      if (item.progress.state === 'known') search.set('layerId', item.progress.layerId);
      await navigate(`/transcription?${search}`);
    } catch {
      if (live.current && readOpenProjectSession() === sessionId)
        showToast(t(locale, 'app.workspace.openFailed'), 'error');
    }
  };
  return {
    overview,
    blockedProof,
    closeProofBlock: () => setBlockedProof(false),
    view,
    chooseView,
    input,
    query,
    open,
    openRecycle: () => {
      void navigate('/?center=recycle');
    },
    openCreated: async (manuscriptId: string) => {
      if (!live.current || readOpenProjectSession() !== sessionId) return;
      try {
        await navigate(`/transcription?${new URLSearchParams({ manuscriptId })}`);
      } catch {
        showToast(t(locale, 'app.workspace.openFailed'), 'error');
      }
    },
    sorts,
    chooseSort,
    items: sortDashboardManuscripts(
      dashboardSearch(overview.data?.manuscripts ?? [], query),
      sorts.manuscripts,
      locale,
    ),
    changeSearch: (value: string) => {
      setInput(value);
      if (!composing.current) commitSearch(value);
    },
    startComposition: () => {
      composing.current = true;
    },
    endComposition: (value: string) => {
      composing.current = false;
      setInput(value);
      commitSearch(value);
    },
    clearSearch: () => {
      setInput('');
      commitSearch('');
    },
  };
}
