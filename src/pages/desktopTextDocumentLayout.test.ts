import { expect, it } from 'vitest';
import {
  desktopTextDocumentLayout,
  textFrameVisible,
  fitDesktopTextDocument,
  prepareDesktopTextDocument,
  layoutDesktopTextDocument,
} from './desktopTextDocumentLayout';
import type { LayerRowLayer } from './DesktopTranscriptionLayerRows';
import { textFlowFrameKey } from '../utils/timelineTextFlowLayout';
import { textKey } from './desktopTranscriptionTextKey';
const unit = (id: string, text: string, sortOrder = 0) => ({
  id,
  text,
  sortOrder,
  startMs: 100000,
  endMs: 200000,
});
const layer = (id: string, units: LayerRowLayer['units']): LayerRowLayer => ({
  id,
  name: { und: id },
  tierType: 'time-aligned',
  modality: 'text',
  units,
});
const measure = (text: string, font = '14px') =>
  36 + text.length * Number(/(\d+)px/.exec(font)?.[1] ?? 14);
it('packs by document order, shares visible layer width and ignores retained milliseconds', () => {
  const a = unit('a', '短', 0),
    b = unit('b', '第二句', 1);
  const tx = layer('tx', [b, a]);
  const tr = {
    ...layer('tr', [{ ...a, text: 'translated words' }]),
    tierType: 'symbolic-association',
    displayFontSize: 24,
  };
  const result = desktopTextDocumentLayout([tx, tr], new Set(['tx', 'tr']), 100, measure);
  const first = result.frames.get(textFlowFrameKey('tx', 'a'))!;
  expect(first.left).toBe(0);
  expect(result.frames.get(textFlowFrameKey('tr', 'a'))).toEqual(first);
  expect(first.width).toBeGreaterThan(300);
  expect(result.frames.get(textFlowFrameKey('tx', 'b'))!.left).toBe(first.width + 40);
  expect(result.contentWidthPx).toBeLessThan(1000);
  expect(a.startMs).toBe(100000);
});
it('caps width without shrinking fonts and gives short editors temporary space', () => {
  const tx = layer('tx', [unit('a', '短'), unit('b', '长'.repeat(100), 1)]);
  const full = desktopTextDocumentLayout([tx], new Set(['tx']), 100, measure);
  const compact = desktopTextDocumentLayout([tx], new Set(['tx']), 25, measure);
  expect(full.frames.get('tx\nb')!.width).toBe(480);
  expect(compact.frames.get('tx\nb')!.width).toBeGreaterThanOrEqual(120);
  expect(compact.frames.get('tx\nb')!.width).toBeLessThan(160);
  const edit = desktopTextDocumentLayout(
    [tx],
    new Set(['tx']),
    100,
    measure,
    { unitId: textKey('tx', 'a'), text: '新增' },
    { layerId: 'tx', unitId: 'a' },
  );
  expect(edit.frames.get('tx\na')).toEqual({ left: 0, width: 320 });
  expect(edit.frames.get('tx\nb')!.left).toBe(360);
});
it('parents span whole child columns and offscreen cards are omitted except focused editors', () => {
  const parent = unit('a', 'parent');
  const tx = layer('tx', [parent]);
  const child = {
    ...layer('child', [
      { ...unit('c', 'one'), parentUnitId: 'a' },
      { ...unit('d', 'two', 1), parentUnitId: 'a' },
    ]),
    tierType: 'time-subdivision',
  };
  const result = desktopTextDocumentLayout([tx, child], new Set(['tx', 'child']), 100, measure);
  const p = result.frames.get('tx\na')!,
    c = result.frames.get('child\nc')!,
    d = result.frames.get('child\nd')!;
  expect(p).toEqual({ left: c.left, width: d.left + d.width - c.left });
  expect(textFrameVisible(d, 3000, 500, false)).toBe(false);
  expect(textFrameVisible(d, 3000, 500, true)).toBe(true);
});

it('keeps the parent editable when all ten child columns fold and unfold', () => {
  const tx = layer('tx', [unit('a', 'parent'), unit('b', 'next', 1)]);
  const child = {
    ...layer(
      'child',
      Array.from({ length: 10 }, (_, index) => ({
        ...unit('c' + index, 'part', index),
        parentUnitId: 'a',
      })),
    ),
    tierType: 'time-subdivision',
  };
  const visible = new Set(['tx', 'child']);
  const layout = () => desktopTextDocumentLayout([tx, child], visible, 100, measure);
  const expanded = layout();
  const standalone = desktopTextDocumentLayout([tx], visible, 100, measure);
  visible.delete('child');
  expect(layout()).toEqual(standalone);
  const editing = desktopTextDocumentLayout([tx, child], visible, 100, measure, null, {
    layerId: 'tx',
    unitId: 'a',
  });
  expect(editing.frames.get('tx\na')!.width).toBe(320);
  expect(editing.frames.get('tx\nb')!.left).toBe(360);
  visible.add('child');
  expect(layout()).toEqual(expanded);
  expect(expanded.frames.get('tx\na')!.width).toBeGreaterThan(
    standalone.frames.get('tx\na')!.width,
  );
});

it('fits the selected column independently of a document that cannot fit', () => {
  const prepared = prepareDesktopTextDocument(
    [
      layer(
        'tx',
        Array.from({ length: 12 }, (_, i) => unit(String(i), 'long text '.repeat(30), i)),
      ),
    ],
    new Set(['tx']),
    measure,
  );
  expect(fitDesktopTextDocument(prepared, 300).compact).toBe(true);
  const fitted = fitDesktopTextDocument(prepared, 300, '5');
  expect(fitted.compact).toBe(false);
  const layout = layoutDesktopTextDocument(prepared, fitted.percent);
  expect(layout.frames.get('tx\n5')!.width).toBeLessThanOrEqual(300);
  expect(layout.contentWidthPx).toBeGreaterThan(300);
  expect(
    layoutDesktopTextDocument(prepared, fitted.percent + 1).frames.get('tx\n5')!.width,
  ).toBeGreaterThan(300);
});

it('measures bound text with the scheme font unless the layer overrides it', () => {
  const tx = { ...layer('tx', [unit('a', 'sample')]), orthographyFont: 'Charis SIL' };
  for (const displayFont of [null, 'Doulos SIL']) {
    const fonts = new Set<string>();
    desktopTextDocumentLayout([{ ...tx, displayFont }], new Set(['tx']), 100, (text, font) => {
      if (font) fonts.add(font);
      return measure(text, font);
    });
    expect([...fonts].some((font) => font.endsWith(displayFont ?? tx.orthographyFont))).toBe(true);
  }
});
