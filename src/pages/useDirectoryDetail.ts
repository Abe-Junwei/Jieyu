import { useEffect, useState } from 'react';
import { createDesktopClient, type ProjectLanguage } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
export function useDirectoryDetail(host: DesktopReadHost, sessionId: string, id: string) {
  const [detail, setDetail] = useState<ProjectLanguage | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setFailed(false);
    setDetail((old) => (old?.id === id ? old : null));
    if (id)
      void createDesktopClient({ desktopCall: host.desktopCall })
        .getLanguage(sessionId, id)
        .then((node) => {
          if (current) {
            setDetail(node);
            setFailed(!node);
          }
        })
        .catch(() => {
          if (current) setFailed(true);
        });
    return () => {
      current = false;
    };
  }, [id, sessionId, host.desktopCall, retry]);
  return {
    detail: detail?.id === id ? detail : null,
    setDetail,
    failed,
    reload: () => {
      setDetail(null);
      setRetry((value) => value + 1);
    },
  };
}
