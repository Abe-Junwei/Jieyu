import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { deepStrictEqual, ok } from 'node:assert/strict';

// Approximate seconds per case for the five longest files in Actions 51885816051.
// These are weights, never a test allowlist. New files use the suite average.
const seconds = new Map([
  ['project-flow.spec.ts', 5.75],
  ['transcription-merge-boundaries.spec.ts', 7.86],
  ['untimed-alignment.spec.ts', 7.54],
  ['appearance-commands.spec.ts', 5.3],
  ['project-creation-form.spec.ts', 20.85],
]);

type Suite = {
  file: string;
  specs: { id: string; tests: { projectId: string }[] }[];
  suites?: Suite[];
};

function caseIds(suite: Suite): string[] {
  return [
    ...suite.specs.flatMap((spec) =>
      spec.tests.map((test) => JSON.stringify([spec.id, test.projectId])),
    ),
    ...(suite.suites ?? []).flatMap(caseIds),
  ];
}

export function partition(suites: Suite[], count: number) {
  const files = suites.map((suite) => {
    const ids = caseIds(suite);
    ok(ids.length && suite.file && !/[\r\n]/.test(suite.file), 'Invalid Playwright suite');
    return { file: suite.file, ids, weight: ids.length * (seconds.get(suite.file) ?? 8) };
  });
  ok(Number.isInteger(count) && count > 0 && count <= files.length, 'Invalid shard count');
  const ids = files.flatMap((file) => file.ids);
  ok(new Set(ids).size === ids.length, 'Duplicate Playwright cases');
  ok(new Set(files.map((f) => f.file)).size === files.length, 'Duplicate Playwright files');
  files.sort((a, b) => b.weight - a.weight || (a.file < b.file ? -1 : 1));
  const groups = Array.from({ length: count }, () => ({ files: [] as typeof files, weight: 0 }));
  for (const file of files) {
    const group = groups.reduce((a, b) => (a.weight <= b.weight ? a : b));
    group.files.push(file);
    group.weight += file.weight;
  }
  deepStrictEqual(groups.flatMap((g) => g.files.flatMap((f) => f.ids)).sort(), ids.sort());
  return groups;
}

function discover(args: string[] = []): Suite[] {
  const result = JSON.parse(
    execFileSync(
      process.execPath,
      [
        'node_modules/playwright/cli.js',
        'test',
        '--config',
        'playwright.desktop-project.config.ts',
        '--list',
        '--reporter=json',
        ...args,
      ],
      { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
    ),
  );
  deepStrictEqual(result.errors, []);
  return result.suites;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const index = Number(process.argv[2]);
  const count = Number(process.argv[3]);
  ok(Number.isInteger(index) && index >= 1 && index <= count, 'Invalid shard index');
  const groups = partition(discover(), count);
  const { files } = groups[index - 1]!;
  const list = resolve('.tmp', 'desktop-shard-' + index + '.txt');
  mkdirSync(dirname(list), { recursive: true });
  writeFileSync(list, files.map((f) => f.file).join('\n') + '\n');
  const selected = discover(['--test-list', list]).flatMap(caseIds);
  deepStrictEqual(
    selected.sort(),
    files.flatMap((f) => f.ids).sort(),
    'Playwright selection differs from plan',
  );
  console.log(
    'Desktop shard %d/%d: %d files, %d cases',
    index,
    count,
    files.length,
    selected.length,
  );
}
