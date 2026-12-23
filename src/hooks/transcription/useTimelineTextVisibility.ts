import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

type Measure = (width?: number) => void;
function laneMeasurements(lane: Element) {
  const callbacks = new Map<Element, Measure>();
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver((entries) => {
          for (const { target, contentRect } of entries) callbacks.get(target)?.(contentRect.width);
        });
  const fonts = () => {
    for (const measure of callbacks.values()) measure();
  };
  document.fonts?.addEventListener('loadingdone', fonts);
  return (node: Element, measure: Measure) => {
    callbacks.set(node, measure);
    // Initial observation arrives with the content width, without forcing layout on mount.
    if (observer) observer.observe(node);
    else measure();
    return () => {
      callbacks.delete(node);
      observer?.unobserve(node);
      if (!callbacks.size) {
        observer?.disconnect();
        document.fonts?.removeEventListener('loadingdone', fonts);
        lanes.delete(lane);
      }
    };
  };
}
const lanes = new WeakMap<Element, ReturnType<typeof laneMeasurements>>();

/** Measure the rendered label, including layer font and badge/tool padding. */
export function useTimelineTextVisibility(
  text: string,
  enabled: boolean,
  layerStyle: CSSProperties | undefined,
) {
  const textRef = useRef<HTMLSpanElement>(null);
  const [visibility, setVisibility] = useState({ collapsed: false, overflowing: false });

  // An inline editor replaces the label. Drop the old width during this
  // render so focusing the input never forces a second layout commit.
  if (!enabled && (visibility.collapsed || visibility.overflowing)) {
    setVisibility({ collapsed: false, overflowing: false });
  }
  const styleKey = JSON.stringify(layerStyle);
  useLayoutEffect(() => {
    const node = textRef.current;
    const lane = node?.closest('.desktop-tx-lane');
    if (!enabled) return;
    if (!node || !lane) {
      setVisibility((before) =>
        before.collapsed || before.overflowing ? { collapsed: false, overflowing: false } : before,
      );
      return;
    }
    const measure: Measure = (width) => {
      if (width === 0) {
        setVisibility((before) =>
          before.collapsed && before.overflowing ? before : { collapsed: true, overflowing: true },
        );
        return;
      }
      const style = getComputedStyle(node);
      const available =
        width ??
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
    const watch = lanes.get(lane) ?? laneMeasurements(lane);
    lanes.set(lane, watch);
    return watch(node, measure);
  }, [text, enabled, styleKey]);
  return { textRef, ...visibility };
}
