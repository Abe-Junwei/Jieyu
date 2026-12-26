import { useEffect, useState } from 'react';
import {
  createDesktopClient,
  type ParticipantRow,
  type ProjectLanguage,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
export function useProjectInfoSummary(
  host: DesktopReadHost,
  sessionId: string,
  nodes: ProjectLanguage[],
  loaded: boolean,
) {
  const [directory, setDirectory] = useState<ParticipantRow[] | null>();
  const [profiles, setProfiles] = useState(new Map<string, ProjectLanguage>());
  const [retry, refresh] = useState(0);
  useEffect(() => {
    if (!loaded) return;
    let current = true;
    const client = createDesktopClient({ desktopCall: host.desktopCall });
    void client.participantDirectory(sessionId).then(
      (rows) => {
        if (current) setDirectory(rows);
      },
      () => {
        if (current) setDirectory(null);
      },
    );
    void Promise.all(
      nodes.map(async (node) => client.getLanguage(sessionId, node.id).catch(() => null)),
    ).then((rows) => {
      if (current)
        setProfiles(new Map(rows.flatMap((row) => (row ? [[row.id, row] as const] : []))));
    });
    return () => {
      current = false;
    };
  }, [host.desktopCall, sessionId, nodes, loaded, retry]);
  return { directory, profiles, retry: () => refresh((v) => v + 1) };
}
