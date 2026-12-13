import { JieyuIcon } from '../components/ui/JieyuIcon';
import { useRef, type ComponentProps } from 'react';
import { DialogOverlay } from '../components/ui/DialogOverlay';
import { DialogShell } from '../components/ui/DialogShell';
import { PanelButton } from '../components/ui/PanelButton';
import { useFocusTrap } from '../hooks/ui/useFocusTrap';
import { t, tf, type Locale } from '../i18n';
import { formatOffsetMs } from './desktopSourceAlignment';
import type { SourceAlignmentCompletionPhase } from './useSourceAlignmentCompletion';

/** Each phase mounts its own shell, so entry focus, Tab trap, Esc and focus return follow the phase. */
function TrappedShell({
  onEscape,
  ...props
}: ComponentProps<typeof DialogShell> & { onEscape?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, true, onEscape);
  return <DialogShell containerRef={ref} {...props} />;
}

export interface DesktopSourceAlignmentCompleteDialogProps {
  locale: Locale;
  phase: SourceAlignmentCompletionPhase;
  targetAudioName?: string | undefined;
  onClose: () => void;
  onToggleUntimedExclude: (unitId: string) => void;
  onConfirm: () => void;
  onWaiveContinue: () => void;
  onCancelBackup: () => void;
  onRetryBackup: () => void;
}

export function DesktopSourceAlignmentCompleteDialog({
  locale,
  phase,
  targetAudioName,
  onClose,
  onToggleUntimedExclude,
  onConfirm,
  onWaiveContinue,
  onCancelBackup,
  onRetryBackup,
}: DesktopSourceAlignmentCompleteDialogProps) {
  if (phase.kind === 'closed' || phase.kind === 'loading') return null;

  if (phase.kind === 'backing-up') {
    return (
      <DialogOverlay onClose={() => undefined}>
        <TrappedShell
          key="backing-up"
          title={t(locale, 'app.desktopTranscription.sourceAlignment.backupTitle')}
          footer={
            <div className="desktop-tx-source-align__confirm">
              <PanelButton
                size="sm"
                data-testid="source-alignment-backup-cancel"
                onClick={onCancelBackup}
              >
                {t(locale, 'app.desktopTranscription.sourceAlignment.backupCancel')}
              </PanelButton>
            </div>
          }
        >
          <p role="status" data-testid="source-alignment-backup-running">
            {t(locale, 'app.desktopTranscription.sourceAlignment.backupRunning')}
          </p>
        </TrappedShell>
      </DialogOverlay>
    );
  }

  if (phase.kind === 'backup-failed') {
    return (
      <DialogOverlay onClose={onClose}>
        <TrappedShell
          key="backup-failed"
          onEscape={onClose}
          actions={
            <button
              type="button"
              className="icon-btn"
              data-testid="source-alignment-confirm-close"
              aria-label={t(locale, 'app.desktopTranscription.sourceAlignment.confirmClose')}
              onClick={onClose}
            >
              <JieyuIcon name="X" />
            </button>
          }
          title={t(locale, 'app.desktopTranscription.sourceAlignment.backupFailedTitle')}
          footer={
            <div className="desktop-tx-source-align__confirm">
              <PanelButton
                size="sm"
                autoFocus
                data-testid="source-alignment-backup-back"
                disabled={phase.submitting}
                onClick={onClose}
              >
                {t(locale, 'app.desktopTranscription.sourceAlignment.confirmBack')}
              </PanelButton>
              <PanelButton
                size="sm"
                data-testid="source-alignment-backup-retry"
                disabled={phase.submitting}
                onClick={onRetryBackup}
              >
                {t(locale, 'app.desktopTranscription.sourceAlignment.backupRetry')}
              </PanelButton>
              <PanelButton
                size="sm"
                variant="danger"
                data-testid="source-alignment-waive-continue"
                disabled={phase.submitting}
                onClick={onWaiveContinue}
              >
                {t(locale, 'app.desktopTranscription.sourceAlignment.waiveContinue')}
              </PanelButton>
            </div>
          }
        >
          <div
            className="panel-feedback panel-feedback--error desktop-tx-source-align__danger"
            role="alert"
          >
            <p>{t(locale, 'app.desktopTranscription.sourceAlignment.backupFailedBody')}</p>
            {phase.message ? (
              <p data-testid="source-alignment-backup-error">{phase.message}</p>
            ) : null}
          </div>
        </TrappedShell>
      </DialogOverlay>
    );
  }

  const { preview, excludedUntimedIds, staleNotice, errorMessage } = phase;
  const { plan } = preview;
  const deleteCount = plan.deleteUnitIds.length + plan.deletePointIds.length;
  const keptCount = plan.mappedUnits.length;
  const crossingCount = plan.crossing;
  const untimedKeptCount = plan.keptUntimedIds.length;

  return (
    <DialogOverlay onClose={onClose}>
      <TrappedShell
        key="confirm"
        onEscape={onClose}
        title={t(locale, 'app.desktopTranscription.sourceAlignment.confirmTitle')}
        actions={
          <button
            type="button"
            className="icon-btn"
            data-testid="source-alignment-confirm-close"
            aria-label={t(locale, 'app.desktopTranscription.sourceAlignment.confirmClose')}
            onClick={onClose}
          >
            <JieyuIcon name="X" />
          </button>
        }
        footer={
          <div className="desktop-tx-source-align__confirm">
            <PanelButton size="sm" data-testid="source-alignment-confirm-back" onClick={onClose}>
              {t(locale, 'app.desktopTranscription.sourceAlignment.confirmBack')}
            </PanelButton>
            <PanelButton
              size="sm"
              variant="primary"
              data-testid="source-alignment-confirm-submit"
              disabled={!plan.confirmable}
              onClick={onConfirm}
            >
              {t(locale, 'app.desktopTranscription.sourceAlignment.confirmAction')}
            </PanelButton>
          </div>
        }
      >
        <div
          className="desktop-tx-source-align__dialog"
          data-testid="source-alignment-confirm-dialog"
        >
          <p className="desktop-tx-source-align__meta">
            {targetAudioName
              ? `${tf(locale, 'app.desktopTranscription.sourceAlignment.confirmNewAudio', { name: targetAudioName })} · `
              : ''}
            {t(locale, 'app.desktopTranscription.sourceAlignment.offset')}{' '}
            {formatOffsetMs(preview.offsetMs)}
          </p>
          {staleNotice ? (
            <p
              className="panel-feedback panel-feedback--error desktop-tx-source-align__danger"
              role="alert"
            >
              {t(locale, 'app.desktopTranscription.sourceAlignment.confirmStale')}
            </p>
          ) : null}
          {errorMessage ? (
            <p
              className="panel-feedback panel-feedback--error desktop-tx-source-align__danger"
              role="alert"
            >
              {t(locale, 'app.desktopTranscription.sourceAlignment.completeFailed')}
            </p>
          ) : null}
          <div
            className={
              deleteCount > 0
                ? 'desktop-tx-source-align__box desktop-tx-source-align__box--danger'
                : 'desktop-tx-source-align__box'
            }
            data-testid="source-alignment-delete-count"
          >
            <strong>
              {tf(locale, 'app.desktopTranscription.sourceAlignment.confirmHeadline', {
                kept: keptCount,
                deleted: deleteCount,
              })}
            </strong>
            {crossingCount > 0 ? (
              <span>
                {tf(locale, 'app.desktopTranscription.sourceAlignment.confirmCrossing', {
                  count: crossingCount,
                })}
              </span>
            ) : null}
            {untimedKeptCount > 0 || excludedUntimedIds.length > 0 ? (
              <span>
                {tf(locale, 'app.desktopTranscription.sourceAlignment.confirmUntimed', {
                  count: untimedKeptCount,
                })}
              </span>
            ) : null}
          </div>
          {deleteCount > 0 || crossingCount > 0 ? (
            <p className="desktop-tx-source-align__hint">
              {t(locale, 'app.desktopTranscription.sourceAlignment.confirmParentChild')}
            </p>
          ) : null}
          {preview.untimedUnits.length > 0 ? (
            <fieldset className="desktop-tx-source-align__untimed">
              <legend>
                {t(locale, 'app.desktopTranscription.sourceAlignment.confirmUntimedExclude')}
              </legend>
              {preview.untimedUnits.map((item) => (
                <label key={item.id} className="desktop-tx-source-align__untimed-row">
                  <input
                    type="checkbox"
                    checked={excludedUntimedIds.includes(item.id)}
                    onChange={() => onToggleUntimedExclude(item.id)}
                  />
                  <span>{item.text || item.id}</span>
                </label>
              ))}
            </fieldset>
          ) : null}
          <p
            className={
              preview.backupRequired
                ? 'desktop-tx-source-align__danger'
                : 'desktop-tx-source-align__hint'
            }
          >
            {preview.backupRequired
              ? t(locale, 'app.desktopTranscription.sourceAlignment.confirmBackupNotice')
              : t(locale, 'app.desktopTranscription.sourceAlignment.confirmNoDeleteNotice')}
          </p>
        </div>
      </TrappedShell>
    </DialogOverlay>
  );
}
