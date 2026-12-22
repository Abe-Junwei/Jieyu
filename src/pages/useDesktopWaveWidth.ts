import { useLayoutEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';

export function useDesktopWaveWidth(
  setWidth: Dispatch<SetStateAction<number>>,
  viewport: RefObject<HTMLElement | null>,
  mediaUrl: string | null,
  spanSec: number,
  mode: 'fit-all' | 'fit-selection' | 'custom',
  setZoomPercent: Dispatch<SetStateAction<number>>,
) {
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) {
      setWidth(0);
      return;
    }
    let previous = el.clientWidth;
    setWidth(previous);
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(() => {
      const next = el.clientWidth;
      if (!next || next === previous) return;
      // Percentages are relative to fit-all. Keep the media track length fixed
      // while chrome changes the viewport, without rounding each animation frame.
      if (mediaUrl && previous && mode !== 'fit-all') {
        const ratio = previous / next;
        setZoomPercent((percent) => percent * ratio);
      }
      previous = next;
      setWidth(next);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [viewport, mediaUrl, spanSec, mode, setZoomPercent, setWidth]);
}
