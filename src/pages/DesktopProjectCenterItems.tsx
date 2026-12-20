import { IconTipButton } from '../components/ui/IconTip';
import type { CenterItem, CenterProject } from '../desktop/projectCenterTypes';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale, type Locale } from '../i18n';
import { dashboardTitle, projectPathLabel } from './desktopDashboardDisplay';

export function centerBackupTime(item: CenterItem, locale: Locale): string {
  return item.createdAt
    ? tf(locale, 'app.center.snapshotCreated', {
        time: new Date(item.createdAt).toLocaleString(locale, {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }),
      })
    : `${dashboardTitle(item.title, locale)} · ${t(locale, 'app.center.snapshotTimeUnknown')}`;
}
export function DesktopProjectCenterItems({
  items,
  view,
  busy,
  onRestore,
  onPurge,
  backups,
}: {
  items: { project: CenterProject; item: CenterItem }[];
  view: 'cards' | 'list';
  busy: boolean;
  backups: boolean;
  onRestore: (value: { project: CenterProject; item: CenterItem }) => void;
  onPurge?: (value: { project: CenterProject; item: CenterItem }) => void;
}) {
  const locale = useLocale();
  return (
    <>
      {view === 'list' && items.length > 0 && (
        <div className="project-center-columns" aria-hidden="true">
          <span>{t(locale, backups ? 'app.center.columnProject' : 'app.center.columnItem')}</span>
          <span>{t(locale, backups ? 'app.center.columnTime' : 'app.center.columnSource')}</span>
          <span>{t(locale, backups ? 'app.center.columnKind' : 'app.center.columnRetention')}</span>
          <span />
        </div>
      )}
      <div
        className="project-center-items"
        data-view={view}
        data-kind={backups ? 'backups' : 'recycle'}
      >
        {items.map(({ project, item }) => (
          <article key={`${project.key}/${item.kind}/${item.id}`} className="project-center-item">
            <div className="project-center-item-primary">
              <h2>{dashboardTitle(backups ? project.title : item.title, locale)}</h2>
              <p className="project-center-card-meta">
                {backups
                  ? centerBackupTime(item, locale)
                  : t(locale, `app.center.kind.${item.kind}`)}
              </p>
              {backups && (
                <p className="project-center-location" title={project.location}>
                  {projectPathLabel(
                    project.location,
                    items.map((row) => row.project.location),
                  )}
                </p>
              )}
            </div>
            <div className="project-center-item-source">
              {backups ? (
                <time dateTime={item.createdAt ?? undefined}>{centerBackupTime(item, locale)}</time>
              ) : (
                <>
                  <p>
                    {tf(locale, 'app.center.project', {
                      title: dashboardTitle(project.title, locale),
                    })}
                  </p>
                  <p className="project-center-location" title={project.location}>
                    {projectPathLabel(
                      project.location,
                      items.map((row) => row.project.location),
                    )}
                  </p>
                </>
              )}
            </div>
            <div className="project-center-item-detail">
              {item.importRetracted && <p>{t(locale, 'app.annotationImport.retracted')}</p>}
              <p>
                {backups
                  ? t(locale, 'app.center.kind.backup')
                  : item.cleanupUnknown
                    ? t(locale, 'app.assets.block.unresolved')
                    : item.retainUntil
                      ? tf(locale, 'app.center.retained', {
                          date: new Date(item.retainUntil).toLocaleDateString(locale),
                        })
                      : ''}
              </p>
            </div>
            <div className="project-center-item-actions">
              {view === 'cards' && !backups ? (
                <>
                  <IconTipButton
                    type="button"
                    className="icon-btn project-center-icon-action"
                    label={t(locale, 'app.center.restore')}
                    disabled={busy || item.cleanupUnknown || item.importRetracted}
                    onClick={() => onRestore({ project, item })}
                  >
                    <JieyuIcon name="RotateCcw" />
                  </IconTipButton>
                  {(item.kind === 'asset' || item.kind === 'manuscript') && onPurge && (
                    <IconTipButton
                      type="button"
                      className="icon-btn project-center-icon-action project-center-icon-action--danger"
                      label={t(locale, 'app.assets.life.purge')}
                      disabled={busy || item.cleanupUnknown}
                      onClick={() => onPurge({ project, item })}
                    >
                      <JieyuIcon name="Trash2" />
                    </IconTipButton>
                  )}
                </>
              ) : (
                <>
                  <PanelButton
                    variant="subtle"
                    size="compact"
                    disabled={busy || item.cleanupUnknown || item.importRetracted}
                    onClick={() => onRestore({ project, item })}
                  >
                    {t(locale, 'app.center.restore')}
                  </PanelButton>
                  {!backups && (item.kind === 'asset' || item.kind === 'manuscript') && onPurge && (
                    <PanelButton
                      variant="danger-subtle"
                      size="compact"
                      disabled={busy || item.cleanupUnknown}
                      onClick={() => onPurge({ project, item })}
                    >
                      {t(locale, 'app.assets.life.purge')}
                    </PanelButton>
                  )}
                </>
              )}
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
