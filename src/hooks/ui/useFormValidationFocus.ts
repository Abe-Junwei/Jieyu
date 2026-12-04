import { useEffect, useRef } from 'react';

/** Toast announces the error; focus stays in the form at its first invalid editable control. */
export function useFormValidationFocus(attempt: number) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (attempt === 0) return;
    const frame = requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not([readonly])')?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [attempt]);
  return root;
}
