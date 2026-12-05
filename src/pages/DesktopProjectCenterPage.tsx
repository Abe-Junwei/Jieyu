import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CenterProject } from '../desktop/projectCenterTypes';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { ModalPanel } from '../components/ui/ModalPanel';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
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
  const projectName = (project: CenterProject) => {
    const title = dashboardTitle(project.title, locale);
    return model.projects.some(
      (other) => other.key !== project.key && dashboardTitle(other.title, locale) === title,
    )
      ? `${title} · ${project.location}`
      : title;
  };
  useEffect(() => {
    heading.current?.focus();
  }, [tool]);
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
      <p>{t(locale, tool === 'recycle' ? 'app.center.recycleHint' : 'app.center.backupHint')}</p>
      <div className="project-center-toolbar">
        <span role="status">{tf(locale, 'app.center.count', { count: model.items.length })}</span>
        <label>
          <select
            aria-label={t(locale, 'app.center.projectFilter')}
            disabled={model.busy}
            value={model.filter}
            onChange={(e) => model.setFilter(e.target.value)}
          >
            <option value="">{t(locale, 'app.center.all')}</option>
            {model.projects.map((p) => (
              <option key={p.key} value={p.key} title={p.location}>
                {projectName(p)}
              </option>
            ))}
          </select>
        </label>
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
          {model.items.length === 0 && !model.busy && (
            <p>{t(locale, 'app.center.noAvailableItems')}</p>
          )}
          <div className="project-center-items" data-view={model.view}>
            {model.items.map(({ project, item }) => (
              <article
                key={`${project.key}/${item.kind}/${item.id}`}
                className="project-center-item"
              >
                <div>
                  <h2>{dashboardTitle(item.title, locale)}</h2>
                  <p title={project.location}>
                    {tf(locale, 'app.center.project', {
                      title: projectName(project),
                    })}
                  </p>
                  <p>
                    {t(locale, `app.center.kind.${item.kind}`)}
                    {item.retainUntil
                      ? ` · ${tf(locale, 'app.center.retained', { date: new Date(item.retainUntil).toLocaleDateString(locale) })}`
                      : ''}
                  </p>
                </div>
                <PanelButton
                  disabled={model.busy}
                  onClick={() => model.setConfirm({ project, item })}
                >
                  {t(locale, 'app.center.restore')}
                </PanelButton>
              </article>
            ))}
          </div>
          {model.selected
            .filter(
              (p) => p.status !== 'ready' || (tool === 'backups' && p.backupStatus !== 'ready'),
            )
            .map((project) => (
              <div key={project.key} className="project-center-unavailable" role="status">
                <div>
                  <strong>{projectName(project)}</strong>
                  <p>
                    {t(
                      locale,
                      project.backupStatus === 'failed' && tool === 'backups'
                        ? 'app.center.backupFailed'
                        : `app.center.status.${project.status}`,
                    )}
                  </p>
                </div>
                {project.status === 'missing' || project.status === 'identity' ? (
                  <PanelButton disabled={model.busy} onClick={() => model.relocate(project.key)}>
                    {t(locale, 'app.dashboard.relocate')}
                  </PanelButton>
                ) : null}
              </div>
            ))}
        </>
      )}
      {model.copy && (
        <div className="project-center-copy" role="status">
          <p>{tf(locale, 'app.center.copyReady', { folder: model.copy.folder })}</p>
          <PanelButton disabled={model.busy} onClick={model.openCopy}>
            {t(locale, 'app.desktopRead.backupOpen')}
          </PanelButton>
        </div>
      )}
      <ModalPanel
        isOpen={model.confirm !== null}
        onClose={() => {
          if (!model.busy) model.setConfirm(null);
        }}
        closeDisabled={model.busy}
        title={t(locale, 'app.center.confirmTitle')}
        closeLabel={t(locale, 'app.dashboard.close')}
        className="desktop-creation-dialog"
        titleClassName="creation-dialog-title"
        headerClassName="creation-dialog-header"
        bodyClassName="creation-dialog-body"
        footerClassName="creation-dialog-footer"
        footer={
          <>
            <PanelButton
              variant="ghost"
              autoFocus
              disabled={model.busy}
              onClick={() => model.setConfirm(null)}
            >
              {t(locale, 'app.dashboard.cancel')}
            </PanelButton>
            <PanelButton variant="primary" disabled={model.busy} onClick={model.restore}>
              {t(
                locale,
                model.confirm?.item.kind === 'backup'
                  ? 'app.center.chooseFolder'
                  : 'app.center.restore',
              )}
            </PanelButton>
          </>
        }
      >
        {model.confirm && (
          <>
            <p>
              {tf(locale, 'app.center.project', {
                title: projectName(model.confirm.project),
              })}
            </p>
            <p>{dashboardTitle(model.confirm.item.title, locale)}</p>
            <p>
              {t(
                locale,
                model.confirm.item.kind === 'backup'
                  ? 'app.center.backupHint'
                  : 'app.center.recycleHint',
              )}
            </p>
          </>
        )}
      </ModalPanel>
    </section>
  );
}
