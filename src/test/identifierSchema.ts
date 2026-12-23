import { readFileSync } from 'node:fs';
// Only synthetic databases use the candidate DDL until creation/import activate together.
const spec = readFileSync('docs/execution/specs/desktop-fieldwork-identifiers/design.md', 'utf8');
const [columns, guards] = Array.from(spec.matchAll(/^```sql\n([\s\S]*?)^```/gm), (m) =>
  m[1]!.trim(),
);
export function identifierSchema(base: string) {
  let ddl = base;
  for (const block of columns!.split('\n\n')) {
    const [name, ...fields] = block.split('\n');
    const marker = 'CREATE TABLE ' + name!.slice(3) + ' (';
    ddl = ddl.replace(marker, marker + fields.join('\n') + ',');
  }
  return ddl + guards;
}
