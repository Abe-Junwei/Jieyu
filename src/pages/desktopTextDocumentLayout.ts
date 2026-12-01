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

export interface DesktopTextLayout {
  frames: ReadonlyMap<string, TextFlowBox>;
  contentWidthPx: number;
}
/** Structural columns have no time coordinate. Associated texts share the owner's columns. */
export function prepareDesktopTextDocument(
  layers: readonly LayerRowLayer[],
  visible: ReadonlySet<string>,
  measure: (text: string, font?: string) => number = measureTimelineTextWidthPx,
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
          fontFamily: layer.displayFont ?? '',
          fontSize: layer.displayFontSize ?? 14,
          bold: layer.displayBold === true,
          italic: layer.displayItalic === true,
        },
      },
      'normal 400 14px sans-serif',
    );
    const glyphWidth = measure('汉字宽度', font) - TIMELINE_SEGMENT_TEXT_CHROME_PX;
    // Match the existing badge scale and targets in desktop-transcription-workspace.css.
    const scale = Math.max(0.875, Math.min(1.5, 0.75 + (layer.displayFontSize ?? 14) / 52));
    const target = Math.max(24, 24 * scale);
    const badgeGutter = target + 10 * scale;
    const timeSlot = target + 8 * scale;
    const speakerSlot = 2 * Math.max(12, Math.min(18, 12 * scale)) + 16 * scale + 10;
    for (const unit of layer.units) {
      const range = ranges.get(unit.id);
      if (!range) continue;
      const key = textFlowFrameKey(layer.id, unit.id);
      const text = unit.text;
      // Speaker strip, leading retained-time slot, and the existing right badge gutter.
      const chrome =
        8 +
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
  // A parent spans its child columns; only its last column grows if more room is needed.
  for (const cell of cells) {
    if (cell.end - cell.first === 1) continue;
    const available =
      widths.slice(cell.first, cell.end).reduce((a, b) => a + b, 0) +
      Math.max(0, cell.end - cell.first - 1) * 40;
    if (cell.width > available) widths[cell.end - 1]! += cell.width - available;
  }
  const offsets = textFlowOffsets(widths, 40);
  return {
    contentWidthPx: offsets.at(-1)!,
    frames: new Map(
      cells.map((cell) => [
        cell.key,
        {
          left: offsets[cell.first]!,
          width: offsets[cell.end]! - offsets[cell.first]! - 40,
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
