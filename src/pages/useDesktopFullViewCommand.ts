import { useEffect, useRef, useState } from 'react';
import type { UntimedCommandInput } from './desktopUntimedCommandContext';
/** Resume a prepared creation command only after the complete speaker view is rendered. */
export function useDesktopFullViewCommand(input: UntimedCommandInput) {
  const key = `${input.sessionId}/${input.model?.manuscriptId}/${input.model?.layerId}`;
  const live = useRef({ key, active: input.filterActive, restore: input.restoreAll });
  live.current = { key, active: input.filterActive, restore: input.restoreAll };
  const [queued, setQueued] = useState<{ key: string; go: () => void } | null>(null);
  useEffect(() => {
    if (!queued) return;
    if (queued.key !== key) {
      setQueued(null);
      return;
    }
    if (input.filterActive) return;
    setQueued(null);
    queued.go();
  }, [queued, key, input.filterActive, input.revision]);
  return (go: () => void): boolean => {
    if (!live.current.active) return false;
    setQueued({ key: live.current.key, go });
    live.current.restore();
    return true;
  };
}
