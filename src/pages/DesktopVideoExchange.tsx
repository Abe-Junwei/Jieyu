import { PanelButton } from '../components/ui/PanelButton';
import { useToast } from '../contexts/ToastContext';
import { useId, useRef, useState } from 'react';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { ModalPanel } from '../components/ui/ModalPanel';
import type { DesktopVideoExchangeContent } from '../desktop/videoProxyTypes';
import { t, type Locale } from '../i18n';

type Choice = 'original' | 'proxy' | null;

export function DesktopVideoExchange({
  locale,
  exchange,
}: {
  locale: Locale;
  exchange: (
    content?: DesktopVideoExchangeContent,
    sourceKey?: string,
  ) => Promise<{ media: Choice; sourceKey: string } | { saved: boolean }>;
}) {
  const group = useId();
  const { showToast, dismissToast } = useToast();
  const active = useRef(false);
  const [dialog, setDialog] = useState<{ media: Choice; sourceKey: string } | null>(null);
  const [choice, setChoice] = useState<DesktopVideoExchangeContent>('annotations');
  const [busy, setBusy] = useState(false);
  const title = t(locale, 'transcription.video.exchangeTitle');
  const cancel = t(locale, 'app.desktopTranscription.cancel');

  const run = async (content?: DesktopVideoExchangeContent) => {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    dismissToast('video-manuscript-exchange');
    try {
      const result = await exchange(content, dialog?.sourceKey);
      if ('media' in result) {
        setChoice(result.media === 'original' ? 'original' : 'annotations');
        setDialog(result);
      } else {
        setDialog(null);
        if (result.saved)
          showToast(
            t(locale, 'app.desktopRead.exportSaved'),
            'success',
            undefined,
            'video-manuscript-exchange',
          );
      }
    } catch {
      setDialog(null);
      showToast(
        t(locale, 'app.desktopRead.exchangeFailed'),
        'error',
        undefined,
        'video-manuscript-exchange',
      );
    } finally {
      active.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <IconTipButton
        label={t(locale, 'transcription.video.exchange')}
        className="desktop-tx-icon"
        disabled={busy}
        onClick={() => void run()}
      >
        <JieyuIcon name="FileOutput" aria-hidden className={JIEYU_ICON_INLINE} />
      </IconTipButton>
      {dialog && (
        <ModalPanel
          hideCloseButton
          isOpen
          title={title}
          ariaLabel={title}
          onClose={() => {
            if (!busy) setDialog(null);
          }}
          closeDisabled={busy}
          closeLabel={t(locale, 'app.dashboard.close')}
          footer={
            <>
              <PanelButton
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => setDialog(null)}
              >
                {cancel}
              </PanelButton>
              <PanelButton
                type="button"
                variant="primary"
                disabled={busy}
                onClick={() => void run(choice)}
              >
                {t(locale, 'transcription.video.exchangeContinue')}
              </PanelButton>
            </>
          }
        >
          {dialog.media !== 'original' && (
            <p>
              {t(
                locale,
                dialog.media === 'proxy'
                  ? 'transcription.video.exchangeProxyAvailable'
                  : 'transcription.video.exchangeAnnotationsOnly',
              )}
            </p>
          )}
          <div className="desktop-video-exchange-options" role="radiogroup" aria-label={title}>
            <label className="panel-radio">
              <input
                type="radio"
                name={group}
                disabled={busy}
                checked={choice === 'annotations'}
                onChange={() => setChoice('annotations')}
              />
              {t(locale, 'transcription.video.exchangeAnnotations')}
            </label>
            {dialog.media && (
              <label className="panel-radio">
                <input
                  type="radio"
                  name={group}
                  disabled={busy}
                  checked={choice === dialog.media}
                  onChange={() => {
                    if (dialog.media) setChoice(dialog.media);
                  }}
                />
                {t(
                  locale,
                  dialog.media === 'proxy'
                    ? 'transcription.video.exchangeProxy'
                    : 'transcription.video.exchangeOriginal',
                )}
              </label>
            )}
          </div>
        </ModalPanel>
      )}
    </>
  );
}
