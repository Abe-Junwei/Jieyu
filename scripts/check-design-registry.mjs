import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const DESIGN_REGISTRY = 'design/jieyu-paper/design-registry.json';

/** Checks declared scopes; semantic overlap and evidence quality still require review. */
export function checkDesignRegistry(registry, snapshot, sources = []) {
  const failures = [];
  if (registry.fileKey !== 'va44BZLBUSYRQ7KoiO3PJw') failures.push('设计台账 fileKey 不匹配');
  if (
    !Array.isArray(registry.entries) ||
    !registry.entries.length ||
    !Array.isArray(registry.retired)
  ) {
    return [...failures, '设计台账必须包含非空 entries 与 retired 清单'];
  }
  const currentScopes = new Set();
  const retired = new Set((registry.retired ?? []).flatMap((item) => item.nodeIds));
  const currentIds = new Set(
    registry.entries.filter((item) => item.status === 'current').flatMap((item) => item.nodeIds),
  );
  for (const item of registry.entries ?? []) {
    if (
      !item.scope ||
      !['current', 'candidate', 'deferred', 'pending'].includes(item.status) ||
      !item.basis?.trim() ||
      !item.nodeIds?.length
    ) {
      failures.push(`设计条目不完整：${item.scope ?? 'unknown'}`);
      continue;
    }
    if (item.status === 'current') {
      if (currentScopes.has(item.scope)) failures.push(`现行范围重复：${item.scope}`);
      currentScopes.add(item.scope);
    } else if (!item.question?.trim() || !item.resumeWhen?.trim()) {
      failures.push(`候选／待决须写待决问题与恢复条件：${item.scope}`);
    }
    for (const id of item.nodeIds) {
      if (!/^\d+:\d+$/.test(id)) failures.push(`非法节点 ID：${id}`);
      if (retired.has(id)) failures.push(`现行／候选引用已清退节点：${id}`);
    }
  }
  for (const item of registry.retired ?? []) {
    if (!item.basis?.trim() || !item.nodeIds?.length) failures.push('清退条目须有明确依据与节点');
    for (const id of item.replacements ?? []) {
      if (retired.has(id)) failures.push(`替代目标也已清退：${id}`);
      if (!currentIds.has(id)) failures.push(`替代目标不是登记的现行设计：${id}`);
    }
  }
  for (const { path, text } of sources) {
    // Only design authority and UI sections are supplied, never immutable decision history.
    for (const match of text.matchAll(/(?<![\d:])\d+:\d+(?![\d:])/g)) {
      if (retired.has(match[0])) failures.push(`${path}: 设计依据仍引用已清退节点 ${match[0]}`);
    }
  }
  if (snapshot) {
    if (snapshot.fileKey !== registry.fileKey) failures.push('MCP 快照 fileKey 不匹配');
    const age = Date.now() - Date.parse(snapshot.capturedAt);
    if (!Number.isFinite(age) || age < -60_000 || age > 24 * 60 * 60_000)
      failures.push('MCP 快照须为本次盘点（24小时内）');
    if (
      !Array.isArray(snapshot.nodeIds) ||
      !Array.isArray(snapshot.links) ||
      !Array.isArray(snapshot.scopeNodeIds)
    ) {
      failures.push('MCP 快照缺少 nodeIds、scopeNodeIds 或 links，不能证明已读取节点与入链');
      return failures;
    }
    const live = new Set(snapshot.nodeIds);
    const expected = (registry.entries ?? [])
      .flatMap((item) => item.nodeIds)
      .concat((registry.retired ?? []).flatMap((item) => item.replacements ?? []));
    const covered = new Set(snapshot.scopeNodeIds);
    for (const id of new Set([...expected, ...retired])) {
      if (!covered.has(id)) failures.push(`MCP 盘点范围遗漏台账节点：${id}`);
    }
    for (const id of new Set(expected))
      if (!live.has(id)) failures.push(`台账节点不在本次画布：${id}`);
    for (const id of retired) if (live.has(id)) failures.push(`已清退节点仍在工作文件：${id}`);
    for (const link of snapshot.links) {
      if (!live.has(link.to) || retired.has(link.to))
        failures.push(`画布入链目标失效：${link.from} → ${link.to}`);
    }
  }
  return failures;
}

export function designRegistryFailures(root, snapshotPath) {
  const registry = JSON.parse(readFileSync(join(root, DESIGN_REGISTRY), 'utf8'));
  const snapshot = snapshotPath ? JSON.parse(readFileSync(snapshotPath, 'utf8')) : undefined;
  const sources = [
    {
      path: 'design/jieyu-paper/DESIGN.md',
      text: readFileSync(join(root, 'design/jieyu-paper/DESIGN.md'), 'utf8'),
    },
  ];
  for (const dir of readdirSync(join(root, 'docs/execution/specs'), { withFileTypes: true })) {
    if (!dir.isDirectory() || dir.name === '_template') continue;
    const path = `docs/execution/specs/${dir.name}/design.md`;
    let text;
    try {
      text = readFileSync(join(root, path), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    const section = text.match(
      /^##\s+(?:\d+(?:\.\d+)*\.?\s+)?UI 精稿对照\s*\n([\s\S]*?)(?=^##\s|$(?![\s\S]))/m,
    )?.[1];
    if (section) sources.push({ path, text: section });
  }
  return checkDesignRegistry(registry, snapshot, sources);
}
