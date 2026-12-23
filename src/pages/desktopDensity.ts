import type { TimeWindow } from './desktopTimeWindow';

export interface DensityItem {
  id: string;
  startTime: number;
  endTime: number;
  timed?: boolean;
}
export interface DensityBand<T extends DensityItem> extends TimeWindow {
  items: T[];
  positions: ReadonlyMap<string, number>;
}
export interface DensityProjection<T extends DensityItem> {
  bands: DensityBand<T>[];
  hidden: Set<string>;
}

// Distinct starts can project onto the same physical hit area. Use the time
// projection before CSS minimum widths are applied. Keep resolvable gaps.
export function densityProjection<T extends DensityItem>(
  units: readonly T[],
  scale: number,
  range?: TimeWindow,
): DensityProjection<T> {
  const bands: DensityBand<T>[] = [];
  const hidden = new Set<string>();
  if (!range || !(scale > 0)) return { bands, hidden };
  const positions = new Map(units.map((u, i) => [u.id, i + 1]));
  const timed = units
    .filter((u) => u.timed !== false && u.endTime > u.startTime)
    .sort((a, b) => a.startTime - b.startTime);
  let run: DensityBand<T> | undefined;
  const finish = () => {
    if (run && run.items.length > 1) {
      for (const unit of run.items) hidden.add(unit.id);
      if (run.start <= range.end && run.end >= range.start) bands.push(run);
    }
    run = undefined;
  };
  for (const unit of timed) {
    const { startTime: start, endTime: end } = unit;
    if (run && (start - run.end) * scale >= 1) finish();
    if ((end - start) * scale >= 12) {
      finish();
      continue;
    }
    if (!run) run = { start, end, items: [], positions };
    run.end = Math.max(run.end, end);
    run.items.push(unit);
  }
  finish();
  return { bands, hidden };
}

// Bins are anchored to media time. Count each shared unit at most once per
// bin, independent of how many associated writing systems are displayed.
export function densityBins(
  items: readonly DensityItem[],
  scale: number,
  first: number,
  count: number,
) {
  const bins = new Uint32Array(count);
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const start = Math.max(0, Math.floor((item.startTime * scale) / 4) - first);
    const end = Math.min(count, Math.ceil((item.endTime * scale) / 4) - first);
    for (let i = start; i < end; i++) bins[i] = bins[i]! + 1;
  }
  return bins;
}

export function nearby<T extends DensityItem>(band: DensityBand<T>, time: number, scale: number) {
  const radius = 6 / scale;
  return band.items.filter((u) => u.endTime > time - radius && u.startTime < time + radius);
}
