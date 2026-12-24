import { it, expect } from 'vitest';
// @ts-expect-error — .mjs guard script without type declarations
import { inspectControlSet, inspectPanel, panelReadbackScript } from './check-pixso-panel.mjs';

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

function matchingFixture(create = false) {
  const { card, line, footer, body } = fixture();
  const inset = 24;
  const frame = {
    type: 'FRAME',
    visible: true,
    opacity: 1,
    x: 0,
    y: 0,
    width: 480,
    height: 40,
    paddingLeft: inset,
    paddingRight: inset,
  };
  const text = (style: string, size: number, height: number, bold = false) => ({
    ...frame,
    type: 'TEXT',
    characters: '文字',
    textStyleId: style,
    width: 100,
    height,
    fontSize: size,
    fontName: { style: bold ? 'SemiBold' : 'Regular' },
    lineHeight: { unit: 'PIXELS', value: height },
    fills: [{ opacity: 1, boundVariables: { color: { id: '4:12' } } }],
  });
  const title = {
    ...text('4:93', 16, 24, true),
    x: inset,
    characters: create ? '新建项目' : '核对上次导入',
    y: 16,
  };
  const header = { ...frame, name: 'header', paddingTop: 16, paddingBottom: 0, children: [title] };
  const label = text('4:97', 13, 20);
  const value = { ...text('4:95', 14, 22), y: 5 };
  const input = {
    ...frame,
    type: 'INSTANCE',
    name: 'Input',
    width: 480 - 2 * inset,
    mainComponent: { id: '11:29516' },
    y: 28,
    height: 32,
    children: [value],
  };
  const field = {
    ...frame,
    x: inset,
    width: 480 - 2 * inset,
    y: 16,
    height: 60,
    itemSpacing: 8,
    layoutMode: 'VERTICAL',
    children: [label, input],
  };
  const note = { ...text('11:29130', 12, 18), x: inset, y: create ? 92 : 88 };
  const buttonText = create ? text('434:173560', 14, 22, true) : text('11:29128', 13, 20, true);
  const button = {
    ...frame,
    name: 'Button',
    x: 480 - inset - 100,
    width: 100,
    y: create ? 16 : 12,
    height: 32,
    type: 'INSTANCE',
    mainComponent: { id: '11:29133' },
    children: [buttonText],
  };
  const dialogBody = {
    ...frame,
    ...body,
    y: 40,
    height: 252,
    paddingBottom: 12,
    itemSpacing: create ? 16 : 12,
    children: [field, note],
  };
  const actions = {
    ...frame,
    ...footer,
    height: create ? 72 : 56,
    paddingTop: create ? 16 : 12,
    paddingBottom: create ? 24 : 12,
    children: [button],
  };
  const panel = {
    ...card,
    name: 'ModalPanel · 核对',
    children: [header, dialogBody, line, actions],
  };
  const placedPanel = { ...panel, x: 493, y: 244, height: 400 };
  const window = {
    ...frame,
    width: 1466,
    height: 888,
    children: [placedPanel],
  };
  const run = (matched = true) => {
    const script = panelReadbackScript(['2:9'], '4:16', { matched });
    const pixso = { getNodeById: () => window };
    return new Function('pixso', script)(pixso)[0].errors;
  };
  return {
    run,
    window,
    placedPanel,
    title,
    header,
    label,
    input,
    value,
    button,
    buttonText,
    actions,
    note,
    field,
    dialogBody,
  };
}
it.each([true, false])(
  'checks matching dialogs using the serialized script (create=%s)',
  (create) => {
    expect(matchingFixture(create).run()).toEqual([]);
  },
);
it.each([
  ['24 px page title', { textStyleId: '336:75177', fontSize: 24 }],
  ['20 px history title', { textStyleId: '4:91', fontSize: 20 }],
  ['local size override', { fontSize: 18 }],
  ['wrong weight', { fontName: { style: 'Regular' } }],
  ['auto leading', { lineHeight: { unit: 'AUTO' } }],
  ['hidden title', { visible: false }],
  ['detached paint', { fills: [] }],
  ['invisible fill', { fills: [{ opacity: 0 }] }],
  ['clipped title', { y: 18 }],
])('detects %s without changing the default divider inspection', (_name, patch) => {
  const { run, title } = matchingFixture();
  Object.assign(title, patch);
  expect(run(false)).toEqual([]);
  expect(run()).not.toEqual([]);
});
it.each([
  ['header', { paddingLeft: 16 }],
  ['dialogBody', { paddingRight: 16 }],
  ['actions', { paddingRight: 16 }],
  ['title', { x: 16 }],
  ['field', { width: 448 }],
  ['button', { x: 364 }],
  ['label', { textStyleId: '4:91' }],
  ['field', { itemSpacing: 6 }],
  ['dialogBody', { itemSpacing: 16 }],
  ['input', { mainComponent: { id: '336:75454' } }],
  ['value', { fontSize: 15 }],
  ['note', { width: 510 }],
  ['note', { opacity: 0 }],
  ['button', { type: 'FRAME' }],
  ['button', { height: 36 }],
  ['button', { mainComponent: { id: '11:29516' } }],
  ['buttonText', { fontSize: 15 }],
  ['actions', { paddingBottom: 24 }],
] as const)('detects invalid %s %o', (name, patch) => {
  const sample = matchingFixture();
  Object.assign(sample[name], patch);
  expect(sample.run()).not.toEqual([]);
});

it('rejects a nested input disguised as a decorative instance', () => {
  const sample = matchingFixture();
  const wrapper = {
    ...sample.input,
    mainComponent: { id: '336:75454' },
    children: [{ ...sample.input }],
  };
  Object.assign(sample.input, wrapper);
  expect(sample.run()).not.toEqual([]);
});
it('detects a hidden window or a panel outside its viewport', () => {
  const { window, placedPanel, run } = matchingFixture();
  window.visible = false;
  expect(run()).toContain('hidden window');
  window.visible = true;
  placedPanel.x = 1200;
  expect(run()).toContain('panel outside window');
  expect(run(false)).toEqual([]);
});

it.each([true, false])('checks complete control sets and focus geometry (menu=%s)', (menu) => {
  const states = menu
    ? ['default', 'hover', 'disabled', 'focus']
    : ['default', 'hover', 'active', 'disabled', 'busy', 'focus'];
  const variants = menu
    ? ['kind=default', 'kind=danger']
    : ['primary', 'secondary', 'ghost', 'danger', 'subtle', 'danger-subtle'].flatMap((kind) =>
        ['default', 'compact'].map((size) => 'variant=' + kind + ', size=' + size),
      );
  const focus = {
    name: '焦点环',
    visible: true,
    strokeWeight: 1.5,
    strokeAlign: menu ? 'INSIDE' : 'OUTSIDE',
    strokes: [{ boundVariables: { color: { id: '4:19' } } }],
    layoutPositioning: 'ABSOLUTE',
    x: -2,
    y: -2,
    width: 84,
  };
  const children = variants.flatMap((v) =>
    states.map((state) => {
      const h = v.includes('compact') ? 28 : 32;
      const inset = menu || h === 28 ? 8 : 12;
      const label = {
        name: 'label',
        textStyleId: menu ? '4:95' : '11:29128',
        y: (h - 20) / 2,
        height: 20,
      };
      return {
        ...(menu && state === 'focus' ? focus : {}),
        name: v + ', state=' + state,
        width: 80,
        height: h,
        paddingLeft: inset,
        paddingRight: inset,
        children: state === 'focus' && !menu ? [label, { ...focus, height: h + 4 }] : [label],
      };
    }),
  );
  const run = () => inspectControlSet({ children }, menu);
  expect(run()).toEqual([]);
  const node = children.find((n) => n.name.endsWith('state=focus'));
  if (!node) throw Error('missing focus fixture');
  node.height += 2;
  expect(run()).toContainEqual(expect.stringContaining('control size'));
  node.height -= 2;
  Object.assign(menu ? node : node.children.at(-1)!, { strokeAlign: menu ? 'OUTSIDE' : 'INSIDE' });
  expect(run()).toContainEqual(expect.stringContaining('focus ring'));
  children.pop();
  expect(run()).toContainEqual(expect.stringContaining('missing'));
});
