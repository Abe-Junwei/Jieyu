import { useLayoutEffect, useRef } from 'react';

export function useTabIndicator(value: string) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = root.current;
    const button = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !button) return;
    const measure = () => {
      if (!button.offsetWidth) return;
      list.style.setProperty('--tab-start', button.offsetLeft + 'px');
      list.style.setProperty('--tab-width', button.offsetWidth + 'px');
      list.dataset.indicator = '';
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    for (const tab of list.children) observer.observe(tab);
    return () => observer.disconnect();
  }, [value]);
  return root;
}
