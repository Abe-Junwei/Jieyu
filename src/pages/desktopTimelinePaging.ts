import { textFlowFrameKey } from '../utils/timelineTextFlowLayout';
import type { DesktopTextLayout } from './desktopTextDocumentLayout';
import type { TimelineRow, TimelineTarget } from './desktopTimelineNavigation';

/** Compare starts, so a segment wider than the viewport still advances by one.
 * In a gap choose the nearer start, preferring the farther step on ties. */
export function pageNeighbor(
  row: TimelineRow,
  from: TimelineTarget,
  direction: -1 | 1,
  span: number,
  start: (card: TimelineTarget) => number | undefined,
) {
  const index = row.indexOf(from);
  if (index < 0) return;
  const adjacent = row[index + direction];
  const origin = start(from);
  if (!adjacent || origin === undefined || !(span > 0) || !Number.isFinite(span)) return adjacent;
  let previous: TimelineTarget | undefined;
  let distance = 0;
  for (let i = index + direction; row[i]; i += direction) {
    const candidate = row[i]!;
    const position = start(candidate);
    if (position === undefined) continue;
    const delta = direction * (position - origin);
    if (delta >= span) return previous && span - distance < delta - span ? previous : candidate;
    previous = candidate;
    distance = delta;
  }
  return previous ?? adjacent;
}

export function timelinePage(
  rows: readonly TimelineRow[],
  card: TimelineTarget,
  key: string,
  el: HTMLElement,
  zoomPxPerSec: number,
  layout?: DesktopTextLayout,
) {
  const row = rows.find((items) => items[0]?.layerId === card.layerId);
  if (!row) return;
  const direction = key === 'PageUp' ? -1 : 1;
  if (card.pending) {
    const list = el.closest('ol');
    const positions = new Map<string, number>();
    for (const item of list?.children ?? []) {
      if (item instanceof HTMLElement && item.dataset.unitId)
        positions.set(item.dataset.unitId, item.offsetTop);
    }
    return pageNeighbor(row, card, direction, list?.clientHeight ?? 0, (c) =>
      positions.get(c.unitId),
    );
  }
  const width = el.closest<HTMLElement>('.desktop-tx-lane__body')?.clientWidth ?? 0;
  if (layout)
    return pageNeighbor(
      row,
      card,
      direction,
      width,
      (c) => layout.frames.get(textFlowFrameKey(c.layerId, c.unitId))?.left,
    );
  return pageNeighbor(row, card, direction, width / zoomPxPerSec, (c) =>
    c.pending ? undefined : c.unit.startTime,
  );
}
