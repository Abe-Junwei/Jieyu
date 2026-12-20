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
};
export type TimelineRow = readonly TimelineTarget[];
export const midpoint = ({ unit }: TimelineTarget) => (unit.startTime + unit.endTime) / 2;

export function timelineRows(
  tree: readonly LayerTreeRow[],
  {
    layers,
    units,
    layerId,
    duration,
  }: Pick<DesktopTranscriptionLaneProps, 'layers' | 'units' | 'layerId' | 'duration'>,
): TimelineRow[] {
  const rows: TimelineRow[] = [];
  for (const row of tree) {
    const layer: LayerRowLayer | undefined = layers?.find((l) => l.id === row.layerId);
    if (!layer || row.folded || layer.contentType === 'point' || layer.modality === 'audio')
      continue;
    const data =
      layer.id === layerId
        ? units
        : layerPlaybackUnits(layer.units, layers, { hasAudio: true, playbackSeconds: duration });
    const parents = new Map(layer.units.map((u) => [u.id, u.parentUnitId]));
    const targets = data
      .filter((u) => u.timed !== false)
      .map((unit) => ({
        layerId: layer.id,
        unitId: unit.id,
        unit,
        parent: parents.get(unit.id) ?? null,
      }))
      .sort((a, b) => a.unit.startTime - b.unit.startTime);
    if (targets.length) rows.push(targets);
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
  const distance = ({ unit: u }: TimelineTarget) =>
    u.startTime <= anchor && anchor < u.endTime
      ? -1
      : Math.max(u.startTime - anchor, anchor - u.endTime);
  return candidates.reduce((a, b) =>
    distance(b) < distance(a) ||
    (distance(a) === distance(b) && Math.abs(midpoint(b) - anchor) < Math.abs(midpoint(a) - anchor))
      ? b
      : a,
  );
}
