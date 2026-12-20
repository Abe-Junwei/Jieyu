import { PanelButton } from '../components/ui/PanelButton';
import { useToast } from '../contexts/ToastContext';
import { useRef, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { ModalPanel } from '../components/ui/ModalPanel';
import { t, type Locale } from '../i18n';
import { formatPlaybackTime } from './useDesktopTranscriptionMediaController';
import { layerLabel } from './DesktopTranscriptionLayerRows';
import { viewFailure } from './desktopTranscriptionViewHost';
type Call = (sessionId: string, method: string, args: unknown) => Promise<unknown>;
type Preview = Awaited<ReturnType<ReturnType<typeof createDesktopClient>['previewClearAlignment']>>;
export function useDesktopClearAlignment(input: {
  locale: Locale;
  sessionId: string | null;
  scopeKey: string;
  desktopCall: Call | undefined;
  leave: (go: () => void) => void;
  refresh: () => Promise<unknown>;
}) {
  const toast = useToast();
  const live = useRef(input);
  live.current = input;
  const [offer, setOffer] = useState<{
    unitId: string;
    preview: Preview;
    sessionId: string;
    scopeKey: string;
    operationId: string;
  } | null>(null);
  const [busy, setBusy] = useState(false),
    [unknown, setUnknown] = useState(false),
    [error, setError] = useState('');
  const fail = (caught: unknown) =>
    setError(
      viewFailure(
        caught,
        t(
          input.locale,
          caught instanceof Error && caught.message === 'edit outcome is unknown'
            ? 'app.desktopTranscription.untimedUnknown'
            : 'app.desktopTranscription.untimedFailed',
        ),
      ),
    );
  function ask(unitId: string) {
    if (busy || unknown) return;
    const seen = live.current;
    if (!seen.sessionId || !seen.desktopCall) return;
    seen.leave(
      () =>
        void (async () => {
          try {
            const preview = await createDesktopClient({
              desktopCall: seen.desktopCall!,
            }).previewClearAlignment(seen.sessionId!, unitId);
            if (live.current.scopeKey !== seen.scopeKey) return;
            setError('');
            setOffer({
              unitId,
              preview,
              sessionId: seen.sessionId!,
              scopeKey: seen.scopeKey,
              operationId: crypto.randomUUID(),
            });
          } catch (caught) {
            fail(caught);
          }
        })(),
    );
  }
  function cancel() {
    if (!busy && !unknown) setOffer(null);
  }
  async function confirm() {
    if (!offer || busy || !input.desktopCall || (!unknown && offer.scopeKey !== input.scopeKey))
      return;
    setBusy(true);
    setError('');
    try {
      await createDesktopClient({ desktopCall: input.desktopCall }).clearUnitAlignment(
        offer.sessionId,
        { unitId: offer.unitId, baseline: offer.preview.baseline },
        offer.operationId,
      );
      setOffer(null);
      toast.showToast(t(input.locale, 'app.desktopTranscription.commandSaved'), 'success');
      setUnknown(false);
      if (live.current.scopeKey === offer.scopeKey) {
        try {
          await input.refresh();
        } catch {
          setError(t(input.locale, 'app.desktopTranscription.commandRefreshFailed'));
        }
      }
    } catch (caught) {
      setUnknown(caught instanceof Error && caught.message === 'edit outcome is unknown');
      fail(caught);
    } finally {
      setBusy(false);
    }
  }
  const shown = offer && offer.scopeKey === input.scopeKey;
  return {
    ask,
    dialog: shown ? (
      <ModalPanel
        hideCloseButton
        isOpen
        closeDisabled={busy || unknown}
        compact
        className="desktop-tx-orthography-dialog"
        title={t(input.locale, 'app.desktopTranscription.clearAlignment')}
        closeLabel={t(input.locale, 'app.desktopTranscription.cancel')}
        onClose={cancel}
        footer={
          <>
            <PanelButton type="button" disabled={busy || unknown} onClick={cancel}>
              {t(input.locale, 'app.desktopTranscription.cancel')}
            </PanelButton>
            <PanelButton
              type="button"
              variant="primary"
              disabled={busy || !offer.preview.rows.length}
              onClick={() => void confirm()}
            >
              {t(input.locale, 'app.desktopTranscription.clearAlignment')}
            </PanelButton>
          </>
        }
      >
        <p>{t(input.locale, 'app.desktopTranscription.clearAlignmentKept')}</p>
        <ul>
          {offer.preview.rows.map((row) => (
            <li key={row.id}>
              {layerLabel(row.layerName, input.locale, row.layerId)} · {row.text || row.id}:{' '}
              {row.startMs === null ? '—' : formatPlaybackTime(row.startMs / 1000)} —{' '}
              {row.endMs === null ? '—' : formatPlaybackTime(row.endMs / 1000)}
            </li>
          ))}
        </ul>
        {error ? <p role="alert">{error}</p> : null}
      </ModalPanel>
    ) : unknown ? (
      <p role="alert">
        {error}
        <PanelButton type="button" disabled={busy} onClick={() => void confirm()}>
          {t(input.locale, 'app.desktopRead.leaveRetry')}
        </PanelButton>
      </p>
    ) : error ? (
      <p role="alert">{error}</p>
    ) : null,
  };
}
