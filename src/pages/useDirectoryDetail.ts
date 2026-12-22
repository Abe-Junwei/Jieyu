import { useEffect, useState } from 'react';
import { createDesktopClient, type ProjectLanguage } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
export function useDirectoryDetail(
  host: DesktopReadHost,
  sessionId: string,
  id: string,
  historyVersion: number,
) {
  const [detail, setDetail] = useState<ProjectLanguage | null>(null);
  const [loadedVersion, setLoadedVersion] = useState(historyVersion);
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
            setLoadedVersion(historyVersion);
            setFailed(!node);
          }
        })
        .catch(() => {
          if (current) {
            setDetail(null);
            setFailed(true);
          }
        });
    return () => {
      current = false;
    };
  }, [id, sessionId, host.desktopCall, retry, historyVersion]);
  return {
    detail: detail?.id === id ? detail : null,
    setDetail,
    loadedVersion,
    refreshing: detail?.id === id && loadedVersion !== historyVersion,
    failed,
    reload: () => {
      setDetail(null);
      setRetry((value) => value + 1);
    },
  };
}
