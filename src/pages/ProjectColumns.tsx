import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { t, useLocale } from '../i18n';

export function ProjectColumns({
  basic = false,
  width,
  setWidth,
  children,
}: {
  basic?: boolean;
  width: number;
  setWidth: (value: number) => void;
  children: [ReactNode, ReactNode];
}) {
  const locale = useLocale();
  const container = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(896);
  const drag = useRef<number | null>(null);
  useLayoutEffect(() => {
    const element = container.current!;
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry?.contentRect.width) setAvailable(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const min = basic ? 320 : 180;
  const gap = basic ? 32 : 16;
  const max = Math.max(min, Math.floor(available) - 2 * gap - 1 - (basic ? 300 : 400));
  const clamp = (value: number) => Math.min(max, Math.max(min, Math.round(value)));
  const current = clamp(width);
  return (
    <div
      ref={container}
      className={basic ? 'project-columns project-basic' : 'project-columns directory'}
      data-sidebar={current}
    >
      {children[0]}
      <div
        className={basic ? 'project-split' : 'project-split directory-split'}
        role="separator"
        aria-orientation="vertical"
        tabIndex={0}
        aria-label={t(locale, 'app.directory.resize')}
        aria-valuenow={current}
        aria-valuemin={min}
        aria-valuemax={max}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = e.clientX - current;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onPointerMove={(e) => {
          if (drag.current !== null && e.currentTarget.hasPointerCapture(e.pointerId))
            setWidth(clamp(e.clientX - drag.current));
        }}
        onDoubleClick={() => setWidth(basic ? 448 : 240)}
        onKeyDown={(e) => {
          const step = 16;
          const next = {
            ArrowLeft: current - step,
            ArrowRight: current + step,
            Home: min,
            End: max,
          }[e.key];
          if (typeof next === 'number') {
            e.preventDefault();
            setWidth(clamp(next));
          }
        }}
      />
      {children[1]}
    </div>
  );
}
