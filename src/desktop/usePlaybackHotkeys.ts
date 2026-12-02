import { useEffect, useRef } from 'react';
import { playbackKeyAction, type ReplayKey } from './playbackKeys';

export function usePlaybackHotkeys(actions: {
  playPause: () => void;
  playSegment: () => void;
  replay?: Record<ReplayKey, () => void> | undefined;
}): void {
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const active = actionsRef.current;
      const action = playbackKeyAction(event, Boolean(active.replay));
      if (action === null) return;
      event.preventDefault();
      if (action === 'playPause' || action === 'playSegment') active[action]();
      else active.replay?.[action]();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
