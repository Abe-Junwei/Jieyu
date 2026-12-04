import { DesktopWorkspaceCreationDialog } from '../components/desktop/DesktopWorkspaceCreationDialog';
import { useToast } from '../contexts/ToastContext';
import { useDesktopFullViewCommand } from './useDesktopFullViewCommand';
import { useDesktopUntimedNext } from './useDesktopUntimedNext';
import {
  untimedScopeKey,
  untimedCommandLayer,
  type UntimedCommandInput,
  type UntimedCommandOffer,
} from './desktopUntimedCommandContext';
import { untimedCommandView } from './desktopUntimedCommandView';
import { useRef, useState } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { t, tf } from '../i18n';
import { viewFailure } from './desktopTranscriptionViewHost';

/** Explicit paragraph commands. Frozen operation IDs survive unknown replies and manual retries. */
export function useDesktopUntimedCommands(input: UntimedCommandInput) {
  const live = useRef(input);
  live.current = input;
  const flight = useRef(false);
  const [offer, setOffer] = useState<UntimedCommandOffer | null>(null);
  const toast = useToast();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [editRequest, setEditRequest] = useState<{
    layerId: string;
    unitId: string;
    nonce: string;
  } | null>(null);
  const attempt = useRef<{ id: string; exec: () => Promise<unknown> } | null>(null);
  const defer = useDesktopFullViewCommand(input);
  const nextController = useDesktopUntimedNext({
    ...input,
    defer,
    blocked: busy || frozen,
    onEditRequest: setEditRequest,
  });
  const keyOf = untimedScopeKey;
  const same = (key: string) => key === keyOf(live.current);
  const report = (failure: unknown) => {
    const message = failure instanceof Error ? failure.message : '';
    const key =
      message === 'edit outcome is unknown'
        ? 'app.desktopTranscription.untimedUnknown'
        : message.includes('stale')
          ? 'app.desktopTranscription.untimedStale'
          : 'app.desktopTranscription.untimedFailed';
    setError(viewFailure(failure, t(input.locale, key)));
  };
  function cancel() {
    if (busy || frozen) return;
    attempt.current = null;
    setOffer(null);
    setError('');
  }
  async function ask(
    kind: 'paste' | 'new' | 'add',
    target?: { layerId: string; unitId?: string },
    mode: 'none' | 'import' = 'none',
  ) {
    const seen = live.current;
    if (
      (!featureFlags.desktopTranscriptionUntimedEnabled && kind !== 'new') ||
      (kind !== 'new' && seen.textWorkflow === false) ||
      (!seen.sessionId && kind !== 'new') ||
      (kind === 'new' && !seen.creationHost) ||
      !seen.desktopCall ||
      busy ||
      nextController.busy ||
      frozen ||
      nextController.frozen
    )
      return;
    seen.leave(
      () =>
        void (async () => {
          if (defer(() => void ask(kind, target))) return;
          setError('');
          attempt.current = null;
          if (kind === 'new') {
            setOffer({ kind, key: keyOf(live.current), sessionId: seen.sessionId, mode });
            return;
          }
          const layer = target
            ? seen.model?.layers.find((layer) => layer.id === target.layerId)
            : untimedCommandLayer(seen);
          if (
            !layer ||
            !['time-aligned', 'time-subdivision'].includes(layer.tierType) ||
            layer.modality !== 'text'
          )
            return;
          try {
            const selected = target
              ? layer.units.filter((row) => row.id === target.unitId)
              : layer.units.filter((row) => seen.selectedIds.includes(row.id));
            if (target?.unitId && selected.length !== 1) throw new Error('stale insertion target');
            const position = {
              layerId: layer.id,
              afterIds: selected.map((row) => row.id),
              parentUnitId: selected[0]?.parentUnitId ?? null,
            };
            const preview = await createDesktopClient({
              desktopCall: seen.desktopCall!,
            }).previewUntimedInsert(seen.sessionId!, position);
            if (!same(keyOf(seen))) return;
            const command: UntimedCommandOffer = {
              kind: kind === 'add' ? 'add' : 'paste',
              single: kind === 'add',
              key: keyOf(live.current),
              sessionId: seen.sessionId!,
              input: { ...position, baseline: preview.baseline },
              afterLabel:
                preview.afterId === null
                  ? t(seen.locale, 'app.desktopTranscription.insertAtEnd')
                  : tf(seen.locale, 'app.desktopTranscription.insertAfter', {
                      index: layer.units.findIndex((row) => row.id === preview.afterId) + 1,
                    }),
            };
            setOffer(command);
            if (kind === 'add') await execute([''], command);
          } catch (failure) {
            report(failure);
          }
        })(),
    );
  }
  async function execute(texts?: string[], command = offer) {
    const seen = live.current;
    if (
      !command ||
      command.kind === 'new' ||
      flight.current ||
      !seen.desktopCall ||
      (!same(command.key) && !attempt.current)
    )
      return;
    flight.current = true;
    setBusy(true);
    setError('');
    try {
      if (!attempt.current) {
        const id = crypto.randomUUID(),
          client = createDesktopClient({ desktopCall: seen.desktopCall });
        attempt.current = {
          id,
          exec: () =>
            client.createUntimedUnits(command.sessionId, { ...command.input, texts: texts! }, id),
        };
      }
      const result = await attempt.current.exec();
      attempt.current = null;
      setFrozen(false);
      if (!same(command.key) && !attempt.current) return;
      setOffer(null);
      toast.showToast(t(input.locale, 'app.desktopTranscription.commandSaved'), 'success');
      try {
        await seen.refresh();
      } catch {
        setError(t(input.locale, 'app.desktopTranscription.commandRefreshFailed'));
        return;
      }
      const first = (result as { id: string; layerId: string }[])[0];
      if ((command.kind === 'paste' || command.kind === 'add') && first && same(command.key))
        setEditRequest({ unitId: first.id, layerId: first.layerId, nonce: crypto.randomUUID() });
    } catch (failure) {
      const unknown = failure instanceof Error && failure.message === 'edit outcome is unknown';
      setFrozen(unknown);
      if (!unknown) attempt.current = null;
      report(failure);
    } finally {
      flight.current = false;
      setBusy(false);
    }
  }
  const layer = untimedCommandLayer(input);
  const owns =
    layer &&
    ['time-aligned', 'time-subdivision'].includes(layer.tierType) &&
    layer.modality === 'text';
  const currentOffer = offer && same(offer.key) && offer.kind !== 'add' ? offer : null;
  const presentation = untimedCommandView({
    input,
    owns: Boolean(owns),
    busy: busy || nextController.busy,
    frozen: frozen || nextController.frozen,
    error: nextController.error || error,
    currentOffer,
    hasPendingNext: nextController.pending || attempt.current !== null,
    ask,
    execute,
    cancel,
    retryNext: () => {
      if (nextController.pending) nextController.retry();
      else void execute();
    },
  });
  return {
    ask,
    newRecording: () => void ask('new', undefined, 'import'),
    addAfter: (layerId: string, unitId?: string) =>
      void ask('add', { layerId, ...(unitId ? { unitId } : {}) }),
    addDisabled: busy || frozen || nextController.busy || nextController.frozen,
    next: nextController.next,
    busy: busy || nextController.busy,
    bodyDisabled: nextController.busy || nextController.frozen,
    editRequest,
    ...presentation,
    dialog:
      currentOffer?.kind === 'new' && input.creationHost ? (
        <DesktopWorkspaceCreationDialog
          host={input.creationHost}
          sessionId={currentOffer.sessionId}
          mode={currentOffer.mode}
          onCreated={(id, sessionId) => {
            setOffer(null);
            live.current.selectManuscript(id, sessionId);
          }}
          onClose={(createdSession) => {
            if (createdSession) live.current.adoptSession?.(createdSession);
            cancel();
          }}
        />
      ) : (
        presentation.dialog
      ),
  };
}
