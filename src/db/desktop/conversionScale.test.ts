import { it, expect } from 'vitest';
import { conversionFixture } from './historyCoverage.conversion';
import type { ConversionResult } from '../../types/orthographyConversion';

const full = process.env.JIEYU_CONVERSION_SCALE === '1';
const cases = full
  ? ([
      [1000, 4, 5],
      [5000, 4, 5],
      [1, 4096, 5],
      [1000, 4, 5000],
    ] as const)
  : ([[23, 4, 5]] as const);
for (const [count, repeats, size] of cases) {
  it(`converts ${count} rows x ${repeats} groups with ${size} rules without paging the history`, () => {
    const { f, input, bridgeId, preview } = conversionFixture();
    const { db } = f,
      layer = input.inputLayerId;
    const source = 'Asha e\u0301𐐀 '.repeat(repeats),
      converted = 'Aʃʃb E𐐀 '.repeat(repeats);
    const mappings = [
      { from: 'A', to: 'Aʃ' },
      { from: 's', to: 'S' },
      { from: 'sh', to: 'ʃ' },
      { from: 'a', to: 'b' },
      { from: 'é', to: 'E' },
      ...Array.from({ length: size - 5 }, (_, i) => ({ from: 's' + i, to: 'x' })),
    ];
    db.transaction(() => {
      db.prepare('UPDATE orthography_bridges SET rules_json=? WHERE id=?').run(
        JSON.stringify({ mappings }),
        bridgeId,
      );
      db.prepare('UPDATE unit_texts SET body=? WHERE layer_id=?').run(source, layer);
      const unit = db.prepare(
        'INSERT INTO units(id,layer_id,sort_order,created_at,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)',
      );
      const text = db.prepare(
        "INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES(?,?,?,'transcription',?,CURRENT_TIMESTAMP)",
      );
      for (let i = 1; i < count; i++) {
        unit.run('u' + i, layer, i);
        text.run('t' + i, 'u' + i, layer, source);
      }
    })();
    const times: Record<string, number> = {};
    const heap: number[] = [];
    const sample = () => heap.push(Math.round(process.memoryUsage().heapUsed / 1048576));
    function measure<T>(key: string, fn: () => T) {
      const start = performance.now();
      const value = fn();
      times[key] = Math.round(performance.now() - start);
      sample();
      return value;
    }
    sample();
    const changes = () => db.prepare('SELECT total_changes() AS n').get();
    const before = changes();
    const page = measure('preview', () => preview());
    expect(changes()).toEqual(before);
    expect(page.total).toBe(count);
    expect(page.rows).toHaveLength(Math.min(20, count));
    expect(page.rows[0]?.after).toBe(converted);
    if (count > 20) {
      const second = f.call<typeof page>('layers.previewConversion', { ...input, page: 1 });
      expect(second.baseline).toBe(page.baseline);
      expect(second.rows[0]?.matched).toEqual(page.rows[0]?.matched);
      expect(second.rows[0]?.unmatched).toEqual(page.rows[0]?.unmatched);
      expect(second.rows[0]?.unitId).not.toBe(page.rows[0]?.unitId);
    }
    const { layerId } = measure('commit', () =>
      f.call<ConversionResult>('layers.convert', {
        ...input,
        baseline: page.baseline,
        operationId: 'scale',
      }),
    );
    const read = () =>
      f.db
        .prepare('SELECT count(*) AS n FROM unit_texts WHERE layer_id=? AND body=?')
        .get(layerId, converted);
    expect(read()).toEqual({ n: count });
    for (const dir of ['undo', 'redo'] as const) {
      const request = f.request(f.a.scope, dir, dir);
      measure(dir, () => f.call('history.' + dir, request));
      expect(read()).toEqual({ n: dir === 'undo' ? 0 : count });
    }
    f.reopen();
    expect(read()).toEqual({ n: count });
    if (full)
      process.stdout.write(
        JSON.stringify({
          count,
          repeats,
          size,
          times,
          heap,
          bytes: Buffer.byteLength(JSON.stringify(page)),
        }) + '\n',
      );
  }, 120000);
}
