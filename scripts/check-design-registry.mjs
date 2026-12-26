import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { checkCanvas, checkReferences, keyOf, validId } from './design-registry-evidence.mjs';

export const DESIGN_REGISTRY = 'design/jieyu-paper/design-registry.json';
const filled = (value) => typeof value === 'string' && value.trim().length > 0;
const nonempty = (list) => Array.isArray(list) && list.length > 0;

function indexFiles(files, failures) {
  const index = new Map();
  for (const file of files) {
    const { fileKey, roles, targetPageIds } = file ?? {};
    if (
      !filled(fileKey) ||
      !/^[\w-]+$/.test(fileKey) ||
      index.has(fileKey) ||
      !nonempty(roles) ||
      !roles.every((r) => ['system', 'current', 'demand', 'history'].includes(r)) ||
      new Set(roles).size !== roles.length ||
      (roles.includes('history') && roles.length !== 1) ||
      !nonempty(targetPageIds) ||
      !targetPageIds.every(validId) ||
      new Set(targetPageIds).size !== targetPageIds.length
    ) {
      failures.push('文件表 fileKey、用途或目标页非法或重复：' + fileKey);
      continue;
    }
    index.set(fileKey, file);
  }
  if ([...index.values()].filter((file) => file.roles.includes('system')).length !== 1)
    failures.push('必须指定唯一设计系统同步目标');
  return index;
}

function checkMoves(migrations, context, failures) {
  const { files, byScope, obsolete, expected } = context;
  const retired = new Set(obsolete);
  const moved = new Map();
  for (const m of migrations) {
    const { from, to, scope, batch, basis, readbackAt, evidence } = m ?? {};
    const source = keyOf(from),
      target = keyOf(to);
    if (
      ![batch, scope, basis, evidence, readbackAt].every(filled) ||
      !Number.isFinite(Date.parse(readbackAt)) ||
      Date.parse(readbackAt) > Date.now() + 60000 ||
      ![from, to].every((n) => files.has(n?.fileKey) && validId(n?.nodeId) && validId(n?.pageId)) ||
      files.get(from.fileKey).roles.includes('history') ||
      files.get(to.fileKey).roles.includes('history') ||
      !files.get(to.fileKey).targetPageIds.includes(to.pageId) ||
      source === target ||
      obsolete.has(source) ||
      expected.has(source)
    ) {
      failures.push('迁址记录无效或旧地址仍在使用：' + source);
      continue;
    }
    context.pages.set(target, to.pageId);
    moved.set(source, m);
    obsolete.add(source);
  }
  for (const [source, m] of moved) {
    const seen = new Set([source]);
    let target = keyOf(m.to);
    while (moved.has(target) && !seen.has(target) && moved.get(target).scope === m.scope) {
      seen.add(target);
      target = keyOf(moved.get(target).to);
    }
    if (!retired.has(target) && !byScope.get(m.scope)?.has(target))
      failures.push('迁址终点不属于原范围或存在循环：' + source);
  }
}

/** Scope uniqueness is global. Node identity is local to its file. */
export function checkDesignRegistry(registry, snapshot, sources = []) {
  const failures = [];
  if (
    registry?.schemaVersion !== 2 ||
    'fileKey' in registry ||
    !nonempty(registry.files) ||
    !nonempty(registry.entries) ||
    !Array.isArray(registry.retired) ||
    !Array.isArray(registry.migrations)
  )
    return ['设计台账须为 v2，包含 files、entries、retired 和 migrations，不再接受顶层 fileKey'];
  const files = indexFiles(registry.files, failures);
  const expected = new Set(),
    obsolete = new Set(),
    currentIds = new Set(),
    byScope = new Map();
  const context = { files, expected, obsolete, byScope, pages: new Map() };
  function register(ref, set) {
    const file = files.get(ref?.fileKey);
    const id = keyOf(ref);
    if (!file || !validId(ref?.nodeId) || file.roles.includes('history'))
      failures.push('文件未登记、历史文件或非法节点 ID：' + id);
    else set.add(id);
    return id;
  }
  for (const item of registry.entries) {
    const { scope, status, basis, nodes, question, resumeWhen } = item ?? {};
    if (
      !filled(scope) ||
      scope.trim() !== scope ||
      !['current', 'candidate', 'deferred', 'pending'].includes(status) ||
      !filled(basis) ||
      !nonempty(nodes) ||
      'nodeIds' in item
    ) {
      failures.push('设计条目不完整或夹带旧字段：' + scope);
      continue;
    }
    const ids = new Set(nodes.map((ref) => register(ref, expected)));
    if (ids.size !== nodes.length) failures.push('条目内节点重复：' + scope);
    if (status === 'current') {
      if (byScope.has(scope)) failures.push('现行范围重复：' + scope);
      byScope.set(scope, ids);
      for (const ref of nodes) {
        const roles = files.get(ref?.fileKey)?.roles ?? [];
        if (!roles.some((r) => r === 'current' || r === 'system'))
          failures.push('现行节点不能仅在需求文件：' + keyOf(ref));
        currentIds.add(keyOf(ref));
      }
    } else if (!filled(question) || !filled(resumeWhen))
      failures.push('候选／待决须写待决问题与恢复条件：' + scope);
  }
  for (const item of registry.retired) {
    if (
      !filled(item?.basis) ||
      !nonempty(item.nodes) ||
      'nodeIds' in item ||
      ('replacements' in item && !Array.isArray(item.replacements))
    ) {
      failures.push('清退条目须有明确依据与节点');
      continue;
    }
    for (const ref of item.nodes) {
      if (obsolete.has(keyOf(ref))) failures.push('重复清退节点：' + keyOf(ref));
      register(ref, obsolete);
    }
    for (const ref of item.replacements ?? []) {
      if (!files.has(ref?.fileKey) || !currentIds.has(keyOf(ref)) || !validId(ref?.nodeId))
        failures.push('替代目标不是登记的现行设计：' + keyOf(ref));
    }
  }
  if ('lastCleanup' in registry && !files.has(registry.lastCleanup?.fileKey))
    failures.push('清退记录缺少有效 fileKey');
  if ('sidebarColorReview' in registry) {
    const review = registry.sidebarColorReview;
    for (const name of ['board', 'reference', 'candidate', 'states']) {
      if (review && name + 'Id' in review) failures.push('侧栏复核含旧字段：' + name);
      register(review?.[name + 'Ref'], expected);
    }
  }
  for (const id of expected) if (obsolete.has(id)) failures.push('现行／候选引用已清退节点：' + id);
  checkMoves(registry.migrations, context, failures);
  checkReferences(sources, context, failures);
  if (snapshot !== undefined) checkCanvas(snapshot, context, failures);
  return failures;
}

// Read v1 only as historical evidence. A changed registry must always use v2.
export function checkRegistryTransition(previous, next) {
  const failures = [];
  const ids = (item) =>
    previous.schemaVersion === 2
      ? item.nodes.map(keyOf)
      : item.nodeIds.map((nodeId) => keyOf({ fileKey: previous.fileKey, nodeId }));
  const active = new Map();
  const review = new Map();
  for (const item of next.entries) {
    const nodes = item.nodes.map(keyOf);
    if (item.status === 'current') active.set(item.scope, new Set(nodes));
    if (item.status === 'pending') continue;
    if (!review.has(item.scope)) review.set(item.scope, new Set());
    for (const id of nodes) review.get(item.scope).add(id);
  }
  const retired = new Set(next.retired.flatMap((item) => item.nodes.map(keyOf)));
  const moved = new Map(next.migrations.map((m) => [keyOf(m.from), m]));
  for (const item of previous.entries) {
    if (item.status !== 'current' && item.status !== 'candidate') continue;
    const isDraft = item.status === 'candidate';
    const retained = (isDraft ? review : active).get(item.scope);
    for (const id of ids(item)) {
      if (!retained?.has(id) && !retired.has(id) && moved.get(id)?.scope !== item.scope)
        failures.push(
          (isDraft ? '原候选节点消失，返修须原位修改' : '原现行节点消失') +
            '，缺少原范围迁址映射或清退依据：' +
            id,
        );
    }
  }
  for (const item of previous.retired) {
    for (const id of ids(item)) if (!retired.has(id)) failures.push('遗漏既有清退记录：' + id);
  }
  for (const prior of previous.migrations ?? []) {
    const id = keyOf(prior.from);
    const now = moved.get(id);
    if (
      !now ||
      now.scope !== prior.scope ||
      keyOf(now.to) !== keyOf(prior.to) ||
      now.from.pageId !== prior.from.pageId ||
      now.to.pageId !== prior.to.pageId
    )
      failures.push('既有迁址映射丢失或变更：' + id);
  }
  return failures;
}

export function designRegistryFailures(root, snapshotPath, previous) {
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
    for (const name of ['design.md', 'requirements.md', 'tasks.md']) {
      const path = `docs/execution/specs/${dir.name}/${name}`;
      let text;
      try {
        text = readFileSync(join(root, path), 'utf8');
      } catch (error) {
        if (error.code === 'ENOENT') continue;
        throw error;
      }
      // Preserve historical prose in task logs. Explicit links are live navigation.
      sources.push({ path, text, linksOnly: true });
      if (name === 'design.md') {
        for (const section of text.matchAll(
          /^##\s+(?:\d+(?:\.\d+)*\.?\s+)?UI 精稿对照\s*\n([\s\S]*?)(?=^##\s|$(?![\s\S]))/gm,
        ))
          sources.push({ path, text: section[1] });
      }
    }
  }
  const failures = checkDesignRegistry(registry, snapshot, sources);
  if (!failures.length && previous) return checkRegistryTransition(previous, registry);
  return failures;
}
