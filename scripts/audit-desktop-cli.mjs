// Static inventory for planning. Never import this report as a runtime allowlist.
import { execFileSync } from 'node:child_process';
import { rendererSites, electronChannels, checkConsumers } from './cli-entrypoints.mjs';
import { baseline, report, summarize } from './cli-baseline.mjs';
import { checkGuide } from './cli-guide.mjs';
import ts from 'typescript';
import { readFileSync, writeFileSync } from 'node:fs';
import { checkDelivery } from './cli-delivery.mjs';
import assert from 'node:assert/strict';

const base = 'src/db/desktop/';
const registry = base + 'operationContract.ts';
const dispatcher = base + 'desktopCall.ts';
const history = JSON.parse(readFileSync('scripts/desktop-history-coverage.json', 'utf8'));
const program = ts.createProgram([registry, dispatcher, 'electron/preload.ts'], {
  strict: true,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  module: ts.ModuleKind.ESNext,
  target: ts.ScriptTarget.ESNext,
  skipLibCheck: true,
});
const checker = program.getTypeChecker();
function fields(file, name) {
  const source = program.getSourceFile(file);
  const decl = source.statements
    .filter(ts.isVariableStatement)
    .flatMap((s) => s.declarationList.declarations)
    .find((d) => d.name.getText(source) === name);
  let obj = decl.initializer;
  while (ts.isAsExpression(obj) || ts.isSatisfiesExpression(obj)) obj = obj.expression;
  return Object.fromEntries(
    checker
      .getTypeAtLocation(obj)
      .getProperties()
      .map((p) => [p.name, p.valueDeclaration]),
  );
}
const line = (p) => p.getSourceFile().getLineAndCharacterOfPosition(p.getStart()).line + 1;
const ops = fields(registry, 'desktopOperations');
const handlers = fields(dispatcher, 'operationHandlers');
const preload = fields('electron/preload.ts', 'desktop');
const keys = Object.keys(ops).sort();
assert.deepEqual(keys, Object.keys(history.methods).sort());
assert.deepEqual(keys, Object.keys(handlers).sort());
assert.deepEqual(Object.values(history.methods).flat().sort(), Object.keys(history.cases).sort());

// Literal references are leads for a manual reachability check, never proof of exposure.
const refs = new Map();
const files = execFileSync(
  'git',
  ['ls-files', '-z', 'src/pages', 'src/desktop', 'src/components', 'electron'],
  { encoding: 'utf8' },
).split('\0');
for (const file of files.filter(
  (f) =>
    !f.startsWith('src/desktop/cli/') &&
    /\.tsx?$/.test(f) &&
    !/(test|spec|stories|fixture|__tests__)\b/i.test(f),
)) {
  const code = readFileSync(file, 'utf8');
  for (const m of code.matchAll(/['"`]([a-zA-Z]+(?:\.[a-zA-Z]+)+)['"`]/g)) {
    if (!Object.hasOwn(ops, m[1])) continue;
    const locations = refs.get(m[1]) ?? [];
    locations.push(file + ':' + code.slice(0, m.index).split('\n').length);
    refs.set(m[1], locations);
  }
}
const clientFile = base + 'client.ts';
const client = ts.createSourceFile(
  clientFile,
  readFileSync(clientFile, 'utf8'),
  ts.ScriptTarget.Latest,
  true,
);
const calls = new Map();
const wrappers = new Map();
function collectCalls(node) {
  if (ts.isCallExpression(node))
    for (const arg of node.arguments) {
      if (!ts.isStringLiteral(arg) || !Object.hasOwn(ops, arg.text)) continue;
      const found = calls.get(arg.text) ?? [];
      found.push(node.expression.getText() + '@' + line(arg));
      calls.set(arg.text, found);
      let owner = node.parent;
      while (owner && !ts.isPropertyAssignment(owner) && !ts.isMethodDeclaration(owner))
        owner = owner.parent;
      if (owner) wrappers.set(arg.text, owner.name.getText());
    }
  ts.forEachChild(node, collectCalls);
}
collectCalls(client);

const { sites, files: modules } = await rendererSites(wrappers, keys);
function idEvidence(node) {
  const fn = checker.getTypeAtLocation(node).getProperty('check');
  const sig = checker.getTypeOfSymbolAtLocation(fn, node).getCallSignatures()[0];
  const input = checker.getReturnTypeOfSignature(sig);
  const parts = input.isUnion() ? input.types : [input];
  const flags = parts
    .map((t) => t.getProperty('operationId'))
    .map((p) => (!p ? '无' : p.flags & ts.SymbolFlags.Optional ? '选' : '必'));
  return [...new Set(flags)].join('/');
}
function lane(k, policy) {
  if (k === 'manuscripts.cancelSourceAlignment') return '会';
  if (
    [
      'recordings.attach',
      'recordings.detach',
      'recordings.createPair',
      'manuscripts.attachMedia',
      'manuscripts.detachMedia',
    ].includes(k)
  )
    return '宿';
  if (k === 'units.reorder') return '旧';
  if (['project.overview', 'exchange.exportJyt', 'exchange.exportJym'].includes(k)) return '并';
  if (/purge|migrateDefinition|completeSourceAlignment/i.test(k) && !/preview/i.test(k))
    return '险';
  if (
    /^(history\.|units\.(drop|redo|undo|prepareText)|.*Draft|.*LaneLocks)|^layers\.(setHeight|setStyle)/.test(
      k,
    )
  )
    return '会';
  if (/^(modelRuns\.|analysis\.(accept|submit)|recordings\.transcribe)/.test(k)) return '候';
  if (/(finishCleanup|redeliver|Reminder|\.reminder|^deletion\.)/.test(k)) return '内';
  if (
    /^(exchange\.|imports\.|project\.location|assets\.(preview$|releasePreview|import|reconnect|cancelImport|candidate|inspect)|recordings\.read|attachments\.(publish|read)|media\.(create|reregister)|manuscripts\.saveSourceAlignment)/.test(
      k,
    )
  )
    return '宿';
  if (policy === 'read') return '查';
  return '写';
}
const rows = keys.map((k) => {
  const p = ops[k],
    call = p.initializer;
  const output = call.typeArguments?.[2]?.getText().replace(/\s+/g, ' ') ?? '推断';
  const policy = call.arguments[0].text;
  assert.ok(policy, k);
  const branches = history.methods[k].map((id) => history.cases[id]);
  const evidence = branches
    .map((b) => b.branch + '·' + b.expectedPolicy + '·' + b.entry.replace('desktop:', ''))
    .join(' / ');
  return {
    k,
    policy,
    lane: lane(k, policy),
    id: idEvidence(p),
    contract: line(p),
    run: handlers[k].getSourceFile().fileName.split('/').pop() + ':' + line(handlers[k]),
    ref: calls.get(k)?.join(', ') ?? refs.get(k)?.[0] ?? '待追踪',
    output: '`' + output.replaceAll('`', '') + '`',
    trace: history.handlers[k],
    evidence,
    tests: [
      ...new Set(branches.map((b) => b.test.replace(base, '').replace('historyCoverage.', ''))),
    ].join(','),
  };
});
function group(a, f) {
  return Object.groupBy(a, f);
}
const count = (a, f) =>
  Object.fromEntries(Object.entries(group(a, f)).map(([k, v]) => [k, v.length]));
const lanes = ['查', '写', '会', '宿', '险', '候', '内', '旧', '并'];
const bridge = Object.entries(preload).map(([k, p]) => [
  k,
  line(p),
  [...p.getText().matchAll(/['"]((?:desktop|storage|skeleton):[\w-]+)['"]/g)].map((m) => m[1]),
]);
const ipc = electronChannels(files);
const hostKeys = [
  ...new Set([...ipc.keys(), ...Object.keys(history.entries), ...bridge.flatMap((b) => b[2])]),
].sort();
function host(k) {
  if (!k.startsWith('desktop:')) return '内部适配或探针，禁止透传';
  if (/help|workspace-view|cli-locale|history-menu|show-history|discard-close|flush-close/.test(k))
    return '界面与事件，保持应用内';
  if (/distribution/.test(k)) return '地图与网络，先审服务授权及隐私';
  if (/transcri|whisper/.test(k)) return '识别任务，5a 审核及取消';
  if (/source-alignment|project-center|recover/.test(k)) return '恢复或破坏性操作，专门审阅';
  if (/choose|asset|media|video|recording|exchange/.test(k))
    return '文件授权或媒体任务，设计受限替代入口';
  if (/creat|recent|startup/.test(k)) return '项目生命周期，独立身份与恢复合同';
  return '宿主协调，切片 4 转交，禁止任意 RPC';
}
const traces = JSON.parse(readFileSync('scripts/cli-traces.json', 'utf8'));
const hostLedger = JSON.parse(readFileSync('scripts/cli-host.json', 'utf8'));
assert.deepEqual(
  rows.filter((r) => r.ref === '待追踪').map((r) => r.k),
  Object.keys(traces).sort(),
);
const ledger = baseline({ history, sites, hostKeys, host: hostLedger, traces });
checkConsumers(ledger, modules);
checkGuide(ledger);
console.log(summarize(ledger));
const md = [
  report(ledger),
  '以下为技术库存，含待交付与内部方法，不计作额外业务任务。运行 `node scripts/audit-desktop-cli.mjs` 重建，追加 `--check` 比对。分类是保守分流提案，不授予权限。见 [设计](design.md) 与 [计划](tasks.md)。',
  '',
  '### 领域汇总',
  '',
  '|域|方法|' + lanes.join('|') + '|',
  '|---|---:|' + lanes.map(() => '---:').join('|') + '|',
  ...[...Object.entries(group(rows, (r) => r.k.split('.')[0])), ['合计', rows]].map(
    ([k, v]) =>
      '|' +
      [k, v.length, ...lanes.map((l) => v.filter((r) => r.lane === l).length)].join('|') +
      '|',
  ),
  '',
  '### 缺口与阶段图例',
  '',
  '- 查 → Q。核实纯读、稳定范围、字段裁剪与分页。写 → W。核实同事务回执、冲突与预演，不合格只转交。',
  '- 会 → S。依赖当前会话、草稿、历史或视图。宿 → F。依赖文件授权、本机位置、临时票据或文件交付。',
  '- 险 → H。永久清理、迁移、跨文件恢复，先保留人工处理。候 → A。模型任务或候选，核对来源与人工采纳。',
  '- 内 → I。清理、重投或提醒等内部步骤，随上层操作验证。旧 → I。仅兼容旧回执。并 → C。与首程已有部分业务重合，不另开同名底层 handler。',
  '',
  '### 逐方法证据',
  '',
  '全部方法目前均无通用独立 CLI 写、会话转交或 MCP 授权。并类仅概览摘要及整项目两种导出。doctor、diagnose 是独立聚合。任何读候选仍须逐字段审查，尤其是路径、草稿、消息与模型结果。分流规则按名称与策略初筛，业务资格以逐项测试为准。',
  '',
  '策略取自 spec。ID 取 check 返回类型顶层 operationId，必／选／无分别表示非可选、可选、未声明。联合分支以斜线分列。不代表运行时必填或已持久化。合同行对应 operationContract.ts，处理文件在 src/db/desktop/ 下。调用线索优先取 client.ts 调用参数中的方法字面量（函数@行号），其次为页面、组件、桌面模块和 Electron 非测试源码（排除 src/desktop/cli/）首个同名字面量，可能是类型或转发，动态调用会漏报。输出取 spec 第三个类型参数，不能代替运行时校验。处理链是历史台账摘要，前缀沿用原台账。场景按分支、预期历史策略、入口排列。测试列省略 src/db/desktop/ 和 historyCoverage. 前缀。',
  '',
  '|方法|分流|策略|ID|合同行|处理位置|调用线索|输出类型|处理链|历史场景|测试|',
  '|---|---|---|---|---:|---|---|---|---|---|---|',
  ...rows.map(
    (r) =>
      '|' +
      [
        r.k,
        r.lane,
        r.policy,
        r.id,
        r.contract,
        r.run,
        traces[r.k] ? '见 P0 归并证据' : r.ref,
        r.output,
        r.trace,
        r.evidence,
        r.tests,
      ]
        .map((v) => String(v).replaceAll('|', '&#124;'))
        .join('|') +
      '|',
  ),
  '',
  '### 宿主通道',
  '',
  '合并历史入口、preload 与 Electron 收发字面通道，按通道去重。当前均不直接暴露为外部命令。行号见 electron/preload.ts。无直接映射项需循委托、标志位或内部路径核实。',
  '',
  '|通道|桥接属性与行号|建议|登记路径|',
  '|---|---|---|---|',
  ...hostKeys.map(
    (k) =>
      '|' +
      [
        k,
        bridge
          .filter((b) => b[2].includes(k))
          .map((b) => b[0] + '@' + b[1])
          .join(', ') ||
          ipc.get(k) ||
          '间接',
        host(k),
        (history.entries[k] ?? '事件或通知').replaceAll('|', '／'),
      ].join('|') +
      '|',
  ),
  '',
  '其余桥接属性包括 ' +
    bridge
      .filter((b) => !b[2].length)
      .map((b) => b[0] + '@' + b[1])
      .join('、') +
    '。仅供应用内部使用。',
  '',
].join('\n');
const dest = 'docs/execution/specs/desktop-cli-contract-access/design.md';
const baseAt = process.argv.indexOf('--base');
if (baseAt >= 0) {
  const ref = process.argv[baseAt + 1];
  assert(
    ref && !ref.startsWith('-') && process.argv.includes('--check'),
    '--base requires a ref and --check',
  );
  const previous = execFileSync('git', ['show', ref + ':' + dest], {
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  });
  checkDelivery(previous.replaceAll('\r', ''), ledger);
}
const original = readFileSync(dest, 'utf8');
const marker = /<!-- cli-audit:start -->[\s\S]*?<!-- cli-audit:end -->/g;
assert.equal(original.match(marker)?.length, 1);
const updated = original.replace(
  marker,
  () => '<!-- cli-audit:start -->\n\n' + md + '\n<!-- cli-audit:end -->',
);
if (process.argv.includes('--check')) assert.ok(original === updated, 'matrix drift');
else if (original !== updated) writeFileSync(dest, updated);
console.log(
  calls.size,
  rows.length,
  Object.keys(history.cases).length,
  bridge.length,
  hostKeys.length,
  count(rows, (r) => r.policy),
  count(rows, (r) => r.id),
  count(rows, (r) => r.lane),
);
