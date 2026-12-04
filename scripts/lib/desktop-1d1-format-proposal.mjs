/** Reconstruct the frozen ADR-0155 DDL from a controlled 36 fixture; never a runtime migrator. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function loadDesktop1d1FormatProposal() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const read = (path) => readFileSync(resolve(root, path), 'utf8');
  const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const adr = read('docs/adr/0155-dashboard-creation-format.md');
  const record = JSON.parse(adr.match(/```json\n([\s\S]*?)\n```/)[1]);
  const patch = adr.match(/```sql\n([\s\S]*?)\n```/)[1];
  const source = read('src/db/desktop/schema.ts');
  const base = read('tests/fixtures/desktop-format/36.sql');
  const live = JSON.parse(read('src/db/desktop/formatFreeze.record.json'));
  assert.equal(live.userVersion, 37, 'Rebase ADR-0155 before testing another live format');
  assert.equal(hash(base), '9c3e1e3e3024f48fbb808f4f2b0c93d24b1efbd7bdae59a5a752caeacc7a33c7');
  assert.equal(record.userVersion, 37);
  assert.equal(record.applicationId, live.applicationId);
  assert.equal(record.migrator, false);
  let sql = base;
  for (const match of patch.matchAll(/^CREATE TABLE \w+ \([\s\S]*?^\);|^CREATE (?:UNIQUE )?INDEX [^;]+;/gm)) {
    const statement = match[0];
    const name = statement.match(/^CREATE TABLE (\w+)/)?.[1];
    const pattern = new RegExp(`^CREATE TABLE ${name} \\([\\s\\S]*?^\\);`, 'm');
    if (name && pattern.test(base)) sql = sql.replace(pattern, () => statement);
    else sql += `\n${statement}\n`;
  }
  assert.equal(hash(sql), record.schemaSha256, 'The candidate freeze hash must match the complete DDL');
  assert.equal(sql, source.match(/DESKTOP_PROJECT_SCHEMA_SQL = `([\s\S]*?)`;/)[1]);
  assert.deepEqual(record, live);
  return { sql, record, base };
}
