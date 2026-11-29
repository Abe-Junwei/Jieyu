import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

/** Measure the rendered label, including layer font and badge/tool padding. */
export function useTimelineTextVisibility(
  text: string,
  enabled: boolean,
  layerStyle: CSSProperties | undefined,
) {
  const textRef = useRef<HTMLSpanElement>(null);
  const [visibility, setVisibility] = useState({ collapsed: false, overflowing: false });

  useLayoutEffect(() => {
    const node = textRef.current;
    if (!enabled || !node?.closest('.desktop-tx-lane')) {
      setVisibility((before) =>
        before.collapsed || before.overflowing ? { collapsed: false, overflowing: false } : before,
      );
      return;
    }
    const measure = () => {
      const style = getComputedStyle(node);
      const available =
        node.clientWidth -
        parseFloat(style.paddingInlineStart || '0') -
        parseFloat(style.paddingInlineEnd || '0');
      const start = text.length - text.trimStart().length;
      const first = Array.from(text.slice(start))[0] ?? '';
      const range = document.createRange();
      const child = node.firstChild;
      let firstWidth = parseFloat(style.fontSize);
      if (child?.nodeType === Node.TEXT_NODE && typeof range.getBoundingClientRect === 'function') {
        range.setStart(child, start);
        range.setEnd(child, start + first.length);
        firstWidth = range.getBoundingClientRect().width || firstWidth;
      }
      const horizontalOverflow = node.scrollWidth > node.clientWidth + 1;
      const next = {
        // Keep a little reading room when only a fragment of an overflowing line fits.
        collapsed:
          available < firstWidth ||
          (horizontalOverflow && available < parseFloat(style.fontSize) * 1.5),
        overflowing: horizontalOverflow || node.scrollHeight > node.clientHeight + 1,
      };
      setVisibility((before) =>
        before.collapsed === next.collapsed && before.overflowing === next.overflowing
          ? before
          : next,
      );
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(node);
    document.fonts?.addEventListener('loadingdone', measure);
    return () => {
      observer?.disconnect();
      document.fonts?.removeEventListener('loadingdone', measure);
    };
  }, [text, enabled, layerStyle]);

  return { textRef, ...visibility };
}
