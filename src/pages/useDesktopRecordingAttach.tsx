import { featureFlags } from '../ai/config/featureFlags';
import type { DesktopProjectRead } from '../app/desktopProjectReadPageAccess';
import { emitDesktopDomainEvent } from '../desktop/desktopDomainEvents';
import { useToast } from '../contexts/ToastContext';
import { useEffect, useRef, useState } from 'react';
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
  const live = useRef(input);
  live.current = input;
  const [name, setName] = useState('');
  const [offer, setOffer] = useState<{
    sessionId: string;
    manuscriptId: string;
    version: boolean;
  } | null>(null);
  const [current, setCurrent] = useState<Preview | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [frozen, setFrozen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [checked, setChecked] = useState(false);
  const [alignAsset, setAlignAsset] = useState<string | null>(null);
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
      errorMentions(caught, 'manuscript transcription source is locked')
        ? t(input.locale, 'app.material.locked')
        : caught instanceof Error && caught.message.includes('duration cannot be verified')
          ? t(input.locale, 'app.material.durationUnavailable')
          : viewFailure(caught, t(input.locale, 'app.desktopTranscription.untimedFailed')),
    );
  useEffect(() => {
    let active = true;
    setName('');
    if (input.host && input.sessionId && assetId)
      void createDesktopClient(input.host)
        .getProjectAsset(input.sessionId, assetId)
        .then((item) => {
          if (active) setName(item.asset.display_name);
        })
        .catch(() => {
          if (active) setName(t(input.locale, 'app.material.sourceLabel'));
        });
    return () => {
      active = false;
    };
  }, [input.host, input.sessionId, assetId, input.locale]);
  function ask(version = false) {
    if (busy || frozen) return;
    const seen = live.current,
      revision = ++epoch.current;
    if (!seen.sessionId || !seen.manuscriptId || !seen.host) return;
    seen.leave(
      () =>
        void (async () => {
          if (revision !== epoch.current || !same(seen.sessionId!, seen.manuscriptId!)) return;
          if (defer(() => ask(version))) return;
          setBusy(true);
          setError('');
          try {
            const sourceId = seen.model?.manuscripts.find(
              (item) => item.id === seen.manuscriptId,
            )?.assetId;
            const base =
              sourceId && (!featureFlags.desktopSourceAlignmentV1Enabled || version)
                ? await createDesktopClient(seen.host!).previewAttachMedia(
                    seen.sessionId!,
                    seen.manuscriptId!,
                    sourceId,
                  )
                : null;
            if (revision !== epoch.current || !same(seen.sessionId!, seen.manuscriptId!)) return;
            setCurrent(base);
            setPreview(null);
            setSelectedId(null);
            setConfirming(false);
            setChecked(false);
            pending.current = alignPending.current = null;
            setAlignAsset(null);
            setOffer({ sessionId: seen.sessionId!, manuscriptId: seen.manuscriptId!, version });
          } catch (caught) {
            if (revision === epoch.current) failure(caught);
          } finally {
            if (revision === epoch.current) setBusy(false);
          }
        })(),
    );
  }
  function cancel() {
    if (busy || frozen) return;
    epoch.current++;
    setOffer(null);
    setPreview(null);
    setAlignAsset(null);
    alignPending.current = null;
  }
  async function choose(assetId: string) {
    if (!offer || !input.host || busy || frozen) return;
    const revision = ++epoch.current;
    setAlignAsset(null);
    setSelectedId(assetId);
    setBusy(true);
    setPreview(null);
    setChecked(false);
    setError('');
    try {
      const next = await createDesktopClient(input.host).previewAttachMedia(
        offer.sessionId,
        offer.manuscriptId,
        assetId,
        offer.version ? 'sameRecordingVersion' : undefined,
      );
      if (revision === epoch.current && same(offer.sessionId, offer.manuscriptId)) {
        setAlignAsset(
          next.requiresAlignment && featureFlags.desktopSourceAlignmentV1Enabled ? assetId : null,
        );
        setPreview(next);
      }
    } catch (caught) {
      if (revision === epoch.current) failure(caught);
    } finally {
      if (revision === epoch.current) setBusy(false);
    }
  }
  async function confirm() {
    if (busy || !input.host || !offer) return;
    if (alignAsset && featureFlags.desktopSourceAlignmentV1Enabled && !offer.version) {
      if (!alignPending.current) {
        const manuscript = live.current.model?.manuscripts.find(
          (item) => item.id === offer.manuscriptId,
        );
        if (!manuscript) return;
        alignPending.current = {
          sessionId: offer.sessionId,
          manuscriptId: offer.manuscriptId,
          assetId: alignAsset,
          expectedLifecycle: manuscript.lifecycleGeneration,
          id: crypto.randomUUID(),
        };
      }
    } else if (!pending.current) {
      if (
        !preview ||
        preview.issues.length ||
        preview.recoverableOutside ||
        (offer.version && !checked)
      )
        return;
      pending.current = {
        sessionId: offer.sessionId,
        input: {
          id: preview.id,
          assetId: preview.assetId,
          baseline: preview.baseline,
          ...(offer.version ? { intent: 'sameRecordingVersion' as const, confirmed: true } : {}),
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
      failure(caught);
      setBusy(false);
      return;
    }
    pending.current = alignPending.current = null;
    setAlignAsset(null);
    setFrozen(false);
    setOffer(null);
    setPreview(null);
    toast.showToast(
      t(
        input.locale,
        alignment
          ? 'app.desktopTranscription.sourceAlignment.started'
          : offer.version
            ? 'app.material.replaced'
            : 'app.material.changed',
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
    ask: () => ask(),
    dialog: (
      <DesktopRecordingAttachDialog
        locale={input.locale}
        assetId={assetId}
        host={input.host}
        shown={shown}
        selectedId={selectedId}
        current={current}
        preview={preview}
        busy={busy}
        frozen={frozen}
        confirming={confirming}
        checked={checked}
        error={error}
        sourceAlignment={alignAsset !== null}
        onConfirm={() => void confirm()}
        onSelect={(id) => void choose(id)}
        onConfirming={setConfirming}
        onCheck={setChecked}
        onVersion={() => ask(true)}
        onClose={cancel}
      />
    ),
    sourceControl:
      (featureFlags.desktopTranscriptionUntimedEnabled ||
        featureFlags.desktopSourceAlignmentV1Enabled) &&
      assetId ? (
        <DesktopTranscriptionSourceMenu
          key={`${input.sessionId}/${input.manuscriptId}`}
          locale={input.locale}
          name={name}
          disabled={busy || frozen}
          onChange={() => ask()}
          onVersion={() => ask(true)}
        />
      ) : null,
  };
}
