import { useSyncExternalStore } from 'react';

export type HelpBounds = { x: number; y: number; width: number; height: number };

/** The embedded guide covers the element carrying this attribute (the app's main area). */
export const HELP_HOST_ATTRIBUTE = 'data-help-host';

let active = false;
const listeners = new Set<() => void>();

export function setHelpActive(next: boolean): void {
  if (active === next) return;
  active = next;
  listeners.forEach((listener) => listener());
}

export function useHelpActive(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => active,
  );
}

export function measureHelpHost(): HelpBounds | null {
  const element = document.querySelector(`[${HELP_HOST_ATTRIBUTE}]`);
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
}
