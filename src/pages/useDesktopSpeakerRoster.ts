import { useCallback, useEffect, useState } from 'react';
import { subscribeDesktopDomainEvents } from '../desktop/desktopDomainEvents';
import type { AssignmentSpeaker } from '../desktop/speakerAssignmentBasis';
import { featureFlags } from '../ai/config/featureFlags';

type Person = AssignmentSpeaker & {
  name: string;
  code?: string;
  menuName?: string;
  searchName?: string;
  manuscriptLastUsed?: string;
};

const emptyRoster: Person[] = [];
export function useDesktopSpeakerRoster(sessionId: string | null, manuscriptId: string | null) {
  const scope = JSON.stringify([sessionId, manuscriptId]);
  const [roster, setRoster] = useState<{ scope: string; people: Person[] } | null>(null);
  const setSpeakers = useCallback(
    (people: Person[] | null) => setRoster(people === null ? null : { scope, people }),
    [scope],
  );
  const rosterLoading = roster?.scope !== scope;
  const speakers = rosterLoading ? emptyRoster : roster.people;
  const [rosterRevision, refreshRoster] = useState(0);
  useEffect(() => {
    if (!featureFlags.desktopInterlocutorsEnabled || !sessionId) return;
    return subscribeDesktopDomainEvents((event) => {
      if (
        event.sessionId === sessionId &&
        (event.type === 'project.contentsChanged' || event.type === 'history.moved')
      ) {
        setRoster(null);
        refreshRoster((value) => value + 1);
      }
    });
  }, [sessionId]);
  return { rosterLoading, speakers, setSpeakers, rosterRevision, refreshRoster };
}
export function visibleRoster(listed: Person[]) {
  const names = new Set<string>(),
    duplicate = new Set<string>();
  for (const row of listed) {
    if (names.has(row.name)) duplicate.add(row.name);
    names.add(row.name);
  }
  return listed.map(
    ({
      id,
      name,
      code,
      updatedAt,
      revisions,
      profileRevision,
      searchName,
      manuscriptLastUsed,
    }) => ({
      id,
      ...(featureFlags.desktopInterlocutorsEnabled ? { code, menuName: name } : {}),
      ...(searchName ? { searchName } : {}),
      ...(manuscriptLastUsed !== undefined ? { manuscriptLastUsed } : {}),
      name: duplicate.has(name) && code ? name + ' · ' + code : name,
      updatedAt,
      revisions,
      profileRevision,
    }),
  );
}
