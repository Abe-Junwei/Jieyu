import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, useLocale } from '../i18n';
import type { OverviewManuscript, ProjectOverview } from '../app/desktopProjectReadPageAccess';
import {
  dashboardTitle,
  dashboardKind,
  dashboardProgress,
  dashboardRecording,
} from './desktopDashboardDisplay';

export function DesktopDashboardInfo({
  info,
  project,
  onClose,
}: {
  info: 'project' | OverviewManuscript | null;
  project: ProjectOverview['project'] | undefined;
  onClose: () => void;
}) {
  const locale = useLocale();
  const manuscript = typeof info === 'object' ? info : null;
  const lists = info === 'project' ? project?.languages : manuscript?.languages;
  return (
    <ModalPanel
      isOpen={info !== null}
      onClose={onClose}
      title={t(locale, manuscript ? 'app.workspace.manuscriptInfo' : 'app.workspace.info')}
      closeLabel={t(locale, 'app.dashboard.close')}
      className="dashboard-dialog"
      titleClassName="dashboard-dialog-title"
      headerClassName="dashboard-dialog-header"
      bodyClassName="dashboard-dialog-body"
      footerClassName="dashboard-dialog-footer"
      footer={
        <>
          <PanelButton disabled title={t(locale, 'app.workspace.notAvailable')}>
            {t(locale, 'app.workspace.edit')}
          </PanelButton>
          <PanelButton variant="primary" onClick={onClose}>
            {t(locale, 'app.dashboard.done')}
          </PanelButton>
        </>
      }
    >
      <h3 className="dashboard-info-name">
        {dashboardTitle(manuscript?.title ?? project?.title ?? {}, locale)}
      </h3>
      <dl className="dashboard-info-fields">
        {(['object', 'working'] as const).map((role) => (
          <div key={role}>
            <dt>
              {t(
                locale,
                role === 'object'
                  ? 'app.workspace.objectLanguages'
                  : 'app.workspace.workingLanguages',
              )}
            </dt>
            <dd>
              {lists?.[role]
                .map(
                  (entry) =>
                    `${dashboardTitle(entry.name, locale)}${entry.orthographyName ? ` · ${dashboardTitle(entry.orthographyName, locale)}` : ''}`,
                )
                .join('、') || t(locale, 'app.workspace.languageUnknown')}
            </dd>
          </div>
        ))}
      </dl>
      {manuscript && (
        <>
          <p>
            {dashboardKind(manuscript, locale)} · {dashboardRecording(manuscript, locale)}
          </p>
          <p>{dashboardProgress(manuscript.progress, locale)}</p>
        </>
      )}
      <p className="dashboard-info-note">{t(locale, 'app.workspace.readonlyInfo')}</p>
    </ModalPanel>
  );
}
