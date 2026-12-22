import { useState } from 'react';
import type { LayerDefaultRestore } from '../app/desktopProjectReadPageAccess';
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
  confirm: { project: CenterProject; item: CenterItem; mode?: 'restore' | 'purge' } | null;
  busy: boolean;
  rejectedFolder: string | null;
  onClose: () => void;
  onRestore: (choice?: LayerDefaultRestore) => void;
}) {
  const locale = useLocale();
  const backup = confirm?.item.kind === 'backup';
  const purge = confirm?.mode === 'purge';
  const conflict = purge ? undefined : confirm?.item.defaultConflict;
  const [selection, setSelection] = useState<{
    signature: string;
    choice: LayerDefaultRestore['choice'];
  } | null>(null);
  const signature = `${confirm?.item.id ?? ''}/${conflict?.id ?? ''}`;
  const selected = selection?.signature === signature ? selection?.choice : undefined;
  const close = () => {
    setSelection(null);
    onClose();
  };
  return (
    <ModalPanel
      hideCloseButton
      isOpen={confirm !== null}
      onClose={() => {
        if (!busy) close();
      }}
      closeDisabled={busy}
      title={t(
        locale,
        rejectedFolder
          ? 'app.center.destinationNotEmpty'
          : purge
            ? 'app.assets.life.purge'
            : backup
              ? 'app.center.confirmBackup'
              : 'app.center.confirmTitle',
      )}
      closeLabel={t(locale, 'app.dashboard.close')}
      className="desktop-creation-dialog project-center-confirm-dialog"
      titleClassName="creation-dialog-title"
      headerClassName="creation-dialog-header"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      footer={
        <>
          <PanelButton variant="ghost" autoFocus disabled={busy} onClick={close}>
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton
            variant="primary"
            disabled={busy || (!!conflict && !selected)}
            onClick={() =>
              onRestore(
                conflict && selected ? { expectedId: conflict.id, choice: selected } : undefined,
              )
            }
          >
            {t(
              locale,
              rejectedFolder
                ? 'app.center.reselectFolder'
                : purge
                  ? 'app.assets.life.purge'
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
            <div className="project-center-confirm-meta">
              <strong>
                {dashboardTitle(backup ? confirm.project.title : confirm.item.title, locale)}
              </strong>
              {backup && (
                <p>
                  {centerBackupTime(confirm.item, locale)} ·{' '}
                  {t(
                    locale,
                    confirm.item.backupType === 'source-alignment'
                      ? 'app.desktopRead.backupPreOpTitle'
                      : 'app.desktopRead.backupTitle',
                  )}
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
              {backup && confirm.item.backupLocation && (
                <p className="project-center-location">
                  {tf(locale, 'app.center.backupLocation', { path: confirm.item.backupLocation })}
                </p>
              )}
              {confirm.item.backupType === 'source-alignment' && (
                <p>{t(locale, 'app.center.retention')}</p>
              )}
            </div>
            <p className="project-center-confirm-hint">
              {t(
                locale,
                purge
                  ? confirm.item.kind === 'manuscript'
                    ? 'app.center.purgeManuscriptHint'
                    : 'app.assets.life.purgeHint'
                  : backup
                    ? 'app.center.backupHint'
                    : 'app.center.recycleHint',
              )}
            </p>
            {conflict ? (
              <fieldset disabled={busy}>
                <legend>
                  {tf(locale, 'app.center.layerDefaultConflict', {
                    name: dashboardTitle(conflict.name, locale),
                  })}
                </legend>
                {(['keep', 'replace'] as const).map((choice) => (
                  <label className="panel-radio" key={choice}>
                    <input
                      type="radio"
                      name="restore-default-layer"
                      checked={selected === choice}
                      onChange={() => setSelection({ signature, choice })}
                    />
                    {t(
                      locale,
                      choice === 'keep'
                        ? 'app.center.layerDefaultKeep'
                        : 'app.center.layerDefaultReplace',
                    )}
                  </label>
                ))}
              </fieldset>
            ) : null}
          </>
        ))}
    </ModalPanel>
  );
}
