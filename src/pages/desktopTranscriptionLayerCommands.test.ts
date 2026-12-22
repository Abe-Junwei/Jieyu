import { layerCreateParams, layerErrorText } from './desktopTranscriptionLayerCommands';
import { describe, expect, it } from 'vitest';
import { layerCommandItems, nextLayerName } from './desktopTranscriptionLayerCommands';

const layers = [
  {
    id: 'tx',
    name: { zh: '木雅语' },
    contentType: 'transcription',
    tierType: 'time-aligned',
  },
  {
    id: 'tr',
    name: { zh: '汉语' },
    contentType: 'translation',
    tierType: 'symbolic-association',
  },
];

const drag = {
  attachReason: () => null as null,
  returnReason: () => 'app.desktopTranscription.layerAlreadyRoot' as const,
  showReturn: (id: string) => id === 'tx',
};

describe('layerCommandItems', () => {
  it('keeps return-to-root on the transcription layer and hosts on the symbolic layer', () => {
    const home = layerCommandItems({
      locale: 'zh-CN',
      layerId: 'tx',
      layers,
      links: [{ layerId: 'tr', hostLayerId: 'tx', isPreferred: true }],
      currentId: 'tx',
      drag,
      hosts: true,
    }).map((item) => item.id);
    const guest = layerCommandItems({
      locale: 'zh-CN',
      layerId: 'tr',
      layers,
      links: [{ layerId: 'tr', hostLayerId: 'tx', isPreferred: true }],
      currentId: 'tx',
      drag,
      hosts: true,
    });
    expect(home).toContain('return');
    expect(home).not.toContain('attach');
    expect(home).not.toContain('hosts');
    expect(guest.map((item) => item.id)).not.toContain('return');
    expect(guest.find((item) => item.id === 'attach')?.label).toBe('挂到「木雅语」');
    expect(guest.map((item) => item.id)).toContain('hosts');
    expect(
      layerCommandItems({
        locale: 'zh-CN',
        layerId: 'tx',
        layers,
        links: [{ layerId: 'tr', hostLayerId: 'tx', isPreferred: true }],
        currentId: 'tx',
        drag,
        hosts: true,
      }).find((item) => item.id === 'return')?.disabledReason,
    ).toBe('已经在顶层');
  });

  it('numbers a copy when the base name is taken', () => {
    const layers = [{ id: 'tx', name: { zh: '转写' } }];
    expect(nextLayerName('转写', layers, 'zh-CN')).toBe('转写 2');
    expect(nextLayerName('译文', layers, 'zh-CN')).toBe('译文');
  });
});

it('creates a point layer without hosts', () => {
  expect(
    layerCreateParams({
      kind: 'point',
      label: '事件',
      manuscriptId: 'm',
      currentLayerId: null,
      layers: [{ id: 'tx', contentType: 'transcription', tierType: 'time-aligned', sortOrder: 0 }],
      links: [],
      deletedKeys: [],
    }),
  ).toMatchObject({
    key: 'pt-2',
    tierType: 'time-aligned',
    contentType: 'point',
    name: { zh: '事件' },
  });
});

it('creates an orthography only on the requested time owner and never falls back to the first layer', () => {
  const a = { id: 'a', contentType: 'transcription', tierType: 'time-aligned' };
  const b = { ...a, id: 'b' };
  const spelling = { id: 's', contentType: 'transcription', tierType: 'symbolic-association' };
  const base = {
    kind: 'orthography' as const,
    label: '拼音',
    manuscriptId: 'm',
    layers: [a, b, spelling],
    links: [{ layerId: 's', hostLayerId: 'b', isPreferred: true }],
    deletedKeys: [],
  };
  expect(layerCreateParams({ ...base, currentLayerId: 's' })).toMatchObject({
    tierType: 'symbolic-association',
    contentType: 'transcription',
    hosts: [{ hostLayerId: 'b', preferred: true }],
  });
  expect(() => layerCreateParams({ ...base, currentLayerId: null })).toThrow(
    'layer host is not a transcription layer',
  );
});

it('explains a missing layer language instead of a generic failure', () => {
  expect(layerErrorText('zh-CN', 'layer working language is missing')).toBe(
    '这篇文稿没有工作语言，不能新建翻译层。',
  );
  expect(layerErrorText('zh-CN', 'layer object language is missing')).toBe(
    '这篇文稿没有对象语言，不能新建这一层。',
  );
  expect(layerErrorText('zh-CN', 'default language is not a layer member')).toBe(
    '默认语言不在这一层的语言里。',
  );
  expect(layerErrorText('zh-CN', 'layer language is missing')).toBe('这一层还没有语言。');
});

it('explains the anchor deletion block and does not offer translation relations on an orthography', () => {
  const layers = [
    { id: 'ipa', name: { zh: 'IPA' }, contentType: 'transcription', tierType: 'time-aligned' },
    {
      id: 'spelling',
      name: { zh: '拼音' },
      contentType: 'transcription',
      tierType: 'symbolic-association',
    },
  ];
  const input = {
    locale: 'zh-CN' as const,
    layers,
    links: [{ layerId: 'spelling', hostLayerId: 'ipa', isPreferred: true }],
    currentId: 'ipa',
    hosts: true,
  };
  expect(
    layerCommandItems({ ...input, layerId: 'ipa' }).find((row) => row.id === 'delete')
      ?.disabledReason,
  ).toBe('有其他层共用此层的语段，无法删除。');
  const root = { ...layers[0]!, id: 'root' };
  const filtered = layerCommandItems({
    ...input,
    layerId: 'root',
    layers: [root],
    allLayers: [root, { ...layers[0]!, parentId: 'root' }, layers[1]!],
  });
  expect(filtered.find((item) => item.id === 'delete')?.disabledReason).toBe(
    '有其他层共用此层的语段，无法删除。',
  );
  for (const state of [
    { ...input, layerId: 'spelling' },
    { ...input, layerId: 'ipa', links: [], layers: layers.slice(0, 1) },
  ]) {
    expect(layerCommandItems(state).find((row) => row.id === 'delete')).toMatchObject({
      label: '删除',
    });
    expect(
      layerCommandItems(state).find((row) => row.id === 'delete')?.disabledReason,
    ).toBeUndefined();
  }
  expect(
    layerCommandItems({ ...input, layerId: 'spelling' }).some((row) => row.id === 'hosts'),
  ).toBe(false);
});
