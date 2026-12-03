import { useLayoutEffect, useRef, type RefObject } from 'react';

/** Mirrors the renderer's committed playhead position before paint. */
export function DesktopWaveRulerCursor({ wave }: { wave: RefObject<HTMLDivElement | null> }) {
  const line = useRef<SVGLineElement>(null);

  useLayoutEffect(() => {
    const host = wave.current;
    const marker = line.current;
    const ruler = marker?.ownerSVGElement;
    if (!host || !marker || !ruler) return;

    let cursor: HTMLElement | null = null;
    let scroll: HTMLElement | null = null;
    const paint = () => {
      if (!cursor) return;
      const cursorBounds = cursor.getBoundingClientRect();
      const x = cursorBounds.left + cursorBounds.width / 2 - ruler.getBoundingClientRect().left;
      marker.setAttribute('x1', String(x));
      marker.setAttribute('x2', String(x));
      marker.setAttribute('y1', String(-host.clientHeight - 2));
      marker.removeAttribute('visibility');
    };
    const progress = new MutationObserver(paint);
    const bind = () => {
      progress.disconnect();
      scroll?.removeEventListener('scroll', paint);
      const shadow = host.firstElementChild?.shadowRoot;
      cursor = shadow?.querySelector<HTMLElement>('[part="cursor"]') ?? null;
      scroll = shadow?.querySelector<HTMLElement>('[part="scroll"]') ?? null;
      if (!cursor) {
        marker.setAttribute('visibility', 'hidden');
        return;
      }
      progress.observe(cursor, { attributes: true, attributeFilter: ['style'] });
      scroll?.addEventListener('scroll', paint, { passive: true });
      paint();
    };
    const mount = new MutationObserver(bind);
    mount.observe(host, { childList: true });
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(paint) : null;
    resize?.observe(host);
    resize?.observe(ruler);
    bind();
    return () => {
      mount.disconnect();
      progress.disconnect();
      resize?.disconnect();
      scroll?.removeEventListener('scroll', paint);
    };
  }, [wave]);

  return <line ref={line} className="time-ruler-cursor-line" y2="100%" visibility="hidden" />;
}
