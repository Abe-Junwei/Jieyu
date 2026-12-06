import type { KeyboardEvent } from 'react';

/** Route the keyboard menu through the same target and draft guard as a right-click. */
export function openSegmentKeyboardContextMenu(event: KeyboardEvent<HTMLElement>): boolean {
  if (
    event.target !== event.currentTarget ||
    !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
  )
    return false;

  event.preventDefault();
  const target = event.currentTarget;
  const box = target.getBoundingClientRect();
  target.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: box.left + Math.min(8, box.width / 2),
      clientY: box.bottom,
    }),
  );
  return true;
}
