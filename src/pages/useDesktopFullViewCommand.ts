import { useEffect, useRef, useState } from 'react';
import type { UntimedCommandInput } from './desktopUntimedCommandContext';

/** Clear a filtered view, then run the command once that view has rendered. */
export function useAfterFullView(input: {
  key: string;
  active: boolean;
  revision: number;
  restore: () => void;
}) {
  const live = useRef(input);
  live.current = input;
  const [queued, setQueued] = useState<{ key: string; go: () => void } | null>(null);
  useEffect(() => {
    if (!queued) return;
    if (queued.key !== input.key) {
      setQueued(null);
      return;
    }
    if (input.active) return;
    setQueued(null);
    queued.go();
  }, [queued, input.key, input.active, input.revision]);
  return (go: () => void): boolean => {
    if (!live.current.active) return false;
    setQueued({ key: live.current.key, go });
    live.current.restore();
    return true;
  };
}

/** Resume a prepared creation command only after the complete view is rendered. */
export function useDesktopFullViewCommand(input: UntimedCommandInput) {
  return useAfterFullView({
    key: `${input.sessionId}/${input.model?.manuscriptId}/${input.model?.layerId}`,
    active: input.filterActive === true,
    revision: input.revision,
    restore: input.restoreAll,
  });
}
