import { useEffect, useRef, useState, type RefObject } from 'react';
import type { CreationRole } from './desktopProjectCreationDraft';
export function useMetadataDialogFocus(
  loaded: boolean,
  returnToSource: boolean | undefined,
  sourceButton: RefObject<HTMLButtonElement | null>,
) {
  useEffect(() => {
    if (returnToSource && loaded) {
      const frame = requestAnimationFrame(() =>
        (sourceButton.current ?? document.getElementById('metadata-name'))?.focus(),
      );
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [loaded, returnToSource, sourceButton]);
  const [location, setLocation] = useState(false);
  const [registration, setRegistration] = useState<CreationRole | null>(null);
  const focusRole = useRef<CreationRole | 'location' | null>(null);
  useEffect(() => {
    if (registration !== null || location || focusRole.current === null) return;
    const role = focusRole.current;
    focusRole.current = null;
    const frame = requestAnimationFrame(() =>
      document
        .querySelector<HTMLInputElement>(
          role === 'location'
            ? `[data-metadata-return="${role}"]`
            : `[data-metadata-role="${role}"] input[role="combobox"]`,
        )
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [registration, location]);
  return { location, setLocation, registration, setRegistration, focusRole };
}
