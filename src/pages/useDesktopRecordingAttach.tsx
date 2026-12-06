import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { useToast } from '../contexts/ToastContext';
import { useRef, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { DesktopMediaPicker } from './DesktopMediaPicker';
import { t, type Locale } from '../i18n';
import { viewFailure } from './desktopTranscriptionViewHost';
type Client = ReturnType<typeof createDesktopClient>;
type Preview = Awaited<ReturnType<Client['previewAttachMedia']>>;

interface Input {
  locale: Locale;
  sessionId: string | null;
  manuscriptId: string | null;
  host: DesktopReadHost | null;
  refresh: () => Promise<unknown>;
  leave: (go: () => void) => void;
}
export function useDesktopRecordingAttach(input: Input) {
  const toast = useToast();
  const live = useRef(input);
  live.current = input;
  const [offer, setOffer] = useState<{
    sessionId: string;
    manuscriptId: string;
  } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [frozen, setFrozen] = useState(false);
  const pending = useRef<{
    sessionId: string;
    input: { id: string; assetId: string; baseline: string };
    id: string;
  } | null>(null);
  const epoch = useRef(0);
  const same = (sessionId: string, id: string) =>
    live.current.sessionId === sessionId && live.current.manuscriptId === id;
  const failure = (caught: unknown) =>
    setError(
      caught instanceof Error && caught.message === 'manuscript transcription source is locked'
        ? t(input.locale, 'app.material.locked')
        : viewFailure(
            caught,
            t(
              input.locale,
              caught instanceof Error && caught.message === 'edit outcome is unknown'
                ? 'app.desktopTranscription.untimedUnknown'
                : 'app.desktopTranscription.untimedFailed',
            ),
          ),
    );
  function ask() {
    if (busy || frozen) return;
    const seen = live.current,
      revision = ++epoch.current;
    if (!seen.sessionId || !seen.manuscriptId || !seen.host) return;
    seen.leave(
      () =>
        void (async () => {
          try {
            if (revision !== epoch.current || !same(seen.sessionId!, seen.manuscriptId!)) return;
            setPreview(null);
            setSelectedId(null);
            setError('');
            pending.current = null;
            setOffer({ sessionId: seen.sessionId!, manuscriptId: seen.manuscriptId! });
          } catch (caught) {
            failure(caught);
          }
        })(),
    );
  }
  function cancel() {
    if (busy || frozen) return;
    epoch.current++;
    setOffer(null);
    setPreview(null);
  }
  async function choose(assetId: string) {
    if (!offer || !input.host || busy || frozen) return;
    const revision = ++epoch.current;
    setSelectedId(assetId);
    setBusy(true);
    setPreview(null);
    setError('');
    try {
      const preview = await createDesktopClient(input.host).previewAttachMedia(
        offer.sessionId,
        offer.manuscriptId,
        assetId,
      );
      if (revision === epoch.current && same(offer.sessionId, offer.manuscriptId))
        setPreview(preview);
    } catch (caught) {
      failure(caught);
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (busy || !input.host || (!pending.current && (!preview || preview.issues.length))) return;
    if (!pending.current && preview)
      pending.current = {
        sessionId: offer!.sessionId,
        input: { id: preview.id, assetId: preview.assetId, baseline: preview.baseline },
        id: crypto.randomUUID(),
      };
    const operation = pending.current!;
    setBusy(true);
    setError('');
    try {
      await createDesktopClient(input.host).attachManuscriptMedia(
        operation.sessionId,
        operation.input,
        operation.id,
      );
      await emitDesktopDomainEvent({
        type: 'project.contentsChanged',
        sessionId: operation.sessionId,
      });
      pending.current = null;
      setFrozen(false);
      setOffer(null);
      toast.showToast(t(input.locale, 'app.desktopTranscription.commandSaved'), 'success');
      setPreview(null);
      if (same(operation.sessionId, operation.input.id)) {
        try {
          await input.refresh();
        } catch {
          setError(t(input.locale, 'app.desktopTranscription.mediaRefreshFailed'));
        }
      }
    } catch (caught) {
      const unknown = caught instanceof Error && caught.message === 'edit outcome is unknown';
      setFrozen(unknown);
      if (!unknown) pending.current = null;
      failure(caught);
    } finally {
      setBusy(false);
    }
  }
  const shown = offer && same(offer.sessionId, offer.manuscriptId) ? offer : null;
  return {
    ask,
    dialog: shown ? (
      <DesktopMediaPicker
        host={input.host!}
        sessionId={shown.sessionId}
        selectedId={selectedId}
        busy={busy}
        frozen={frozen}
        canConfirm={Boolean(pending.current || (preview && preview.issues.length === 0))}
        error={error}
        onClose={cancel}
        onSelect={(item) => void choose(item.asset.id)}
        onConfirm={() => void confirm()}
      />
    ) : frozen ? (
      <p role="alert">
        {error}
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy}
          onClick={() => void confirm()}
        >
          {t(input.locale, 'app.desktopRead.leaveRetry')}
        </button>
      </p>
    ) : error ? (
      <p role="alert">{error}</p>
    ) : null,
  };
}
