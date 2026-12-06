import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { assetDialogClasses } from './DesktopAssetPreview';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { t, tf, type Locale } from '../i18n';
type Preview = Awaited<ReturnType<ReturnType<typeof createDesktopClient>['previewAttachMedia']>>;
export function DesktopSourceConfirmation(props: {
  locale: Locale;
  preview: Preview;
  frozen: boolean;
  busy: boolean;
  checked: boolean;
  error: string;
  onCheck: (checked: boolean) => void;
  onConfirm: () => void;
  onChoose: () => void;
  onClose: () => void;
}) {
  const { locale, preview, frozen, busy } = props;
  const invalid =
    preview.toleranceExceeded || preview.recoverableOutside || preview.issues.length > 0;
  const duration = (value: number) =>
    tf(locale, 'app.material.seconds', { value: value.toFixed(3) });
  return (
    <ModalPanel
      {...assetDialogClasses}
      className="desktop-creation-dialog desktop-media-picker"
      isOpen
      title={t(locale, frozen ? 'app.material.verify' : 'app.material.versionTitle')}
      closeLabel={t(locale, 'app.dashboard.close')}
      closeDisabled={busy || frozen}
      onClose={props.onClose}
      footer={
        <>
          <PanelButton variant="ghost" disabled={busy || frozen} onClick={props.onClose}>
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton
            variant="primary"
            disabled={busy || (!frozen && (invalid || !props.checked))}
            onClick={props.onConfirm}
          >
            {t(locale, frozen ? 'app.material.verifyAction' : 'app.material.replace')}
          </PanelButton>
        </>
      }
    >
      <div className="desktop-source-comparison">
        <p>
          {tf(locale, frozen ? 'app.material.before' : 'app.material.current', {
            name:
              preview.before?.displayName ?? t(locale, 'app.desktopTranscription.noMediaLinked'),
            duration: duration(preview.before?.duration ?? 0),
          })}
        </p>
        <p>
          {tf(locale, 'app.material.replacement', {
            name: preview.source.displayName,
            duration: duration(preview.source.duration),
          })}
        </p>
        <strong>
          {tf(locale, 'app.material.difference', {
            value: duration(preview.differenceSeconds ?? 0),
          })}
        </strong>
      </div>
      {frozen ? (
        <p role="alert">{t(locale, 'app.material.unknown')}</p>
      ) : (
        <>
          <PanelButton variant="ghost" disabled={busy} onClick={props.onChoose}>
            {t(locale, 'app.material.rechoose')}
          </PanelButton>
          <p>
            {t(
              locale,
              preview.toleranceExceeded
                ? 'app.material.toleranceError'
                : preview.recoverableOutside || preview.issues.length
                  ? 'app.material.boundsError'
                  : 'app.material.toleranceHint',
            )}
          </p>
          {!invalid && (
            <label className="desktop-source-affirmation">
              <input
                type="checkbox"
                checked={props.checked}
                disabled={busy}
                onChange={(e) => props.onCheck(e.target.checked)}
              />
              {t(locale, 'app.material.affirmation')}
            </label>
          )}
          <p className="creation-hint">{t(locale, 'app.material.preserve')}</p>
        </>
      )}
      {props.error && !frozen && <p role="alert">{props.error}</p>}
    </ModalPanel>
  );
}
