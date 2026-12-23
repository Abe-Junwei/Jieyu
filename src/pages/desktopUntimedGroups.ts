import type { DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';
export interface UntimedGroup {
  id: string;
  units: readonly DesktopPlaybackUnit[];
  startTime: number;
}
/** Zoom changes presentation only. A group never changes aligned anchors or stored times. */
export function groupUntimedUnits(
  units: readonly DesktopPlaybackUnit[],
  zoom: number,
  hasMedia = false,
): UntimedGroup[] {
  if (!hasMedia) return [];
  const groups: UntimedGroup[] = [];
  const hasTimed = units.some((row) => row.timed !== false);
  for (let i = 0; i < units.length;) {
    if (units[i]?.timed !== false) {
      i++;
      continue;
    }
    const start = i;
    while (i < units.length && units[i]?.timed === false) i++;
    const run = units.slice(start, i),
      first = run[0]!;
    if (
      hasMedia ||
      run.some((row) => row.pendingGroup) ||
      ((hasMedia || hasTimed) && run.some((row) => (row.endTime - row.startTime) * zoom < 48))
    )
      groups.push({ id: first.id, units: run, startTime: first.startTime });
  }
  return groups;
}

/** Media rows always exclude untimed cards. Only their owner mounts a queue. */
export function pendingLayout(
  units: readonly DesktopPlaybackUnit[],
  zoom: number,
  hasAudio: boolean,
  tierType: string | undefined,
  enabled: boolean,
) {
  const groups =
    enabled && tierType !== 'symbolic-association' ? groupUntimedUnits(units, zoom, hasAudio) : [];
  const groupedIds = new Set<string>();
  if (hasAudio) for (const unit of units) if (unit.timed === false) groupedIds.add(unit.id);
  return { groups, groupedIds };
}

export interface AlignmentDraft {
  unitId: string;
  startMs: number;
  endMs: number;
}
