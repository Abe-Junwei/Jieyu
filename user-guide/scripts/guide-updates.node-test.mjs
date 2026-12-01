import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateGuideUpdates } from './guide-updates.mjs';
const pages = new Map([['/', { article: { id: 'home', state: 'boundary', url: '/' }, html: '<h2 id="read-help">Help</h2>' }]]);
const catalog = () => ({ schema: 1, batches: [{ id: 'first', sequence: 1, version: '1.1.0', date: '2026-11-29', changes: [{ id: 'help', kind: 'improved', title: 'Help', summary: 'Offline', articleId: 'home', anchor: 'read-help' }] }] });
test('update catalog is strict, immutable by id, and links only to available anchors', () => {
  assert.equal(validateGuideUpdates(catalog(), pages).batches[0].changes[0].url, '/#read-help');
  for (const mutate of [v => { v.typo = true; }, v => { v.batches[0].changes[0].anchor = 'missing'; }, v => { v.batches[0].sequence = 0; }, v => { v.batches.push(structuredClone(v.batches[0])); }, v => { v.batches[0].changes.push(structuredClone(v.batches[0].changes[0])); }, v => { v.batches[0].changes[0].featureId = 'invented'; }]) {
    const value = catalog(); mutate(value); assert.throws(() => validateGuideUpdates(value, pages));
  }
  assert.throws(() => validateGuideUpdates(catalog(), new Map([['/', { article: { id: 'home', state: 'draft', url: '/' }, html: '<h2 id="read-help">Help</h2>' }]])));
});

test('same-version batches share one history group without hiding changes', async () => {
  const { groupUpdateBatches } = await import('../.vitepress/theme/guideUpdateData.mjs');
  const groups = groupUpdateBatches([{ id: 'second', sequence: 2, version: '1.1.0', date: '2026-11-30', changes: [{ id: 'b' }] }, { id: 'first', sequence: 1, version: '1.1.0', date: '2026-11-29', changes: [{ id: 'a' }] }]);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].changes.map((c) => c.id), ['b', 'a']);
});
