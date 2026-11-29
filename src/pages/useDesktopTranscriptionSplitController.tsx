import { viewFailure } from './desktopTranscriptionViewHost';
import {
  splitOpen,
  caretFrom,
  splitShortcutTarget,
  watchSplitCaret,
  type SplitCaret,
} from './desktopTranscriptionSplitContext';
export { splitOpen, type SplitOpen } from './desktopTranscriptionSplitContext';
import { DesktopTranscriptionSplitDialog } from './DesktopTranscriptionSplitDialog';
import type { SplitTextPreview, FormalCut } from '../app/desktopProjectReadPageAccess';
import { useEffect, useRef, useState } from 'react';
import { t, tf, type Locale } from '../i18n';
import { useToast } from '../contexts/ToastContext';
import { textKey } from './desktopTranscriptionTextKey';

interface SplitUnit {
  id: string;
  startTime: number;
  endTime: number;
  text: string;
}

export function useDesktopTranscriptionSplitController(input: {
  locale: Locale;
  viewRevision?: number;
  sessionId: string | null;
  textLayerId: string | null;
  units: readonly SplitUnit[];
  draft: { unitId: string; text: string } | null;
  selectedUnitIds?: readonly string[];
  desktopCall: ((sessionId: string, method: string, args: unknown) => Promise<unknown>) | undefined;
  playheadSec: () => number;
  prepareText?: () => Promise<boolean>;
  onCommitted?: () => void;
  reload: () => Promise<unknown>;
}) {
  const [offer, setOffer] = useState<{
    unitId: string;
    time: number;
    preview: SplitTextPreview;
    activeLayerId: string;
    cutIndex: number;
    sessionId: string;
  } | null>(null);
  const toast = useToast();
  const live = useRef(input);
  live.current = input;
  const caret = useRef<SplitCaret | null>(null);
  const askLatest = useRef<(unitId: string, at: number | 'playhead') => void>(() => undefined);

  function reason(unitId: string, at: number | 'playhead'): string | undefined {
    const current = live.current;
    if (current.selectedUnitIds?.includes(unitId) && current.selectedUnitIds.length > 1)
      return t(current.locale, 'app.desktopTranscription.menuSingleOnly');
    const unit = current.units.find((item) => item.id === unitId);
    if (!unit || !current.sessionId || !current.desktopCall || !current.textLayerId)
      return t(current.locale, 'app.desktopTranscription.menuMixedScope');
    const plan = splitOpen({
      timeMs: Math.round((at === 'playhead' ? current.playheadSec() : at) * 1000),
      startMs: Math.round(unit.startTime * 1000),
      endMs: Math.round(unit.endTime * 1000),
      unitId,
      activeLayerId: current.textLayerId,
      activeSource: unit.text,
      caret: null,
    });
    return plan.ok
      ? undefined
      : t(
          current.locale,
          plan.reason === 'outside'
            ? 'app.desktopTranscription.splitOutside'
            : 'app.desktopTranscription.splitTooClose',
        );
  }

  async function ask(unitId: string, at: number | 'playhead') {
    const unavailable = reason(unitId, at);
    if (unavailable) {
      toast.showToast(unavailable, 'error');
      return;
    }
    const current = live.current;
    const sessionId = current.sessionId;
    const textLayerId = current.textLayerId;
    const desktopCall = current.desktopCall;
    const unit = current.units.find((item) => item.id === unitId);
    if (!unit || sessionId === null || textLayerId === null || !desktopCall) return;
    const seconds = at === 'playhead' ? current.playheadSec() : at;
    const timeMs = Math.round(seconds * 1000);
    const liveField = caretFrom(document.activeElement);
    const marked = liveField ?? caret.current;
    const markedSource =
      liveField !== null
        ? liveField
        : marked && current.draft?.unitId === textKey(marked.layerId, marked.unitId)
          ? { ...marked, source: current.draft.text }
          : marked;
    const activeSource =
      current.draft?.unitId === textKey(textLayerId, unitId) ? current.draft.text : unit.text;
    const plan = splitOpen({
      timeMs,
      startMs: Math.round(unit.startTime * 1000),
      endMs: Math.round(unit.endTime * 1000),
      unitId,
      activeLayerId: textLayerId,
      activeSource,
      caret: markedSource,
    });
    if (!plan.ok) {
      toast.showToast(
        t(
          current.locale,
          plan.reason === 'outside'
            ? 'app.desktopTranscription.splitOutside'
            : 'app.desktopTranscription.splitTooClose',
        ),
        'error',
      );
      return;
    }
    let emptyPreview: SplitTextPreview | null = null;
    try {
      if (current.prepareText && !(await current.prepareText()))
        throw new Error('text save incomplete');
      const preview = (await desktopCall(sessionId, 'units.splitPreview', {
        unitId,
      })) as SplitTextPreview | null;
      if (live.current.sessionId !== sessionId) return;
      if (
        preview?.layers?.some(
          (row) => row.body !== '' || (row.draft !== null && row.draft !== ''),
        ) ||
        plan.source !== ''
      ) {
        if (!preview) throw new Error('split preview missing');
        const source = preview.layers.find((row) => row.layerId === plan.textLayerId)?.body ?? '';
        setOffer({
          unitId,
          time: timeMs,
          sessionId,
          preview,
          activeLayerId: plan.textLayerId,
          cutIndex: plan.source === source ? Math.min(plan.cutIndex, source.length) : source.length,
        });
        return;
      }
      emptyPreview = preview;
    } catch (error) {
      toast.showToast(
        viewFailure(error, t(current.locale, 'app.desktopTranscription.splitFailed')),
        'error',
      );
      return;
    }
    const operationId = globalThis.crypto.randomUUID();
    const args = {
      unitId,
      time: timeMs,
      textLayerId: plan.textLayerId,
      cutIndex: plan.cutIndex,
      rawInput: plan.source,
      operationId,
      ...(emptyPreview
        ? {
            baseline: emptyPreview.baseline,
            formalCuts: emptyPreview.layers.map((row) => ({ layerId: row.layerId, cutIndex: 0 })),
          }
        : {}),
    };
    try {
      if (plan.source !== unit.text) {
        await desktopCall(sessionId, 'units.putTextDraft', {
          unitId,
          textLayerId: plan.textLayerId,
          rawInput: plan.source,
          baseBody: unit.text,
        });
      }
      const split = (await desktopCall(sessionId, 'units.split', args)) as {
        recordingCount?: number;
      };
      if ((split.recordingCount ?? 0) > 0) {
        toast.showToast(
          tf(current.locale, 'app.desktopTranscription.splitRecordingsLeft', {
            count: split.recordingCount!,
          }),
          'info',
        );
      }
    } catch (error) {
      try {
        const found = (await desktopCall(sessionId, 'units.inspectEdit', {
          operationId,
          kind: 'split',
          payload: {
            unitId,
            time: timeMs,
            textLayerId: plan.textLayerId,
            cutIndex: plan.cutIndex,
            rawInput: plan.source,
            ...(emptyPreview
              ? {
                  baseline: emptyPreview.baseline,
                  formalCuts: emptyPreview.layers.map((row) => ({
                    layerId: row.layerId,
                    cutIndex: 0,
                  })),
                }
              : {}),
          },
        })) as { status?: string };
        if (found.status !== 'committed') throw error;
      } catch (error) {
        toast.showToast(
          viewFailure(error, t(current.locale, 'app.desktopTranscription.splitFailed')),
          'error',
        );
        return;
      }
    }
    await current.reload();
  }
  askLatest.current = (unitId, at) => {
    void ask(unitId, at);
  };

  useEffect(() => setOffer(null), [input.sessionId, input.textLayerId, input.viewRevision]);

  useEffect(() => watchSplitCaret(caret), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const unitId = splitShortcutTarget(event, caret, () => live.current);
      if (unitId === undefined) return;
      event.preventDefault();
      askLatest.current(unitId, 'playhead');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function confirm(cuts: FormalCut[]) {
    const current = live.current;
    if (!offer || current.sessionId !== offer.sessionId || !current.desktopCall) return;
    const { createDesktopClient } = await import('../app/desktopProjectReadPageAccess');
    try {
      const split = await createDesktopClient({ desktopCall: current.desktopCall }).splitUnit(
        offer.sessionId,
        {
          unitId: offer.unitId,
          time: offer.time,
          textLayerId: offer.activeLayerId,
          baseline: offer.preview.baseline,
          formalCuts: cuts,
        },
      );
      if (split.recordingCount > 0)
        toast.showToast(
          tf(current.locale, 'app.desktopTranscription.splitRecordingsLeft', {
            count: split.recordingCount,
          }),
          'info',
        );
      setOffer(null);
      current.onCommitted?.();
      await current.reload();
    } catch (error) {
      toast.showToast(
        viewFailure(error, t(current.locale, 'app.desktopTranscription.splitFailed')),
        'error',
      );
    }
  }
  return {
    reason,
    ask,
    dialog:
      offer === null ? null : (
        <DesktopTranscriptionSplitDialog
          locale={input.locale}
          preview={offer.preview}
          activeLayerId={offer.activeLayerId}
          cutIndex={offer.cutIndex}
          onCancel={() => setOffer(null)}
          onConfirm={(cuts) => void confirm(cuts)}
        />
      ),
  };
}
