import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { PanelFeedback } from '../components/ui/PanelFeedback';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import { centerBackupTime } from './DesktopProjectCenterItems';
import type { useDesktopProjectCenterController } from './useDesktopProjectCenterController';

type Model = ReturnType<typeof useDesktopProjectCenterController>;

export function BackupCopy({ model }: { model: Model }) {
  const locale = useLocale();
  const navigate = useNavigate();
  const location = useLocation();
  const result = useRef<HTMLDivElement>(null);
  const pending = useRef<{ marker: number; token: string; session: string | null } | null>(null);
  const copy = model.copy;
  const project = copy?.project;
  const item = copy?.item;
  useEffect(() => {
    result.current?.scrollIntoView?.({ block: 'nearest' });
  }, [copy?.token, model.openFailed]);
  // The router must settle all draft/recording blockers before IPC can switch sessions.
  // The marker carries no grant and is inert without the current click's in-memory token.
  useEffect(() => {
    const request = pending.current;
    if (
      !request ||
      location.pathname !== '/' ||
      location.state?.backupNavigation !== request.marker
    )
      return;
    pending.current = null;
    model.openCopy(request.token, request.session);
  }, [location, model]);
  if (!copy) return null;
  const open = () => {
    const marker = Date.now();
    pending.current = { marker, token: copy.token, session: readOpenProjectSession() };
    void navigate('/', { state: { backupNavigation: marker } });
  };
  return (
    <div className="project-center-copy" role="status" ref={result}>
      <div className="project-center-copy-title">
        <JieyuIcon name="Check" />
        <h2>{t(locale, 'app.center.copySuccess')}</h2>
      </div>
      {project && (
        <p>
          {dashboardTitle(project.title, locale)}
          {item ? ' · ' + centerBackupTime(item, locale) : ''}
        </p>
      )}
      <p className="dashboard-path">
        {tf(locale, 'app.center.copyReady', { folder: copy.folder })}
      </p>
      {model.openFailed && (
        <PanelFeedback role="alert" level="error">
          {t(locale, 'app.desktopRead.backupOpenFailed')}
        </PanelFeedback>
      )}
      <div className="project-center-copy-actions">
        <p>{t(locale, 'app.center.originalsUnchanged')}</p>
        <PanelButton variant="primary" disabled={model.busy} onClick={open}>
          {t(locale, 'app.desktopRead.backupOpen')}
        </PanelButton>
      </div>
    </div>
  );
}
