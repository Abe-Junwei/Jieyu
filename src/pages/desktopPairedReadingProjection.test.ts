import { describe, expect, it } from 'vitest';
import {
  desktopTranslationLayers,
  projectDesktopPairedReading,
} from './desktopPairedReadingProjection';

const unit = (id: string, layerId: string, sortOrder: number, fields = {}) => ({
  id,
  layerId,
  sortOrder,
  parentUnitId: null,
  startMs: 100,
  endMs: 200,
  textLayerId: layerId,
  text: id,
  ...fields,
});
const layer = (id: string, units = [unit('a', id, 0)], fields = {}) => ({
  id,
  modality: 'text',
  tierType: 'time-aligned',
  contentType: 'transcription',
  parentId: null,
  units,
  ...fields,
});

describe('desktop paired reading projection', () => {
  it('uses the explicit host identity in multi-host layers and retains empty or untimed source rows', () => {
    const model = {
      layers: [
        layer('source', [
          unit('blank', 'source', 2, { startMs: null, endMs: null }),
          unit('a', 'source', 0),
        ]),
        layer('other'),
        layer(
          'translation',
          [
            unit('a', 'other', 0, { textLayerId: 'translation', text: 'wrong host' }),
            unit('a', 'source', 0, { textLayerId: 'translation', text: 'right host' }),
          ],
          { tierType: 'symbolic-association', contentType: 'translation' },
        ),
        layer('unrelated', [], { tierType: 'symbolic-association', contentType: 'translation' }),
      ],
      links: ['other', 'source'].map((hostLayerId) => ({ layerId: 'translation', hostLayerId })),
    };
    expect(desktopTranslationLayers(model, 'source').map((candidate) => candidate.id)).toEqual([
      'translation',
    ]);
    const rows = projectDesktopPairedReading(model, 'source', 'translation');
    expect(rows.map((row) => [row.source.id, row.startMs, row.translations])).toEqual([
      ['a', 100, [{ layerId: 'translation', unitId: 'a', text: 'right host' }]],
      ['blank', null, [{ layerId: 'translation', unitId: 'blank', text: '' }]],
    ]);
    expect(
      projectDesktopPairedReading(model, 'source', null, new Set(['blank'])).map(
        (row) => row.source.id,
      ),
    ).toEqual(['blank']);
    expect(projectDesktopPairedReading(model, 'source', 'unrelated')[0]?.translations).toEqual([]);
  });

  it('keeps one-to-many parent links in document order without matching by time', () => {
    const model = {
      layers: [
        layer('source', [unit('a', 'source', 0), unit('b', 'source', 1)]),
        layer(
          'translation',
          [
            unit('second', 'translation', 2, { parentUnitId: 'a' }),
            unit('first', 'translation', 1, { parentUnitId: 'a' }),
            unit('orphan', 'translation', 0),
          ],
          { tierType: 'time-subdivision', contentType: 'translation', parentId: 'source' },
        ),
      ],
      links: [],
    };
    const rows = projectDesktopPairedReading(model, 'source', 'translation');
    expect(rows.map((row) => row.translations.map((cell) => cell.unitId))).toEqual([
      ['first', 'second'],
      [],
    ]);
  });
});
