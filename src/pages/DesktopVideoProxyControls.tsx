import { assetDialogClasses } from './DesktopAssetPreview';
import '../styles/pages/import-naming.css';
import { PanelButton } from '../components/ui/PanelButton';
import { useState, type ReactNode } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { t, type Locale } from '../i18n';
import type { useDesktopVideoProxy } from './useDesktopVideoProxy';

export function DesktopVideoProxyControls({
  proxy,
  sourceName,
  locale,
  failed,
  audioFallback,
}: {
  proxy: ReturnType<typeof useDesktopVideoProxy>;
  sourceName: string;
  locale: Locale;
  failed: boolean;
  audioFallback?: ReactNode;
}) {
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const state = proxy.state;
  if (!state || state.kind === 'unavailable') return null;
  const centered = failed && (state.kind === 'idle' || state.kind === 'failed');
  const confirm = t(locale, 'transcription.video.proxyConfirm');
  const cancel = t(locale, 'app.desktopTranscription.cancel');
  const remove = t(locale, 'transcription.video.proxyRemove');
  const canRemove = (state.kind === 'ready' || state.kind === 'active') && state.canRemove;
  return (
    <>
      <div
        className={centered ? 'desktop-video-proxy desktop-video-feedback' : 'desktop-video-proxy'}
        data-testid="desktop-video-proxy"
      >
        {state.kind === 'working' ? (
          <>
            <span role="status">{t(locale, 'transcription.video.proxyWorking')}</span>
            <PanelButton type="button" onClick={proxy.cancel}>
              {cancel}
            </PanelButton>
            <progress
              max={1}
              value={state.progress}
              aria-label={t(locale, 'transcription.video.proxyWorking')}
            />
          </>
        ) : state.kind === 'ready' ? (
          <>
            <span role="status">{t(locale, 'transcription.video.proxyReady')}</span>
            <PanelButton type="button" onClick={proxy.activate}>
              {t(locale, 'transcription.video.proxySwitch')}
            </PanelButton>
          </>
        ) : state.kind === 'active' ? (
          <>
            <div
              role="status"
              className={state.originalProblem ? 'desktop-video-proxy-original' : undefined}
            >
              {state.originalProblem && (
                <div>
                  <strong>
                    {t(
                      locale,
                      state.originalProblem === 'missing'
                        ? 'transcription.video.proxyOriginalMissing'
                        : 'transcription.video.proxyOriginalDamaged',
                    )}
                  </strong>
                </div>
              )}
              {t(
                locale,
                state.originalProblem
                  ? 'transcription.video.proxyBackupProtected'
                  : 'transcription.video.proxyActive',
              )}
            </div>
            {state.originalProblem && (
              <PanelButton type="button" onClick={proxy.locate}>
                {t(locale, 'transcription.video.proxyLocateOriginal')}
              </PanelButton>
            )}
          </>
        ) : (
          <>
            {state.kind === 'failed' && (
              <span role="alert">{t(locale, 'transcription.video.proxyFailed')}</span>
            )}
            {centered && <span>{t(locale, 'transcription.video.failed')}</span>}
            <PanelButton type="button" onClick={proxy.ask}>
              {state.kind === 'failed' ? t(locale, 'transcription.video.proxyRetry') : confirm}
            </PanelButton>
            {centered && audioFallback}
          </>
        )}
        {canRemove && (
          <PanelButton type="button" onClick={() => setConfirmRemoval(true)}>
            {remove}
          </PanelButton>
        )}
      </div>
      <ModalPanel
        {...assetDialogClasses}
        className={assetDialogClasses.className + ' naming-dialog'}
        hideCloseButton
        isOpen={!!canRemove && confirmRemoval}
        title={remove}
        ariaLabel={remove}
        onClose={() => setConfirmRemoval(false)}
        closeLabel={t(locale, 'app.dashboard.close')}
        footer={
          <>
            <PanelButton type="button" variant="ghost" onClick={() => setConfirmRemoval(false)}>
              {cancel}
            </PanelButton>
            <PanelButton
              type="button"
              variant="danger"
              onClick={() => {
                setConfirmRemoval(false);
                proxy.remove();
              }}
            >
              {remove}
            </PanelButton>
          </>
        }
      >
        <p>{t(locale, 'transcription.video.proxyRemoveDescription')}</p>
      </ModalPanel>
      <ModalPanel
        {...assetDialogClasses}
        className={assetDialogClasses.className + ' naming-dialog'}
        hideCloseButton
        isOpen={proxy.confirmation}
        title={confirm}
        ariaLabel={confirm}
        onClose={proxy.dismiss}
        closeLabel={cancel}
        footer={
          <>
            <PanelButton type="button" variant="ghost" onClick={proxy.dismiss}>
              {cancel}
            </PanelButton>
            <PanelButton type="button" variant="primary" onClick={proxy.generate}>
              {t(locale, 'transcription.video.proxyGenerate')}
            </PanelButton>
          </>
        }
      >
        <div>{sourceName}</div>
        <div>{t(locale, 'transcription.video.proxyDescription')}</div>
      </ModalPanel>
    </>
  );
}
