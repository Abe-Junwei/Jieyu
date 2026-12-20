import { useEffect, useRef } from 'react';

/** Reveal the first invalid editable control before moving focus. */
export function useFormValidationFocus(attempt: number) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (attempt === 0) return;
    const frame = requestAnimationFrame(() => {
      const field = root.current?.querySelector<HTMLElement>(
        '[aria-invalid="true"]:not([readonly])',
      );
      const group = field?.closest('details');
      if (group) group.open = true;
      field?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [attempt]);
  return root;
}
