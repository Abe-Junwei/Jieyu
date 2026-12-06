import type { SplitRecordChoice } from '../app/desktopProjectReadPageAccess';
import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  createDesktopClient,
  type SplitTextPreview,
  type FormalCut,
  type AssetAllocation,
} from '../app/desktopProjectReadPageAccess';
import { DesktopTranscriptionSplitDialog } from './DesktopTranscriptionSplitDialog';
import { t, type Locale } from '../i18n';
import { viewFailure } from './desktopTranscriptionViewHost';
export interface SplitOffer {
  unitId: string;
  clearAlignment?: boolean;
  time: number | null;
  preview: SplitTextPreview;
  activeLayerId: string;
  cutIndex: number;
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
    id: string;
    run: () => ReturnType<ReturnType<typeof createDesktopClient>['splitUnit']>;
  } | null>(null);
  async function confirm(
    cuts: FormalCut[],
    childSplitIndex?: number,
    assetAllocations?: AssetAllocation[],
    recordChoices?: SplitRecordChoice[],
  ) {
    const seen = live.current,
      offer = seen.offer;
    if (!offer || busy || !seen.desktopCall || (!unknown && offer.scopeKey !== seen.scopeKey))
      return;
    setBusy(true);
    setError('');
    try {
      if (!attempt.current) {
        const client = createDesktopClient({ desktopCall: seen.desktopCall });
        const id = crypto.randomUUID();
        const payload = {
          unitId: offer.unitId,
          ...(assetAllocations?.length ? { assetAllocations } : {}),
          ...(recordChoices?.length ? { recordChoices } : {}),
          ...(offer.clearAlignment ? { clearAlignment: true } : {}),
          ...(offer.time === null ? {} : { time: offer.time }),
          textLayerId: offer.activeLayerId,
          baseline: offer.preview.baseline,
          formalCuts: cuts,
          ...(childSplitIndex === undefined ? {} : { childSplitIndex }),
        };
        attempt.current = { id, run: () => client.splitUnit(offer.sessionId, payload, id) };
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
      if (caught instanceof Error && /split (?:record )?base changed/.test(caught.message)) {
        try {
          const preview = (await seen.desktopCall(offer.sessionId, 'units.splitPreview', {
            unitId: offer.unitId,
            ...(offer.time === null ? {} : { time: offer.time }),
          })) as SplitTextPreview;
          if (live.current.offer === offer && live.current.scopeKey === offer.scopeKey) {
            const body = preview.layers.find((row) => row.layerId === offer.activeLayerId)?.body;
            const previousBody = offer.preview.layers.find(
              (row) => row.layerId === offer.activeLayerId,
            )?.body;
            seen.refreshOffer((current) =>
              current === offer
                ? {
                    ...offer,
                    preview,
                    clearAlignment:
                      offer.clearAlignment === true && (preview.retainedTimes?.length ?? 0) > 0,
                    cutIndex: body === previousBody ? offer.cutIndex : (body?.length ?? 0),
                  }
                : current,
            );
            setError(t(seen.locale, 'app.desktopTranscription.splitPreviewStale'));
          }
          return;
        } catch {
          // If the segment disappeared, keep the original failure visible.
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
    get blocked() {
      return attempt.current !== null;
    },
    dialog:
      offer && offer.scopeKey === input.scopeKey ? (
        <DesktopTranscriptionSplitDialog
          key={offer.preview.baseline}
          locale={input.locale}
          preview={offer.preview}
          activeLayerId={offer.activeLayerId}
          cutIndex={offer.cutIndex}
          untimed={offer.time === null}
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
          onConfirm={(cuts, boundary, assets, records) =>
            void confirm(cuts, boundary, assets, records)
          }
        />
      ) : error ? (
        <p role="alert">
          {error}
          {unknown ? (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => void confirm([])}
            >
              {t(input.locale, 'app.desktopRead.leaveRetry')}
            </button>
          ) : null}
        </p>
      ) : null,
  };
}
