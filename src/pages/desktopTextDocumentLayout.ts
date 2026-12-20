import { desktopSegmentMetrics } from '../utils/layerDisplayStyle';
import { textKey } from './desktopTranscriptionTextKey';
import type { LayerRowLayer } from './DesktopTranscriptionLayerRows';
import {
  textFlowOffsets,
  layerTextFont,
  measureTimelineTextWidthPx,
  textFlowFrameKey,
  type TextFlowBox,
} from '../utils/timelineTextFlowLayout';
import { TIMELINE_SEGMENT_TEXT_CHROME_PX } from '../utils/timelineContentFitZoom';

const columnGap = 40;

export interface DesktopTextLayout {
  frames: ReadonlyMap<string, TextFlowBox>;
  contentWidthPx: number;
}
/** Structural columns have no time coordinate. Associated texts share the owner's columns. */
export function prepareDesktopTextDocument(
  layers: readonly LayerRowLayer[],
  visible: ReadonlySet<string>,
  measure: (text: string, font?: string) => number = measureTimelineTextWidthPx,
  speakerNames: ReadonlyMap<string, string> = new Map(),
  fontFamily = 'sans-serif',
) {
  const units = new Map(
    layers
      .filter((l) => l.tierType !== 'symbolic-association')
      .flatMap((l) => l.units.map((u) => [u.id, u] as const)),
  );
  const children = new Map<string, string[]>();
  for (const unit of [...units.values()].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))) {
    if (!unit.parentUnitId || !units.has(unit.parentUnitId)) continue;
    const list = children.get(unit.parentUnitId) ?? [];
    list.push(unit.id);
    children.set(unit.parentUnitId, list);
  }
  const ranges = new Map<string, { first: number; end: number }>();
  let count = 0;
  const visit = (id: string) => {
    const first = count;
    const kids = children.get(id) ?? [];
    if (kids.length) kids.forEach(visit);
    else count++;
    ranges.set(id, { first, end: count });
  };
  for (const layer of [...layers].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))) {
    if (layer.tierType === 'symbolic-association' || layer.contentType === 'point') continue;
    for (const unit of [...layer.units].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))) {
      if (!ranges.has(unit.id) && (!unit.parentUnitId || !units.has(unit.parentUnitId)))
        visit(unit.id);
    }
  }
  const cells: {
    key: string;
    textKey: string;
    layerId: string;
    unitId: string;
    text: string;
    font: string;
    first: number;
    end: number;
    minimum: number;
    natural: number;
    chrome: number;
  }[] = [];
  for (const layer of layers) {
    if (!visible.has(layer.id) || layer.contentType === 'point') continue;
    const font = layerTextFont(
      {
        displaySettings: {
          fontFamily: layer.displayFont ?? layer.orthographyFont ?? '',
          fontSize: layer.displayFontSize ?? 14,
          bold: layer.displayBold === true,
          italic: layer.displayItalic === true,
        },
      },
      `normal 400 14px ${fontFamily}`,
    );
    // Width probe for one CJK ideograph plus one more; not shown in the interface.
    const glyphSample = String.fromCodePoint(0x6c49, 0x5b57, 0x5bbd, 0x5ea6);
    const glyphWidth = measure(glyphSample, font) - TIMELINE_SEGMENT_TEXT_CHROME_PX;
    const metrics = desktopSegmentMetrics(layer.displayFontSize ?? 14);
    const { badgeGutter, timeSlot } = metrics;
    for (const unit of layer.units) {
      const range = ranges.get(unit.id);
      if (!range) continue;
      const key = textFlowFrameKey(layer.id, unit.id);
      const text = unit.text;
      const speakerText = unit.speakerId ? (speakerNames.get(unit.speakerId) ?? '') : '';
      const speakerSlot = speakerText
        ? Math.min(
            metrics.speakerMax,
            measure(speakerText, `normal 500 ${metrics.speakerFont}px ${fontFamily}`) -
              TIMELINE_SEGMENT_TEXT_CHROME_PX +
              2 * metrics.speakerPadding,
          ) + 8
        : 0;
      // Shared identity and status slots are horizontal occupancy, never time coordinates.
      const chrome =
        (speakerText ? 0 : 8) +
        badgeGutter +
        (unit.startMs !== null && unit.endMs !== null ? timeSlot : 0) +
        (unit.speakerId && layer.contentType !== 'translation' ? speakerSlot : 0);
      const minimum = glyphWidth + chrome;
      const natural =
        Math.max(
          ...text.split('\n').map((line) => measure(line, font) - TIMELINE_SEGMENT_TEXT_CHROME_PX),
          0,
        ) + chrome;
      cells.push({
        key,
        textKey: textKey(layer.id, unit.id),
        layerId: layer.id,
        unitId: unit.id,
        text,
        font,
        ...range,
        minimum,
        natural,
        chrome,
      });
    }
  }
  cells.sort((a, b) => a.end - a.first - (b.end - b.first));
  return { count, cells, measure };
}

/** Reflow only widths and offsets while typing; structure and unchanged text metrics stay cached. */
export function layoutDesktopTextDocument(
  prepared: ReturnType<typeof prepareDesktopTextDocument>,
  zoom: number,
  draft?: { unitId: string; text: string } | null,
  editing?: { layerId: string; unitId: string } | null,
  viewportWidth = 960,
): DesktopTextLayout {
  const widths = Array<number>(prepared.count).fill(0);
  const cells = prepared.cells.map((cell) => {
    const natural =
      draft?.unitId === cell.textKey && draft.text !== cell.text
        ? Math.max(
            0,
            ...draft.text
              .split('\n')
              .map((line) => prepared.measure(line, cell.font) - TIMELINE_SEGMENT_TEXT_CHROME_PX),
          ) + cell.chrome
        : cell.natural;
    const active = editing?.layerId === cell.layerId && editing.unitId === cell.unitId;
    const width = Math.max(
      cell.minimum,
      Math.min(natural, Math.max(cell.minimum, (480 * zoom) / 100)),
      active ? Math.min(320, viewportWidth) : 0,
    );
    if (cell.end - cell.first === 1) widths[cell.first] = Math.max(widths[cell.first]!, width);
    return { key: cell.key, first: cell.first, end: cell.end, width };
  });
  // Match textFlowOffsets: folded columns occupy neither width nor a gap.
  for (const cell of cells) {
    if (cell.end - cell.first === 1) continue;
    let available = 0;
    let last = cell.end - 1;
    for (let i = cell.first; i < cell.end; i++) {
      const width = widths[i]!;
      if (width <= 0) continue;
      available += (available > 0 ? columnGap : 0) + width;
      last = i;
    }
    if (cell.width > available) widths[last]! += cell.width - available;
  }
  const offsets = textFlowOffsets(widths, columnGap);
  return {
    contentWidthPx: offsets.at(-1)!,
    frames: new Map(
      cells.map((cell) => [
        cell.key,
        {
          left: offsets[cell.first]!,
          width: offsets[cell.end]! - offsets[cell.first]! - columnGap,
        },
      ]),
    ),
  };
}

export function desktopTextDocumentLayout(
  layers: readonly LayerRowLayer[],
  visible: ReadonlySet<string>,
  zoom: number,
  measure: (text: string, font?: string) => number = measureTimelineTextWidthPx,
  draft?: { unitId: string; text: string } | null,
  editing?: { layerId: string; unitId: string } | null,
  viewportWidth = 960,
) {
  return layoutDesktopTextDocument(
    prepareDesktopTextDocument(layers, visible, measure),
    zoom,
    draft,
    editing,
    viewportWidth,
  );
}

export function textFrameVisible(
  frame: TextFlowBox | undefined,
  scroll: number,
  viewport: number,
  keep: boolean,
) {
  return (
    frame !== undefined &&
    (keep || (frame.left + frame.width >= scroll - 320 && frame.left <= scroll + viewport + 320))
  );
}

/** Same width fit calculation for the document or a selected structural column. */
export function fitDesktopTextDocument(
  prepared: ReturnType<typeof prepareDesktopTextDocument>,
  viewportWidth: number,
  selectedId?: string,
) {
  const fits = (percent: number) => {
    const candidate = layoutDesktopTextDocument(prepared, percent);
    if (!selectedId) return candidate.contentWidthPx <= viewportWidth;
    const frame = [...candidate.frames].find(([key]) => key.endsWith(`\n${selectedId}`))?.[1];
    return frame !== undefined && frame.width <= viewportWidth;
  };
  const compact = !fits(25);
  let low = 25,
    high = 200,
    percent = 25;
  while (!compact && low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (fits(mid)) {
      percent = mid;
      low = mid + 1;
    } else high = mid - 1;
  }
  return { percent, compact };
}
