import { graphemeBoundaries } from './utf16Boundary';
export type Mapping = { from: string; to: string };
export type RuleSample = { input: string; expectedOutput: string };

function pair<A extends string, B extends string>(row: unknown, left: A, right: B) {
  if (
    row === null ||
    typeof row !== 'object' ||
    Array.isArray(row) ||
    Object.keys(row).length !== 2
  )
    throw Error('invalid rule pair');
  const record = row as Record<string, unknown>;
  const a = record[left],
    b = record[right];
  if (
    typeof a !== 'string' ||
    a.length === 0 ||
    typeof b !== 'string' ||
    a.includes('\0') ||
    b.includes('\0') ||
    !Object.hasOwn(row, left) ||
    !Object.hasOwn(row, right)
  )
    throw Error('invalid rule text');
  return { [left]: a, [right]: b } as Record<A | B, string>;
}

export function ruleTable(rules: Record<string, unknown>, cases: unknown, form?: string | null) {
  if (!Array.isArray(rules.mappings) || Object.keys(rules).length !== 1 || !Array.isArray(cases))
    throw Error('invalid table-map');
  if (form != null && !['NFC', 'NFD', 'NFKC', 'NFKD', 'none'].includes(form))
    throw Error('invalid normalization');
  const mappings: Mapping[] = [],
    seen = new Map<string, string>();
  const buckets = new Map<string, { key: string; to: string }[]>();
  for (const value of rules.mappings) {
    const row = pair(value, 'from', 'to'),
      key = row.from.normalize();
    if (seen.has(key)) {
      if (seen.get(key) !== row.to) throw Error('conflicting table-map keys');
      continue;
    }
    seen.set(key, row.to);
    mappings.push(row);
    const first = key[0]!,
      group = buckets.get(first) ?? [];
    group.push({ key, to: row.to });
    buckets.set(first, group);
  }
  for (const group of buckets.values()) group.sort((a, b) => b.key.length - a.key.length);
  function evaluate(input: string, visit?: (start: number, end: number, matched: boolean) => void) {
    // Keep original offsets so an unmatched decomposed grapheme survives unchanged.
    const bounds = [...graphemeBoundaries(input)].sort((a, b) => a - b);
    let normalized = '';
    const ends = new Map<number, number>();
    for (let i = 1; i < bounds.length; i++) {
      normalized += input.slice(bounds[i - 1], bounds[i]).normalize();
      ends.set(normalized.length, i);
    }
    let out = '',
      unmatched = 0,
      pos = 0,
      i = 0;
    while (i < bounds.length - 1) {
      const start = bounds[i]!;
      const match = buckets
        .get(normalized[pos]!)
        ?.find(({ key }) => normalized.startsWith(key, pos) && ends.has(pos + key.length));
      if (match) {
        out += match.to;
        pos += match.key.length;
        i = ends.get(pos)!;
      } else {
        const original = input.slice(bounds[i], bounds[i + 1]);
        unmatched++;
        out += original;
        pos += original.normalize().length;
        i++;
      }
      visit?.(start, bounds[i]!, match !== undefined);
    }
    return { output: form != null && form !== 'none' ? out.normalize(form) : out, unmatched };
  }
  const sampleCases = cases.map((value) => pair(value, 'input', 'expectedOutput'));
  const results = sampleCases.map((s) => evaluate(s.input));
  const actual = results.map((r) => r.output);
  const valid =
    mappings.length > 0 &&
    actual.every((s, i) => s.length > 0 && s === sampleCases[i]!.expectedOutput);
  return {
    rules: { mappings },
    sampleCases,
    actual,
    valid,
    evaluate,
    preview: (s: string) => evaluate(s).output,
    unmatched: results.reduce((n, r) => n + r.unmatched, 0),
  };
}
