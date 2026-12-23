import type { TimelineAnnotationItemProps } from '../components/TimelineAnnotationItem';
import type { LayerCardRef } from './DesktopTranscriptionLayerRows';
import type { LayerRowLayer } from './DesktopTranscriptionLayerRows';
import type { DesktopPlaybackUnit } from './desktopPlaybackPreferences';
import type { DesktopTranscriptionLaneProps } from './desktopTranscriptionLaneProps';
import type { LayerTreeRow } from './desktopTranscriptionLayerTree';
import { layerPlaybackUnits } from './desktopTranscriptionSpeakerFilter';

export type TimelineTarget = {
  layerId: string;
  unitId: string;
  unit: DesktopPlaybackUnit;
  parent?: string | null;
  point?: boolean;
  pending?: boolean;
  position?: number;
  total?: number;
};
export type TimelineRow = readonly TimelineTarget[];
export const midpoint = ({ unit }: TimelineTarget) => (unit.startTime + unit.endTime) / 2;

export function timelineRows(
  tree: readonly LayerTreeRow[],
  {
    projectUnits,
    layers,
    units,
    layerId,
    duration,
    hasAudio = true,
    includePoints = false,
  }: Pick<
    DesktopTranscriptionLaneProps,
    'projectUnits' | 'layers' | 'units' | 'layerId' | 'duration'
  > & {
    hasAudio?: boolean;
    includePoints?: boolean;
  },
): TimelineRow[] {
  const rows: TimelineRow[] = [];
  for (const row of tree) {
    const layer: LayerRowLayer | undefined = layers?.find((l) => l.id === row.layerId);
    if (!layer || row.folded || layer.modality === 'audio') continue;
    if (layer.contentType === 'point') {
      if (hasAudio && includePoints && layer.points?.length) {
        const points = [...layer.points].sort((a, b) => a.timeMs - b.timeMs);
        rows.push(
          points.map(({ id, label, timeMs }, i) => ({
            layerId: layer.id,
            unitId: id,
            point: true,
            position: i + 1,
            total: points.length,
            unit: { id, text: label, startTime: timeMs / 1000, endTime: timeMs / 1000 },
          })),
        );
      }
      continue;
    }
    const data =
      layer.id === layerId
        ? units
        : (projectUnits?.(layer.units) ??
          layerPlaybackUnits(layer.units, layers, { hasAudio, playbackSeconds: duration }));
    const parents = new Map(layer.units.map((u) => [u.id, u.parentUnitId]));
    const targets = data
      .filter((u) => !hasAudio || u.timed !== false || layer.tierType !== 'symbolic-association')
      .map((unit) => ({
        layerId: layer.id,
        unitId: unit.id,
        pending: hasAudio && unit.timed === false,
        unit,
        parent: parents.get(unit.id) ?? null,
      }));
    // Mixed and text-only rows already use manuscript order. Never sort by invented times.
    if (hasAudio && !targets.some((x) => x.pending))
      targets.sort((a, b) => a.unit.startTime - b.unit.startTime);
    if (targets.length)
      rows.push(
        targets.map((target, i) => ({ ...target, position: i + 1, total: targets.length })),
      );
  }
  return rows;
}

export function neighbor(
  rows: readonly TimelineRow[],
  from: TimelineTarget,
  key: string,
  anchor: number,
): TimelineTarget | undefined {
  const index = rows.findIndex((row) => row[0]?.layerId === from.layerId);
  const row = rows[index];
  if (!row) return;
  if (key === 'Home') return row[0];
  if (key === 'End') return row.at(-1);
  if (key === 'ArrowLeft' || key === 'ArrowRight')
    return row[row.indexOf(from) + (key === 'ArrowLeft' ? -1 : 1)];
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return;
  const adjacent = rows[index + (key === 'ArrowUp' ? -1 : 1)];
  if (!adjacent) return;
  // Preserve the original time through a wider translation or parent row.
  const direct = adjacent.find((x) => x.unitId === from.unitId);
  if (direct) return direct;
  const linked = adjacent.filter((x) => x.parent === from.unitId || from.parent === x.unitId);
  const candidates = linked.length ? linked : adjacent;
  if (from.unit.timed === false || candidates.every((c) => c.unit.timed === false)) {
    return candidates.reduce((best, x) =>
      Math.abs((x.position ?? 1) - (from.position ?? 1)) <
      Math.abs((best.position ?? 1) - (from.position ?? 1))
        ? x
        : best,
    );
  }
  const distance = ({ unit: u }: TimelineTarget) =>
    u.timed === false
      ? Infinity
      : u.startTime <= anchor && anchor < u.endTime
        ? -1
        : Math.max(u.startTime - anchor, anchor - u.endTime);
  return candidates.reduce((a, b) =>
    distance(b) < distance(a) ||
    (distance(a) === distance(b) && Math.abs(midpoint(b) - anchor) < Math.abs(midpoint(a) - anchor))
      ? b
      : a,
  );
}

export type TimelineNavigation = ((
  layerId: string,
  unitId: string,
  entryOnly?: boolean,
) => TimelineAnnotationItemProps['navigation']) & {
  locate?: (layer: string, id: string) => void;
  pendingEntry?: LayerCardRef | undefined;
};
