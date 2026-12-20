import { viewFailure } from './desktopTranscriptionViewHost';
import { useAfterFullView } from './useDesktopFullViewCommand';
import {
  splitOpen,
  textSplitPlan,
  caretFrom,
  splitShortcutTarget,
  watchSplitCaret,
  type SplitCaret,
} from './desktopTranscriptionSplitContext';
export { splitOpen, type SplitOpen } from './desktopTranscriptionSplitContext';
import { useDesktopSplitConfirmation, type SplitOffer } from './useDesktopSplitConfirmation';
import type { SplitTextPreview } from '../app/desktopProjectReadPageAccess';
import { useEffect, useRef, useState } from 'react';
import { t, tf, type Locale } from '../i18n';
import { useToast } from '../contexts/ToastContext';
import { textKey } from './desktopTranscriptionTextKey';

interface SplitUnit {
  id: string;
  startTime: number;
  endTime: number;
  text: string;
  timed?: boolean;
  startMs?: number | null;
  endMs?: number | null;
}

export function useDesktopTranscriptionSplitController(input: {
  locale: Locale;
  hasAudio?: boolean;
  viewRevision?: number;
  sessionId: string | null;
  textLayerId: string | null;
  units: readonly SplitUnit[];
  draft: { unitId: string; text: string } | null;
  selectedUnitIds?: readonly string[];
  desktopCall: ((sessionId: string, method: string, args: unknown) => Promise<unknown>) | undefined;
  playheadSec: () => number;
  prepareText?: () => Promise<boolean>;
  filterActive?: boolean;
  clearFilter?: () => void;
  onCommitted?: () => void;
  reload: () => Promise<unknown>;
}) {
  const [offer, setOffer] = useState<SplitOffer | null>(null);
  const scopeKey = `${input.sessionId}/${input.textLayerId}/${input.viewRevision}`;
  const toast = useToast();
  const live = useRef(input);
  live.current = input;
  const caret = useRef<SplitCaret | null>(null);
  const askLatest = useRef<(unitId: string, at: number | 'playhead') => void>(() => undefined);
  const defer = useAfterFullView({
    key: `${input.sessionId}/${input.textLayerId}`,
    active: input.filterActive === true,
    revision: input.viewRevision ?? 0,
    restore: input.clearFilter ?? (() => undefined),
  });

  function reason(unitId: string, at: number | 'playhead'): string | undefined {
    const current = live.current;
    if (current.selectedUnitIds?.includes(unitId) && current.selectedUnitIds.length > 1)
      return t(current.locale, 'app.desktopTranscription.menuSingleOnly');
    const unit = current.units.find((item) => item.id === unitId);
    if (!unit || !current.sessionId || !current.desktopCall || !current.textLayerId)
      return t(current.locale, 'app.desktopTranscription.menuMixedScope');
    if (current.hasAudio === false || unit.timed === false) return undefined;
    const plan = splitOpen({
      timeMs: Math.round((at === 'playhead' ? current.playheadSec() : at) * 1000),
      startMs: unit.startMs ?? Math.round(unit.startTime * 1000),
      endMs: unit.endMs ?? Math.round(unit.endTime * 1000),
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
    if (confirmation.blocked) return;
    if (defer(() => void ask(unitId, at))) return;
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
    const textOnly = current.hasAudio === false || unit.timed === false;
    const caretIndex = markedSource?.unitId === unitId ? markedSource.index : null;
    const seconds = at === 'playhead' ? current.playheadSec() : at;
    const timeMs = textOnly ? null : Math.round(seconds * 1000);
    const plan = textOnly
      ? textSplitPlan({
          source: markedSource?.unitId === unitId ? markedSource.source : activeSource,
          caretIndex,
          textLayerId: markedSource?.unitId === unitId ? markedSource.layerId : textLayerId,
        })
      : splitOpen({
          timeMs: timeMs ?? 0,
          startMs: unit.startMs ?? Math.round(unit.startTime * 1000),
          endMs: unit.endMs ?? Math.round(unit.endTime * 1000),
          unitId,
          activeLayerId: textLayerId,
          activeSource,
          caret: markedSource,
        });
    if (!plan.ok) {
      toast.showToast(
        t(
          current.locale,
          plan.reason === 'caret'
            ? 'app.desktopTranscription.splitNeedsCaret'
            : plan.reason === 'outside'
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
        ...(timeMs === null ? {} : { time: timeMs }),
      })) as SplitTextPreview | null;
      if (
        `${live.current.sessionId}/${live.current.textLayerId}/${live.current.viewRevision}` !==
        scopeKey
      )
        return;
      if (
        preview?.layers?.some(
          (row) => row.body !== '' || (row.draft !== null && row.draft !== ''),
        ) ||
        plan.source !== '' ||
        preview?.recipientSelection ||
        (preview?.recordFields?.length ?? 0) > 0
      ) {
        if (!preview) throw new Error('split preview missing');
        const source = preview.layers.find((row) => row.layerId === plan.textLayerId)?.body ?? '';
        setOffer({
          unitId,
          clearAlignment: current.hasAudio === false && (preview.retainedTimes?.length ?? 0) > 0,
          scopeKey,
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
      ...(timeMs === null ? {} : { time: timeMs }),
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
        const basis = (await desktopCall(sessionId, 'units.prepareTextEdit', {
          unitId,
          textLayerId: plan.textLayerId,
        })) as import('../app/desktopProjectReadPageAccess').UnitTextBasis;
        await desktopCall(sessionId, 'units.putTextDraft', {
          ...basis,
          unitId,
          textLayerId: plan.textLayerId,
          rawInput: plan.source,
          baseBody: unit.text,
        });
      }
      const split = (await desktopCall(sessionId, 'units.split', args)) as {
        recordingCount?: number;
      };
      reportRecordings(split.recordingCount ?? 0);
    } catch (error) {
      try {
        const found = (await desktopCall(sessionId, 'units.inspectEdit', {
          operationId,
          kind: 'split',
          payload: {
            unitId,
            ...(timeMs === null ? {} : { time: timeMs }),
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

  function reportRecordings(count: number) {
    if (count > 0)
      toast.showToast(
        tf(input.locale, 'app.desktopTranscription.splitRecordingsLeft', { count }),
        'info',
      );
  }
  const confirmation = useDesktopSplitConfirmation({
    locale: input.locale,
    scopeKey,
    offer,
    dismiss: () => setOffer(null),
    refreshOffer: setOffer,
    desktopCall: input.desktopCall,
    onCommitted: () => input.onCommitted?.(),
    reload: input.reload,
    reportRecordings,
  });
  return {
    reason,
    ask,
    get blocked() {
      return confirmation.blocked;
    },
    dialog: confirmation.dialog,
  };
}
