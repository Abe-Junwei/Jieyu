import { expect, it } from 'vitest';
import { languageDisplayNames, type LanguageDisplay } from './languageDisplay';

const node = (id: string, label: string, parentId: string | null = null) => ({
  id,
  label,
  parentId,
});
const nodes = [
  node('root', '卡朗语'),
  node('valley', '河谷话', 'root'),
  node('bridge', '石桥话', 'valley'),
  node('ferry', '渡口话', 'valley'),
  node('hill', '高地话', 'root'),
  node('hill-bridge', '石桥话', 'hill'),
];
const names = (ids: string[], displays: LanguageDisplay[] = [], directory = nodes) =>
  Object.fromEntries(
    languageDisplayNames(directory, displays, ids, (name, detail) => `${name}（${detail}）`),
  );
const custom = (languageId: string, customValue: string): LanguageDisplay => ({
  languageId,
  mode: 'custom',
  customValue,
});

it('names each language after its own node when nothing is configured', () => {
  expect(names(['root'])).toEqual({ root: '卡朗语' });
  expect(names(['valley'])).toEqual({ valley: '河谷话' });
  expect(names(['bridge'])).toEqual({ bridge: '石桥话' });
});

it('joins registered names in path mode and never reuses an ancestor display name', () => {
  expect(
    names(
      ['bridge'],
      [custom('root', '自定义根'), { languageId: 'bridge', mode: 'path', customValue: null }],
    ),
  ).toEqual({ bridge: '卡朗语 › 河谷话 › 石桥话' });
  expect(names(['valley'], [custom('root', '自定义根')])).toEqual({ valley: '河谷话' });
});

it('adds the shortest registered path only between languages shown together', () => {
  expect(names(['valley', 'hill'])).toEqual({ valley: '河谷话', hill: '高地话' });
  expect(names(['bridge', 'ferry'])).toEqual({ bridge: '石桥话', ferry: '渡口话' });
  expect(names(['bridge', 'hill-bridge'])).toEqual({
    bridge: '石桥话（河谷话）',
    'hill-bridge': '石桥话（高地话）',
  });
  expect(names(['root', 'bridge'])).toEqual({ root: '卡朗语', bridge: '石桥话' });
  expect(names(['bridge', 'bridge'])).toEqual({ bridge: '石桥话' });
});

it('disambiguates repeated custom names without touching a unique one', () => {
  expect(
    names(
      ['bridge', 'ferry', 'hill'],
      [custom('bridge', '我的话'), custom('ferry', '我的话'), custom('hill', '山上话')],
    ),
  ).toEqual({ bridge: '我的话（石桥话）', ferry: '我的话（渡口话）', hill: '山上话' });
});

it('uses codes and then a short id when registered paths are identical', () => {
  const twins = [
    { ...node('language-a1', '同名语'), iso6393: 'qaa' },
    { ...node('language-b2', '同名语'), iso6393: 'qab' },
    node('language-c3', '同名语'),
    node('language-c4', '同名语'),
  ];
  const result = names(
    twins.map((row) => row.id),
    [],
    twins,
  );
  expect(result['language-a1']).toBe('同名语 · qaa');
  expect(result['language-b2']).toBe('同名语 · qab');
  expect(new Set(Object.values(result)).size).toBe(4);
  expect(result['language-c3']).toContain('#language-c3');
});

it('keeps names unique when a custom name imitates a generated one', () => {
  const result = names(['bridge', 'ferry', 'hill'], [custom('hill', '卡朗语（石桥话）')]);
  expect(new Set(Object.values(result)).size).toBe(3);
});

it('finishes when ids differ only by case or width', () => {
  for (const ids of [
    ['Lang-A', 'lang-a'],
    ['ＬＡＮＧ', 'LANG'],
  ]) {
    const twins = ids.map((id) => node(id, '同名语'));
    expect(new Set(Object.values(names(ids, [], twins))).size).toBe(2);
  }
});

it('lengthens the short id when names differ only by case', () => {
  expect(
    names(['language-1', 'language-2'], [], [node('language-1', 'Foo'), node('language-2', 'foo')]),
  ).toEqual({
    'language-1': 'Foo · #language-1',
    'language-2': 'foo · #language-2',
  });
});

it('leaves out unknown languages and survives a parent cycle', () => {
  expect(names(['absent'])).toEqual({});
  const loop = [node('a', '甲', 'b'), node('b', '乙', 'a')];
  expect(names(['a'], [], loop)).toEqual({ a: '甲' });
});
