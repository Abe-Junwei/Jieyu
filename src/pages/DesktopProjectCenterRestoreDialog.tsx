import type { CenterItem, CenterProject } from '../desktop/projectCenterTypes';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
import { centerBackupTime } from './DesktopProjectCenterItems';
export function DesktopProjectCenterRestoreDialog({
  confirm,
  busy,
  rejectedFolder,
  onClose,
  onRestore,
}: {
  confirm: { project: CenterProject; item: CenterItem } | null;
  busy: boolean;
  rejectedFolder: string | null;
  onClose: () => void;
  onRestore: () => void;
}) {
  const locale = useLocale();
  const backup = confirm?.item.kind === 'backup';
  return (
    <ModalPanel
      isOpen={confirm !== null}
      onClose={() => {
        if (!busy) onClose();
      }}
      closeDisabled={busy}
      title={t(
        locale,
        rejectedFolder
          ? 'app.center.destinationNotEmpty'
          : backup
            ? 'app.center.confirmBackup'
            : 'app.center.confirmTitle',
      )}
      closeLabel={t(locale, 'app.dashboard.close')}
      className="desktop-creation-dialog"
      titleClassName="creation-dialog-title"
      headerClassName="creation-dialog-header"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      footer={
        <>
          <PanelButton variant="ghost" autoFocus disabled={busy} onClick={onClose}>
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton variant="primary" disabled={busy} onClick={onRestore}>
            {t(
              locale,
              rejectedFolder
                ? 'app.center.reselectFolder'
                : backup
                  ? 'app.center.chooseFolder'
                  : 'app.center.restore',
            )}
          </PanelButton>
        </>
      }
    >
      {confirm &&
        (rejectedFolder ? (
          <>
            <p role="alert">{t(locale, 'app.center.restoreNotStarted')}</p>
            <div className="project-center-target">
              <p>{t(locale, 'app.center.selectedFolder')}</p>
              <p className="dashboard-path">{rejectedFolder}</p>
            </div>
            <p>{t(locale, 'app.center.chooseEmptyHint')}</p>
          </>
        ) : (
          <>
            <strong>
              {dashboardTitle(backup ? confirm.project.title : confirm.item.title, locale)}
            </strong>
            {backup && (
              <p>
                {centerBackupTime(confirm.item, locale)} · {t(locale, 'app.center.kind.backup')}
              </p>
            )}
            <p>
              {tf(locale, 'app.center.project', {
                title: dashboardTitle(confirm.project.title, locale),
              })}
            </p>
            <p className="project-center-location" title={confirm.project.location}>
              {confirm.project.location}
            </p>
            <p>{t(locale, backup ? 'app.center.backupHint' : 'app.center.recycleHint')}</p>
          </>
        ))}
    </ModalPanel>
  );
}
