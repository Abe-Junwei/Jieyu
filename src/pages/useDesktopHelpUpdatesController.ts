import { useEffect, useState } from 'react';
import type { HelpUpdateSnapshot } from '../desktop/helpUpdateState';

type UpdateHost = {
  getHelpUpdates?(): Promise<HelpUpdateSnapshot>;
  onHelpUpdatesChanged?(listener: (state: HelpUpdateSnapshot) => void): () => void;
};
/** Application UI preferences are owned by the host, outside project data. */
export function useDesktopHelpUpdatesController(enabled: boolean) {
  const [state, setState] = useState<HelpUpdateSnapshot | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const host = (globalThis as { jieyuDesktop?: UpdateHost }).jieyuDesktop;
    let active = true;
    // Subscribe before querying, so an acknowledgement cannot be missed between them.
    let changed = false;
    const stop = host?.onHelpUpdatesChanged?.((next) => {
      changed = true;
      if (active) setState(next);
    });
    void host
      ?.getHelpUpdates?.()
      .then((next) => {
        if (active && !changed) setState(next);
      })
      .catch(() => {
        /* Keep discovery cues quiet when their local catalog is not available. */
      });
    return () => {
      active = false;
      stop?.();
    };
  }, [enabled]);
  return {
    hasUpdates: enabled && (state?.unreadIds.length ?? 0) > 0,
    quickStartIsNew: enabled && (state?.newFeatureIds.includes('quick-start-guide') ?? false),
    persistenceFailed: enabled && (state?.persistenceFailed ?? false),
  };
}
