import { it, expect } from 'vitest';
// @ts-expect-error — .mjs guard script without type declarations
import { inspectPanel, panelReadbackScript } from './check-pixso-panel.mjs';

function fixture() {
  const layer = { visible: true, opacity: 1, strokes: [], layoutGrow: 0 };
  const header = { ...layer, name: 'header', height: 50, y: 0, paddingBottom: 0 };
  const body = {
    ...layer,
    name: 'body',
    layoutMode: 'VERTICAL',
    primaryAxisSizingMode: 'AUTO',
    paddingTop: 16,
    y: 50,
    height: 242,
  };
  const line = {
    ...layer,
    name: '分隔线',
    type: 'RECTANGLE',
    layoutAlign: 'STRETCH',
    width: 480,
    x: 0,
    y: 292,
    height: 1,
    fills: [{ opacity: 1, type: 'SOLID', boundVariables: { color: { id: '4:16' } } }],
  };
  const footer = {
    ...layer,
    name: 'footer',
    y: 293,
    layoutMode: 'HORIZONTAL',
    counterAxisSizingMode: 'AUTO',
    primaryAxisAlignItems: 'MAX',
    itemSpacing: 8,
    children: [layer],
  };
  const card = {
    ...layer,
    width: 480,
    layoutMode: 'VERTICAL',
    primaryAxisSizingMode: 'AUTO',
    children: [header, body, line, footer],
  };
  return { card, body, line, footer };
}
it('accepts a full width bound divider between the body and actions', () => {
  expect(inspectPanel(fixture().card, '4:16')).toEqual([]);
});
it('rejects missing and duplicated slots, including the old two-stack shell', () => {
  const { card, line } = fixture();
  for (const parts of [
    card.children.slice(1),
    card.children.filter((n) => n !== line),
    [card.children[0], card.children[3]],
    [...card.children, line],
  ])
    expect(inspectPanel({ ...card, children: parts }, '4:16')).not.toEqual([]);
});
it.each([
  { visible: false },
  { opacity: 0 },
  { height: 0 },
  { width: 432 },
  { layoutAlign: 'INHERIT' },
  { y: 290 },
  { fills: [] },
  { layoutPositioning: 'ABSOLUTE' },
])('rejects an ineffective divider %o', (patch) => {
  const { card, line } = fixture();
  Object.assign(line, patch);
  expect(inspectPanel(card, '4:16')).not.toEqual([]);
});
it('rejects wrong paint and doubled strokes', () => {
  const { card, footer } = fixture();
  expect(inspectPanel(card, '4:15')).toContain('divider paint');
  Object.assign(footer, { strokes: [{ opacity: 1 }], strokeWeight: 1 });
  expect(inspectPanel(card, '4:16')).toContain('extra stroke');
});
it('does not silently check an empty or repeated sample', () => {
  expect(() => panelReadbackScript([])).toThrow();
  expect(() => panelReadbackScript(['1:2', '1:2'])).toThrow();
});
