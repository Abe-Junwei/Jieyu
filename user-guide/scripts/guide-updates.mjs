import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
const id = (v) => typeof v === 'string' && /^[a-z][a-z0-9-]*$/.test(v);
const fields = (row, allowed) => {
  if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).some((k) => !allowed.includes(k))) throw new Error('Unknown/invalid update field');
};
/** One reviewed source for the host, summary, history and article labels. */
export function validateGuideUpdates(value, pages) {
  fields(value, ['schema', 'batches']);
  if (value.schema !== 1 || !Array.isArray(value.batches)) throw new Error('Invalid updates catalog');
  const batchIds = new Set(), sequences = new Set(), changeIds = new Set(), featureIds = new Set();
  const batches = value.batches.map((batch) => {
    fields(batch, ['id', 'sequence', 'version', 'date', 'changes']);
    if (!id(batch.id) || batchIds.has(batch.id) || !Number.isSafeInteger(batch.sequence) || batch.sequence < 1 || sequences.has(batch.sequence)) throw new Error('Duplicate/invalid update batch');
    if (typeof batch.version !== 'string' || !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(batch.version) || typeof batch.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(batch.date) || !Array.isArray(batch.changes) || !batch.changes.length) throw new Error('Invalid update batch details');
    batchIds.add(batch.id); sequences.add(batch.sequence);
    const changes = batch.changes.map((change) => {
      fields(change, ['id', 'kind', 'title', 'summary', 'articleId', 'anchor', 'featureId']);
      if (!id(change.id) || changeIds.has(change.id) || !['new', 'improved', 'fixed', 'tutorial'].includes(change.kind) || ![change.title, change.summary].every((v) => typeof v === 'string' && v.trim())) throw new Error('Duplicate/invalid update change');
      const page = [...pages.values()].find((p) => p.article.id === change.articleId);
      if (!page || page.article.state === 'draft' || !id(change.anchor) || !page.html.includes(`id="${change.anchor}"`)) throw new Error(`Unavailable update target: ${change.id}`);
      if (change.featureId !== undefined && (change.featureId !== 'quick-start-guide' || change.articleId !== 'getting-started' || change.anchor !== 'import' || featureIds.has(change.featureId))) throw new Error('Invalid/duplicate important feature');
      changeIds.add(change.id);
      if (change.featureId) featureIds.add(change.featureId);
      const { anchor, ...rest } = change;
      return { ...rest, url: `${page.article.url}#${anchor}` };
    });
    return { ...batch, changes };
  });
  return { schema: 1, batches: batches.sort((a, b) => b.sequence - a.sequence) };
}
export function readGuideUpdates(root, pages) {
  const file = path.join(root, 'updates.json');
  return validateGuideUpdates(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { schema: 1, batches: [] }, pages);
}
