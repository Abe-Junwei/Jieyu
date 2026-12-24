import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { useToast } from '../contexts/ToastContext';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { useAfterFullView } from './useDesktopFullViewCommand';
import { DesktopRecordingAttachDialog } from './DesktopRecordingAttachDialog';
import { DesktopTranscriptionSourceMenu } from './DesktopTranscriptionSourceMenu';
import { t, type Locale } from '../i18n';
import { errorMentions } from './desktopSourceAlignment';
import { viewFailure } from './desktopTranscriptionViewHost';
type Client = ReturnType<typeof createDesktopClient>;
type Preview = Awaited<ReturnType<Client['previewAttachMedia']>>;
interface Input {
  locale: Locale;
  sessionId: string | null;
  manuscriptId: string | null;
  model: DesktopProjectRead | null;
  view: { applied: boolean; revision: number };
  restoreFullView: () => void;
  host: DesktopReadHost | null;
  refresh: () => Promise<unknown>;
  leave: (go: () => void) => void;
}
export function useDesktopRecordingAttach(input: Input) {
  const toast = useToast();
  const defer = useAfterFullView({
    key: `${input.sessionId}/${input.manuscriptId}`,
    active: input.view.applied,
    revision: input.view.revision,
    restore: input.restoreFullView,
  });
  const assetId =
    input.model?.manuscripts.find((item) => item.id === input.manuscriptId)?.assetId ?? null;
  const sourceButton = useRef<HTMLButtonElement>(null);
  const live = useRef(input);
  live.current = input;
  const { host, sessionId } = input;
  // A rename or history move keeps the same media and asset IDs. Only the label
  // follows session invalidations, independently of the player and proxy job.
  const source = useQuery({
    queryKey: [...desktopQueryKeys.assets(sessionId ?? ''), 'source-name', assetId],
    enabled: !!host && !!sessionId && !!assetId,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
    initialData: null,
    queryFn: async () => {
      if (!host || !sessionId || !assetId) return null;
      const { asset, sensitivity } = await createDesktopClient(host).getProjectAsset(
        sessionId,
        assetId,
      );
      return sensitivity || asset.deleted_at !== null ? null : asset.display_name;
    },
  });
  const name = (!source.isError && source.data) || t(input.locale, 'app.material.sourceLabel');
  const [offer, setOffer] = useState<{
    sessionId: string;
    manuscriptId: string;
  } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [frozen, setFrozen] = useState(false);
  const sourceAlignment = preview?.requiresAlignment === true;
  const alignPending = useRef<{
    sessionId: string;
    manuscriptId: string;
    assetId: string;
    expectedLifecycle: number;
    id: string;
  } | null>(null);
  const pending = useRef<{
    sessionId: string;
    input: Parameters<Client['attachManuscriptMedia']>[1];
    id: string;
  } | null>(null);
  const epoch = useRef(0);
  const same = (sessionId: string, id: string) =>
    live.current.sessionId === sessionId && live.current.manuscriptId === id;
  const failure = (caught: unknown) =>
    setError(
      errorMentions(caught, 'manuscript lifecycle changed')
        ? t(input.locale, 'app.desktopTranscription.sourceAlignment.reselect')
        : errorMentions(caught, 'manuscript transcription source is locked')
          ? t(input.locale, 'app.material.locked')
          : caught instanceof Error && caught.message.includes('duration cannot be verified')
            ? t(input.locale, 'app.material.durationUnavailable')
            : viewFailure(caught, t(input.locale, 'app.desktopTranscription.untimedFailed')),
    );
  function ask() {
    if (busy || frozen) return;
    const { sessionId, manuscriptId, host, leave } = live.current;
    const revision = ++epoch.current;
    if (!sessionId || !manuscriptId || !host) return;
    leave(() => {
      if (revision !== epoch.current || !same(sessionId, manuscriptId) || defer(ask)) return;
      setError('');
      setPreview(null);
      setSelectedId(null);
      pending.current = alignPending.current = null;
      setOffer({ sessionId, manuscriptId });
    });
  }
  function cancel() {
    if (busy || frozen) return;
    epoch.current++;
    setOffer(null);
    setPreview(null);
    pending.current = alignPending.current = null;
    requestAnimationFrame(() => sourceButton.current?.focus());
  }
  async function choose(assetId: string) {
    if (!offer || !input.host || busy || frozen) return;
    const revision = ++epoch.current;
    setSelectedId(assetId);
    setBusy(true);
    setPreview(null);
    setError('');
    try {
      const next = await createDesktopClient(input.host).previewAttachMedia(
        offer.sessionId,
        offer.manuscriptId,
        assetId,
      );
      if (revision === epoch.current && same(offer.sessionId, offer.manuscriptId)) {
        setPreview(next);
      }
    } catch (caught) {
      if (revision === epoch.current) failure(caught);
    } finally {
      if (revision === epoch.current) setBusy(false);
    }
  }
  async function confirm() {
    if (busy || !input.host || !offer || !same(offer.sessionId, offer.manuscriptId)) return;
    if (sourceAlignment && preview?.times.saved) {
      if (!alignPending.current) {
        alignPending.current = {
          sessionId: offer.sessionId,
          manuscriptId: offer.manuscriptId,
          assetId: preview.assetId,
          expectedLifecycle: preview.lifecycleGeneration,
          id: crypto.randomUUID(),
        };
      }
    } else if (!pending.current) {
      if (!preview || sourceAlignment || preview.issues.length || preview.recoverableOutside)
        return;
      pending.current = {
        sessionId: offer.sessionId,
        input: {
          id: preview.id,
          assetId: preview.assetId,
          baseline: preview.baseline,
        },
        id: crypto.randomUUID(),
      };
    }
    const alignment = alignPending.current;
    const attachment = pending.current;
    const operation = alignment ?? attachment;
    if (!operation) return;
    const client = createDesktopClient(input.host);
    setBusy(true);
    setError('');
    try {
      if (alignment) {
        const { manuscriptId, assetId, expectedLifecycle } = alignment;
        await client.beginSourceAlignment(
          alignment.sessionId,
          { manuscriptId, assetId, expectedLifecycle },
          alignment.id,
        );
      } else if (attachment) {
        await client.attachManuscriptMedia(attachment.sessionId, attachment.input, attachment.id);
      }
    } catch (caught) {
      const unknown = errorMentions(caught, 'edit outcome is unknown');
      setFrozen(unknown);
      if (!unknown) pending.current = alignPending.current = null;
      if (errorMentions(caught, 'manuscript lifecycle changed')) {
        setPreview(null);
        setSelectedId(null);
      }
      failure(caught);
      setBusy(false);
      return;
    }
    pending.current = alignPending.current = null;
    setFrozen(false);
    setOffer(null);
    setPreview(null);
    toast.showToast(
      t(
        input.locale,
        alignment ? 'app.desktopTranscription.sourceAlignment.started' : 'app.material.changed',
      ),
      'success',
    );
    try {
      await emitDesktopDomainEvent({
        type: 'project.contentsChanged',
        sessionId: operation.sessionId,
      });
      if (same(operation.sessionId, offer.manuscriptId)) await live.current.refresh();
    } catch {
      setError(t(input.locale, 'app.desktopTranscription.mediaRefreshFailed'));
    } finally {
      setBusy(false);
    }
  }
  const shown = offer && same(offer.sessionId, offer.manuscriptId) ? offer : null;
  return {
    ask,
    dialog: (
      <DesktopRecordingAttachDialog
        locale={input.locale}
        assetId={assetId}
        host={input.host}
        shown={shown}
        selectedId={selectedId}
        preview={preview}
        busy={busy}
        frozen={frozen}
        error={error}
        sourceAlignment={sourceAlignment}
        onConfirm={() => void confirm()}
        onSelect={(id) => void choose(id)}
        onClose={cancel}
      />
    ),
    sourceName: name,
    sourceControl: assetId ? (
      <DesktopTranscriptionSourceMenu
        key={`${input.sessionId}/${input.manuscriptId}`}
        locale={input.locale}
        name={name}
        buttonRef={sourceButton}
        disabled={busy || frozen}
        onChange={() => ask()}
      />
    ) : null,
  };
}
