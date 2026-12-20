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
  const [roster, setRoster] = useState<{ scope: string; people: Person[] | null } | null>(null);
  const setSpeakers = useCallback(
    (people: Person[] | null | undefined) =>
      setRoster(people === undefined ? null : { scope, people }),
    [scope],
  );
  const result = roster?.scope === scope ? roster.people : undefined;
  const speakers = result ?? emptyRoster;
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
  const retryRoster = () => {
    setRoster(null);
    refreshRoster((value) => value + 1);
  };
  const status = {
    rosterLoading: !result,
    ...(result === null ? { retryRoster } : {}),
  };
  return { status, speakers, setSpeakers, rosterRevision, refreshRoster };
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

export interface LaneLockRow {
  layerId: string;
  speakerId: string;
  laneIndex: number;
}

export function indexLocks(rows: LaneLockRow[]) {
  const locks: Record<string, Record<string, number>> = {};
  for (const row of rows)
    locks[row.layerId] = { ...locks[row.layerId], [row.speakerId]: row.laneIndex };
  return locks;
}
