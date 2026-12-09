import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle, projectPathLabel } from './desktopDashboardDisplay';
import { DesktopProjectCenterItems, centerBackupTime } from './DesktopProjectCenterItems';
import { DesktopProjectCenterRestoreDialog } from './DesktopProjectCenterRestoreDialog';
import { useDesktopProjectCenterController } from './useDesktopProjectCenterController';
import '../styles/pages/desktop-project-center.css';
import '../styles/pages/desktop-project-creation.css';
export function DesktopProjectCenterPage({
  host,
  tool,
  onOpened,
}: {
  host: DesktopReadHost;
  tool: 'recycle' | 'backups';
  onOpened: (id: string) => void;
}) {
  const locale = useLocale();
  const navigate = useNavigate();
  const model = useDesktopProjectCenterController(host, onOpened, tool);
  const heading = useRef<HTMLHeadingElement>(null);
  const copyResult = useRef<HTMLDivElement>(null);
  const unavailable = model.selected.filter(
    (p) => p.status !== 'ready' || (tool === 'backups' && p.backupStatus !== 'ready'),
  );
  const copyInfo = model.snapshot?.lastRestore;
  const copyProject = model.projects.find((p) => p.key === copyInfo?.projectKey);
  const copyBackup = copyProject?.backups.find((b) => b.id === copyInfo?.backupId);
  useEffect(() => {
    heading.current?.focus();
  }, [tool]);
  useEffect(() => {
    if (tool === 'backups') copyResult.current?.scrollIntoView?.({ block: 'nearest' });
  }, [tool, model.copy?.token]);
  return (
    <section className="desktop-project-center" aria-busy={model.busy}>
      <header className="project-center-header">
        <h1 ref={heading} tabIndex={-1}>
          {t(locale, `app.center.${tool}`)}
        </h1>
        <PanelButton onClick={() => void navigate('/desktop-project')}>
          {t(locale, 'app.center.back')}
        </PanelButton>
      </header>
      <p className="project-center-scope">{t(locale, 'app.center.scope')}</p>
      <p className="project-center-hint">
        {t(locale, tool === 'recycle' ? 'app.center.recycleHint' : 'app.center.backupHint')}
      </p>
      <div className="project-center-toolbar">
        <label className="project-center-filter">
          <span>{t(locale, 'app.center.columnProject')}</span>
          <select
            aria-label={t(locale, 'app.center.projectFilter')}
            disabled={model.busy}
            value={model.filter}
            onChange={(e) => model.setFilter(e.target.value)}
          >
            <option value="">{t(locale, 'app.center.all')}</option>
            {model.projects.map((p) => (
              <option key={p.key} value={p.key} title={p.location}>
                {dashboardTitle(p.title, locale)} ·{' '}
                {projectPathLabel(
                  p.location,
                  model.projects.map((row) => row.location),
                )}
              </option>
            ))}
          </select>
        </label>
        <span role="status">
          {tf(locale, tool === 'backups' ? 'app.center.backupCount' : 'app.center.recycleCount', {
            count: model.items.length,
          })}
        </span>
        <div
          className="dashboard-view-switch"
          role="group"
          aria-label={t(locale, 'app.center.view')}
        >
          {(['cards', 'list'] as const).map((view) => (
            <button
              key={view}
              aria-pressed={model.view === view}
              onClick={() => model.setView(view)}
            >
              <JieyuIcon name={view === 'cards' ? 'LayoutGrid' : 'List'} />
              {t(locale, `app.workspace.${view}`)}
            </button>
          ))}
        </div>
      </div>
      {model.busy && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
      {(model.failed || model.operationFailed) && (
        <div role="alert">
          <p>
            {t(
              locale,
              model.operationFailed ? 'app.center.operationUnknown' : 'app.workspace.loadFailed',
            )}
          </p>
          <PanelButton disabled={model.busy} onClick={model.reload}>
            {t(locale, 'app.dashboard.retry')}
          </PanelButton>
        </div>
      )}
      {model.restoredItem && (
        <p role="status">
          {tf(locale, 'app.center.restored', {
            title: dashboardTitle(model.restoredItem.title, locale),
          })}
        </p>
      )}
      {model.snapshot && !model.failed && (
        <>
          {model.items.length === 0 && !model.busy && unavailable.length === 0 && (
            <div className="project-center-empty">
              <JieyuIcon name={tool === 'recycle' ? 'Trash' : 'ArchiveArrowUp'} />
              <h2>
                {t(
                  locale,
                  tool === 'recycle'
                    ? model.filter
                      ? 'app.center.recycleEmptyFiltered'
                      : 'app.center.recycleEmpty'
                    : model.filter
                      ? 'app.center.backupEmptyFiltered'
                      : 'app.center.backupEmpty',
                )}
              </h2>
              <p>
                {t(
                  locale,
                  tool === 'recycle' ? 'app.center.recycleEmptyHint' : 'app.center.backupEmptyHint',
                )}
              </p>
              {model.filter && (
                <PanelButton onClick={() => model.setFilter('')}>
                  {t(locale, 'app.center.showAll')}
                </PanelButton>
              )}
            </div>
          )}
          <DesktopProjectCenterItems
            items={model.items}
            view={model.view}
            busy={model.busy}
            backups={tool === 'backups'}
            onRestore={(value) => model.setConfirm({ ...value, mode: 'restore' })}
            onPurge={(value) => model.setConfirm({ ...value, mode: 'purge' })}
          />
          {unavailable.map((project) => (
            <div key={project.key} className="project-center-unavailable" role="status">
              <div>
                <strong>{dashboardTitle(project.title, locale)}</strong>
                <p title={project.location}>
                  {projectPathLabel(
                    project.location,
                    model.projects.map((row) => row.location),
                  )}
                </p>
                <p>
                  {t(
                    locale,
                    project.backupStatus === 'failed' && tool === 'backups'
                      ? 'app.center.backupFailed'
                      : `app.center.status.${project.status}`,
                  )}
                </p>
              </div>
              {(project.status === 'missing' || project.status === 'identity') && (
                <PanelButton disabled={model.busy} onClick={() => model.relocate(project.key)}>
                  {t(locale, 'app.dashboard.relocate')}
                </PanelButton>
              )}
            </div>
          ))}
        </>
      )}
      {tool === 'backups' && model.copy && (
        <div className="project-center-copy" role="status" ref={copyResult}>
          <div className="project-center-copy-title">
            <JieyuIcon name="Check" />
            <h2>{t(locale, 'app.center.copySuccess')}</h2>
          </div>
          {copyProject && (
            <p>
              {dashboardTitle(copyProject.title, locale)}
              {copyBackup ? ` · ${centerBackupTime(copyBackup, locale)}` : ''}
            </p>
          )}
          <p className="dashboard-path">
            {tf(locale, 'app.center.copyReady', { folder: model.copy.folder })}
          </p>
          <div className="project-center-copy-actions">
            <p>{t(locale, 'app.center.originalsUnchanged')}</p>
            <PanelButton variant="primary" disabled={model.busy} onClick={model.openCopy}>
              {t(locale, 'app.desktopRead.backupOpen')}
            </PanelButton>
          </div>
        </div>
      )}
      <DesktopProjectCenterRestoreDialog
        confirm={model.confirm}
        busy={model.busy}
        rejectedFolder={model.rejectedFolder}
        onClose={() => model.setConfirm(null)}
        onRestore={model.restore}
      />
    </section>
  );
}
