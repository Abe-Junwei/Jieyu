import { useState, type ReactNode } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { t, type Locale } from '../i18n';
import type { useDesktopVideoProxy } from './useDesktopVideoProxy';

export function DesktopVideoProxyControls({
  proxy,
  locale,
  failed,
  audioFallback,
}: {
  proxy: ReturnType<typeof useDesktopVideoProxy>;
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
            <button type="button" className="btn" onClick={proxy.cancel}>
              {cancel}
            </button>
            <progress
              max={1}
              value={state.progress}
              aria-label={t(locale, 'transcription.video.proxyWorking')}
            />
          </>
        ) : state.kind === 'ready' ? (
          <>
            <span role="status">{t(locale, 'transcription.video.proxyReady')}</span>
            <button type="button" className="btn" onClick={proxy.activate}>
              {t(locale, 'transcription.video.proxySwitch')}
            </button>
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
              <button type="button" className="btn btn-secondary" onClick={proxy.locate}>
                {t(locale, 'transcription.video.proxyLocateOriginal')}
              </button>
            )}
          </>
        ) : (
          <>
            {state.kind === 'failed' && (
              <span role="alert">{t(locale, 'transcription.video.proxyFailed')}</span>
            )}
            {centered && <span>{t(locale, 'transcription.video.failed')}</span>}
            <button type="button" className="btn" onClick={proxy.ask}>
              {state.kind === 'failed' ? t(locale, 'transcription.video.proxyRetry') : confirm}
            </button>
            {centered && audioFallback}
          </>
        )}
        {canRemove && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setConfirmRemoval(true)}
          >
            {remove}
          </button>
        )}
      </div>
      <ModalPanel
        isOpen={!!canRemove && confirmRemoval}
        title={remove}
        ariaLabel={remove}
        onClose={() => setConfirmRemoval(false)}
        closeLabel={t(locale, 'app.dashboard.close')}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setConfirmRemoval(false)}
            >
              {cancel}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setConfirmRemoval(false);
                proxy.remove();
              }}
            >
              {remove}
            </button>
          </>
        }
      >
        <p>{t(locale, 'transcription.video.proxyRemoveDescription')}</p>
      </ModalPanel>
      <ModalPanel
        isOpen={proxy.confirmation}
        title={confirm}
        ariaLabel={confirm}
        onClose={proxy.dismiss}
        closeLabel={cancel}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={proxy.dismiss}>
              {cancel}
            </button>
            <button type="button" className="btn btn-primary" onClick={proxy.generate}>
              {t(locale, 'transcription.video.proxyGenerate')}
            </button>
          </>
        }
      >
        <div>{state.filename}</div>
        <div>{t(locale, 'transcription.video.proxyDescription')}</div>
      </ModalPanel>
    </>
  );
}
