import { QingEmpty, useQingEmpty } from '../components/QingEmpty';
import { PanelFeedback } from '../components/ui/PanelFeedback';
import { DesktopDashboardViewSwitch } from './DesktopDashboardBrowseControls';
import { DesktopPageHeader } from '../components/ui/DesktopPageHeader';
import { DesktopEmptyState } from './DesktopCollectionState';
import { useEffect, useRef, useState } from 'react';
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
function CleanupNotice() {
  const locale = useLocale();
  const [closed, setClosed] = useState(false);
  if (closed) return null;
  return (
    <div role="alert" className="desktop-collection-state">
      <PanelFeedback level="error">{t(locale, 'app.assets.cleanupUnknown')}</PanelFeedback>
      <PanelButton onClick={() => setClosed(true)}>{t(locale, 'app.dashboard.close')}</PanelButton>
    </div>
  );
}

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
  const qing = useQingEmpty();
  const navigate = useNavigate();
  const model = useDesktopProjectCenterController(host, onOpened, tool);
  const heading = useRef<HTMLHeadingElement>(null);
  const copyResult = useRef<HTMLDivElement>(null);
  const unavailable = model.selected.filter(
    (p) => p.status !== 'ready' || (tool === 'backups' && p.backupStatus !== 'ready'),
  );
  const unresolved = model.items.filter(({ item }) => item.cleanupUnknown);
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
      <DesktopPageHeader
        headingRef={heading}
        title={t(locale, `app.center.${tool}`)}
        action={
          <PanelButton onClick={() => void navigate('/desktop-project')}>
            {t(locale, 'app.center.back')}
          </PanelButton>
        }
      />
      {tool === 'backups' && (
        <p className="project-center-hint">{t(locale, 'app.center.backupHint')}</p>
      )}
      <div className="project-center-toolbar">
        <label className="project-center-filter">
          <span>{t(locale, 'app.center.columnProject')}</span>
          <select
            className="input select-caret"
            aria-label={t(locale, 'app.center.projectFilter')}
            disabled={model.busy}
            value={model.filter}
            onChange={(e) => model.setFilter(e.target.value)}
          >
            <option value="">{t(locale, 'app.center.all')}</option>
            {model.projects.map((p) => (
              <option key={p.key} value={p.key} title={p.location}>
                {dashboardTitle(p.title, locale)}
              </option>
            ))}
          </select>
        </label>
        <span role="status">
          {tf(locale, tool === 'backups' ? 'app.center.backupCount' : 'app.center.recycleCount', {
            count: model.items.length,
          })}
        </span>
        <DesktopDashboardViewSwitch
          label={t(locale, 'app.center.view')}
          view={model.view}
          onView={model.setView}
        />
      </div>
      {model.busy && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
      {unresolved.length > 0 && (
        <CleanupNotice
          key={JSON.stringify(
            unresolved.map(({ project, item }) => [project.key, item.id, item.version]),
          )}
        />
      )}
      {(model.failed || model.operationFailed) && (
        <div role="alert" className="desktop-collection-state">
          <PanelFeedback level="error">
            {t(
              locale,
              model.operationFailed ? 'app.center.operationUnknown' : 'app.workspace.loadFailed',
            )}
          </PanelFeedback>
          <PanelButton
            variant="subtle"
            icon="RotateCcw"
            disabled={model.busy}
            onClick={model.reload}
          >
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
            <DesktopEmptyState
              icon={
                qing ? (
                  !model.operationFailed && (
                    <QingEmpty scene={tool === 'recycle' ? 'trash' : 'backup'} />
                  )
                ) : (
                  <JieyuIcon name={tool === 'recycle' ? 'Trash' : 'ArchiveArrowUp'} />
                )
              }
              title={t(
                locale,
                tool === 'recycle'
                  ? model.filter
                    ? 'app.center.recycleEmptyFiltered'
                    : 'app.center.recycleEmpty'
                  : model.filter
                    ? 'app.center.backupEmptyFiltered'
                    : 'app.center.backupEmpty',
              )}
              description={t(
                locale,
                tool === 'recycle' ? 'app.center.recycleEmptyHint' : 'app.center.backupEmptyHint',
              )}
            >
              {model.filter && (
                <PanelButton variant="subtle" onClick={() => model.setFilter('')}>
                  {t(locale, 'app.center.showAll')}
                </PanelButton>
              )}
            </DesktopEmptyState>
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
                <PanelButton
                  variant="subtle"
                  size="compact"
                  disabled={model.busy}
                  onClick={() => model.relocate(project.key)}
                >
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
