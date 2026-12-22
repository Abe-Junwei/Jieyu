import { useEffect, useState } from 'react';
import { BackupCopy } from './DesktopBackupCopy';
import { QingEmpty, useQingEmpty } from '../components/QingEmpty';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { PanelFeedback } from '../components/ui/PanelFeedback';
import { rememberOpenProjectSession } from '../desktop/openProjectSession';
import { readDesktopProjectHost, type DesktopReadHost } from '../desktop/projectReadHost';
import type { CenterProject } from '../desktop/projectCenterTypes';
import { t, tf, useLocale } from '../i18n';
import { DesktopEmptyState } from './DesktopCollectionState';
import { dashboardTitle, projectPathLabel } from './desktopDashboardDisplay';
import { centerBackupTime } from './DesktopProjectCenterItems';
import { DesktopProjectCenterRestoreDialog } from './DesktopProjectCenterRestoreDialog';
import { useDesktopProjectCenterController } from './useDesktopProjectCenterController';
import '../styles/pages/desktop-project-center.css';
import '../styles/pages/desktop-project-creation.css';
import '../styles/panels/desktop-settings-backups.css';

type Props = { onClose: () => void; onBusyChange?: (busy: boolean) => void };
type Model = ReturnType<typeof useDesktopProjectCenterController>;

export function DesktopSettingsBackups(props: Props) {
  const locale = useLocale();
  const host = readDesktopProjectHost();
  if (!host?.projectCenter) return <p role="status">{t(locale, 'app.center.backupUnavailable')}</p>;
  return <SettingsBackupList {...props} host={host} />;
}

function BackupNotice({ model, project }: { model: Model; project: CenterProject }) {
  const locale = useLocale();
  return (
    <div className="project-center-unavailable" role="status">
      <div>
        <strong>{dashboardTitle(project.title, locale)}</strong>
        <p title={project.location}>
          {projectPathLabel(
            project.location,
            model.projects.map((p) => p.location),
          )}
        </p>
        {project.status !== 'ready' && (
          <p>
            {t(
              locale,
              project.status === 'busy'
                ? 'app.center.busyBackup'
                : project.status === 'missing'
                  ? 'app.center.missingBackup'
                  : `app.center.status.${project.status}`,
            )}
          </p>
        )}
        {project.backupStatus === 'failed' && <p>{t(locale, 'app.center.backupFailed')}</p>}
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
  );
}

export function SettingsBackupList({
  host,
  onClose,
  onBusyChange,
}: Props & { host: DesktopReadHost }) {
  const locale = useLocale();
  const qing = useQingEmpty();
  const [kind, setKind] = useState('');
  const model = useDesktopProjectCenterController(
    host,
    (id) => {
      rememberOpenProjectSession(id);
      onClose();
    },
    'backups',
  );
  useEffect(() => {
    onBusyChange?.(model.submitting);
    return () => onBusyChange?.(false);
  }, [onBusyChange, model.submitting]);
  const items = model.items.filter(({ item }) => !kind || (item.backupType ?? 'daily') === kind);
  const unavailable = model.selected.filter(
    (p) => p.status !== 'ready' || p.backupStatus === 'failed',
  );
  const filtered = !!(model.filter || kind);
  const path = (project: CenterProject) => {
    const names = model.projects.filter(
      (p) => dashboardTitle(p.title, locale) === dashboardTitle(project.title, locale),
    );
    return names.length > 1
      ? projectPathLabel(
          project.location,
          names.map((p) => p.location),
        )
      : '';
  };
  return (
    <section className="settings-backups" aria-busy={model.busy}>
      <div className="settings-backups-heading">
        <h2>{t(locale, 'app.desktopRead.backupTab')}</h2>
        {model.snapshot && !model.failed && (
          <span role="status">{tf(locale, 'app.center.backupCount', { count: items.length })}</span>
        )}
        <div
          className="settings-backups-views"
          role="group"
          aria-label={t(locale, 'app.center.view')}
        >
          {(['cards', 'list'] as const).map((view) => (
            <PanelButton
              key={view}
              variant="choice"
              size="compact"
              aria-label={t(locale, `app.workspace.${view}`)}
              title={t(locale, `app.workspace.${view}`)}
              aria-pressed={model.view === view}
              onClick={() => model.setView(view)}
            >
              <JieyuIcon name={view === 'cards' ? 'LayoutGrid' : 'List'} />
            </PanelButton>
          ))}
        </div>
      </div>
      <p className="project-center-hint">{t(locale, 'app.center.backupHint')}</p>
      <div className="settings-backups-filters">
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
              {path(p) && ' · ' + path(p)}
            </option>
          ))}
        </select>
        <select
          className="input select-caret"
          aria-label={t(locale, 'app.center.backupType')}
          disabled={model.busy}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="">{t(locale, 'app.center.allTypes')}</option>
          <option value="daily">{t(locale, 'app.desktopRead.backupTitle')}</option>
          <option value="source-alignment">{t(locale, 'app.desktopRead.backupPreOpTitle')}</option>
        </select>
      </div>
      {model.busy && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
      {(model.failed || model.operationFailed) && (
        <PanelFeedback role="alert" level="error">
          {t(
            locale,
            model.operationFailed ? 'app.center.operationUnknown' : 'app.workspace.loadFailed',
          )}
        </PanelFeedback>
      )}
      {!model.failed &&
        unavailable.map((project) => (
          <BackupNotice key={project.key} project={project} model={model} />
        ))}
      {(model.failed || model.operationFailed || unavailable.length > 0) && (
        <PanelButton variant="subtle" icon="RotateCcw" disabled={model.busy} onClick={model.reload}>
          {t(locale, 'app.dashboard.retry')}
        </PanelButton>
      )}
      {model.snapshot && !model.failed && (
        <>
          {!model.busy && !model.operationFailed && !items.length && !unavailable.length && (
            <DesktopEmptyState
              icon={qing ? <QingEmpty scene="backup" /> : <JieyuIcon name="ArchiveArrowUp" />}
              title={t(
                locale,
                filtered ? 'app.center.backupEmptyFiltered' : 'app.center.backupEmpty',
              )}
              description={t(locale, 'app.center.backupEmptyHint')}
            >
              {filtered && (
                <PanelButton
                  variant="subtle"
                  onClick={() => {
                    model.setFilter('');
                    setKind('');
                  }}
                >
                  {t(locale, 'app.center.showAll')}
                </PanelButton>
              )}
            </DesktopEmptyState>
          )}
          <div className="settings-backups-items" data-view={model.view}>
            {items.map(({ project, item }) => (
              <article key={JSON.stringify([project.key, item.id])} className="settings-backup">
                <div>
                  <h3 title={project.location}>{dashboardTitle(project.title, locale)}</h3>
                  {path(project) && <p className="project-center-location">{path(project)}</p>}
                  <time
                    dateTime={
                      item.createdAt && Number.isFinite(Date.parse(item.createdAt))
                        ? item.createdAt
                        : undefined
                    }
                    title={centerBackupTime(item, locale)}
                    aria-label={centerBackupTime(item, locale)}
                  >
                    {item.createdAt && Number.isFinite(Date.parse(item.createdAt))
                      ? new Date(item.createdAt).toLocaleString(locale, {
                          dateStyle: 'short',
                          timeStyle: 'short',
                          hour12: false,
                        })
                      : centerBackupTime(item, locale)}
                  </time>
                </div>
                <span>
                  {t(
                    locale,
                    item.backupType === 'source-alignment'
                      ? 'app.desktopRead.backupPreOpTitle'
                      : 'app.desktopRead.backupTitle',
                  )}
                </span>
                <PanelButton
                  variant="subtle"
                  size="compact"
                  disabled={model.busy}
                  onClick={() => model.setConfirm({ project, item })}
                >
                  {t(locale, 'app.desktopRead.backupRestore')}
                </PanelButton>
              </article>
            ))}
          </div>
        </>
      )}
      <BackupCopy model={model} />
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
