import { viewFailure } from './desktopTranscriptionViewHost';
import { useAfterFullView } from './useDesktopFullViewCommand';
import { splitOpen, splitShortcutTarget } from './desktopTranscriptionSplitContext';
export { splitOpen, type SplitOpen } from './desktopTranscriptionSplitContext';
import { useDesktopSplitConfirmation, type SplitOffer } from './useDesktopSplitConfirmation';
import type { SplitTextPreview } from '../app/desktopProjectReadPageAccess';
import { useEffect, useRef, useState } from 'react';
import { t, tf, type Locale } from '../i18n';
import { useToast } from '../contexts/ToastContext';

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
  const preparing = useRef(false);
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
    if (preparing.current || confirmation.blocked || offer?.scopeKey === scopeKey) return;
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
    const textOnly = current.hasAudio === false || unit.timed === false;
    const seconds = at === 'playhead' ? current.playheadSec() : at;
    const timeMs = textOnly ? null : Math.round(seconds * 1000);
    preparing.current = true;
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
      if (!preview?.baseline) throw new Error('split preview missing');
      const next = {
        unitId,
        sessionId,
        scopeKey,
        preview,
        time: timeMs,
        clearAlignment: current.hasAudio === false && (preview.retainedTimes?.length ?? 0) > 0,
      };
      if (next.clearAlignment || preview.missingRightFields?.length) setOffer(next);
      else await confirmation.submit(next);
    } catch (error) {
      toast.showToast(
        viewFailure(error, t(current.locale, 'app.desktopTranscription.splitFailed')),
        'error',
      );
    } finally {
      preparing.current = false;
    }
  }
  askLatest.current = (unitId, at) => {
    void ask(unitId, at);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const unitId = splitShortcutTarget(event, () => live.current);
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
