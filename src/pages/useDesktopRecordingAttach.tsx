import { useToast } from '../contexts/ToastContext';
import { useRef, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { readRecordingDuration } from '../desktop/recordingDuration';
import { ModalPanel } from '../components/ui/ModalPanel';
import { t, type Locale } from '../i18n';
import { formatPlaybackTime } from './useDesktopTranscriptionMediaController';
import { viewFailure } from './desktopTranscriptionViewHost';
type Client = ReturnType<typeof createDesktopClient>;
type Preview = Awaited<ReturnType<Client['previewAttachMedia']>>;
type Media = Awaited<ReturnType<Client['listMedia']>>[number];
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
    media: Media[];
  } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [frozen, setFrozen] = useState(false);
  const pending = useRef<{
    sessionId: string;
    input: { id: string; mediaId: string; baseline: string };
    id: string;
  } | null>(null);
  const epoch = useRef(0);
  const same = (sessionId: string, id: string) =>
    live.current.sessionId === sessionId && live.current.manuscriptId === id;
  const failure = (caught: unknown) =>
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
  function ask() {
    if (busy || frozen) return;
    const seen = live.current,
      revision = ++epoch.current;
    if (!seen.sessionId || !seen.manuscriptId || !seen.host) return;
    seen.leave(
      () =>
        void (async () => {
          try {
            const media = await createDesktopClient(seen.host!).listMedia(seen.sessionId!);
            if (revision !== epoch.current || !same(seen.sessionId!, seen.manuscriptId!)) return;
            setPreview(null);
            setError('');
            pending.current = null;
            setOffer({ sessionId: seen.sessionId!, manuscriptId: seen.manuscriptId!, media });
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
  async function choose(mediaId: string) {
    if (!offer || !input.host || busy || frozen) return;
    const revision = ++epoch.current;
    setBusy(true);
    setPreview(null);
    setError('');
    try {
      const preview = await createDesktopClient(input.host).previewAttachMedia(
        offer.sessionId,
        offer.manuscriptId,
        mediaId,
      );
      if (revision === epoch.current && same(offer.sessionId, offer.manuscriptId))
        setPreview(preview);
    } catch (caught) {
      failure(caught);
    } finally {
      setBusy(false);
    }
  }
  async function importFile() {
    if (!offer || !input.host?.importRecording || busy || frozen) return;
    const seen = offer;
    setBusy(true);
    setError('');
    try {
      const picked = await input.host.importRecording(seen.sessionId);
      if ('cancelled' in picked) return;
      if (picked.sessionId !== seen.sessionId) throw new Error('recording session changed');
      const client = createDesktopClient(input.host);
      const listed = await client.listMedia(seen.sessionId);
      const existing = listed.find(
        (row) => row.relpath === picked.relpath && row.sha256 === picked.sha256,
      );
      const media =
        existing ??
        (await client.createMedia(seen.sessionId, {
          relpath: picked.relpath,
          sha256: picked.sha256,
          duration: await readRecordingDuration(picked.url),
        }));
      if (!same(seen.sessionId, seen.manuscriptId)) return;
      setOffer({ ...seen, media: existing ? listed : [...listed, media] });
      const preview = await client.previewAttachMedia(seen.sessionId, seen.manuscriptId, media.id);
      if (same(seen.sessionId, seen.manuscriptId)) setPreview(preview);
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
        input: { id: preview.id, mediaId: preview.mediaId, baseline: preview.baseline },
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
      <ModalPanel
        isOpen
        closeDisabled={busy || frozen}
        compact
        className="desktop-tx-orthography-dialog"
        bodyClassName="desktop-tx-orthography-form"
        title={t(input.locale, 'app.desktopTranscription.attachRecording')}
        closeLabel={t(input.locale, 'app.desktopTranscription.cancel')}
        onClose={cancel}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy || frozen}
              onClick={cancel}
            >
              {t(input.locale, 'app.desktopTranscription.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || (!pending.current && (!preview || preview.issues.length > 0))}
              onClick={() => void confirm()}
            >
              {t(input.locale, 'app.desktopTranscription.confirmUntimed')}
            </button>
          </>
        }
      >
        <label>
          {t(input.locale, 'app.desktopTranscription.chooseRecording')}
          <select
            aria-label={t(input.locale, 'app.desktopTranscription.chooseRecording')}
            value={preview?.mediaId ?? ''}
            disabled={busy || frozen}
            onChange={(event) => void choose(event.target.value)}
          >
            <option value="" disabled>
              —
            </option>
            {shown.media.map((row) => (
              <option key={row.id} value={row.id}>
                {row.filename} · {formatPlaybackTime(row.duration)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy || frozen || !input.host?.importRecording}
          onClick={() => void importFile()}
        >
          {t(input.locale, 'app.desktopTranscription.importAudio')}
        </button>
        {preview && preview.issues.length > 0 ? (
          <>
            <p role="alert">{t(input.locale, 'app.desktopTranscription.attachOutOfBounds')}</p>
            <ul>
              {preview.issues.map((row) => (
                <li key={row.id}>
                  {row.layerId} · {row.id}: {formatPlaybackTime(row.startMs / 1000)} —{' '}
                  {formatPlaybackTime(row.endMs / 1000)}
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {error ? <p role="alert">{error}</p> : null}
      </ModalPanel>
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
