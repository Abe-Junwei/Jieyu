import { isUtf16Boundary } from '../utils/utf16Boundary';
const MIN_SPLIT_MS = 10;

export interface SplitCaret {
  layerId: string;
  unitId: string;
  index: number;
  source: string;
}

export type SplitOpen =
  | { ok: false; reason: 'outside' | 'too-close' }
  | { ok: true; textLayerId: string; source: string; cutIndex: number };

/** Time must sit inside the segment, at least 10 ms from either edge. A caret on this unit cuts that layer. */
export function splitOpen(input: {
  timeMs: number;
  startMs: number;
  endMs: number;
  unitId: string;
  activeLayerId: string;
  activeSource: string;
  caret: SplitCaret | null;
}): SplitOpen {
  if (input.timeMs < input.startMs || input.timeMs >= input.endMs)
    return { ok: false, reason: 'outside' };
  if (input.timeMs - input.startMs < MIN_SPLIT_MS || input.endMs - input.timeMs < MIN_SPLIT_MS) {
    return { ok: false, reason: 'too-close' };
  }
  const caret = input.caret?.unitId === input.unitId ? input.caret : null;
  const textLayerId = caret?.layerId ?? input.activeLayerId;
  const source =
    caret === null || caret.layerId === input.activeLayerId ? input.activeSource : caret.source;
  const cutIndex =
    caret === null ? source.length : Math.min(Math.max(caret.index, 0), source.length);
  return { ok: true, textLayerId, source, cutIndex };
}

/** A segment with no stored time splits only at a caret strictly inside the text. */
export function textSplitPlan(input: {
  source: string;
  caretIndex: number | null;
  textLayerId: string;
}): SplitOpen | { ok: false; reason: 'caret' } {
  const length = input.source.length;
  if (input.caretIndex === null || input.caretIndex <= 0 || input.caretIndex >= length) {
    return { ok: false, reason: 'caret' };
  }
  if (!isUtf16Boundary(input.source, input.caretIndex)) return { ok: false, reason: 'caret' };
  return {
    ok: true,
    textLayerId: input.textLayerId,
    source: input.source,
    cutIndex: input.caretIndex,
  };
}

export function annotationField(
  target: EventTarget | null,
): HTMLInputElement | HTMLTextAreaElement | null {
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return null;
  if (!target.matches('.timeline-annotation-input, .desktop-tx-alignment-editor')) return null;
  return target;
}

export function caretFrom(target: EventTarget | null): SplitCaret | null {
  const field = annotationField(target);
  if (!field) return null;
  const unitId = field.closest('[data-unit-id]')?.getAttribute('data-unit-id');
  const layerId = field.closest('[data-layer-id]')?.getAttribute('data-layer-id');
  if (!unitId || !layerId) return null;
  return {
    layerId,
    unitId,
    index: field.selectionStart ?? field.value.length,
    source: field.value,
  };
}

export function watchSplitCaret(caret: { current: SplitCaret | null }) {
  const remember = (event: Event) => {
    const next = caretFrom(event.target);
    if (next) caret.current = next;
  };
  for (const name of ['keyup', 'mouseup', 'focusout'])
    document.addEventListener(name, remember, true);
  return () => {
    for (const name of ['keyup', 'mouseup', 'focusout'])
      document.removeEventListener(name, remember, true);
  };
}

export function splitShortcutTarget(
  event: KeyboardEvent,
  caret: { current: SplitCaret | null },
  get: () => {
    playheadSec: () => number;
    units: readonly { id: string; startTime: number; endTime: number }[];
  },
) {
  if (!(event.metaKey || event.ctrlKey) || !event.shiftKey || event.key.toLowerCase() !== 's')
    return undefined;
  const fromEditor = caretFrom(event.target);
  if (fromEditor) caret.current = fromEditor;
  const target = event.target;
  if (
    !fromEditor &&
    annotationField(target) === null &&
    (target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLElement && target.isContentEditable))
  )
    return undefined;
  const page = get();
  const seconds = page.playheadSec();
  return (
    fromEditor?.unitId ??
    page.units.find((unit) => seconds >= unit.startTime && seconds < unit.endTime)?.id
  );
}
