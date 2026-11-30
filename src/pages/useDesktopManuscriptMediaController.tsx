import { useRef, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DetachMediaPreview } from '../app/desktopProjectReadPageAccess';
import { ModalPanel } from '../components/ui/ModalPanel';
import { useToast } from '../contexts/ToastContext';
import { t, tf, type Locale } from '../i18n';
import { viewFailure } from './desktopTranscriptionViewHost';

type Input = {
  locale: Locale;
  sessionId: string | null;
  scopeKey?: string;
  desktopCall: ((sessionId: string, method: string, args: unknown) => Promise<unknown>) | undefined;
  refresh: () => Promise<unknown>;
  leave: (go: () => void) => void;
};
/** Confirm a complete media-link preview after the draft leave guard. Late responses never execute. */
export function useDesktopManuscriptMediaController(input: Input) {
  const scopeKey = input.scopeKey ?? String(input.sessionId);
  const live = useRef(input);
  live.current = input;
  const epoch = useRef(0);
  const [offer, setOffer] = useState<{
    sessionId: string;
    scopeKey: string;
    operationId: string;
    preview: DetachMediaPreview;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  function failure(failure: unknown): string {
    const message = failure instanceof Error ? failure.message : '';
    return viewFailure(
      failure,
      t(
        input.locale,
        message === 'edit outcome is unknown'
          ? 'app.desktopTranscription.untimedUnknown'
          : message.includes('running task')
            ? 'app.desktopTranscription.mediaBusy'
            : message.includes('stale')
              ? 'app.desktopTranscription.mediaPreviewStale'
              : 'app.desktopTranscription.detachFailed',
      ),
    );
  }
  async function preview(id: string, seen: Input, revision: number) {
    if (seen.sessionId === null || seen.desktopCall === undefined) return;
    try {
      const preview = await createDesktopClient({
        desktopCall: seen.desktopCall,
      }).previewDetachMedia(seen.sessionId, id);
      if (
        revision !== epoch.current ||
        (live.current.scopeKey ?? String(live.current.sessionId)) !==
          (seen.scopeKey ?? String(seen.sessionId))
      )
        return;
      setError('');
      setOffer({
        sessionId: seen.sessionId,
        scopeKey: seen.scopeKey ?? String(seen.sessionId),
        operationId: crypto.randomUUID(),
        preview,
      });
    } catch (error) {
      if (revision === epoch.current) toast.showToast(failure(error), 'error');
    }
  }
  function ask(id: string | null | undefined) {
    if (!id || unknown || saving) return;
    const seen = live.current;
    const revision = ++epoch.current;
    seen.leave(() => void preview(id, seen, revision));
  }
  function cancel() {
    if (saving || unknown) return;
    epoch.current += 1;
    setOffer(null);
  }
  async function confirm() {
    if (!offer || saving || (!unknown && scopeKey !== offer.scopeKey) || !input.desktopCall) return;
    setSaving(true);
    setError('');
    try {
      await createDesktopClient({ desktopCall: input.desktopCall }).detachManuscriptMedia(
        offer.sessionId,
        offer.preview.id,
        offer.preview.baseline,
        offer.operationId,
      );
      setOffer(null);
      setUnknown(false);
      toast.showToast(t(input.locale, 'app.desktopTranscription.commandSaved'), 'success');
      try {
        if (scopeKey === offer.scopeKey) await input.refresh();
      } catch {
        toast.showToast(t(input.locale, 'app.desktopTranscription.mediaRefreshFailed'), 'error');
      }
    } catch (error) {
      setUnknown(error instanceof Error && error.message === 'edit outcome is unknown');
      setError(failure(error));
    } finally {
      setSaving(false);
    }
  }
  return {
    ask,
    dialog:
      offer === null ? null : offer.scopeKey !== scopeKey ? (
        unknown ? (
          <p role="alert">
            {error}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={saving}
              onClick={() => void confirm()}
            >
              {t(input.locale, 'app.desktopRead.leaveRetry')}
            </button>
          </p>
        ) : null
      ) : (
        <ModalPanel
          isOpen
          compact
          className="desktop-tx-orthography-dialog"
          title={t(input.locale, 'app.desktopTranscription.detachRecording')}
          closeLabel={t(input.locale, 'app.desktopTranscription.cancel')}
          onClose={cancel}
          closeDisabled={saving || unknown}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={cancel}
                disabled={saving || unknown}
              >
                {t(input.locale, 'app.desktopTranscription.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void confirm()}
                disabled={saving}
              >
                {t(input.locale, 'app.desktopTranscription.detachRecordingConfirm')}
              </button>
            </>
          }
        >
          <p>
            {tf(input.locale, 'app.desktopTranscription.detachKeepsTimes', {
              segments: offer.preview.timedUnitCount,
              points: offer.preview.pointCount,
            })}
          </p>
          {error ? <p role="alert">{error}</p> : null}
        </ModalPanel>
      ),
  };
}
