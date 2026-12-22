import { QingEmptyContext } from './components/QingEmpty';
import './styles/pages/desktop-help-updates.css';
import { useDesktopHelpUpdatesController } from './pages/useDesktopHelpUpdatesController';
import { useDesktopHelpController } from './pages/useDesktopHelpController';
import { HELP_HOST_ATTRIBUTE } from './pages/helpViewState';
import { useHelpViewLayout } from './pages/useHelpViewLayout';
import { lazy, Suspense, useMemo, useState, type SyntheticEvent } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { featureFlags } from './ai/config/featureFlags';
import { ToastProvider } from './contexts/ToastContext';
import { AppGlobalToastHost } from './components/AppGlobalToastHost';
import { AppOfflineStatusBanner } from './components/AppOfflineStatusBanner';
import { WorkspaceReturnBanner } from './components/WorkspaceReturnBanner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DevErrorAggregationPanel } from './components/DevErrorAggregationPanel';
import { DesktopRoute, DesktopUnavailable } from './components/DesktopRoute';
import { JieyuIcon } from './components/ui/JieyuIcon';
import { IconTipTrigger } from './components/ui/IconTip';
import { AiPanelProvider } from './contexts/AiPanelContext';
import { AppSidePaneProvider, DismissTemporaryPaneContext } from './contexts/AppSidePaneContext';
import { AssetPanelProvider, type AssetPanelContextValue } from './contexts/AssetPanelContext';
import { LocaleProvider, t } from './i18n';
import { JIEYU_ICON_NAV } from './utils/jieyuIcon';
import { DesktopSettingsDialog } from './pages/DesktopSettingsDialog';
import { DesktopRailSubnavSlotContext } from './pages/DesktopRailSubnav';
import { DesktopShellSidePane } from './pages/DesktopShellSidePane';
import {
  activeDesktopNav,
  desktopPrimaryNav,
  desktopSecondaryNav,
  resolveDesktopNavTo,
} from './pages/desktopShellNav';
import { useDesktopShellPreferences } from './pages/useDesktopShellPreferences';
import { isDesktopFolderHomePath, useDesktopShellSidePane } from './pages/useDesktopShellSidePane';

const DesktopHomePage = lazy(() =>
  import('./pages/DesktopHomePage').then((m) => ({ default: m.DesktopHomePage })),
);
const DesktopTranscriptionWorkspacePage = lazy(() =>
  import('./pages/DesktopTranscriptionWorkspacePage').then((m) => ({
    default: m.DesktopTranscriptionWorkspacePage,
  })),
);
const DesktopCorpusPage = lazy(() =>
  import('./pages/DesktopCorpusPage').then((m) => ({ default: m.DesktopCorpusPage })),
);
const DesktopAnnotationPage = lazy(() =>
  import('./pages/DesktopAnnotationPage').then((m) => ({ default: m.DesktopAnnotationPage })),
);
const DesktopLexiconPage = lazy(() =>
  import('./pages/DesktopLexiconPage').then((m) => ({ default: m.DesktopLexiconPage })),
);
const DesktopCatalogPage = lazy(() =>
  import('./pages/DesktopCatalogPage').then((m) => ({ default: m.DesktopCatalogPage })),
);
const DesktopAnalysisPage = lazy(() =>
  import('./pages/DesktopAnalysisPage').then((m) => ({ default: m.DesktopAnalysisPage })),
);

function DesktopNotFound({
  locale,
}: {
  locale: ReturnType<typeof useDesktopShellPreferences>['locale'];
}) {
  return (
    <section className="panel">
      <h2>{t(locale, 'app.notFound.title')}</h2>
      <p>{t(locale, 'app.notFound.desc')}</p>
    </section>
  );
}

export function DesktopApp() {
  const prefs = useDesktopShellPreferences();
  const [railSubnavSlot, setRailSubnavSlot] = useState<HTMLDivElement | null>(null);
  const help = useDesktopHelpController(prefs.locale);
  const updates = useDesktopHelpUpdatesController(featureFlags.desktopHelpEnabled);
  const pane = useDesktopShellSidePane();
  const onRailClickCapture = useHelpViewLayout(help.active, help.close, pane.location.pathname);
  const primaryNav = desktopPrimaryNav(prefs.locale);
  const secondaryNav = desktopSecondaryNav(prefs.locale);
  const navItems = [...primaryNav, ...secondaryNav];
  const activeNavItem = activeDesktopNav(navItems, pane.location.pathname);
  const assetPanelCtx = useMemo<AssetPanelContextValue>(() => ({ openPanel() {} }), []);
  const shellStyleProps = { style: pane.shellStyle };
  const handleSidePaneToggle = (event?: SyntheticEvent<HTMLElement>) => {
    event?.stopPropagation();
    pane.setIsSidePaneCollapsed((prev) => !prev);
  };

  const shell = (
    <ErrorBoundary>
      <LocaleProvider locale={prefs.locale}>
        <ToastProvider>
          <AppSidePaneProvider>
            <div
              className={`app-shell ${isDesktopFolderHomePath(pane.location.pathname) ? 'app-shell-home' : ''} ${pane.isTranscriptionRoute ? 'app-shell-transcription' : ''} ${pane.desktopContextPane ? 'app-shell-desktop-transcription' : ''} ${pane.dashboardContextPane ? 'app-shell-desktop-dashboard' : ''} ${pane.isSidePaneCollapsed ? 'app-shell-side-pane-collapsed' : ''}`}
              {...shellStyleProps}
            >
              <div role="region" aria-label={t(prefs.locale, 'app.shell.aria.notices')}>
                <AppOfflineStatusBanner locale={prefs.locale} />
                {help.error ? <p role="alert">{help.error}</p> : null}
                {updates.persistenceFailed ? (
                  <p role="status">{t(prefs.locale, 'app.help.updateStorageFailed')}</p>
                ) : null}
                <WorkspaceReturnBanner locale={prefs.locale} />
              </div>
              <div ref={pane.shellBodyRef} className="app-shell-body">
                <aside
                  className="app-left-rail"
                  aria-label={t(prefs.locale, 'app.leftRail.aria.navigation')}
                  onClickCapture={onRailClickCapture}
                >
                  {!pane.hideSidePane ? (
                    <IconTipTrigger
                      label={t(
                        prefs.locale,
                        pane.isSidePaneCollapsed ? 'app.sidePane.expand' : 'app.sidePane.collapse',
                      )}
                      corner
                    >
                      <button
                        type="button"
                        className="app-left-rail-pane-toggle"
                        aria-expanded={!pane.isSidePaneCollapsed}
                        aria-label={t(
                          prefs.locale,
                          pane.isSidePaneCollapsed
                            ? 'app.sidePane.expand'
                            : 'app.sidePane.collapse',
                        )}
                        onClick={handleSidePaneToggle}
                      >
                        <JieyuIcon
                          className={JIEYU_ICON_NAV}
                          name={pane.isSidePaneCollapsed ? 'PanelLeftOpen' : 'PanelLeftClose'}
                          aria-hidden
                        />
                      </button>
                    </IconTipTrigger>
                  ) : null}
                  <nav
                    className="app-left-rail-group app-left-rail-primary"
                    aria-label={t(prefs.locale, 'app.navGroup.core')}
                  >
                    {primaryNav.map((item) => {
                      const link = (
                        <IconTipTrigger key={item.to} label={item.label} corner>
                          <NavLink
                            to={resolveDesktopNavTo(item.to)}
                            end={item.to === '/'}
                            className={({ isActive }) =>
                              isActive ? 'left-rail-btn left-rail-btn-active' : 'left-rail-btn'
                            }
                            aria-label={item.label}
                          >
                            <JieyuIcon name={item.icon} aria-hidden className={JIEYU_ICON_NAV} />
                            <span>{item.label}</span>
                          </NavLink>
                        </IconTipTrigger>
                      );
                      const path = pane.location.pathname;
                      const current =
                        item.to === '/'
                          ? path === '/'
                          : path === item.to || path.startsWith(`${item.to}/`);
                      return (
                        <div key={item.to} className="desktop-rail-subnav-host">
                          {link}
                          <div data-route={item.to} ref={current ? setRailSubnavSlot : undefined} />
                        </div>
                      );
                    })}
                  </nav>
                  <div
                    className="app-left-rail-footer"
                    aria-label={t(prefs.locale, 'app.leftRail.aria.footer')}
                  >
                    {featureFlags.desktopHelpEnabled ? (
                      <IconTipTrigger
                        label={t(
                          prefs.locale,
                          updates.hasUpdates ? 'app.help.hasUpdates' : 'app.help.open',
                        )}
                        corner
                      >
                        <button
                          type="button"
                          className="left-rail-btn left-rail-btn-utility"
                          aria-label={t(
                            prefs.locale,
                            help.opening
                              ? 'app.help.opening'
                              : updates.hasUpdates
                                ? 'app.help.hasUpdates'
                                : 'app.help.open',
                          )}
                          disabled={help.opening}
                          aria-pressed={help.active}
                          data-help-toggle
                          onClick={() =>
                            help.active
                              ? help.close()
                              : void help.open(updates.hasUpdates ? 'updates' : 'home')
                          }
                        >
                          <JieyuIcon name="CircleHelp" aria-hidden className={JIEYU_ICON_NAV} />
                          {updates.hasUpdates ? (
                            <i className="desktop-help-update-dot" aria-hidden="true" />
                          ) : null}
                        </button>
                      </IconTipTrigger>
                    ) : null}
                    <IconTipTrigger
                      label={t(prefs.locale, 'transcription.voiceWidget.settings.button')}
                      corner
                    >
                      <button
                        type="button"
                        className="left-rail-btn left-rail-btn-utility"
                        aria-label={t(prefs.locale, 'transcription.voiceWidget.settings.button')}
                        onClick={prefs.openSettings}
                      >
                        <JieyuIcon name="Settings" aria-hidden className={JIEYU_ICON_NAV} />
                      </button>
                    </IconTipTrigger>
                  </div>
                </aside>
                {pane.hideSidePane ? null : (
                  <DesktopShellSidePane
                    modal={pane.dashboardContextPane && pane.dashboardNarrow}
                    locale={prefs.locale}
                    activeNavItem={activeNavItem}
                    isTranscriptionRoute={pane.isTranscriptionRoute}
                    isSidePaneCollapsed={pane.isSidePaneCollapsed}
                    sidePaneWidth={pane.sidePaneWidth}
                    minWidth={pane.minWidth}
                    maxWidth={pane.maxWidth}
                    handleSidePaneResizeStart={pane.handleSidePaneResizeStart}
                    handleSidePaneResizeKeyDown={pane.handleSidePaneResizeKeyDown}
                    handleSidePaneResizeReset={pane.handleSidePaneResizeReset}
                    handleSidePaneToggle={handleSidePaneToggle}
                  />
                )}
                {pane.dashboardContextPane && pane.dashboardNarrow && !pane.isSidePaneCollapsed && (
                  <button
                    className="dashboard-pane-backdrop"
                    aria-label={t(prefs.locale, 'app.sidePane.collapse')}
                    onClick={handleSidePaneToggle}
                    tabIndex={-1}
                  />
                )}
                <main
                  tabIndex={-1}
                  className={`app-main ${pane.isTranscriptionRoute ? 'app-main-transcription' : ''}`}
                  {...{ [HELP_HOST_ATTRIBUTE]: '' }}
                  inert={help.active}
                >
                  <h1 className="app-main-screen-reader-heading">{activeNavItem?.label}</h1>
                  <AiPanelProvider>
                    <AssetPanelProvider value={assetPanelCtx}>
                      <Suspense fallback={<div className="app-route-loading" aria-busy="true" />}>
                        <DesktopRailSubnavSlotContext.Provider
                          value={
                            railSubnavSlot?.dataset.route === activeNavItem?.to
                              ? railSubnavSlot
                              : null
                          }
                        >
                          <Routes location={pane.location}>
                            <Route
                              path="/"
                              element={
                                <DesktopRoute
                                  folder
                                  desktop={() => (
                                    <DismissTemporaryPaneContext.Provider
                                      value={
                                        pane.dashboardContextPane &&
                                        pane.dashboardNarrow &&
                                        !pane.isSidePaneCollapsed
                                          ? () => pane.setIsSidePaneCollapsed(true)
                                          : undefined
                                      }
                                    >
                                      <DesktopHomePage />
                                    </DismissTemporaryPaneContext.Provider>
                                  )}
                                />
                              }
                            />
                            <Route
                              path="/desktop-project"
                              element={
                                <DesktopRoute
                                  folder
                                  desktop={() => (
                                    <Navigate
                                      to={{
                                        pathname: '/',
                                        search: pane.location.search,
                                        hash: pane.location.hash,
                                      }}
                                      replace
                                    />
                                  )}
                                />
                              }
                            />
                            <Route
                              path="/transcription"
                              element={
                                <DesktopRoute
                                  desktop={() =>
                                    featureFlags.desktopTranscriptionWorkspaceEnabled ? (
                                      <DesktopTranscriptionWorkspacePage />
                                    ) : (
                                      <DesktopUnavailable />
                                    )
                                  }
                                />
                              }
                            />
                            <Route
                              path="/assets/language-metadata"
                              element={
                                <DesktopRoute
                                  desktop={(host) => (
                                    <DesktopCatalogPage host={host} section="language" />
                                  )}
                                />
                              }
                            />
                            <Route
                              path="/assets/structural-profiles"
                              element={
                                <DesktopRoute
                                  desktop={(host) => (
                                    <DesktopCatalogPage host={host} section="structure" />
                                  )}
                                />
                              }
                            />
                            <Route
                              path="/assets/orthographies"
                              element={
                                <DesktopRoute
                                  desktop={(host) => (
                                    <DesktopCatalogPage host={host} section="orthography" />
                                  )}
                                />
                              }
                            />
                            <Route
                              path="/assets/orthography-bridges"
                              element={
                                <DesktopRoute
                                  desktop={(host) => (
                                    <DesktopCatalogPage host={host} section="bridge" />
                                  )}
                                />
                              }
                            />
                            <Route
                              path="/annotation"
                              element={
                                <DesktopRoute
                                  desktop={(host) => <DesktopAnnotationPage host={host} />}
                                />
                              }
                            />
                            <Route
                              path="/analysis"
                              element={
                                <DesktopRoute
                                  desktop={(host) => <DesktopAnalysisPage host={host} />}
                                />
                              }
                            />
                            <Route path="/writing" element={<Navigate to="/corpus" replace />} />
                            <Route
                              path="/corpus"
                              element={<DesktopRoute desktop={() => <DesktopCorpusPage />} />}
                            />
                            <Route
                              path="/lexicon"
                              element={
                                <DesktopRoute
                                  desktop={(host) => <DesktopLexiconPage host={host} />}
                                />
                              }
                            />
                            <Route path="*" element={<DesktopNotFound locale={prefs.locale} />} />
                          </Routes>
                        </DesktopRailSubnavSlotContext.Provider>
                      </Suspense>
                    </AssetPanelProvider>
                  </AiPanelProvider>
                </main>
              </div>
              {import.meta.env.DEV ? <DevErrorAggregationPanel /> : null}
              <AppGlobalToastHost />
              <DesktopSettingsDialog
                isOpen={prefs.isSettingsOpen}
                onClose={prefs.closeSettings}
                locale={prefs.locale}
                appearanceControl={prefs.appearanceControl}
                themeMode={prefs.themeMode}
                onThemeChange={prefs.setThemeMode}
                onLocaleChange={prefs.handleLocaleChange}
                fontScale={prefs.uiFontScale}
                fontScaleMode={prefs.uiFontScaleMode}
                onFontScaleChange={prefs.handleFontScaleChange}
                onFontScaleModeChange={prefs.handleFontScaleModeChange}
              />
            </div>
          </AppSidePaneProvider>
        </ToastProvider>
      </LocaleProvider>
    </ErrorBoundary>
  );
  return (
    <QingEmptyContext.Provider value={prefs.appearanceControl.value === 'qing'}>
      {shell}
    </QingEmptyContext.Provider>
  );
}
