import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const generator = process.argv[2];
const directory = dirname(generator);
const pathValue = process.env.Path ?? process.env.PATH ?? '';
const directories = [directory, process.cwd(), join(process.env.SystemRoot, 'System32'), ...pathValue.split(';')];
const cache = new Map();
function inspect(file) {
  if (!cache.has(file)) {
    const result = spawnSync(join(directory, 'objdump.exe'), ['-p', file], {
      encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C' },
    });
    if (result.status !== 0) throw new Error(`objdump failed: ${result.stderr}`);
    cache.set(file, result.stdout);
  }
  return cache.get(file);
}
const pending = [generator];
const seen = new Set();
while (pending.length) {
  const file = pending.shift();
  if (seen.has(file)) continue;
  seen.add(file);
  const contents = inspect(file);
  for (const [, name, table] of contents.matchAll(/DLL Name: ([^\r\n]+)\r?\n([\s\S]*?)(?=\r?\n\r?\n)/g)) {
    if (/^(api|ext)-ms-/i.test(name)) continue;
    const dependency = directories.map((folder) => join(folder, name.trim())).find(existsSync);
    if (!dependency) {
      console.log(`MISSING DLL: ${basename(file)} -> ${name}`);
      continue;
    }
    const exports = new Set([...inspect(dependency).matchAll(/^\s*\[\s*\d+\]\s+(\S+)\s*$/gm)].map((match) => match[1]));
    for (const [, symbol] of table.matchAll(/^\s*[\da-f]+\s+\d+\s+(\S+)\s*$/gm)) {
      if (!exports.has(symbol)) console.log(`MISSING EXPORT: ${basename(file)} -> ${dependency}: ${symbol}`);
    }
    if (dirname(dependency) === directory) pending.push(dependency);
  }
}
console.log(`Inspected ${seen.size} generator binaries for unresolved imports.`);
