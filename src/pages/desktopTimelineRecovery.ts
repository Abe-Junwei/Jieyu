import { midpoint, type TimelineRow, type TimelineTarget } from './desktopTimelineNavigation';

function nearest(row: TimelineRow, from: TimelineTarget, before: TimelineRow) {
  const order = new Map(before.map((c, i) => [c.unitId, i]));
  const index = order.get(from.unitId) ?? 0;
  const distance = (c: TimelineTarget) =>
    from.unit.timed === false || c.unit.timed === false
      ? Math.abs((order.get(c.unitId) ?? index) - index)
      : Math.abs(midpoint(c) - midpoint(from));
  return row.reduce((best, c) => (distance(c) < distance(best) ? c : best));
}

/** Only compare consecutive projections of the same layer. Never infer a seek from a jump. */
export function recoveryTarget(
  before: TimelineRow,
  after: TimelineRow,
  from: TimelineTarget,
  filtered: boolean,
  removed: Map<string, string>,
) {
  if (!after.length) return;
  const next = new Map(after.map((c) => [c.unitId, c]));
  const survivor = next.get(from.unitId);
  if (filtered) return survivor ? undefined : nearest(after, from, before);
  const old = new Set(before.map((c) => c.unitId));
  const added = after.filter((c) => !old.has(c.unitId));
  const restored = added.map((c) => removed.get(c.unitId)).find(Boolean);
  for (const c of before) if (!next.has(c.unitId)) removed.set(c.unitId, from.unitId);
  for (const c of added) removed.delete(c.unitId);
  if (restored && next.has(restored)) return next.get(restored);
  if (!from.point && from.unit.timed !== false && added.length && after.length > before.length) {
    const right = added.find(
      (c) => c.unit.startTime > from.unit.startTime && c.unit.endTime === from.unit.endTime,
    );
    if (
      right &&
      after.some(
        (c) => c.unit.startTime === from.unit.startTime && c.unit.endTime === right.unit.startTime,
      )
    )
      return right;
  }
  if (!survivor) {
    // A merge may keep the preceding ID, or replace both sides.
    const merged =
      from.unit.timed !== false &&
      after.find(
        (c) =>
          c.unit.timed !== false &&
          c.unit.startTime <= from.unit.startTime &&
          c.unit.endTime >= from.unit.endTime &&
          !from.point &&
          (!old.has(c.unitId) ||
            before.find((x) => x.unitId === c.unitId)?.unit.endTime !== c.unit.endTime),
      );
    if (merged) return merged;
    const i = before.indexOf(from);
    for (let j = i + 1; j < before.length; j++) {
      const c = next.get(before[j]!.unitId);
      if (c) return c;
    }
    for (let j = i - 1; j >= 0; j--) {
      const c = next.get(before[j]!.unitId);
      if (c) return c;
    }
    return after[0];
  }
  if (
    before.length !== after.length &&
    (from.unit.startTime !== survivor.unit.startTime || from.unit.endTime !== survivor.unit.endTime)
  )
    return survivor;
  return undefined;
}
