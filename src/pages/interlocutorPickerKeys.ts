import type { KeyboardEvent } from 'react';

export function handlePickerKey(event: KeyboardEvent<HTMLDivElement>, close: () => void) {
  event.stopPropagation();
  if (event.nativeEvent.isComposing || event.keyCode === 229) return;
  const { key, currentTarget: root, target } = event;
  const search = target instanceof HTMLInputElement;
  if (key === 'Escape' || key === 'Tab') {
    event.preventDefault();
    close();
    return;
  }
  if (search && !['ArrowDown', 'ArrowUp', 'Enter'].includes(key)) return;
  if (!search && key === 'ArrowLeft') {
    const input = root.querySelector('input');
    input?.focus();
    return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter'].includes(key)) return;
  if (key === 'Enter' && !search) return;
  event.preventDefault();
  const list = Array.from(root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
  const first = list.find((btn) => btn.hasAttribute('data-person-id'));
  if (search) {
    const retry = list.find((btn) => btn.hasAttribute('data-retry-roster'));
    if (retry) {
      if (key === 'Enter') retry.click();
      else retry.focus();
    } else if (key === 'Enter') first?.click();
    else if (first)
      (key === 'ArrowUp'
        ? list.filter((btn) => btn.hasAttribute('data-person-id')).at(-1)
        : first
      )?.focus();
    else if (key === 'ArrowUp') list.at(-1)?.focus();
    return;
  }
  if (!list.length) return;
  const index = list.indexOf(target as HTMLButtonElement);
  list[
    key === 'Home'
      ? 0
      : key === 'End'
        ? list.length - 1
        : (index + (key === 'ArrowUp' ? -1 : 1) + list.length) % list.length
  ]?.focus();
}
