/** Shared menu geometry: preserve the existing 8px viewport gutter and anchor semantics. */
export function contextMenuViewport(input: {
  x: number;
  y: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  anchorOrigin?: 'top-left' | 'bottom-left';
}): { left: number; top: number } {
  const margin = 8;
  const maxLeft = Math.max(margin, input.viewportWidth - input.width - margin);
  const maxTop = Math.max(margin, input.viewportHeight - input.height - margin);
  const top = input.anchorOrigin === 'bottom-left' ? input.y - input.height : input.y;
  return {
    left: Math.min(Math.max(margin, input.x), maxLeft),
    top: Math.min(Math.max(margin, top), maxTop),
  };
}
