import { featureFlags } from '../ai/config/featureFlags';
import { DesktopMediaPicker } from './DesktopMediaPicker';
import { DesktopSourceConfirmation } from './DesktopSourceConfirmation';
import { PanelButton } from '../components/ui/PanelButton';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, tf, type Locale } from '../i18n';
type Preview = Awaited<ReturnType<ReturnType<typeof createDesktopClient>['previewAttachMedia']>>;
export function DesktopRecordingAttachDialog({
  locale,
  assetId,
  host,
  shown,
  selectedId,
  current,
  preview,
  busy,
  frozen,
  confirming,
  checked,
  error,
  sourceAlignment = false,
  onConfirm,
  onSelect,
  onConfirming,
  onCheck,
  onVersion,
  onClose,
}: {
  locale: Locale;
  assetId: string | null;
  host: DesktopReadHost | null;
  selectedId: string | null;
  shown: { sessionId: string; version: boolean } | null;
  current: Preview | null;
  preview: Preview | null;
  busy: boolean;
  frozen: boolean;
  confirming: boolean;
  checked: boolean;
  error: string;
  sourceAlignment?: boolean;
  onConfirm: () => void;
  onSelect: (id: string) => void;
  onConfirming: (value: boolean) => void;
  onCheck: (value: boolean) => void;
  onVersion: () => void;
  onClose: () => void;
}) {
  const valid = preview && !preview.issues.length && !preview.recoverableOutside;
  const dialog =
    shown && preview && !sourceAlignment && (frozen || confirming) ? (
      <DesktopSourceConfirmation
        locale={locale}
        preview={preview}
        frozen={frozen}
        busy={busy}
        checked={checked}
        error={error}
        onCheck={onCheck}
        onConfirm={onConfirm}
        onChoose={() => {
          onConfirming(false);
          onCheck(false);
        }}
        onClose={onClose}
      />
    ) : shown ? (
      <DesktopMediaPicker
        host={host!}
        sessionId={shown.sessionId}
        selectedId={selectedId}
        busy={busy}
        frozen={frozen}
        canConfirm={Boolean(
          shown.version ? preview : sourceAlignment ? preview?.times.saved === true : valid,
        )}
        error={error}
        onClose={onClose}
        onSelect={(item) => onSelect(item.asset.id)}
        onConfirm={() => (shown.version ? onConfirming(true) : onConfirm())}
        {...(assetId
          ? {
              title: t(
                locale,
                shown.version
                  ? 'app.material.versionTitle'
                  : featureFlags.desktopSourceAlignmentV1Enabled
                    ? 'app.desktopTranscription.sourceAlignment.link'
                    : 'app.material.change',
              ),
              confirmLabel: t(
                locale,
                shown.version ? 'app.material.continue' : 'app.material.change',
              ),
              excludedAssetId: assetId,
            }
          : {})}
        {...(!shown.version &&
        current?.times.locked &&
        !featureFlags.desktopSourceAlignmentV1Enabled
          ? { sourceHash: current.source.sha256 }
          : {})}
      >
        {!current && <p>{t(locale, 'app.material.availableHint')}</p>}
        {current && (
          <>
            <p>
              {tf(locale, 'app.material.current', {
                name: current.source.displayName,
                duration: tf(locale, 'app.material.seconds', {
                  value: current.source.duration.toFixed(3),
                }),
              })}
            </p>
            <p>
              {t(
                locale,
                shown.version
                  ? 'app.material.availableHint'
                  : current.times.locked && !featureFlags.desktopSourceAlignmentV1Enabled
                    ? 'app.material.locked'
                    : 'app.material.untimedHint',
              )}
            </p>
            {!shown.version &&
              current.times.locked &&
              !featureFlags.desktopSourceAlignmentV1Enabled && (
                <>
                  <p>
                    {t(
                      locale,
                      current.times.deleted
                        ? 'app.material.deletedLock'
                        : current.times.saved
                          ? 'app.material.savedLock'
                          : 'app.material.historyLock',
                    )}
                  </p>
                  <PanelButton variant="ghost" disabled={busy} onClick={onVersion}>
                    {t(locale, 'app.material.versionMenu')}
                  </PanelButton>
                </>
              )}
          </>
        )}
        {sourceAlignment &&
          (preview?.times.saved ? (
            <p>{t(locale, 'app.desktopTranscription.sourceAlignment.willAlign')}</p>
          ) : (
            <p role="alert">{t(locale, 'app.desktopTranscription.sourceAlignment.historyOnly')}</p>
          ))}
        {!shown.version && !sourceAlignment && preview && !valid && (
          <p role="alert">{t(locale, 'app.material.boundsError')}</p>
        )}
      </DesktopMediaPicker>
    ) : frozen ? (
      <p role="alert">
        {error}
        <PanelButton disabled={busy} onClick={onConfirm}>
          {t(locale, 'app.material.verifyAction')}
        </PanelButton>
      </p>
    ) : error ? (
      <p role="alert">{error}</p>
    ) : null;
  return dialog;
}
