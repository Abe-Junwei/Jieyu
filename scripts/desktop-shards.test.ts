import { expect, it } from 'vitest';
import { partition } from './desktop-shards';

function suite(file: string, ...ids: string[]) {
  return { file, specs: ids.map((id) => ({ id, tests: [{ projectId: '' }] })) };
}

it('includes new specs and nested cases exactly once, independent of discovery order', () => {
  const suites = [
    suite('project-flow.spec.ts', 'a', 'b'),
    suite('new.spec.ts', 'c'),
    { ...suite('grouped.spec.ts'), suites: [suite('grouped.spec.ts', 'd')] },
  ];
  const groups = partition(suites, 2);
  expect(groups).toEqual(partition([...suites].reverse(), 2));
  expect(groups.flatMap((group) => group.files.map((f) => f.file)).sort()).toEqual(
    suites.map((s) => s.file).sort(),
  );
  expect(groups.flatMap((group) => group.files.flatMap((f) => f.ids))).toHaveLength(4);
  expect(groups.every((group) => group.files.length > 0)).toBe(true);
});

it('rejects duplicate tests, duplicate files and empty shards', () => {
  const first = suite('a.spec.ts', 'a');
  expect(() => partition([first, suite('b.spec.ts', 'a')], 2)).toThrow(
    /Duplicate Playwright cases/,
  );
  expect(() => partition([first, suite('a.spec.ts', 'b')], 2)).toThrow(
    /Duplicate Playwright files/,
  );
  expect(() => partition([first], 2)).toThrow(/Invalid shard count/);
});
