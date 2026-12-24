import { useEffect, useRef, useState } from 'react';
import type { useDesktopProjectAssetsController } from './useDesktopProjectAssetsController';

export function useImportResultFocus(
  model: ReturnType<typeof useDesktopProjectAssetsController>,
  clearKind: () => void,
) {
  const importButton = useRef<HTMLButtonElement>(null);
  const returnImportFocus = useRef(false);
  const [result, setResult] = useState<{ id: string }>();
  const target = result?.id ?? '';
  const shown = useRef<typeof result>(undefined);
  useEffect(() => {
    if (model.choosing || !returnImportFocus.current) return;
    returnImportFocus.current = false;
    if (model.candidate) return;
    const frame = requestAnimationFrame(() => importButton.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [model.choosing, model.candidate]);
  const closeImport = (returnFocus = true) => {
    model.closeImport();
    if (returnFocus) requestAnimationFrame(() => importButton.current?.focus());
  };
  const locate = (id: string) => {
    clearKind();
    model.clearSearch();
    setResult({ id });
  };
  useEffect(() => {
    if (!target || model.catalog.isFetching || shown.current === result) return;
    const frame = requestAnimationFrame(() => {
      const row = document
        .getElementById('dashboard-assets')
        ?.querySelector<HTMLElement>('[data-asset-id="' + CSS.escape(target) + '"]');
      if (row && !document.querySelector('[aria-modal=true]')) {
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: 'nearest' });
      }
      shown.current = result;
    });
    return () => cancelAnimationFrame(frame);
  }, [target, result, model.catalog.isFetching]);
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(undefined), 3500);
    return () => clearTimeout(timer);
  }, [result]);
  return { importButton, returnImportFocus, closeImport, locate, target };
}
