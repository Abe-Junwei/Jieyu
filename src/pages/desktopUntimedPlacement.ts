import {
  measureTimelineTextWidthPx,
  readTimelineAnnotationFont,
} from '../utils/timelineTextFlowLayout';

/** Display-only placement. Nothing here is written back as a segment time. */

export interface PlacementUnit {
  id: string;
  sortOrder: number;
  startMs: number | null;
  endMs: number | null;
  text: string;
}

export interface PlacementSpan {
  id: string;
  startTime: number;
  endTime: number;
  /** True when the span is the stored media interval. */
  timed: boolean;
  pendingGroup?: string;
}

const MS_PER_CHAR = 200;
export const TEXT_AXIS_PX_PER_SEC = 80;

function weightOf(text: string): number {
  const count = Array.from(text).length;
  return count > 0 ? count : 1;
}

function isTimed(unit: PlacementUnit): boolean {
  return unit.startMs !== null && unit.endMs !== null && unit.endMs > unit.startMs;
}

/** Whole milliseconds that sum to `total`, each slice at least 1 when `total` allows it. */
export function characterSlices(weights: readonly number[], total: number): number[] {
  if (weights.length === 0) return [];
  const usable = Math.max(total, weights.length);
  const sum = weights.reduce((totalWeight, weight) => totalWeight + weight, 0);
  const raw = weights.map((weight) => (weight / sum) * (usable - weights.length));
  const floors = raw.map((value) => Math.floor(value));
  let leftover = usable - weights.length - floors.reduce((totalMs, value) => totalMs + value, 0);
  const order = raw
    .map((value, index) => ({ index, frac: value - (floors[index] ?? 0) }))
    .sort((left, right) => right.frac - left.frac || left.index - right.index);
  for (const item of order) {
    if (leftover <= 0) break;
    floors[item.index] = (floors[item.index] ?? 0) + 1;
    leftover -= 1;
  }
  return floors.map((width) => width + 1);
}

function pack(
  run: readonly PlacementUnit[],
  gapStart: number,
  gapEnd: number,
  spans: Map<string, PlacementSpan>,
): void {
  const gap = Math.max(0, gapEnd - gapStart);
  if (gap < run.length) {
    for (const unit of run)
      spans.set(unit.id, {
        id: unit.id,
        startTime: gapStart / 1000,
        endTime: gapStart / 1000,
        timed: false,
        pendingGroup: run[0]!.id,
      });
    return;
  }
  const slices = characterSlices(
    run.map((unit) => weightOf(unit.text)),
    gap,
  );
  let cursor = gapStart;
  run.forEach((unit, index) => {
    const width = slices[index] ?? 1;
    spans.set(unit.id, {
      id: unit.id,
      startTime: cursor / 1000,
      endTime: (cursor + width) / 1000,
      timed: false,
    });
    cursor += width;
  });
}

function placeWithoutMedia(ordered: readonly PlacementUnit[]): PlacementSpan[] {
  let cursor = 0;
  const font = readTimelineAnnotationFont();
  return ordered.map((unit) => {
    const width =
      (Math.min(640, Math.max(280, measureTimelineTextWidthPx(unit.text, font))) /
        TEXT_AXIS_PX_PER_SEC) *
      1000;
    const start = cursor;
    cursor += width;
    return {
      id: unit.id,
      startTime: start / 1000,
      endTime: cursor / 1000,
      timed: false,
    };
  });
}

/**
 * Timed segments keep their stored milliseconds.
 * Untimed runs sit in the gap before the next timed start, widths by character count.
 * No recording: reuse measured text widths with room for inline editing, still not stored.
 */
export function placeSegments(
  units: readonly PlacementUnit[],
  durationMs: number | null,
): PlacementSpan[] {
  const ordered = [...units].sort(
    (left, right) => left.sortOrder - right.sortOrder || (left.id < right.id ? -1 : 1),
  );
  if (durationMs === null && !ordered.some(isTimed)) return placeWithoutMedia(ordered);
  const spans = new Map<string, PlacementSpan>();
  for (const unit of ordered) {
    if (!isTimed(unit) || unit.startMs === null || unit.endMs === null) continue;
    spans.set(unit.id, {
      id: unit.id,
      startTime: unit.startMs / 1000,
      endTime: unit.endMs / 1000,
      timed: true,
    });
  }
  let index = 0;
  while (index < ordered.length) {
    const current = ordered[index];
    if (current === undefined || isTimed(current)) {
      index += 1;
      continue;
    }
    const start = index;
    while (index < ordered.length) {
      const next = ordered[index];
      if (next === undefined || isTimed(next)) break;
      index += 1;
    }
    const run = ordered.slice(start, index);
    const previous = ordered[start - 1];
    const following = ordered[index];
    const gapStart = previous?.endMs ?? 0;
    const gapEnd =
      following?.startMs ??
      (durationMs === null
        ? gapStart + run.reduce((width, unit) => width + weightOf(unit.text) * MS_PER_CHAR, 0)
        : Math.max(durationMs, gapStart));
    pack(run, gapStart, gapEnd, spans);
  }
  return ordered.flatMap((unit) => {
    const span = spans.get(unit.id);
    return span === undefined ? [] : [span];
  });
}
