import { DesktopMediaPicker } from './DesktopMediaPicker';
import { PanelButton } from '../components/ui/PanelButton';
import type { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, type Locale } from '../i18n';

type Preview = Awaited<ReturnType<ReturnType<typeof createDesktopClient>['previewAttachMedia']>>;

export function DesktopRecordingAttachDialog({
  locale,
  assetId,
  host,
  shown,
  selectedId,
  preview,
  busy,
  frozen,
  error,
  sourceAlignment,
  onConfirm,
  onSelect,
  onClose,
}: {
  locale: Locale;
  assetId: string | null;
  host: DesktopReadHost | null;
  selectedId: string | null;
  shown: { sessionId: string } | null;
  preview: Preview | null;
  busy: boolean;
  frozen: boolean;
  error: string;
  sourceAlignment: boolean;
  onConfirm: () => void;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  if (!shown || !host) {
    return error ? (
      <p role="alert">
        {error}
        {frozen && (
          <PanelButton disabled={busy} onClick={onConfirm}>
            {t(locale, 'app.material.verifyAction')}
          </PanelButton>
        )}
      </p>
    ) : null;
  }

  const valid = preview !== null && !preview.issues.length && !preview.recoverableOutside;
  return (
    <DesktopMediaPicker
      requireAudio
      host={host}
      sessionId={shown.sessionId}
      selectedId={selectedId}
      busy={busy}
      frozen={frozen}
      canConfirm={frozen || (sourceAlignment ? preview?.times.saved === true : valid)}
      error={error}
      onClose={onClose}
      onSelect={(item) => onSelect(item.asset.id)}
      onConfirm={onConfirm}
      {...(assetId
        ? {
            title: t(locale, 'app.desktopTranscription.sourceAlignment.link'),
            excludedAssetId: assetId,
          }
        : {})}
      {...(frozen || assetId
        ? { confirmLabel: t(locale, frozen ? 'app.material.verifyAction' : 'app.material.change') }
        : {})}
    >
      <p>{t(locale, 'app.material.availableHint')}</p>
      {sourceAlignment &&
        (preview?.times.saved ? (
          <p>{t(locale, 'app.desktopTranscription.sourceAlignment.willAlign')}</p>
        ) : (
          <p role="alert">{t(locale, 'app.desktopTranscription.sourceAlignment.historyOnly')}</p>
        ))}
      {!sourceAlignment && preview && !valid && (
        <p role="alert">{t(locale, 'app.material.boundsError')}</p>
      )}
    </DesktopMediaPicker>
  );
}
