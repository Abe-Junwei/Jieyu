import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';

it.each([
  ['svg.jieyu-icon.jieyu-icon.jieyu-icon--certainty', '1.9', true],
  ['svg.jieyu-icon.jieyu-icon.jieyu-icon--certainty', '2.4', false],
  ['svg.jieyu-icon.jieyu-icon.jieyu-icon--certainty.jieyu-icon--certainty-tick', '2.4', true],
  ['svg.jieyu-icon.jieyu-icon', '2.25', false],
  ['svg.jieyu-icon.jieyu-icon', '1.75', true],
])('limits the certainty stroke exception: %s / %s', (selector, stroke, allowed) => {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-icon-guard-'));
  try {
    mkdirSync(join(root, 'src/styles/foundation'), { recursive: true });
    writeFileSync(join(root, 'src/styles/foundation/jieyu-icon.css'), `${selector} { stroke-width: ${stroke}; }`);
    const result = spawnSync(process.execPath, [resolve('scripts/check-icon-sizes.mjs')], { cwd: root, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(allowed ? 0 : 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
