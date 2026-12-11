import { featureFlags } from '../ai/config/featureFlags';
import type { useDesktopRecentProjectsController } from './useDesktopRecentProjectsController';
import { PanelButton } from '../components/ui/PanelButton';
import { t, useLocale } from '../i18n';
import '../styles/pages/desktop-recent-projects.css';
export function DesktopRecentProjectsPage({
  actions,
  onCreate,
}: {
  actions: ReturnType<typeof useDesktopRecentProjectsController>;
  onCreate: () => void;
}) {
  const locale = useLocale();
  return (
    <section className="desktop-recent-projects" aria-busy={actions.busy}>
      <header>
        <h1>{t(locale, 'app.workspace.projects')}</h1>
        <p>{t(locale, 'app.dashboard.subtitle')}</p>
      </header>
      <div className="desktop-recent-projects__empty">
        <h2>
          {t(locale, actions.entries.length ? 'app.center.chooseProject' : 'app.center.noRecent')}
        </h2>
        <p>{t(locale, 'app.dashboard.empty')}</p>
        {actions.busy && <p role="status">{t(locale, 'app.dashboard.opening')}</p>}
        {actions.unavailable && (
          <div role="alert">
            <p>{t(locale, 'app.dashboard.unavailable')}</p>
            <PanelButton onClick={() => void actions.reload()}>
              {t(locale, 'app.dashboard.retry')}
            </PanelButton>
          </div>
        )}
        <div className="desktop-recent-projects__actions">
          <PanelButton variant="primary" disabled={actions.busy} onClick={onCreate}>
            {t(locale, 'app.dashboard.newProject')}
          </PanelButton>
          <PanelButton disabled={actions.busy} onClick={() => void actions.choose()}>
            {t(locale, 'app.dashboard.openFolder')}
          </PanelButton>
          {featureFlags.desktopVideoAnnotationEnabled && actions.openExchange && (
            <PanelButton disabled={actions.busy} onClick={() => void actions.openExchange?.()}>
              {t(locale, 'transcription.video.exchangeOpen')}
            </PanelButton>
          )}
        </div>
      </div>
    </section>
  );
}
