import { useEffect, useRef, useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, type Locale } from '../i18n';
import { formatOffsetMs, type SourceAlignmentDiagnosis } from './desktopSourceAlignment';

export function DesktopSourceAlignmentBar({
  locale,
  offsetMs,
  diagnosis,
  unsaved,
  saveFailed,
  actionError,
  recoveryOnly,
  undoBlocked,
  canUndo,
  canComplete,
  onUndo,
  onRetry,
  onPlaySentence,
  onPlayEnd,
  onCancel,
  onComplete,
}: {
  locale: Locale;
  offsetMs: number;
  diagnosis: SourceAlignmentDiagnosis | null;
  unsaved: boolean;
  saveFailed: boolean;
  actionError: string | null;
  recoveryOnly: boolean;
  undoBlocked: boolean;
  canUndo: boolean;
  canComplete: boolean;
  onUndo: () => void;
  onRetry: () => void;
  onPlaySentence: () => void;
  onPlayEnd: () => void;
  onCancel: () => Promise<void> | void;
  onComplete: () => Promise<void> | void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The media picker can return focus to its trigger or the main landmark before alignment loads.
    if (document.activeElement?.matches('body, main, .desktop-tx-source button')) {
      bar.current?.focus({ preventScroll: true });
    }
  }, []);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  // The end check is a temporary proof: moving the manuscript or changing its timed content asks again.
  const [endChecked, setEndChecked] = useState(false);
  const timed = diagnosis?.timed;
  useEffect(() => setEndChecked(false), [offsetMs, timed]);
  const chips: Array<{
    tone: 'ok' | 'danger' | 'warn' | 'neutral';
    label: string;
    className: string;
  }> = [];
  if (diagnosis) {
    const label = (key: 'fits' | 'outside' | 'crossing' | 'untimed', count?: number) =>
      `${t(locale, `app.desktopTranscription.sourceAlignment.${key}`)}${count === undefined ? '' : ` ${count}`}`;
    if (diagnosis.fits)
      chips.push({
        tone: 'ok',
        label: label('fits'),
        className: 'desktop-tx-source-align__chip desktop-tx-source-align__chip--ok',
      });
    if (diagnosis.outside > 0)
      chips.push({
        tone: 'danger',
        label: label('outside', diagnosis.outside),
        className: 'desktop-tx-source-align__chip desktop-tx-source-align__chip--danger',
      });
    if (diagnosis.crossing > 0)
      chips.push({
        tone: 'warn',
        label: label('crossing', diagnosis.crossing),
        className: 'desktop-tx-source-align__chip desktop-tx-source-align__chip--warn',
      });
    if (diagnosis.untimed > 0)
      chips.push({
        tone: 'neutral',
        label: label('untimed', diagnosis.untimed),
        className: 'desktop-tx-source-align__chip',
      });
  }
  return (
    <div
      ref={bar}
      role="group"
      aria-label={t(locale, 'app.desktopTranscription.sourceAlignment.pending')}
      tabIndex={-1}
      className="desktop-tx-source-align"
      data-testid="source-alignment-bar"
      data-source-alignment-scope
    >
      <span>{t(locale, 'app.desktopTranscription.sourceAlignment.pending')}</span>
      <span data-testid="source-alignment-offset">
        {t(locale, 'app.desktopTranscription.sourceAlignment.offset')} {formatOffsetMs(offsetMs)}
      </span>
      {chips.map((chip) => (
        <span
          key={chip.tone}
          className={chip.className}
          data-testid={`source-alignment-chip-${chip.tone}`}
        >
          {chip.label}
        </span>
      ))}
      {unsaved || saveFailed ? (
        <span role={saveFailed ? 'alert' : 'status'}>
          {t(locale, 'app.desktopTranscription.sourceAlignment.unsaved')}
        </span>
      ) : null}
      {actionError ? (
        <span role="alert">
          {actionError.includes('range decision')
            ? t(locale, 'app.desktopTranscription.sourceAlignment.completeBlocked')
            : actionError === 'read'
              ? t(locale, 'app.desktopTranscription.untimedFailed')
              : actionError === 'undo'
                ? t(locale, 'app.desktopTranscription.sourceAlignment.undoFailed')
                : actionError === 'cancel'
                  ? t(locale, 'app.desktopTranscription.sourceAlignment.cancelFailed')
                  : actionError === 'saveRejected'
                    ? t(locale, 'app.desktopTranscription.sourceAlignment.saveRejected')
                    : t(locale, 'app.desktopTranscription.sourceAlignment.completeFailed')}
        </span>
      ) : null}
      {saveFailed ? (
        <PanelButton size="sm" data-testid="source-alignment-retry" onClick={onRetry}>
          {t(locale, 'app.desktopTranscription.sourceAlignment.retry')}
        </PanelButton>
      ) : null}
      <PanelButton size="sm" onClick={onPlaySentence} disabled={recoveryOnly}>
        {t(locale, 'app.desktopTranscription.sourceAlignment.playSentence')}
      </PanelButton>
      <PanelButton size="sm" onClick={onPlayEnd} disabled={recoveryOnly}>
        {t(locale, 'app.desktopTranscription.sourceAlignment.playEnd')}
      </PanelButton>
      <label>
        <input
          type="checkbox"
          data-testid="source-alignment-end-check"
          checked={endChecked}
          disabled={recoveryOnly}
          onChange={(event) => setEndChecked(event.target.checked)}
        />{' '}
        {t(locale, 'app.desktopTranscription.sourceAlignment.endCheck')}
      </label>
      <PanelButton
        size="sm"
        data-testid="source-alignment-undo"
        disabled={undoBlocked || !canUndo}
        onClick={onUndo}
      >
        {t(locale, 'app.desktopTranscription.sourceAlignment.undo')}
      </PanelButton>
      <PanelButton
        size="sm"
        data-testid="source-alignment-cancel"
        disabled={(unsaved && !saveFailed) || busy}
        onClick={() => setConfirming(true)}
      >
        {t(locale, 'app.desktopTranscription.sourceAlignment.cancel')}
      </PanelButton>
      <PanelButton
        size="sm"
        variant="primary"
        data-testid="source-alignment-complete"
        disabled={recoveryOnly || !canComplete || !endChecked || unsaved || saveFailed || busy}
        title={
          canComplete
            ? undefined
            : t(locale, 'app.desktopTranscription.sourceAlignment.completeBlocked')
        }
        onClick={() => {
          setBusy(true);
          void Promise.resolve(onComplete())

            .finally(() => setBusy(false));
        }}
      >
        {t(locale, 'app.desktopTranscription.sourceAlignment.complete')}
      </PanelButton>
      <ModalPanel
        isOpen={confirming}
        hideCloseButton
        onClose={() => {
          if (!busy) setConfirming(false);
        }}
        title={t(locale, 'app.desktopTranscription.sourceAlignment.cancel')}
        footer={
          <div className="desktop-tx-source-align__confirm">
            <PanelButton size="sm" disabled={busy} onClick={() => setConfirming(false)}>
              {t(locale, 'app.desktopTranscription.sourceAlignment.cancelStay')}
            </PanelButton>
            <PanelButton
              size="sm"
              variant="primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onCancel();
                } finally {
                  setBusy(false);
                  setConfirming(false);
                }
              }}
            >
              {t(locale, 'app.desktopTranscription.sourceAlignment.cancelConfirm')}
            </PanelButton>
          </div>
        }
      >
        <p>{t(locale, 'app.desktopTranscription.sourceAlignment.cancelBody')}</p>
      </ModalPanel>
    </div>
  );
}
