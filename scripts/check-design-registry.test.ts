import { describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs guard script without type declarations
import { checkDesignRegistry, checkRegistryTransition } from './check-design-registry.mjs';

const a = 'va44BZLBUSYRQ7KoiO3PJw',
  b = 'other';
const ref = (nodeId: string, fileKey = a) => ({ nodeId, fileKey });
const system = { fileKey: a, roles: ['system', 'current'], targetPageIds: ['0:1'] };
const other = { fileKey: b, roles: ['current'], targetPageIds: ['0:2'] };
const current = {
  scope: 'dialog/default',
  status: 'current',
  nodes: [ref('1:1')],
  basis: '用户确认当前表单',
};
const retired = { nodes: [ref('2:1')], basis: '完整替代', replacements: [ref('1:1')] };
const registry = {
  schemaVersion: 2,
  files: [system],
  entries: [current],
  retired: [retired],
  migrations: [],
};
const part = {
  fileKey: a,
  capturedAt: new Date().toISOString(),
  scopeNodeIds: ['1:1', '2:1', '3:1'],
  nodeIds: ['1:1'],
  links: [],
};
const second = {
  ...part,
  fileKey: b,
  pageByNode: { '2:1': '0:2' },
  nodeIds: ['2:1'],
  links: [{ from: ref('2:1', b), to: ref('1:1') }],
};
const multi = {
  ...registry,
  files: [system, other],
  entries: [{ ...current, nodes: [ref('1:1'), ref('2:1', b)] }],
};
const snapshot = { files: [part, second] };
const move = {
  scope: current.scope,
  batch: 'pilot',
  basis: '已批准迁址',
  readbackAt: part.capturedAt,
  evidence: 'readback',
  from: { ...ref('3:1'), pageId: '0:1' },
  to: { ...ref('2:1', b), pageId: '0:2' },
};
const docs = (text: string) => [{ path: 'spec', text }];

describe('design registry v2', () => {
  it('accepts pending work and keeps its question, not a second current scope', () => {
    const pending = {
      ...current,
      status: 'pending',
      nodes: [ref('3:1')],
      question: '是否采用',
      resumeWhen: '用户确认',
    };
    expect(
      checkDesignRegistry(
        { ...registry, entries: [current, pending] },
        { files: [{ ...part, nodeIds: ['1:1', '3:1'] }] },
      ),
    ).toEqual([]);
    for (const status of ['candidate', 'deferred', 'pending'])
      expect(
        checkDesignRegistry({ ...registry, entries: [{ ...current, status }] }).join(),
      ).toContain('恢复条件');
  });
  it('resolves equal IDs independently and keeps scopes unique globally', () => {
    expect(checkDesignRegistry(multi, snapshot)).toEqual([]);
    expect(
      checkDesignRegistry({ ...multi, entries: [current, { ...current, nodes: [ref('2:1', b)] }] }),
    ).toContain('现行范围重复：dialog/default');
    expect(
      checkDesignRegistry({
        ...multi,
        retired: [{ ...retired, replacements: [ref('1:1', b)] }],
      }).join(),
    ).toContain('替代目标');
    expect(
      checkDesignRegistry({ ...multi, entries: [{ ...current, nodes: retired.nodes }] }).join(),
    ).toContain('已清退');
  });
  it('rejects malformed, historical and ambiguous inputs', () => {
    for (const change of [
      { fileKey: a },
      { schemaVersion: 1 },
      { files: [system, system] },
      { files: [other] },
      { files: [system, { ...other, roles: ['system'] }] },
      { files: [{ ...system, roles: ['history', 'system'] }] },
      { entries: [{ ...current, nodeIds: [] }] },
      { retired: [{ ...retired, nodeIds: [] }] },
      { retired: [{ ...retired, replacements: ['1:1'] }] },
      { entries: [{ ...current, nodes: [ref('1:1', b)] }] },
      { entries: [{ ...current, nodes: [ref('bad')] }] },
      { entries: [{ ...current, nodes: ['1:1'] }] },
      { lastCleanup: { fileKey: b } },
      { sidebarColorReview: { boardId: '1:1' } },
    ])
      expect(checkDesignRegistry({ ...registry, ...change })).not.toEqual([]);
    for (const roles of [['history'], ['demand']])
      expect(checkDesignRegistry({ ...multi, files: [system, { ...other, roles }] })).not.toEqual(
        [],
      );
  });
  it('checks document URLs, escaped IDs, explicit scope and legacy bare IDs', () => {
    const url = (key: string) =>
      'https://pixso.cn/app/editor/' + key + '?page-id=0%3A2&node-id=2%3A1';
    expect(checkDesignRegistry(registry, undefined, docs('Pixso `2:1`')).join()).toContain(
      '引用已清退',
    );
    expect(checkDesignRegistry(multi, undefined, docs(url(a))).join()).toContain('引用已清退');
    expect(checkDesignRegistry(multi, undefined, docs(url(b)))).toEqual([]);
    expect(checkDesignRegistry(multi, undefined, docs('<!-- pixso-file: other -->\n2:1'))).toEqual(
      [],
    );
    expect(
      checkDesignRegistry(multi, undefined, docs('<!-- pixso-file: other -->\n2:1\n\n2:1')),
    ).not.toEqual([]);
  });
  it('validates migration endpoints, evidence, old references and readback', () => {
    const moved = { ...multi, migrations: [move] };
    expect(checkDesignRegistry(moved, snapshot)).toEqual([]);
    expect(
      checkDesignRegistry(moved, undefined, docs('<!-- pixso-file: ' + a + ' --> 3:1')).join(),
    ).toContain('迁址');
    for (const change of [
      { scope: 'missing' },
      { evidence: '' },
      { readbackAt: 'invalid' },
      { from: ref('3:1') },
      { to: { ...move.to, pageId: '9:9' } },
      { to: { ...move.to, nodeId: '9:9' } },
      { from: { ...move.from, nodeId: '1:1' } },
    ])
      expect(checkDesignRegistry({ ...multi, migrations: [{ ...move, ...change }] })).not.toEqual(
        [],
      );
    expect(
      checkDesignRegistry(moved, {
        files: [{ ...part, scopeNodeIds: ['1:1', '2:1'] }, second],
      }).join(),
    ).toContain('遗漏');
    expect(
      checkDesignRegistry(moved, { files: [{ ...part, nodeIds: ['1:1', '3:1'] }, second] }).join(),
    ).toContain('仍在工作文件');
  });
  it('checks file coverage, fresh timestamps and node inventories separately', () => {
    for (const invalid of [
      null,
      part,
      { files: [part] },
      { files: [part, part, second] },
      { ...snapshot, fileKey: a },
    ])
      expect(checkDesignRegistry(multi, invalid)).not.toEqual([]);
    for (const [change, message] of [
      [{ links: undefined }, 'links'],
      [{ fileKey: 'missing' }, 'fileKey'],
      [{ capturedAt: '2020-01-01' }, '24小时'],
      [{ capturedAt: '2099-01-01' }, '24小时'],
      [{ scopeNodeIds: ['1:1'] }, '遗漏台账节点'],
      [{ nodeIds: ['1:1'] }, '不在本次画布'],
    ] as const)
      expect(
        checkDesignRegistry(multi, { files: [part, { ...second, ...change }] }).join(),
      ).toContain(message);
    expect(
      checkDesignRegistry(multi, { files: [{ ...part, nodeIds: ['1:1', '2:1'] }, second] }).join(),
    ).toContain('仍在工作文件');
  });
  it('rejects dangling and wrongly assigned incoming links', () => {
    for (const link of [
      { from: '1:1', to: '2:1' },
      { from: ref('2:1', b), to: ref('2:1') },
      { from: ref('1:1'), to: ref('2:1', b) },
      { from: ref('9:1', b), to: ref('1:1') },
    ]) {
      expect(
        checkDesignRegistry(multi, { files: [part, { ...second, links: [link] }] }).join(),
      ).toContain('入链');
    }
  });

  it('checks explicit links outside the UI section using snapshot identity and parent pages', () => {
    const source = (key: string, id: string, page: string) => [
      {
        path: 'design.md',
        linksOnly: true,
        text: 'https://pixso.cn/app/design/' + key + '?page-id=' + page + '&item-id=' + id,
      },
    ];
    const read = {
      files: [part, { ...second, nodeIds: ['2:1', '0:2'], scopeNodeIds: ['2:1', '0:2'] }],
    };
    expect(checkDesignRegistry(multi, read, source(b, '2%3A1', '0:2'))).toEqual([]);
    expect(checkDesignRegistry(multi, read, source(b, '1:1', '0:2')).join()).toContain(
      '不在本次画布',
    );
    expect(checkDesignRegistry(multi, read, source(b, '2:1', '0:1')).join()).toContain('父页');
    expect(checkDesignRegistry(multi, undefined, source(a, '2%3A1', '0:1')).join()).toContain(
      '已清退',
    );
  });
  it('allows a later retirement with evidence without dropping the migration trail', () => {
    const after = {
      ...multi,
      entries: [current],
      migrations: [move],
      retired: [retired, { ...retired, nodes: [move.to] }],
    };
    expect(
      checkDesignRegistry(after, { files: [part, { ...second, nodeIds: [], links: [] }] }),
    ).toEqual([]);
    expect(
      checkDesignRegistry(
        { ...multi, migrations: [move] },
        { files: [part, { ...second, pageByNode: {} }] },
      ).join(),
    ).toContain('父页');
  });

  it('keeps review frames in their original scope through revision and adoption', () => {
    const draft = {
      ...current,
      status: 'candidate',
      question: '间距是否合适',
      resumeWhen: '收到评审意见',
      nodes: [ref('3:1'), ref('3:2')],
    };
    const before = { ...registry, entries: [current, draft] };
    for (const change of [
      { nodes: [ref('3:1'), ref('4:2')] },
      { nodes: [ref('3:1'), ref('3:2', b)] },
      { scope: 'another' },
    ]) {
      const after = { ...before, entries: [current, { ...draft, ...change }] };
      expect(checkRegistryTransition(before, after).join()).toContain('3:2');
    }
    expect(checkRegistryTransition(before, registry).join()).toContain('原候选节点');
    for (const status of ['candidate', 'deferred']) {
      const revised = { ...draft, status, nodes: [...draft.nodes, ref('3:3')] };
      expect(checkRegistryTransition(before, { ...before, entries: [current, revised] })).toEqual(
        [],
      );
    }
    const adopted = {
      ...registry,
      entries: [{ ...current, nodes: [...current.nodes, ref('3:1')] }],
      retired: [...registry.retired, { nodes: [ref('3:2')], basis: '定稿清退对照态' }],
    };
    expect(checkRegistryTransition(before, adopted)).toEqual([]);
  });

  it('requires a migration or retirement when a current node leaves the registry', () => {
    const old = { ...registry, entries: [{ ...current, nodes: [ref('3:1')] }] };
    const moved = { ...multi, migrations: [move] };
    const previous = {
      fileKey: a,
      entries: [{ ...current, nodeIds: ['3:1'] }],
      retired: [{ nodeIds: ['2:1'] }],
    };
    for (const base of [old, previous]) {
      expect(checkRegistryTransition(base, multi).join()).toContain('缺少原范围迁址映射');
      expect(checkRegistryTransition(base, moved)).toEqual([]);
      expect(
        checkRegistryTransition(base, {
          ...multi,
          retired: [retired, { ...retired, nodes: [ref('3:1')] }],
        }),
      ).toEqual([]);
    }
    expect(checkRegistryTransition(moved, multi).join()).toContain('既有迁址映射');
    expect(checkRegistryTransition(old, { ...old, retired: [] }).join()).toContain('遗漏既有清退');
  });

  it('does not let another scope or status replace a current record silently', () => {
    for (const change of [
      { scope: 'another' },
      { status: 'pending', question: '是否采用', resumeWhen: '确认后' },
    ]) {
      const next = { ...registry, entries: [{ ...current, ...change }] };
      expect(checkRegistryTransition(registry, next).join()).toContain('缺少原范围迁址映射');
    }
  });
});
