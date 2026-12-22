import {
  readViewPreference as readLocalStorageValue,
  saveViewPreference,
} from './desktopViewPreferences';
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

function readPersistedSidePaneWidth(): number | null {
  const raw = readLocalStorageValue(SIDE_PANE_WIDTH_KEY);
  if (raw) {
    const next = Number(raw);
    if (Number.isFinite(next) && next >= DESKTOP_CONTEXT_PANE_WIDTH && next <= SIDE_PANE_MAX_WIDTH)
      return next;
  }
  return null;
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
  // The dashboard overlay and temporary transcription fold leave the docked preference intact.
  const [overlayCollapsed, setOverlayCollapsed] = useState(true);
  const overlay = (dashboardContextPane || desktopContextPane) && dashboardNarrow;
  const isSidePaneCollapsed = overlay ? overlayCollapsed : dockedCollapsed;
  const setIsSidePaneCollapsed = overlay ? setOverlayCollapsed : setDockedCollapsed;
  useLayoutEffect(() => {
    if (desktopContextPane && featureFlags.desktopInterlocutorsEnabled) {
      const reveal = () => setIsSidePaneCollapsed(false);
      window.addEventListener('jieyu:show-conflicts', reveal);
      return () => window.removeEventListener('jieyu:show-conflicts', reveal);
    }
    return undefined;
  }, [desktopContextPane, setIsSidePaneCollapsed]);
  useLayoutEffect(() => {
    if (!dashboardContextPane && !desktopContextPane) return;
    const media = window.matchMedia?.(
      desktopContextPane ? '(max-width: 900px)' : '(max-width: 1024px)',
    );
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
    : desktopContextPane
      ? (sidePaneWidth ?? DESKTOP_CONTEXT_PANE_WIDTH)
      : Math.max(SIDE_PANE_MIN_WIDTH, sidePaneWidth ?? SIDE_PANE_DEFAULT_WIDTH);

  const previous = useRef({ dockedCollapsed, sidePaneWidth });
  useEffect(() => {
    if (previous.current.dockedCollapsed !== dockedCollapsed)
      saveViewPreference(SIDE_PANE_COLLAPSED_KEY, dockedCollapsed ? '1' : '0');
    if (sidePaneWidth !== null && previous.current.sidePaneWidth !== sidePaneWidth)
      saveViewPreference(SIDE_PANE_WIDTH_KEY, String(sidePaneWidth));
    previous.current = { dockedCollapsed, sidePaneWidth };
  }, [dockedCollapsed, sidePaneWidth]);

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
      setWidth: (value) =>
        setSidePaneWidth(typeof value === 'function' ? value(shownPaneWidth) : value),
      boundaryRef: shellBodyRef,
      dragCleanupRef: shellDragCleanupRef,
      side: 'left',
      minWidth: desktopContextPane ? DESKTOP_CONTEXT_PANE_WIDTH : SIDE_PANE_MIN_WIDTH,
      maxWidth: SIDE_PANE_MAX_WIDTH,
      maxWidthRatio: 0.45,
      defaultWidth: desktopContextPane ? DESKTOP_CONTEXT_PANE_WIDTH : SIDE_PANE_DEFAULT_WIDTH,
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
