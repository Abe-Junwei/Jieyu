import { QingEmpty } from '../components/QingEmpty';
import { useLayoutEffect, useRef } from 'react';
import { DesktopPageHeader } from '../components/ui/DesktopPageHeader';
import { DesktopEmptyState } from './DesktopCollectionState';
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
  const firstUse = !actions.entries.length && !actions.unavailable && !actions.busy;
  const retrying = useRef(false);
  const retry = useRef<HTMLButtonElement>(null);
  const openFolder = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!retrying.current || actions.busy) return;
    retrying.current = false;
    if (document.activeElement === document.body) (retry.current ?? openFolder.current)?.focus();
  }, [actions.busy, actions.unavailable]);
  return (
    <section className="desktop-recent-projects" aria-busy={actions.busy}>
      <DesktopPageHeader title={t(locale, 'app.workspace.projects')}>
        <p>{t(locale, 'app.dashboard.subtitle')}</p>
      </DesktopPageHeader>
      <DesktopEmptyState
        centered={!actions.busy && !actions.unavailable}
        icon={firstUse && <QingEmpty scene="welcome" />}
        title={t(locale, firstUse ? 'app.center.noRecent' : 'app.center.chooseProject')}
        description={t(locale, 'app.dashboard.empty')}
      >
        {actions.busy && <p role="status">{t(locale, 'app.dashboard.opening')}</p>}
        {actions.unavailable && !actions.busy && (
          <div className="desktop-collection-state" role="alert">
            <p>{t(locale, 'app.dashboard.unavailable')}</p>
            <PanelButton
              variant="subtle"
              icon="RotateCcw"
              ref={retry}
              onClick={() => {
                retrying.current = true;
                void actions.reload();
              }}
            >
              {t(locale, 'app.dashboard.retry')}
            </PanelButton>
          </div>
        )}
        <div className="desktop-recent-projects__actions">
          <PanelButton variant="primary" disabled={actions.busy} onClick={onCreate}>
            {t(locale, 'app.dashboard.newProject')}
          </PanelButton>
          <PanelButton
            ref={openFolder}
            data-open-project=""
            disabled={actions.busy}
            onClick={() => void actions.choose()}
          >
            {t(locale, 'app.dashboard.openFolder')}
          </PanelButton>
          {featureFlags.desktopVideoAnnotationEnabled && actions.openExchange && (
            <PanelButton disabled={actions.busy} onClick={() => void actions.openExchange?.()}>
              {t(locale, 'transcription.video.exchangeOpen')}
            </PanelButton>
          )}
        </div>
      </DesktopEmptyState>
    </section>
  );
}
