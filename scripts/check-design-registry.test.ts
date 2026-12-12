import { describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs guard script without type declarations
import { checkDesignRegistry } from './check-design-registry.mjs';

const current = {
  scope: 'dialog/default',
  status: 'current',
  nodeIds: ['1:1'],
  basis: '用户确认当前表单',
};
const registry = {
  fileKey: 'va44BZLBUSYRQ7KoiO3PJw',
  entries: [current],
  retired: [{ nodeIds: ['2:1'], basis: '明确被 1:1 完整替代', replacements: ['1:1'] }],
};
const snapshot = {
  fileKey: registry.fileKey,
  capturedAt: new Date().toISOString(),
  scopeNodeIds: ['1:1', '2:1', '3:1'],
  nodeIds: ['1:1'],
  links: [],
};

describe('design registry and MCP readback', () => {
  it('accepts a unique current design after retirement and preserves undecided candidates', () => {
    expect(
      checkDesignRegistry(
        {
          ...registry,
          entries: [
            current,
            {
              scope: 'candidate',
              status: 'pending',
              nodeIds: ['3:1'],
              basis: '存量未找到明确决定',
              question: '采用还是否决？',
              resumeWhen: '用户裁决后结案',
            },
          ],
        },
        { ...snapshot, nodeIds: ['1:1', '3:1'] },
      ),
    ).toEqual([]);
  });

  it('rejects duplicate current scopes, retired references and unresolved closure', () => {
    expect(checkDesignRegistry({ ...registry, entries: [current, current] })).toContain(
      '现行范围重复：dialog/default',
    );
    expect(
      checkDesignRegistry(registry, undefined, [{ path: 'spec', text: 'Pixso `2:1`' }])[0],
    ).toContain('引用已清退');
    expect(
      checkDesignRegistry({ ...registry, entries: [{ ...current, status: 'deferred' }] })[0],
    ).toContain('恢复条件');
  });

  it('rejects a false deletion claim and dangling prototype/component links', () => {
    expect(checkDesignRegistry(registry, { ...snapshot, nodeIds: ['1:1', '2:1'] })[0]).toContain(
      '仍在工作文件',
    );
    expect(
      checkDesignRegistry(registry, { ...snapshot, links: [{ from: '1:1', to: '2:1' }] })[0],
    ).toContain('入链目标失效');
    expect(checkDesignRegistry(registry, { ...snapshot, nodeIds: [] })[0]).toContain(
      '不在本次画布',
    );
  });

  it('rejects missing link inventory, a wrong file and stale snapshots', () => {
    expect(checkDesignRegistry(registry, { ...snapshot, links: undefined })[0]).toContain('links');
    expect(checkDesignRegistry(registry, { ...snapshot, fileKey: 'other' })[0]).toContain(
      'fileKey',
    );
    expect(checkDesignRegistry(registry, { ...snapshot, capturedAt: '2020-01-01' })[0]).toContain(
      '24小时',
    );
    expect(checkDesignRegistry(registry, { ...snapshot, scopeNodeIds: ['1:1'] })[0]).toContain(
      '遗漏台账节点',
    );
  });
});
