import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react';
import { useLocation } from 'react-router-dom';
import { featureFlags } from '../ai/config/featureFlags';
import { readOpenProjectSession, subscribeOpenProjectSession } from '../desktop/openProjectSession';
import { usePanelAutoCollapse } from '~/hooks/panel/usePanelAutoCollapse';
import { usePanelResize } from '~/hooks/panel/usePanelResize';
import { isTranscriptionWorkspacePathname } from '../utils/transcriptionWorkspaceRoute';

const SIDE_PANE_COLLAPSED_KEY = 'jieyu-side-pane-collapsed';
const SIDE_PANE_WIDTH_KEY = 'jieyu-side-pane-width';
const SIDE_PANE_DEFAULT_WIDTH = 272;
const DESKTOP_CONTEXT_PANE_WIDTH = 232;
const SIDE_PANE_MIN_WIDTH = 240;
const SIDE_PANE_MAX_WIDTH = 420;

function readLocalStorageValue(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readPersistedSidePaneWidth(): number {
  const raw = readLocalStorageValue(SIDE_PANE_WIDTH_KEY);
  if (raw) {
    const next = Number(raw);
    if (Number.isFinite(next) && next >= SIDE_PANE_MIN_WIDTH && next <= SIDE_PANE_MAX_WIDTH)
      return next;
  }
  return SIDE_PANE_DEFAULT_WIDTH;
}

/** Empty/open-folder surfaces: no project context pane until a workspace route registers one. */
export function isDesktopFolderHomePath(pathname: string): boolean {
  return pathname === '/' || pathname === '/desktop-project';
}

export function useDesktopShellSidePane() {
  const location = useLocation();
  const session = useSyncExternalStore(subscribeOpenProjectSession, readOpenProjectSession);
  const dashboardContextPane =
    isDesktopFolderHomePath(location.pathname) &&
    !new URLSearchParams(location.search).has('manage') &&
    !new URLSearchParams(location.search).has('unitId');
  // Packaged/dev entry is `/desktop-project`; `/` is the rail Home link. Both must hide the pane.
  const hideSidePane = isDesktopFolderHomePath(location.pathname) && !dashboardContextPane;
  const isTranscriptionRoute = isTranscriptionWorkspacePathname(location.pathname);
  const desktopContextPane =
    isTranscriptionRoute && featureFlags.desktopTranscriptionWorkspaceEnabled;
  const shellBodyRef = useRef<HTMLDivElement | null>(null);
  const shellDragCleanupRef = useRef<(() => void) | null>(null);
  const [dockedCollapsed, setDockedCollapsed] = useState(
    () => readLocalStorageValue(SIDE_PANE_COLLAPSED_KEY) === '1',
  );
  const [sidePaneWidth, setSidePaneWidth] = useState(readPersistedSidePaneWidth);
  const [dashboardNarrow, setDashboardNarrow] = useState(false);
  // The narrow dashboard uses a temporary overlay. Window sizing during startup
  // and toggling that overlay must both preserve the docked pane preference.
  const [overlayCollapsed, setOverlayCollapsed] = useState(true);
  const overlay = dashboardContextPane && dashboardNarrow;
  const isSidePaneCollapsed = overlay ? overlayCollapsed : dockedCollapsed;
  const setIsSidePaneCollapsed = overlay ? setOverlayCollapsed : setDockedCollapsed;
  useLayoutEffect(() => {
    if (desktopContextPane && featureFlags.desktopInterlocutorsEnabled) {
      const reveal = () => setDockedCollapsed(false);
      window.addEventListener('jieyu:show-conflicts', reveal);
      return () => window.removeEventListener('jieyu:show-conflicts', reveal);
    }
    if (!dashboardContextPane) return;
    const media = window.matchMedia?.('(max-width: 1024px)');
    if (!media) return;
    const update = () => {
      setDashboardNarrow(media.matches);
      if (media.matches) setOverlayCollapsed(true);
    };
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [dashboardContextPane, desktopContextPane, session, location.search]);
  const shownPaneWidth = dashboardContextPane
    ? SIDE_PANE_DEFAULT_WIDTH
    : desktopContextPane && sidePaneWidth === SIDE_PANE_DEFAULT_WIDTH
      ? DESKTOP_CONTEXT_PANE_WIDTH
      : sidePaneWidth;

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDE_PANE_COLLAPSED_KEY, dockedCollapsed ? '1' : '0');
    } catch {
      // Ignore persistence failures and keep the in-memory panel state.
    }
  }, [dockedCollapsed]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDE_PANE_WIDTH_KEY, String(sidePaneWidth));
    } catch {
      // Ignore storage write failures.
    }
  }, [sidePaneWidth]);

  useEffect(
    () => () => {
      shellDragCleanupRef.current?.();
    },
    [],
  );

  const shellStyle = useMemo(
    () =>
      ({
        '--pane-content-width': `${shownPaneWidth}px`,
        ['--side-pane-width' as '--side-pane-width']:
          hideSidePane || isSidePaneCollapsed ? '0px' : `${shownPaneWidth}px`,
      }) as CSSProperties,
    [hideSidePane, isSidePaneCollapsed, shownPaneWidth],
  );

  usePanelAutoCollapse({
    isCollapsed: isSidePaneCollapsed,
    setIsCollapsed: setIsSidePaneCollapsed,
    boundaryRef: shellBodyRef,
    panelSelector: '.app-side-pane',
    toggleSelector: '.app-side-pane-collapse-toggle',
    resizerSelector: '.app-side-pane-resizer',
    ignoreSelectors: [
      '.app-left-rail',
      '.project-split',
      ...(desktopContextPane
        ? ['.timeline-annotation', '.desktop-tx-waveband', '[data-point-id]']
        : []),
    ],
    ignoreInteractiveElements: true,
  });

  const resize = usePanelResize({
    sidePane: {
      isCollapsed: isSidePaneCollapsed,
      width: shownPaneWidth,
      setWidth: setSidePaneWidth,
      boundaryRef: shellBodyRef,
      dragCleanupRef: shellDragCleanupRef,
      side: 'left',
      minWidth: desktopContextPane ? DESKTOP_CONTEXT_PANE_WIDTH : SIDE_PANE_MIN_WIDTH,
      maxWidth: SIDE_PANE_MAX_WIDTH,
      maxWidthRatio: 0.45,
      defaultWidth: SIDE_PANE_DEFAULT_WIDTH,
    },
  });

  return {
    location,
    hideSidePane,
    isTranscriptionRoute,
    desktopContextPane,
    dashboardContextPane,
    dashboardNarrow,
    shellBodyRef,
    shellStyle,
    isSidePaneCollapsed,
    setIsSidePaneCollapsed,
    sidePaneWidth: shownPaneWidth,
    minWidth: desktopContextPane ? DESKTOP_CONTEXT_PANE_WIDTH : SIDE_PANE_MIN_WIDTH,
    maxWidth: SIDE_PANE_MAX_WIDTH,
    ...resize,
  };
}
