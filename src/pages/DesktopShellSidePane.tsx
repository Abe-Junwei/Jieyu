import {
  useEffect,
  useRef,
  type PointerEvent,
  type KeyboardEvent,
  type SyntheticEvent,
} from 'react';
import { useFocusTrap } from '../hooks/ui/useFocusTrap';
import {
  DismissTemporaryPaneContext,
  useAppSidePaneRegistrationSnapshot,
} from '../contexts/AppSidePaneContext';
import { IconTipTrigger } from '../components/ui/IconTip';
import { t, type Locale } from '../i18n';
import type { DesktopNavItem } from './desktopShellNav';

export function DesktopShellSidePane({
  locale,
  activeNavItem,
  isTranscriptionRoute,
  isSidePaneCollapsed,
  sidePaneWidth,
  minWidth,
  maxWidth,
  handleSidePaneResizeStart,
  handleSidePaneResizeKeyDown,
  handleSidePaneResizeReset,
  handleSidePaneToggle,
  modal = false,
}: {
  locale: Locale;
  activeNavItem: DesktopNavItem | undefined;
  isTranscriptionRoute: boolean;
  isSidePaneCollapsed: boolean;
  sidePaneWidth: number;
  minWidth: number;
  maxWidth: number;
  handleSidePaneResizeStart: (event: PointerEvent<HTMLDivElement>) => void;
  handleSidePaneResizeKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  handleSidePaneResizeReset: () => void;
  handleSidePaneToggle: (event?: SyntheticEvent<HTMLElement>) => void;
  modal?: boolean;
}) {
  const paneRef = useRef<HTMLElement>(null);
  const wasModal = useRef(false);
  useEffect(() => {
    if (!isSidePaneCollapsed) {
      paneRef.current?.querySelector<HTMLElement>('[data-focus-on-expand]')?.focus();
    }
  }, [isSidePaneCollapsed]);
  useFocusTrap(paneRef, modal && !isSidePaneCollapsed, handleSidePaneToggle);
  useEffect(() => {
    if (wasModal.current && (!modal || isSidePaneCollapsed))
      document.querySelector<HTMLButtonElement>('.app-left-rail-pane-toggle')?.focus();
    wasModal.current = modal && !isSidePaneCollapsed;
  }, [modal, isSidePaneCollapsed]);
  const sidePaneRegistration = useAppSidePaneRegistrationSnapshot();
  const sidePaneTitle =
    sidePaneRegistration?.title ?? activeNavItem?.label ?? t(locale, 'app.sidePane.defaultTitle');
  const sidePaneSubtitle =
    sidePaneRegistration?.subtitle ??
    activeNavItem?.summary ??
    t(locale, 'app.sidePane.defaultSubtitle');
  const sidePaneBody =
    sidePaneRegistration == null ? (
      <div className="app-side-pane-empty-state entry-card entry-card--dashed entry-card--compact">
        <strong>{sidePaneTitle}</strong>
        <span>{sidePaneSubtitle}</span>
        <p>{t(locale, 'app.sidePane.emptyDesc')}</p>
      </div>
    ) : (
      sidePaneRegistration.content
    );

  return (
    <>
      <aside
        ref={paneRef}
        inert={isSidePaneCollapsed}
        aria-hidden={isSidePaneCollapsed}
        role={modal && !isSidePaneCollapsed ? 'dialog' : undefined}
        aria-modal={modal && !isSidePaneCollapsed ? true : undefined}
        tabIndex={modal ? -1 : undefined}
        className={`app-side-pane ${isTranscriptionRoute ? 'app-side-pane-transcription' : ''} ${isSidePaneCollapsed ? 'app-side-pane-collapsed' : ''}`}
        aria-label={t(locale, 'app.sidePane.aria.panel')}
      >
        <div className="app-side-pane-header">
          <p className="app-side-pane-title">{sidePaneTitle}</p>
          {sidePaneSubtitle.length > 0 ? (
            <p className="app-side-pane-subtitle">{sidePaneSubtitle}</p>
          ) : null}
        </div>
        <div className="app-side-pane-body">
          <div
            id="app-side-pane-body-slot"
            className="app-side-pane-body-slot"
            role="group"
            aria-label={t(locale, 'app.sidePane.aria.content')}
          >
            <DismissTemporaryPaneContext.Provider value={modal ? handleSidePaneToggle : undefined}>
              {sidePaneBody}
            </DismissTemporaryPaneContext.Provider>
          </div>
        </div>
      </aside>
      <div
        className={`app-side-pane-handle-cluster ${isTranscriptionRoute ? 'app-side-pane-handle-cluster-transcription' : ''}`}
        role="region"
        aria-label={t(locale, 'app.sidePane.aria.controls')}
      >
        <div
          className="app-side-pane-resizer sidebar-handle-resizer"
          onPointerDown={handleSidePaneResizeStart}
          onKeyDown={handleSidePaneResizeKeyDown}
          onDoubleClick={handleSidePaneResizeReset}
          role="separator"
          tabIndex={isSidePaneCollapsed ? -1 : 0}
          aria-orientation="vertical"
          aria-valuemin={minWidth}
          aria-valuemax={maxWidth}
          aria-valuenow={sidePaneWidth}
          aria-label={t(locale, 'app.sidePane.aria.resize')}
        />
        <IconTipTrigger
          label={
            isSidePaneCollapsed
              ? t(locale, 'app.sidePane.expand')
              : t(locale, 'app.sidePane.collapse')
          }
        >
          <button
            type="button"
            className="app-side-pane-collapse-toggle sidebar-handle-toggle is-left"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={handleSidePaneToggle}
            aria-expanded={!isSidePaneCollapsed}
            aria-label={
              isSidePaneCollapsed
                ? t(locale, 'app.sidePane.expand')
                : t(locale, 'app.sidePane.collapse')
            }
          />
        </IconTipTrigger>
      </div>
    </>
  );
}
