import { PanelButton } from '../components/ui/PanelButton';
import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { createDesktopClient, type SplitTextPreview } from '../app/desktopProjectReadPageAccess';
import { DesktopTranscriptionSplitDialog } from './DesktopTranscriptionSplitDialog';
import { t, type Locale } from '../i18n';
import { viewFailure } from './desktopTranscriptionViewHost';
export interface SplitOffer {
  unitId: string;
  clearAlignment?: boolean;
  time: number | null;
  preview: SplitTextPreview;
  sessionId: string;
  scopeKey: string;
}
/** Keep the exact split and operation ID while the durable result is unknown. */
export function useDesktopSplitConfirmation(input: {
  locale: Locale;
  scopeKey: string;
  offer: SplitOffer | null;
  dismiss: () => void;
  refreshOffer: Dispatch<SetStateAction<SplitOffer | null>>;
  desktopCall: ((sessionId: string, method: string, args: unknown) => Promise<unknown>) | undefined;
  onCommitted: () => void;
  reload: () => Promise<unknown>;
  reportRecordings: (count: number) => void;
}) {
  const live = useRef(input);
  live.current = input;
  const [busy, setBusy] = useState(false),
    [unknown, setUnknown] = useState(false),
    [error, setError] = useState('');
  const attempt = useRef<{
    offer: SplitOffer;
    run: () => ReturnType<ReturnType<typeof createDesktopClient>['splitUnit']>;
  } | null>(null);
  async function submit(
    offer: SplitOffer,
    rightFieldValues?: Record<string, Record<string, unknown>>,
  ) {
    const seen = live.current;
    if (busy || !seen.desktopCall || (!attempt.current && offer.scopeKey !== seen.scopeKey)) return;
    setBusy(true);
    setError('');
    try {
      if (!attempt.current) {
        const client = createDesktopClient({ desktopCall: seen.desktopCall });
        const id = crypto.randomUUID();
        const payload = {
          unitId: offer.unitId,
          ...(rightFieldValues ? { rightFieldValues } : {}),
          ...(offer.clearAlignment ? { clearAlignment: true } : {}),
          ...(offer.time === null ? {} : { time: offer.time }),
          baseline: offer.preview.baseline,
        };
        attempt.current = { offer, run: () => client.splitUnit(offer.sessionId, payload, id) };
      }
      const result = await attempt.current.run();
      attempt.current = null;
      setUnknown(false);
      seen.dismiss();
      if (live.current.scopeKey !== offer.scopeKey) return;
      seen.reportRecordings(result.recordingCount);
      seen.onCommitted();
      try {
        await seen.reload();
      } catch {
        setError(t(seen.locale, 'app.desktopTranscription.commandRefreshFailed'));
      }
    } catch (caught) {
      const pending = caught instanceof Error && caught.message === 'edit outcome is unknown';
      setUnknown(pending);
      if (!pending) attempt.current = null;
      if (
        seen.offer === offer &&
        caught instanceof Error &&
        /split (?:record )?base changed/.test(caught.message)
      ) {
        try {
          const preview = (await seen.desktopCall(offer.sessionId, 'units.splitPreview', {
            unitId: offer.unitId,
            ...(offer.time === null ? {} : { time: offer.time }),
          })) as SplitTextPreview;
          if (live.current.offer === offer && live.current.scopeKey === offer.scopeKey) {
            const clearAlignment = offer.time === null && !!preview.retainedTimes?.length;
            seen.refreshOffer(
              preview.missingRightFields?.length || clearAlignment
                ? { ...offer, preview, clearAlignment }
                : null,
            );
            setError(t(seen.locale, 'app.desktopTranscription.splitPreviewStale'));
          }
          return;
        } catch {
          // A deleted segment cannot be previewed again.
        }
      }
      setError(
        viewFailure(
          caught,
          t(
            seen.locale,
            pending
              ? 'app.desktopTranscription.untimedUnknown'
              : 'app.desktopTranscription.splitFailed',
          ),
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  const offer = input.offer;
  return {
    submit,
    get blocked() {
      return attempt.current !== null;
    },
    dialog:
      offer && offer.scopeKey === input.scopeKey && input.desktopCall ? (
        <DesktopTranscriptionSplitDialog
          key={offer.preview.baseline}
          locale={input.locale}
          preview={offer.preview}
          desktopCall={input.desktopCall}
          sessionId={offer.sessionId}
          retry={unknown}
          clearAlignment={offer.clearAlignment}
          disabled={busy || unknown}
          confirmDisabled={busy}
          error={error}
          onCancel={() => {
            if (!busy && !unknown) {
              attempt.current = null;
              setError('');
              input.dismiss();
            }
          }}
          onConfirm={(values) => void submit(offer, values)}
        />
      ) : error ? (
        <p role="alert">
          {error}
          {unknown ? (
            <PanelButton
              type="button"
              variant="subtle"
              disabled={busy}
              onClick={() => {
                if (attempt.current) void submit(attempt.current.offer);
              }}
            >
              {t(input.locale, 'app.desktopRead.leaveRetry')}
            </PanelButton>
          ) : null}
        </p>
      ) : null,
  };
}
