import { useEffect, useImperativeHandle, type Ref } from 'react';
import { useBlocker, type Blocker } from 'react-router-dom';
import type { DesktopReadHost } from '../desktop/projectReadHost';

// Nested reference editors share the project draft's window and navigation guard.
export function DesktopMetadataCloseGuard({
  host,
  dirty,
  busy,
  unknown,
  setLeaving,
  blockerRef,
}: {
  host: DesktopReadHost;
  dirty: boolean;
  busy: boolean;
  unknown: boolean;
  setLeaving: (leaving: boolean) => void;
  blockerRef: Ref<Blocker>;
}) {
  const blocker = useBlocker(dirty || busy || unknown);
  useEffect(() => {
    if (blocker.state === 'blocked' && !unknown) setLeaving(true);
  }, [blocker.state, unknown, setLeaving]);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (!dirty && !busy && !unknown) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', unload);
    const stop = host.onTextClose?.((token) => {
      if (dirty || busy || unknown) {
        if (!unknown) setLeaving(true);
        host.reportTextClose?.('stay', token);
      } else host.reportTextClose?.('saved', token);
    });
    return () => {
      window.removeEventListener('beforeunload', unload);
      stop?.();
    };
  }, [dirty, busy, unknown, host, setLeaving]);
  useImperativeHandle(blockerRef, () => blocker, [blocker]);
  return null;
}
