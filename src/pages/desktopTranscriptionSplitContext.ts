const MIN_SPLIT_MS = 10;

export interface SplitCaret {
  layerId: string;
  unitId: string;
  index: number;
  source: string;
}

export type SplitOpen = { ok: false; reason: 'outside' | 'too-close' } | { ok: true };

export function splitOpen(input: { timeMs: number; startMs: number; endMs: number }): SplitOpen {
  if (input.timeMs < input.startMs || input.timeMs >= input.endMs)
    return { ok: false, reason: 'outside' };
  if (input.timeMs - input.startMs < MIN_SPLIT_MS || input.endMs - input.timeMs < MIN_SPLIT_MS) {
    return { ok: false, reason: 'too-close' };
  }
  return { ok: true };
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

export function splitShortcutTarget(
  event: KeyboardEvent,
  get: () => {
    playheadSec: () => number;
    units: readonly { id: string; startTime: number; endTime: number }[];
  },
) {
  if (!(event.metaKey || event.ctrlKey) || !event.shiftKey || event.key.toLowerCase() !== 's')
    return undefined;
  const fromEditor = caretFrom(event.target);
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
