// @vitest-environment jsdom
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, it, expect, vi } from 'vitest';
import { LocaleProvider, preloadLocaleDictionary } from '../i18n';
import { ToastProvider } from '../contexts/ToastContext';
import { ConversionDialog } from './ConversionDialog';
import type {
  ConversionOptions,
  ConversionPreview,
  ConversionInput,
} from '../types/orthographyConversion';
import { featureFlags } from '../ai/config/featureFlags';

const member = { languageId: 'a', languageName: { zh: '甲' } };
const options: ConversionOptions = {
  inputName: { zh: '校订' },
  hostName: { zh: '原文' },
  updatedAt: '',
  members: [member],
  directions: [
    {
      ...member,
      sourceId: 'A',
      sourceName: { zh: '拉丁' },
      targetId: 'B',
      targetName: { zh: '音标' },
      bridgeId: 'b',
      preferred: true,
      normalization: 'none',
      existingNames: ['音标'],
    },
  ],
};
const field = {
  targetType: 'layer',
  required: true,
  sortOrder: 1,
  revision: 1,
  createdAt: '',
  updatedAt: '',
  options: [],
} as const;
const result: ConversionPreview = {
  directions: options.directions,
  baseline: 'one',
  total: 1,
  hits: 1,
  unmatched: 1,
  rows: [{ unitId: 'unit', before: 'sha', after: 'ʃa', unmatched: [{ start: 2, end: 3 }] }],
  compatibility: false,
  existingNames: ['音标'],
  hostLayerId: 'host',
  definitions: [],
  invalidFields: [],
  blocked: null,
};
const button = (name: string) => screen.getByRole('button', { name });
beforeAll(() => preloadLocaleDictionary('zh-CN'));
afterEach(cleanup);
function mount(
  call: (method: string, input: ConversionInput) => unknown,
  refresh = () => options,
  initial = options,
) {
  const finish = vi.fn();
  render(
    <LocaleProvider locale="zh-CN">
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <ConversionDialog
            options={initial}
            sessionId="sid"
            inputLayerId="B"
            manuscriptId="doc"
            call={async (_, method, input) =>
              method === 'layers.conversionOptions'
                ? refresh()
                : call(method, input as ConversionInput)
            }
            finish={finish}
            close={vi.fn()}
            layers={[]}
          />
        </ToastProvider>
      </QueryClientProvider>
    </LocaleProvider>,
  );
  return finish;
}
async function open(
  call: (method: string, input: ConversionInput) => unknown,
  refresh = () => options,
  initial = options,
) {
  const finish = mount(call, refresh, initial);
  expect(button('预览转换')).toBeDisabled();
  fireEvent.change(screen.getByLabelText('新层名称（必填）'), { target: { value: '复校' } });
  if (initial.members.length > 1) fireEvent.click(screen.getByRole('checkbox', { name: '乙' }));
  fireEvent.click(button('预览转换'));
  await screen.findByText('ʃa');
  return finish;
}
it('defaults on, preserves explicit zero and false, and rechecks after edits and stale previews', async () => {
  expect(featureFlags.desktopOrthographyConversionEnabled).toBe(true);
  const submissions: ConversionInput[] = [];
  const finish = await open((method, input) => {
    if (method === 'layers.previewConversion')
      return {
        ...result,
        definitions: [
          { ...field, id: 'n', name: { zh: '校对次数' }, fieldType: 'number' },
          { ...field, id: 'b', name: { zh: '已定稿' }, fieldType: 'boolean', defaultValue: false },
        ],
        invalidFields: ['n', 'b'].filter((id) => !(id in input.fieldValues)),
      };
    submissions.push(input);
    if (submissions.length === 1) throw Error('conversion preview stale');
    return { layerId: 'C', undone: false };
  });
  expect(button('重新预览')).toBeDisabled();
  fireEvent.change(screen.getByLabelText('校对次数（必填）'), { target: { value: '0' } });
  expect(button('重新预览')).toBeDisabled();
  fireEvent.change(screen.getByLabelText('已定稿（必填）'), { target: { value: 'false' } });
  fireEvent.click(button('重新预览'));
  fireEvent.click(await screen.findByRole('button', { name: '生成新层' }));
  await screen.findByText('预览已过期');
  fireEvent.click(button('重新预览'));
  fireEvent.click(await screen.findByRole('button', { name: '生成新层' }));
  await waitFor(() =>
    expect(finish).toHaveBeenCalledWith({ layerId: 'C', undone: false }, '复校', 'host'),
  );
  expect(submissions.map((r) => r.fieldValues)).toEqual([
    { b: false, n: 0 },
    { b: false, n: 0 },
  ]);
});
it('freezes on response loss, inspects the original operation and respects undo', async () => {
  const calls: unknown[] = [];
  const finish = await open((method, input) => {
    if (method === 'layers.previewConversion') return result;
    calls.push(input);
    if (method === 'layers.convert') throw Error('connection lost');
    return { status: 'committed', result: { layerId: 'C', undone: true } };
  });
  fireEvent.click(button('生成新层'));
  await waitFor(() => expect(button('取消')).toBeDisabled());
  const query = await screen.findAllByRole('button', { name: '查询结果' });
  fireEvent.click(query[0]!);
  await waitFor(() =>
    expect(finish).toHaveBeenCalledWith({ layerId: 'C', undone: true }, '复校', 'host'),
  );
  expect(calls).toHaveLength(2);
  expect(calls[1]).toMatchObject({
    operationId: (calls[0] as { operationId: string }).operationId,
    kind: 'layerConversion',
  });
});

it('blocks generation while a multi-page preview has changed', async () => {
  let revision = 1;
  await open((method) => {
    expect(method).toBe('layers.previewConversion');
    return { ...result, total: 22, baseline: String(revision++) };
  });
  fireEvent.click(button('下一页'));
  await screen.findByText('预览已过期');
  expect(screen.queryByText('生成新层')).toBeNull();
  expect(button('重新预览')).toBeEnabled();
});

it('only enables another write after a definitive negative receipt', async () => {
  const methods: string[] = [];
  const finish = await open((method) => {
    methods.push(method);
    if (method === 'layers.previewConversion') return result;
    if (method === 'units.inspectEdit') return { status: 'not-submitted' };
    if (methods.length === 2) throw Error('connection lost');
    return { layerId: 'C', undone: false };
  });
  fireEvent.click(button('生成新层'));
  const query = await screen.findAllByRole('button', { name: '查询结果' });
  fireEvent.click(query.at(-1)!);
  await screen.findByText('生成失败，已保留填写内容。');
  fireEvent.click(button('重试生成'));
  await waitFor(() => expect(finish).toHaveBeenCalledTimes(1));
  expect(methods).toEqual([
    'layers.previewConversion',
    'layers.convert',
    'units.inspectEdit',
    'layers.convert',
  ]);
});

it('retains valid language selections and values after one direction disappears', async () => {
  const other = { languageName: { zh: '乙' }, languageId: 'b' };
  const extra = {
    ...options.directions[0]!,
    ...other,
    sourceId: 'C',
    targetId: 'D',
    bridgeId: 'd',
    preferred: false,
    existingNames: [],
  };
  const both = { ...options, members: [member, other], directions: [...options.directions, extra] };
  const inputs: ConversionInput[] = [];
  let refreshed = false;
  await open(
    (_, input) => {
      inputs.push(input);
      return {
        ...result,
        directions: refreshed ? [extra] : both.directions,
        definitions: [{ ...field, id: 'n', name: { zh: '校对次数' }, fieldType: 'number' }],
      };
    },
    () => (refreshed ? { ...both, directions: [extra] } : both),
    both,
  );
  fireEvent.change(screen.getByLabelText('校对次数（必填）'), { target: { value: '0' } });
  refreshed = true;
  fireEvent.click(button('重新预览'));
  await screen.findByText(/部分转换方向已失效/);
  expect(screen.getByRole('checkbox', { name: '甲' })).not.toBeChecked();
  expect(screen.getByRole('checkbox', { name: '乙' })).toBeChecked();
  expect(screen.getByLabelText('新层名称（必填）')).toHaveValue('复校');
  fireEvent.click(button('预览转换'));
  expect(await screen.findByLabelText('校对次数（必填）')).toHaveValue(0);
  expect(inputs[1]).toMatchObject({
    targets: [{ languageId: 'b', targetId: 'D' }],
    fieldValues: { n: 0 },
  });
});

it('releases the unknown-outcome lock on an operation conflict without resubmitting', async () => {
  let checks = 0;
  const methods: string[] = [];
  await open((method) => {
    methods.push(method);
    if (method === 'layers.previewConversion') return result;
    if (method === 'units.inspectEdit' && ++checks === 2) return { status: 'conflict' };
    throw Error('lost reply');
  });
  fireEvent.click(button('生成新层'));
  for (let index = 0; index < 2; index++) {
    const buttons = await screen.findAllByRole('button', { name: '查询结果' });
    const query = buttons.at(-1)!;
    await waitFor(() => expect(query).toBeEnabled());
    fireEvent.click(query);
    await waitFor(() => expect(checks).toBe(index + 1));
  }
  await screen.findByText(/操作编号已用于其他修改/);
  expect(button('取消')).toBeEnabled();
  expect(button('重新预览')).toBeEnabled();
  await waitFor(() => expect(screen.queryByText('查询结果')).toBeNull());
  expect(methods).toEqual([
    'layers.previewConversion',
    'layers.convert',
    'units.inspectEdit',
    'units.inspectEdit',
  ]);
});

it('opens collapsed fields and focuses an invalidated reference on recheck', async () => {
  const ref = { targetType: 'speaker', targetId: 'person' };
  await open((method, input) => {
    if (method === 'customFields.searchReferences')
      return {
        entries: [{ ref, label: { zh: '阿青' } }],
        selected: [],
        next: null,
        definitionRevision: 1,
      };
    return {
      ...result,
      invalidFields: input.fieldValues.person ? ['person'] : [],
      definitions: [
        {
          ...field,
          id: 'person',
          fieldType: 'ref',
          name: { zh: '记录人' },
          cardinality: 'one',
          targetTypes: ['speaker'],
        },
      ],
    };
  });
  const person = screen.getByLabelText('记录人（必填）');
  const option = await screen.findByRole('option', { name: '阿青' });
  fireEvent.change(person, { target: { value: option.getAttribute('value') } });
  fireEvent.click(screen.getByText('新层必填字段'));
  fireEvent.click(button('重新预览'));
  await waitFor(() => expect(person).toHaveAttribute('aria-invalid', 'true'));
  expect(person.closest('details')).toHaveAttribute('open');
  expect(person).toHaveFocus();
  expect(button('重新预览')).toBeDisabled();
});

it('opens the first blocked page and allows reviewing adjacent pages without snapping back', async () => {
  const queries: ConversionInput[] = [];
  await open((_, input) => {
    queries.push(input);
    return {
      ...result,
      total: 24,
      page: queries.length === 1 ? 1 : 0,
      firstBlocked: { index: 21, unitId: 'pending' },
      blocked: 'pending',
      rows:
        queries.length === 1
          ? [...result.rows, { ...result.rows[0], unitId: 'pending', blocked: 'pending' }]
          : result.rows,
    };
  });
  await screen.findByText(/语段 22 · 语言范围待定/);
  expect(button('生成新层')).toBeDisabled();
  expect(button('上一页')).toBeEnabled();
  fireEvent.click(button('上一页'));
  await screen.findByText('第 1 / 2 页');
  expect(queries).toMatchObject([
    { page: 0, locateBlocked: true },
    { page: 0, locateBlocked: false },
  ]);
});

it('uses the target name until manually renamed, even after returning from preview', async () => {
  const initial = {
    ...options,
    directions: [
      ...options.directions,
      {
        ...options.directions[0]!,
        targetId: 'C',
        targetName: { zh: '校订写法' },
        preferred: false,
        existingNames: [],
      },
    ],
  };
  mount(
    (_, input) => ({
      ...result,
      directions: initial.directions.filter((d) => d.targetId === input.targets[0]?.targetId),
    }),
    () => initial,
    initial,
  );
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByText('甲')).toBeNull();
  const target = screen.getByRole('combobox');
  const name = screen.getByRole('textbox');
  expect(name).toHaveValue('音标');
  expect(screen.getByText(/已有「音标」/)).toBeVisible();
  expect(button('预览转换')).toBeDisabled();
  fireEvent.change(target, { target: { value: 'C' } });
  expect(name).toHaveValue('校订写法');
  expect(button('预览转换')).toBeEnabled();
  fireEvent.change(name, { target: { value: ' ' } });
  expect(button('预览转换')).toBeDisabled();
  fireEvent.change(name, { target: { value: '复校' } });
  fireEvent.click(button('预览转换'));
  await screen.findByText('校订 → 复校');
  fireEvent.click(button('修改设置'));
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'B' } });
  expect(screen.getByRole('textbox')).toHaveValue('复校');
});

it('shows the source scheme and guidance when no rule is available', () => {
  const initial = {
    ...options,
    members: [{ ...member, sourceName: { zh: '田野记音' } }],
    directions: [],
  };
  mount(vi.fn(), () => initial, initial);
  expect(screen.getByText('田野记音')).toBeVisible();
  expect(screen.getByText(/为田野记音启用转换规则/)).toBeVisible();
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(button('预览转换')).toBeDisabled();
});

it('requires a language selection and keeps unselected languages anonymous in preview', async () => {
  const other = { languageName: { zh: '乙' }, languageId: 'b' };
  const initial = {
    ...options,
    members: [member, other],
    directions: [
      ...options.directions,
      {
        ...options.directions[0]!,
        ...other,
        targetId: 'D',
        targetName: { zh: '校订写法' },
        preferred: false,
        existingNames: [],
      },
    ],
  };
  mount(
    (_, input) => ({
      ...result,
      directions: initial.directions.filter((d) => d.targetId === input.targets[0]?.targetId),
    }),
    () => initial,
    initial,
  );
  fireEvent.click(screen.getByRole('checkbox', { name: '甲' }));
  expect(button('预览转换')).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: '乙' }));
  expect(screen.getByRole('textbox')).toHaveValue('校订写法');
  fireEvent.click(button('预览转换'));
  await screen.findByText(/未选语言保留原文/);
  expect(screen.queryByText(/甲/)).toBeNull();
  expect(screen.queryByText(/乙/)).toBeNull();
});

it.each(['bridgeId', 'sourceId'] as const)(
  'requires confirmation when %s changes under the same target',
  async (key) => {
    const fresh = { ...options, directions: [{ ...options.directions[0]!, [key]: 'replacement' }] };
    const preview = vi.fn(() => ({ ...result, directions: fresh.directions }));
    mount(preview, () => fresh);
    fireEvent.change(screen.getByLabelText('新层名称（必填）'), { target: { value: '复校' } });
    fireEvent.click(button('预览转换'));
    await screen.findByText(/部分转换方向已失效/);
    expect(preview).not.toHaveBeenCalled();
    expect(screen.getByLabelText('新层名称（必填）')).toHaveValue('复校');
    fireEvent.click(button('预览转换'));
    await screen.findByText('ʃa');
    expect(preview).toHaveBeenCalledTimes(1);
  },
);

it('keeps first entry neutral and focuses a new required field below the rows on recheck', async () => {
  let recheck = false;
  await open(() => ({
    ...result,
    rows: Array.from({ length: 20 }, (_, i) => ({
      ...result.rows[0],
      unitId: String(i),
      after: i ? 'a' : 'ʃa',
    })),
    total: 20,
    definitions: [
      { ...field, id: 'n', name: { zh: '校对次数' }, fieldType: 'number' },
      ...(recheck ? [{ ...field, id: 'b', name: { zh: '已定稿' }, fieldType: 'boolean' }] : []),
    ],
    invalidFields: recheck ? ['b'] : ['n'],
  }));
  const n = screen.getByLabelText('校对次数（必填）');
  expect(n).not.toHaveAttribute('aria-invalid', 'true');
  fireEvent.change(n, { target: { value: '0' } });
  fireEvent.click(screen.getByText('新层必填字段'));
  recheck = true;
  fireEvent.click(button('重新预览'));
  const b = await screen.findByLabelText('已定稿（必填）');
  expect(b.closest('details')).toHaveAttribute('open');
  expect(b).toHaveFocus();
  expect(n).toHaveValue(0);
  expect(button('重新预览')).toBeDisabled();
});

it.each([null, 'source'] as const)(
  'rejects a replacement between the options read and the preview calculation (blocked %s)',
  async (blocked) => {
    const replacement = { ...options.directions[0]!, bridgeId: 'late' };
    const refresh = vi
      .fn()
      .mockReturnValueOnce(options)
      .mockReturnValue({ ...options, directions: [replacement] });
    mount(() => ({ ...result, blocked, directions: [replacement] }), refresh);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '复校' } });
    fireEvent.click(button('预览转换'));
    await screen.findByText(/部分转换方向已失效/);
    expect(screen.queryByText('ʃa')).toBeNull();
    fireEvent.click(button('预览转换'));
    await screen.findByText('ʃa');
  },
);

it('locates new mandatory fields after returning from a preview without fields', async () => {
  let added = false;
  await open(() =>
    added
      ? {
          ...result,
          definitions: [{ ...field, id: 'n', name: { zh: '校对次数' }, fieldType: 'number' }],
          invalidFields: ['n'],
        }
      : result,
  );
  fireEvent.click(button('修改设置'));
  added = true;
  fireEvent.click(button('预览转换'));
  expect(await screen.findByLabelText('校对次数（必填）')).toHaveFocus();
});
