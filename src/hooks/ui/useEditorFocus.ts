import { useLayoutEffect, useRef, type RefObject } from 'react';

// Keep the request through asynchronous detail loads and disabled fieldsets.
export function useEditorFocus() {
  const pending = useRef<{ root: RefObject<HTMLElement | null>; selectors: string[] } | null>(null);
  useLayoutEffect(() => {
    const request = pending.current;
    if (!request) return;
    for (const selector of request.selectors) {
      const target = request.root.current?.querySelector<HTMLElement>(selector);
      if (!target || target.matches(':disabled') || target.closest('[hidden],[inert]')) continue;
      const group = target.closest('details');
      if (group && !group.open) group.open = true;
      target.focus();
      if (document.activeElement === target) {
        pending.current = null;
        break;
      }
    }
  });
  return (root: RefObject<HTMLElement | null>, ...selectors: string[]) => {
    pending.current = { root, selectors };
  };
}
