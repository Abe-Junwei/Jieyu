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
  const [choice, setChoice] = useState('');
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
          : message.includes('reorder crosses aligned anchor')
            ? 'app.desktopTranscription.reorderAnchorBlocked'
            : message.includes('reorder ')
              ? 'app.desktopTranscription.reorderSelectionBlocked'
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
    kind: 'paste' | 'new' | 'order' | 'add',
    target?: { layerId: string; unitId?: string },
  ) {
    const seen = live.current;
    if (
      !featureFlags.desktopTranscriptionUntimedEnabled ||
      (!seen.sessionId && (kind !== 'new' || !seen.startTextProject)) ||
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
          if (kind !== 'order' && defer(() => void ask(kind, target))) return;
          setError('');
          setChoice('');
          attempt.current = null;
          if (kind === 'new') {
            setOffer({ kind, key: keyOf(live.current), sessionId: seen.sessionId });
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
          if (kind === 'order') {
            try {
              const unitIds = [...seen.selectedIds];
              const last = layer.units.filter((row) => unitIds.includes(row.id)).at(-1);
              const preview = await createDesktopClient({
                desktopCall: seen.desktopCall!,
              }).previewReorder(seen.sessionId!, { unitIds, afterId: last?.id ?? null });
              if (!same(keyOf(seen))) return;
              setOffer({
                kind,
                unitIds,
                baseline: preview.baseline,
                key: keyOf(seen),
                sessionId: seen.sessionId!,
              });
            } catch (failure) {
              report(failure);
            }
            return;
          }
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
    if (!command || flight.current || !seen.desktopCall || (!same(command.key) && !attempt.current))
      return;
    flight.current = true;
    setBusy(true);
    setError('');
    try {
      if (!attempt.current) {
        const id = crypto.randomUUID(),
          client = createDesktopClient({ desktopCall: seen.desktopCall });
        if (command.kind === 'paste' || command.kind === 'add')
          attempt.current = {
            id,
            exec: () =>
              client.createUntimedUnits(command.sessionId, { ...command.input, texts: texts! }, id),
          };
        else if (command.kind === 'new')
          attempt.current = {
            id,
            exec: async () => {
              let sessionId = command.sessionId;
              if (sessionId === null) {
                try {
                  sessionId = (await seen.startTextProject!(choice, id)).sessionId;
                } catch {
                  throw new Error('edit outcome is unknown');
                }
              }
              const row = await client.createTextManuscript(sessionId, { und: choice }, id);
              return { ...row, ...(command.sessionId === null ? { sessionId } : {}) };
            },
          };
        else {
          const target = { unitIds: command.unitIds, afterId: choice || null };
          attempt.current = {
            id,
            exec: () =>
              client.reorderUnits(command.sessionId, { ...target, baseline: command.baseline }, id),
          };
        }
      }
      const result = await attempt.current.exec();
      attempt.current = null;
      setFrozen(false);
      if (!same(command.key) && !attempt.current) return;
      setOffer(null);
      toast.showToast(t(input.locale, 'app.desktopTranscription.commandSaved'), 'success');
      if (command.kind === 'new') {
        const row = result as { id: string; sessionId?: string };
        seen.selectManuscript(row.id, row.sessionId);
        return;
      }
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
  return {
    ask,
    addAfter: (layerId: string, unitId?: string) =>
      void ask('add', { layerId, ...(unitId ? { unitId } : {}) }),
    addDisabled: busy || frozen || nextController.busy || nextController.frozen,
    next: nextController.next,
    busy: busy || nextController.busy,
    bodyDisabled: nextController.busy || nextController.frozen,
    editRequest,
    ...untimedCommandView({
      input,
      owns: Boolean(owns),
      busy: busy || nextController.busy,
      frozen: frozen || nextController.frozen,
      error: nextController.error || error,
      currentOffer,
      title: choice,
      afterId: choice,
      layer,
      hasPendingNext: nextController.pending || attempt.current !== null,
      ask,
      execute,
      cancel,
      setTitle: setChoice,
      setAfterId: setChoice,
      retryNext: () => {
        if (nextController.pending) nextController.retry();
        else void execute();
      },
    }),
  };
}
