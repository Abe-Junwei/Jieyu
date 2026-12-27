import { createDesktopClient, type MergeRecordChoice } from '../app/desktopProjectReadPageAccess';
import { viewFailure } from './desktopTranscriptionViewHost';
import { useDesktopMergeStalePreview } from './useDesktopMergeStalePreview';
import { mergeMenuFailureKey } from './desktopTranscriptionMenuContext';
import {
  bindMergeShortcut,
  mergeOffer,
  desktopMergeUnitIds,
  mergeWriteInput,
  previewText,
  sameText,
  sameEditor,
  samePair,
  useAfterFullView,
  type MergeControllerInput,
  type MergeOffer,
} from './desktopTranscriptionMerge';
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { useToast } from '../contexts/ToastContext';
import {
  DesktopTranscriptionMergeDialog,
  type MergePreviewView,
} from './DesktopTranscriptionMergeDialog';
export function useDesktopTranscriptionMergeController(input: MergeControllerInput) {
  const { showToast } = useToast();
  const live = useRef(input);
  live.current = input;
  const [busy, setBusy] = useState<'checking' | 'writing' | null>(null);
  const previews = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [unknown, setUnknown] = useState(false);
  const pendingWrite = useRef(false);
  const [offer, setOffer] = useState<MergeOffer | null>(null);
  const askLatest = useRef<(unitId: string) => void>(() => undefined);
  const flight = useRef(0);
  const submitted = useRef<ReturnType<typeof mergeWriteInput> | null>(null);
  const defer = useAfterFullView({
    key: `${input.sessionId}/${input.textLayerId}`,
    active: !!input.filterActive,
    revision: input.viewRevision ?? 0,
    restore: input.clearFilter ?? (() => undefined),
  });
  async function ask(unitId: string) {
    if (offer || pendingWrite.current || submitted.current) return;
    setError(null);
    if (defer(() => void ask(unitId))) return;
    const current = live.current;
    const ids = desktopMergeUnitIds(current, unitId);
    const next = ids.at(-1) ?? null;
    const desktopCall = current.desktopCall;
    if (next === null || current.sessionId === null || !desktopCall) return;
    const request = ++previews.current;
    try {
      // Persist the pending draft without promoting it to official text.
      if (!(await current.prepareText())) throw new Error('text save incomplete');
      if (
        request !== previews.current ||
        live.current.sessionId !== current.sessionId ||
        live.current.textLayerId !== current.textLayerId
      )
        return;
      const preview = (await desktopCall(current.sessionId, 'units.mergePreview', {
        keepId: ids[0]!,
        removeId: next,
        ...(ids.length > 2 ? { unitIds: ids } : {}),
      })) as MergePreviewView;
      if (request !== previews.current) return;
      const now = live.current;
      if (now.sessionId !== current.sessionId || now.textLayerId !== current.textLayerId) return;
      const open = mergeOffer(preview, now);
      if (
        open.frozen.sources.some(Boolean) ||
        preview.texts?.some((row) => row.official !== '' || row.result !== '' || !!row.draft) ||
        preview.earlier.length ||
        preview.later.length ||
        preview.droppedTimes?.length ||
        preview.noteCount ||
        preview.recipientConflict ||
        (preview.recordCount ?? preview.recordConflicts?.length ?? 0) > 0
      )
        setOffer(open);
      else await confirm([], [], open);
    } catch (error) {
      if (request !== previews.current) return;
      showToast(viewFailure(error, t(current.locale, mergeMenuFailureKey(error))), 'error');
    }
  }
  askLatest.current = (unitId) => {
    void ask(unitId);
  };
  async function confirm(...args: Parameters<typeof submit>) {
    if (pendingWrite.current) return;
    pendingWrite.current = true;
    setBusy('checking');
    try {
      await submit(...args);
    } finally {
      pendingWrite.current = false;
      setBusy(null);
      setUnknown(submitted.current !== null);
    }
  }
  async function submit(
    discardAudioIds: string[],
    textOverrides: { layerId: string; text: string }[],
    open = offer,
    recordChoices?: MergeRecordChoice[],
    recipientSource?: string,
  ) {
    const current = live.current;
    const desktopCall = current.desktopCall;
    if (open === null || current.sessionId === null || !desktopCall) return;
    const mine = flight.current;
    setError(null);
    const pending = submitted.current;
    if (pending) {
      if (pending.operationId !== open.operationId) return;
      const found = (await desktopCall(current.sessionId, 'units.inspectEdit', {
        operationId: pending.operationId,
        kind: 'merge',
        payload: pending,
      }).catch(() => null)) as { status?: string } | null;
      if (
        mine !== flight.current ||
        live.current.sessionId !== current.sessionId ||
        live.current.textLayerId !== current.textLayerId
      )
        return;
      // Checking a receipt must never fall through to a new write.
      if (found?.status === 'not-submitted') {
        submitted.current = null;
        setError(t(current.locale, 'app.desktopTranscription.mergeNotSubmitted'));
      } else if (found?.status === 'committed') {
        submitted.current = null;
        setOffer(null);
        current.onCommitted?.();
        await current.reload();
      }
      return;
    }
    const seen = previewText(current.textOf, open.preview);
    if (!sameText(seen, open.frozen)) return;
    const sessionId = current.sessionId;
    const layerId = current.textLayerId;
    const discard = [...discardAudioIds].sort();
    const pair = {
      keepId: open.preview.keepId,
      removeId: open.preview.removeId,
      ...(open.preview.unitIds === undefined ? {} : { unitIds: open.preview.unitIds }),
    };
    const showStale = (preview: MergePreviewView) => {
      const now = live.current;
      setOffer(mergeOffer(preview, now));
      showToast(t(now.locale, 'app.desktopTranscription.mergeStale'), 'error');
    };
    const hold = async (): Promise<boolean> => {
      const now = live.current;
      if (sameEditor(now, sessionId, layerId, open.frozen, open.preview)) return false;
      const call = now.desktopCall;
      if (now.sessionId === null || call === undefined || mine !== flight.current) return true;
      const preview = (await call(now.sessionId, 'units.mergePreview', pair)) as MergePreviewView;
      if (mine !== flight.current) return true;
      const fresh = live.current;
      setOffer(mergeOffer(preview, fresh));
      return true;
    };
    try {
      // Validate the preview the user saw *after* resolving any recording choices.
      // The write transaction then checks the exact baseline including those choices.
      let withDiscard: MergePreviewView | undefined;
      if (discard.length > 0) {
        withDiscard = (await desktopCall(sessionId, 'units.mergePreview', {
          ...pair,
          discardAudioIds: discard,
        })) as MergePreviewView;
        if (mine !== flight.current || (await hold())) return;
      }
      const bare = (await desktopCall(sessionId, 'units.mergePreview', pair)) as MergePreviewView;
      if (mine !== flight.current || (await hold())) return;
      if (
        bare.baseline !== open.preview.baseline ||
        !samePair(open.preview, bare) ||
        (withDiscard && !samePair(bare, withDiscard))
      ) {
        showStale(bare);
        return;
      }
      const baseline = withDiscard?.baseline ?? bare.baseline;
      const now = live.current;
      if (
        now.sessionId === null ||
        now.desktopCall === undefined ||
        !sameEditor(now, sessionId, layerId, open.frozen, open.preview)
      ) {
        return;
      }
      const text = previewText(now.textOf, open.preview);
      submitted.current = mergeWriteInput(
        open,
        now.textLayerId,
        text,
        baseline,
        discard,
        textOverrides,
        recordChoices,
        recipientSource,
      );
      setBusy('writing');
      await createDesktopClient({ desktopCall: now.desktopCall }).mergeUnits(
        now.sessionId,
        submitted.current,
      );
      if (mine !== flight.current) return;
    } catch (error) {
      if (mine !== flight.current) return;
      if (
        submitted.current &&
        error instanceof Error &&
        error.message === 'edit outcome is unknown'
      ) {
        setOffer(open);
        return;
      }
      submitted.current = null;
      const message = viewFailure(error, t(current.locale, 'app.desktopTranscription.mergeFailed'));
      if (offer === null) showToast(message, 'error');
      else setError(message);
      return;
    }
    setOffer(null);
    submitted.current = null;
    current.onCommitted?.();
    await current.reload();
  }
  useEffect(
    () =>
      bindMergeShortcut({
        blocked: offer !== null,
        selected: () => live.current.selectedUnitId,
        ask: (unitId) => askLatest.current(unitId),
      }),
    [offer],
  );
  useEffect(() => {
    submitted.current = null;
    setUnknown(false);
    setOffer(null);
    flight.current += 1;
  }, [input.sessionId, input.textLayerId]);
  useEffect(() => {
    if (submitted.current) return;
    flight.current += 1;
    setOffer(null);
  }, [input.viewRevision]);
  const seen = offer && previewText(input.textOf, offer.preview);
  const stale = offer !== null && seen !== null && !sameText(seen, offer.frozen);
  const seenKeep = seen?.keep;
  const seenRemove = seen?.remove;
  useDesktopMergeStalePreview({
    offer,
    stale: stale && !unknown && !busy,
    seenKeep,
    seenRemove,
    showToast,
    live,
    setOffer,
  });
  const dialog =
    offer === null || input.sessionId === null || input.desktopCall === undefined ? null : (
      <DesktopTranscriptionMergeDialog
        key={offer.preview.baseline}
        locale={input.locale}
        sessionId={input.sessionId}
        preview={offer.preview}
        stale={stale}
        busy={!!busy}
        allowCancel={busy === 'checking'}
        error={error}
        unknown={unknown}
        desktopCall={input.desktopCall}
        onCancel={() => {
          if (submitted.current) return;
          flight.current += 1;
          setOffer(null);
        }}
        onConfirm={(discardAudioIds, textOverrides, records, source) => {
          void confirm(discardAudioIds, textOverrides, offer, records, source);
        }}
      />
    );
  return {
    dialog,
    get blocked() {
      return submitted.current !== null;
    },
    canMerge: (unitId: string) => desktopMergeUnitIds(live.current, unitId).length > 1,
    ask,
  };
}
