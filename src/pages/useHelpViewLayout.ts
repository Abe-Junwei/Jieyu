import { useEffect, useRef, type MouseEvent } from 'react';
import {
  HELP_HOST_ATTRIBUTE,
  measureHelpHost,
  setHelpActive,
  type HelpBounds,
} from './helpViewState';
import { isDesktopFolderHomePath } from './useDesktopShellSidePane';

type HelpLayoutHost = {
  setHelpBounds?(bounds: HelpBounds): void;
  onHelpClosed?(listener: () => void): () => void;
};

const MODAL_SELECTOR = '[role="dialog"], [role="alertdialog"], [aria-modal="true"]';

function host(): HelpLayoutHost | undefined {
  return (globalThis as { jieyuDesktop?: HelpLayoutHost }).jieyuDesktop;
}

function sameHelpScreen(previous: string, next: string): boolean {
  return previous === next || (isDesktopFolderHomePath(previous) && isDesktopFolderHomePath(next));
}

/** Keeps the embedded guide aligned with the main area and returns the user to where they were. */
export function useHelpViewLayout(active: boolean, close: () => void, pathname: string) {
  const activeRef = useRef(active);
  activeRef.current = active;
  const focusedBefore = useRef<HTMLElement | null>(null);
  const pathnameRef = useRef(pathname);

  useEffect(() => host()?.onHelpClosed?.(() => setHelpActive(false)), []);

  useEffect(() => {
    if (!active) return;
    const element = document.querySelector(`[${HELP_HOST_ATTRIBUTE}]`);
    const sync = () => {
      const bounds = measureHelpHost();
      if (bounds) host()?.setHelpBounds?.(bounds);
    };
    const observer = new ResizeObserver(sync);
    if (element) observer.observe(element);
    window.addEventListener('resize', sync);
    // Native views sit above the DOM, so a modal raised underneath would be hidden: leave the guide instead.
    const present = new Set(document.querySelectorAll(MODAL_SELECTOR));
    const modal = new MutationObserver(() => {
      for (const node of document.querySelectorAll(MODAL_SELECTOR)) {
        if (!present.has(node)) return close();
      }
    });
    modal.observe(document.body, { childList: true, subtree: true });
    return () => {
      modal.disconnect();
      observer.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, [active, close]);

  useEffect(() => {
    if (sameHelpScreen(pathnameRef.current, pathname)) {
      pathnameRef.current = pathname;
      return;
    }
    pathnameRef.current = pathname;
    if (activeRef.current) close();
  }, [pathname, close]);

  useEffect(() => {
    if (active) {
      focusedBefore.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      return;
    }
    const previous = focusedBefore.current;
    focusedBefore.current = null;
    if (previous?.isConnected) previous.focus();
  }, [active]);

  // Any left-rail control other than the help toggle leaves the guide first.
  return (event: MouseEvent<HTMLElement>) => {
    if (!active) return;
    if (event.target instanceof Element && event.target.closest('[data-help-toggle]')) return;
    close();
  };
}
