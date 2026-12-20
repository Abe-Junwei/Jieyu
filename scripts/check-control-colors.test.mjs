import assert from 'node:assert/strict';
import test from 'node:test';
import { retiredColorViolations } from './check-control-colors.mjs';

test('rejects retired aliases, inherited defaults, inline colors and themed overrides', () => {
  for (const value of [
    ':root { --state-info-text: red }',
    '.btn { color: var(--btn-color, var(--state-info-solid)) }',
    'input:focus { box-shadow: 0 0 0 3px color-mix(in srgb, var(--blue-9) 18%, transparent) }',
    '.panel-feedback--info { background: var(--bg-info-tint) }',
    'stroke="var(--state-info-border-strong)"',
    'color: "#1D4ED880"',
    'color: "#60a5fa"',
    'background: rgb(29,\n 78, 216)',
    'color: "rgb(147 197 253 / 65%)"',
  ]) {
    assert.match(retiredColorViolations('sample', '\n' + value)[0], /^sample:2 /);
  }
});

test('retains info messages, graphite focus, brand selection and severity colors', () => {
  assert.deepEqual(
    retiredColorViolations(
      'sample',
      `
    .panel-feedback--info { color: var(--text-primary); background: var(--gray-3) }
    button:focus-visible { outline: 1.5px solid var(--focus-color) }
    input:checked { background: var(--brand-solid) }
    .error { color: var(--state-danger-text) }
  `,
    ),
    [],
  );
});
