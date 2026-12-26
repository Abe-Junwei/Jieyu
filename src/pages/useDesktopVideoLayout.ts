import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
export type VideoLayout = 'top' | 'left' | 'right';
const DEFAULT = { top: 0.42, side: 0.36 };
const SEPARATOR_PX = 8;
function usableSpan(node: HTMLElement, mode: VideoLayout) {
  return Math.max(1, (mode === 'top' ? node.clientHeight : node.clientWidth) - SEPARATOR_PX);
}
export function videoSplitRatio(mode: VideoLayout, ratio: number, span: number) {
  const videoMin = mode === 'top' ? 160 : 220;
  const editorMin = mode === 'top' ? 320 : 360;
  const minimum = Math.min(videoMin / span, 0.5);
  return Math.max(minimum, Math.min(ratio, 1 - editorMin / span));
}
export function useDesktopVideoLayout(visible: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const separator = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<VideoLayout>('right');
  const [ratios, setRatios] = useState(DEFAULT);
  const [percent, setPercent] = useState(36);
  const drag = useRef<{ pointer: number; start: number; ratio: number } | undefined>(undefined);
  const key = mode === 'top' ? 'top' : 'side';
  const ratio = ratios[key];
  const appliedRatio = useRef(ratio);
  useEffect(() => {
    const node = root.current;
    if (!node || !visible) return;
    const update = () => {
      const span = usableSpan(node, mode);
      const value = videoSplitRatio(mode, ratio, span);
      appliedRatio.current = value;
      // Grid percentages include the separator, but the split ratio excludes it.
      node.style.setProperty('--video-share', `${value * span}px`);
      setPercent(Math.round(value * 100));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [mode, ratio, visible]);
  useEffect(() => {
    const cancel = (event: globalThis.KeyboardEvent) => {
      const active = drag.current;
      if (event.key !== 'Escape' || !active) return;
      event.preventDefault();
      event.stopPropagation();
      setRatios((old) => ({ ...old, [mode === 'top' ? 'top' : 'side']: active.ratio }));
      drag.current = undefined;
      const node = separator.current;
      if (node?.hasPointerCapture(active.pointer)) node.releasePointerCapture(active.pointer);
    };
    window.addEventListener('keydown', cancel, true);
    return () => window.removeEventListener('keydown', cancel, true);
  }, [mode]);
  const set = (value: number) => setRatios((old) => ({ ...old, [key]: value }));
  const reset = () => set(DEFAULT[key]);
  const finish = (event: PointerEvent<HTMLDivElement>, cancel = false) => {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    if (cancel) set(active.ratio);
    drag.current = undefined;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return {
    root,
    separator,
    mode,
    setMode,
    percent,
    reset,
    separatorProps: {
      onDoubleClick: reset,
      onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus();
        drag.current = {
          pointer: event.pointerId,
          start: mode === 'top' ? event.clientY : event.clientX,
          ratio: appliedRatio.current,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
        const active = drag.current,
          node = root.current;
        if (!active || !node) return;
        const span = usableSpan(node, mode);
        const delta =
          ((mode === 'top' ? event.clientY : event.clientX) - active.start) *
          (mode === 'right' ? -1 : 1);
        set(videoSplitRatio(mode, active.ratio + delta / span, span));
      },
      onPointerUp: (event: PointerEvent<HTMLDivElement>) => finish(event),
      onPointerCancel: (event: PointerEvent<HTMLDivElement>) => finish(event, true),
      onLostPointerCapture: (event: PointerEvent<HTMLDivElement>) => finish(event, true),
      onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
        const direction = mode === 'right' ? -1 : 1;
        const negative = mode === 'top' ? 'ArrowUp' : 'ArrowLeft';
        const positive = mode === 'top' ? 'ArrowDown' : 'ArrowRight';
        if (![negative, positive, 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        set(
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? 1
              : Math.max(
                  0,
                  Math.min(
                    1,
                    appliedRatio.current + (event.key === positive ? 0.02 : -0.02) * direction,
                  ),
                ),
        );
      },
    },
  };
}
