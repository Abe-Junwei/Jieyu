/**
 * useFocusTrap - Focus trap hook for modal dialogs
 *
 * Traps focus within the given container ref when active.
 * Handles Tab key cycling and Escape key dismissal.
 *
 * @param containerRef - Ref to the dialog container
 * @param active - Whether the trap is active (default: true)
 * @param onEscape - Optional callback when Escape is pressed
 */

import { useEffect, useLayoutEffect, useCallback, useRef, type FocusEvent } from 'react';
import { useLatest } from './useLatest';

function focusDialogEntry(root: HTMLElement): void {
  const focusable = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      element.offsetParent !== null &&
      !element.matches(':disabled, [inert] *') &&
      element.dataset.dialogClose !== 'true',
  );
  const preferred =
    focusable.find((element) => element.hasAttribute('autofocus')) ??
    focusable.find((element) => element.matches('input, textarea, select')) ??
    focusable[0];
  if (preferred) preferred.focus();
  else root.focus();
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  'audio[controls]',
  'video[controls]',
  '[contenteditable]',
].join(', ');

function topModal() {
  return Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'),
  ).at(-1);
}

export function useFocusTrap(
  containerRef: React.RefObject<HTMLElement | null>,
  active = true,
  onEscape?: () => void,
) {
  // A React autoFocus child can receive focus before the passive trap effect runs.
  const opener = useRef<HTMLElement | null>(null);
  const rememberOpener = useCallback((event: FocusEvent<HTMLElement>) => {
    const from = event.relatedTarget;
    if (
      from instanceof HTMLElement &&
      !event.currentTarget.contains(from) &&
      from !== document.body
    ) {
      opener.current ??= from;
    }
  }, []);

  const getFocusableElements = useCallback(() => {
    if (!containerRef.current) return [];
    return Array.from(
      containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    ).filter(
      (el) =>
        el.tabIndex >= 0 &&
        !el.matches(':disabled, [inert] *') &&
        el.getClientRects().length > 0 &&
        getComputedStyle(el).visibility === 'visible',
    );
  }, [containerRef]);

  const onEscapeRef = useLatest(onEscape);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!active || !containerRef.current) return;
      if (e.defaultPrevented || e.isComposing) return;
      // A portal dialog/menu owns its keys; an underlying drawer must not consume them.
      const target = e.target === document ? document.activeElement : e.target;
      if (target instanceof Node && !containerRef.current.contains(target)) return;

      // The customizable native select owns Escape while its top-layer picker is open.
      if (
        e.key === 'Escape' &&
        target instanceof Element &&
        typeof CSS !== 'undefined' &&
        typeof CSS.supports === 'function' &&
        CSS.supports('selector(select:open)') &&
        target.closest('select:open')
      )
        return;

      // Escape to close. Read the latest callback so typing in the dialog
      // does not rebuild this listener and re-run the initial focus effect.
      if (e.key === 'Escape' && onEscapeRef.current) {
        e.preventDefault();
        onEscapeRef.current();
        return;
      }

      // Trap Tab
      if (e.key !== 'Tab') return;
      const focusable = getFocusableElements();
      if (focusable.length === 0) {
        e.preventDefault();
        containerRef.current.focus();
        return;
      }
      if (document.activeElement === containerRef.current) {
        e.preventDefault();
        (e.shiftKey ? focusable.at(-1) : focusable[0])?.focus();
        return;
      }

      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;

      if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    },
    [active, containerRef, getFocusableElements, onEscapeRef],
  );

  // Depends on `active` only. Callback and ref identity must not re-enter this
  // effect: each typed character recreates `onClose`, and re-running used to
  // focus the header close button again.
  useEffect(() => {
    if (!active) return;
    const root = containerRef.current;
    if (!root) return;

    const current = document.activeElement;
    if (current instanceof HTMLElement && current !== document.body && !root.contains(current)) {
      opener.current ??= current;
    }

    if (!root.contains(document.activeElement)) {
      focusDialogEntry(root);
    }

    // Retry buttons and busy fields can disappear while the modal stays open.
    let frame = 0;
    const recovery = new MutationObserver(() => {
      if (document.activeElement !== document.body || frame) return;
      // Let native Tab finish before recovering a genuinely lost focus target.
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (root.isConnected && document.activeElement === document.body && root === topModal()) {
          focusDialogEntry(root);
        }
      });
    });
    if (root.matches('[aria-modal="true"]')) {
      recovery.observe(root, { childList: true, subtree: true, attributeFilter: ['disabled'] });
    }
    return () => {
      recovery.disconnect();
      if (frame) cancelAnimationFrame(frame);
      if (root.isConnected && root.contains(document.activeElement)) return;
      const target = opener.current;
      opener.current = null;
      // Let a replacement dialog or the caller's explicit return target take priority.
      queueMicrotask(() => {
        if (document.activeElement !== document.body) return;
        const parent = topModal();
        if (target?.isConnected && (!parent || parent.contains(target)))
          target.focus({ preventScroll: true });
        if (document.activeElement !== document.body) return;
        if (parent) focusDialogEntry(parent);
        else if (root.getAttribute('role') === 'dialog') {
          document
            .querySelector<HTMLElement>('main[tabindex="-1"]')
            ?.focus({ preventScroll: true });
        }
      });
    };
    // containerRef is a ref object. Reading `.current` after paint is intentional.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // autoFocus runs during commit. Handle the first Escape before the browser can paint.
  useLayoutEffect(() => {
    if (!active) return;
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [active, handleKeyDown]);

  return rememberOpener;
}
