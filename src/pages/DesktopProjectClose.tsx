import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import {
  dismissOpenedProject,
  forgetOpenProjectSession,
  readOpenedProjects,
  readOpenProjectSession,
  type OpenedProject,
} from '../desktop/openProjectSession';
import {
  createProjectCloseFlow,
  subscribeProjectClose,
  type CloseEditor,
  type ProjectCloseState,
} from '../desktop/projectClose';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';
import { useToast } from '../contexts/ToastContext';
import { dashboardTitle, projectPathLabel } from './desktopDashboardDisplay';
import type { useDesktopProjectSidebarController } from './useDesktopProjectSidebarController';
import { DesktopProjectCloseDialog } from './DesktopProjectCloseDialog';

type Sidebar = ReturnType<typeof useDesktopProjectSidebarController>;
function matches(entry: OpenedProject, row: OpenedProject) {
  return row.projectId === entry.projectId && row.absolutePath === entry.absolutePath;
}
function focusRow(section: string, index: number) {
  const button = document.querySelectorAll<HTMLButtonElement>(section + ' .dashboard-project-name')[
    index
  ];
  const visible =
    button &&
    !button.disabled &&
    button.getClientRects().length &&
    !button.closest('[inert],.app-side-pane-collapsed');
  const fallback =
    document.querySelector<HTMLButtonElement>(
      '.desktop-recent-projects .dashboard-open-project:not(:disabled)',
    ) ??
    document.querySelector<HTMLButtonElement>(
      '.dashboard-projects .dashboard-open-project:not(:disabled)',
    );
  (visible ? button : fallback)?.focus();
}

export function DesktopProjectClose({
  host,
  sessionId,
  model,
  closeEditor,
}: {
  host: DesktopReadHost;
  sessionId: string | null;
  model: Sidebar;
  closeEditor: RefObject<CloseEditor | null>;
}) {
  const locale = useLocale();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const latest = useRef(model);
  const [state, setState] = useState<ProjectCloseState | null>(null);
  const flow = useRef<ReturnType<typeof createProjectCloseFlow> | null>(null);
  const live = useRef(false);
  const composed = useRef(false);
  const [revision, setRevision] = useState(0);
  const resume = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    latest.current = model;
  });
  useLayoutEffect(() => {
    resume.current?.();
    resume.current = null;
  }, [revision]);
  useLayoutEffect(() => {
    live.current = true;
    const start = () => {
      composed.current = true;
    };
    const end = () => {
      composed.current = false;
    };
    document.addEventListener('compositionstart', start, true);
    document.addEventListener('compositionend', end, true);
    return () => {
      live.current = false;
      resume.current?.();
      document.removeEventListener('compositionstart', start, true);
      document.removeEventListener('compositionend', end, true);
    };
  }, []);
  useLayoutEffect(
    () =>
      subscribeProjectClose(({ entry, trigger, session }) => {
        if (flow.current || session !== sessionId) return;
        const rows = readOpenedProjects();
        const index = rows.indexOf(entry);
        const title = dashboardTitle(entry.displayTitle, locale);
        const duplicate = rows.some(
          (r) => r !== entry && dashboardTitle(r.displayTitle, locale) === title,
        );
        const name = duplicate
          ? title +
            ' · ' +
            projectPathLabel(
              entry.absolutePath,
              rows.map((r) => r.absolutePath),
            )
          : title;
        const clear = () => {
          if (staleTitle) showToast(t(locale, 'app.workspace.recentTitleWarning'), 'warning');
          flow.current = null;
          setState(null);
        };
        if (session && latest.current.currentPath === entry.absolutePath)
          closeEditor.current?.clearNavigation?.();
        let recentIndex = -1;
        let staleTitle = false;
        const run = createProjectCloseFlow({
          host,
          read: () => {
            const sidebar = latest.current;
            if (
              !live.current ||
              session !== readOpenProjectSession() ||
              index < 0 ||
              !readOpenedProjects().some((r) => matches(entry, r)) ||
              (session && !sidebar.currentPath)
            )
              return null;
            const current = !!session && sidebar.currentPath === entry.absolutePath;
            if (current && entry.projectId !== sidebar.overview.data?.project.id) return null;
            const editor = current ? closeEditor.current : null;
            return {
              session,
              current,
              drafts: editor?.drafts ?? [],
              pendingAction: !!editor?.pendingAction,
              busy:
                sidebar.switching ||
                sidebar.recent.busy ||
                !!document.querySelector('.desktop-project-center[aria-busy="true"]') ||
                (current && (composed.current || !!editor?.busy || (sidebar.info && !editor))),
            };
          },
          show: (phase, draftAreas, savedAreas) =>
            setState({ phase, title: name, draftAreas, savedAreas }),
          dismiss: (edit) => {
            clear();
            if (edit && closeEditor.current?.restore) closeEditor.current.restore();
            else requestAnimationFrame(() => trigger.focus());
          },
          removeRow: () => {
            dismissOpenedProject(entry);
            clear();
            requestAnimationFrame(() =>
              focusRow(
                '.dashboard-current-project',
                Math.min(index, readOpenedProjects().length - 1),
              ),
            );
          },
          afterSave: async (saved) => {
            if (!live.current) return;
            await new Promise<void>((done) => {
              resume.current = done;
              setRevision((v) => v + 1);
            });
            if (
              saved &&
              session &&
              session === readOpenProjectSession() &&
              host.rememberCurrentProject
            ) {
              const result = await host.rememberCurrentProject(session, true).catch(() => null);
              staleTitle = result?.status !== 'ok';
            }
          },
          pause: () =>
            document.querySelectorAll('audio,video').forEach((n) => {
              if (n instanceof HTMLMediaElement && !n.paused) n.pause();
            }),
          closed: () => {
            if (!session) return;
            if (readOpenProjectSession() === session) {
              forgetOpenProjectSession();
              dismissOpenedProject(entry);
              if (window.location.search || window.location.hash.includes('center='))
                void navigate('/', { replace: true });
            }
            cache.removeQueries({ queryKey: desktopQueryKeys.session(session) });
          },
          refresh: async () => {
            const list = await latest.current.recent.refreshList();
            recentIndex = list?.findIndex((r) => matches(entry, r)) ?? -1;
            return list !== undefined;
          },
          home: () => {
            clear();
            requestAnimationFrame(() => focusRow('.dashboard-recent-section', recentIndex));
          },
        });
        flow.current = run;
        void run();
      }),
    [cache, closeEditor, host, locale, navigate, sessionId, showToast],
  );
  return (
    state && (
      <DesktopProjectCloseDialog state={state} onAction={(action) => void flow.current?.(action)} />
    )
  );
}
