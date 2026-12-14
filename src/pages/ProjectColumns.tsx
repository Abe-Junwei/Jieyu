import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { t, useLocale } from '../i18n';

export function ProjectColumns({
  basic = false,
  catalog = false,
  width,
  narrowDetail = false,
  setWidth,
  children,
}: {
  basic?: boolean;
  catalog?: boolean;
  width: number | undefined;
  narrowDetail?: boolean;
  setWidth: (value: number) => void;
  children: [ReactNode, ReactNode];
}) {
  const locale = useLocale();
  const container = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(896);
  const drag = useRef<{ offset: number; width: number; initial: number } | null>(null);
  const [previewWidth, setPreviewWidth] = useState<number>();
  useLayoutEffect(() => {
    const element = container.current!;
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry?.contentRect.width) setAvailable(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const min = basic ? 320 : catalog ? 304 : 180;
  const gap = basic || catalog ? 32 : 16;
  const max = Math.max(min, Math.floor(available) - 2 * gap - 1 - (basic ? 300 : 400));
  const clamp = (value: number) => Math.min(max, Math.max(min, Math.round(value)));
  const defaultWidth = basic ? 448 : catalog ? 336 : 240;
  const trackWidth = Math.max(1, available - 2 * gap - 1);
  const preferred =
    width === undefined || !Number.isFinite(width)
      ? defaultWidth
      : catalog
        ? width * trackWidth
        : width;
  const current = clamp(previewWidth ?? preferred);
  const saveWidth = (value: number) => setWidth(catalog ? clamp(value) / trackWidth : clamp(value));
  return (
    <div
      ref={container}
      className={basic ? 'project-columns project-basic' : 'project-columns directory'}
      data-sidebar={current}
      data-catalog={catalog}
      data-narrow-detail={narrowDetail}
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
          drag.current = { offset: e.clientX - current, width: current, initial: current };
        }}
        onLostPointerCapture={() => {
          drag.current = null;
          setPreviewWidth(undefined);
        }}
        onPointerMove={(e) => {
          if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          drag.current.width = clamp(e.clientX - drag.current.offset);
          setPreviewWidth(drag.current.width);
        }}
        onPointerUp={() => {
          if (drag.current && drag.current.width !== drag.current.initial)
            saveWidth(drag.current.width);
        }}
        onDoubleClick={() => saveWidth(defaultWidth)}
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
            saveWidth(next);
          }
        }}
      />
      {children[1]}
    </div>
  );
}
