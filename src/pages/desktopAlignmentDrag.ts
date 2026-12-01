/** Stable host for a unit's inline assignment editor; never a time coordinate. */
export function alignmentEditorSlotId(unitId: string): string {
  return `desktop-alignment-editor-${unitId}`;
}

/** A frozen waveform coordinate map. This gesture only produces a preview. */
export function beginAlignmentPreview(
  event: AlignmentPointer,
  msAt: (x: number) => number,
  onRange: (range: { startMs: number; endMs: number }) => void,
  onFinish: () => void,
): () => void {
  if (event.button !== 0) return () => undefined;
  event.preventDefault();
  event.stopPropagation();
  const origin = event.clientX;
  const range = (x: number) => ({
    startMs: Math.max(0, Math.round(msAt(Math.min(origin, x)))),
    endMs: Math.max(0, Math.round(msAt(Math.max(origin, x)))),
  });
  const move = (next: PointerEvent) => {
    if (Math.abs(next.clientX - origin) >= 4) onRange(range(next.clientX));
  };
  const stop = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    onFinish();
  };
  const up = (next: PointerEvent) => {
    move(next);
    stop();
  };
  const cancel = () => stop();
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  return stop;
}

export type AlignmentPointer = Pick<
  PointerEvent,
  'button' | 'clientX' | 'preventDefault' | 'stopPropagation'
>;
export type AlignmentBegin = (event: AlignmentPointer, msAt: (x: number) => number) => void;
/** Native capture includes portaled waveform bodies, whose React ancestry is the text lane. */
export function bindAlignmentStage(
  stage: HTMLElement,
  read: () => { ready: boolean; left: number; scroll: number; zoom: number; begin: AlignmentBegin },
): () => void {
  const down = (event: PointerEvent) => {
    const state = read();
    if (!state.ready || state.zoom <= 0 || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    state.begin(event, (x) => ((x - state.left + state.scroll) / state.zoom) * 1000);
  };
  stage.addEventListener('pointerdown', down, true);
  return () => stage.removeEventListener('pointerdown', down, true);
}
