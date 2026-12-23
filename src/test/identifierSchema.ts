import { readFileSync } from 'node:fs';
// ADR-0201 regression fixture only. Never load into a product database.
const [columns, guards] = readFileSync('scripts/fixtures/legacy-1d6b.sql', 'utf8')
  .replaceAll('\r\n', '\n')
  .trim()
  .split('\n-- LEGACY GUARDS\n');
export function identifierSchema(base: string) {
  let ddl = base;
  for (const block of columns!.split('\n\n')) {
    const [name, ...fields] = block.split('\n');
    const marker = 'CREATE TABLE ' + name!.slice(3) + ' (';
    ddl = ddl.replace(marker, marker + fields.join('\n') + ',');
  }
  return ddl + guards;
}
