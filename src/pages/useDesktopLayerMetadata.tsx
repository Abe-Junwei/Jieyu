import { useEffect, useRef, useState } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import {
  createDesktopClient,
  type LayerMetadataPatch,
  type LayerMetadataUpdate,
  type LayerMetadataView,
  type previewLayerMetadata,
} from '../app/desktopProjectReadPageAccess';
import { t, type DictKey, type Locale } from '../i18n';
import { useToast } from '../contexts/ToastContext';
import { DesktopLayerMetadataDialog } from './DesktopLayerMetadataDialog';

interface Input {
  sessionId: string | null;
  desktopCall: DesktopReadHost['desktopCall'] | undefined;
  manuscriptId: string | null;
  onDismiss?: () => void;
  beforeMetadata?: (open: () => void) => void;
  refresh: () => Promise<unknown>;
}

export function useDesktopLayerMetadata(input: Input, locale: Locale) {
  const live = useRef(input);
  live.current = input;
  const toast = useToast();
  const [request, setRequest] = useState<{ sessionId: string; view: LayerMetadataView } | null>(
    null,
  );
  const flight = useRef(0);
  useEffect(
    () => () => {
      ++flight.current;
    },
    [],
  );
  const pending = useRef<LayerMetadataUpdate | null>(null);
  const writing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DictKey | null>(null);
  const [preview, setPreview] = useState<ReturnType<typeof previewLayerMetadata> | null>(null);
  function resetPreview() {
    setPreview(null);
    setError(null);
  }
  async function open(id: string) {
    const { sessionId, desktopCall, manuscriptId } = live.current;
    if (!sessionId || !desktopCall || writing.current) return;
    if (
      pending.current &&
      request?.sessionId === sessionId &&
      request.view.metadata.manuscriptId === manuscriptId
    )
      return;
    pending.current = null;
    const token = ++flight.current;
    try {
      const view = (await desktopCall(sessionId, 'layers.metadata.get', {
        id,
      })) as LayerMetadataView;
      if (
        token === flight.current &&
        live.current.sessionId === sessionId &&
        live.current.manuscriptId === manuscriptId
      ) {
        if (view.metadata.manuscriptId !== manuscriptId) throw Error('layer manuscript changed');
        resetPreview();
        setRequest({ sessionId, view });
      }
    } catch {
      if (token === flight.current) {
        toast.showToast(t(locale, 'app.desktopTranscription.layerActionFailed'), 'error');
        live.current.onDismiss?.();
      }
    }
  }
  async function submit(patch: LayerMetadataPatch, structural: boolean) {
    const { desktopCall, sessionId, manuscriptId, refresh } = live.current;
    if (
      !desktopCall ||
      !request ||
      sessionId !== request.sessionId ||
      manuscriptId !== request.view.metadata.manuscriptId ||
      writing.current
    )
      return;
    const token = flight.current;
    const current = () =>
      flight.current === token &&
      live.current.sessionId === sessionId &&
      live.current.manuscriptId === manuscriptId;
    writing.current = true;
    setBusy(true);
    setError(null);
    const id = request.view.metadata.id;
    try {
      if (structural && !preview && !pending.current) {
        const next = (await desktopCall(sessionId, 'layers.metadata.preview', {
          id,
          patch,
        })) as ReturnType<typeof previewLayerMetadata>;
        if (!current()) return;
        if (next.baseline !== request.view.baseline) throw new Error('layer metadata base changed');
        setPreview(next);
        return;
      }
      const payload = pending.current ?? {
        id,
        patch,
        operationId: crypto.randomUUID(),
        baseline: preview?.baseline ?? request.view.baseline,
      };
      pending.current = payload;
      await createDesktopClient({ desktopCall }).updateLayerMetadata(sessionId, payload);
      pending.current = null;
      if (!current()) return;
      setRequest(null);
      try {
        await refresh();
      } catch {
        toast.showToast(t(locale, 'app.desktopTranscription.commandRefreshFailed'), 'error', 0);
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '';
      if (message === 'edit outcome is unknown') {
        if (current()) setError('app.desktopTranscription.recordSaveUnknown');
        return;
      }
      pending.current = null;
      if (!current()) return;
      setError(
        message.includes('layer bridge does not match its orthography')
          ? 'app.desktopTranscription.layerBridgeMismatch'
          : 'app.desktopTranscription.layerActionFailed',
      );
      if (message.includes('layer metadata base changed')) {
        setPreview(null);
        try {
          const view = (await desktopCall(sessionId, 'layers.metadata.get', {
            id,
          })) as LayerMetadataView;
          if (!current()) return;
          setRequest({ sessionId, view });
          setError('app.desktopTranscription.layerPreviewStale');
        } catch {
          // Keep the definitive failure visible if the target can no longer be read.
        }
      }
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  return {
    open: (id: string) => {
      const show = () => void open(id);
      if (input.beforeMetadata) input.beforeMetadata(show);
      else show();
    },
    dialog:
      request &&
      input.desktopCall &&
      request.sessionId === input.sessionId &&
      request.view.metadata.manuscriptId === input.manuscriptId ? (
        <DesktopLayerMetadataDialog
          key={`${request.sessionId}/${request.view.metadata.id}`}
          sessionId={request.sessionId}
          call={input.desktopCall}
          locale={locale}
          view={request.view}
          nested={!!input.onDismiss}
          onClose={() => {
            if (writing.current || pending.current) return;
            setRequest(null);
            input.onDismiss?.();
          }}
          preview={preview}
          pending={pending.current !== null}
          busy={busy}
          error={error}
          onResetPreview={resetPreview}
          onSubmit={(patch, structural) => void submit(patch, structural)}
        />
      ) : null,
  };
}
