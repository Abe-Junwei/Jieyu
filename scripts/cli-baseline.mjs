import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { exclusions } from './cli-exclusions.mjs';
import { outcomes } from './cli-results.mjs';

const queryProof = 'src/desktop/cli/formalQuery.test.ts';
const queryTasks = [
  'manuscripts.list',
  'layers.list',
  'units.list',
  'speakers.list',
  'speakers.list/roster',
];
const detailTasks = [
  'project.get',
  'project.metadata.get',
  'manuscripts.metadata.get',
  'layers.metadata.get',
  'units.record.get',
];
const filteredTasks = [
  'assets.catalog',
  'assets.get',
  'assets.manuscriptAttachments',
  'assets.reminders',
  'assets.targets',
  'assets.uses',
  'participants.detail',
  'participants.directory',
  'customFields.listDefinitions',
  'customFields.searchReferences',
  'fieldwork.read',
];
const languageTasks = [
  'catalog.getLanguage#existing',
  'catalog.listLanguages',
  'orthographies.list',
  'bridges.list',
  'metadata.languageUses',
  'metadata.languageRemoval',
  'layers.listLanguageMembers',
  'layers.listLinks',
  'layers.conversionOptions',
  'units.language.get',
];
const mediaTasks = [
  'notes.list',
  'points.list',
  'media.list',
  'recordings.list',
  'recordings.listTargets',
  'recordings.planTranscription',
  'notes.list/body',
];
const presetTasks = [
  'material.options',
  'naming.list',
  'naming.preview',
  'naming.previewManuscript',
  'project.overview',
];
const queryProofs = new Map();
for (const [tasks, proof] of [
  [
    ['layers.listLaneLocks', 'units.previewFrameEdges', 'manuscripts.readSourceAlignment'],
    'src/desktop/cli/workspaceQuery.test.ts',
  ],
  [['layers.previewConversion'], 'src/desktop/cli/conversionCommand.test.ts'],
  [queryTasks, queryProof],
  [detailTasks, 'src/desktop/cli/detailQuery.test.ts'],
  [filteredTasks, 'src/desktop/cli/filteredQuery.test.ts'],
  [mediaTasks, 'src/desktop/cli/mediaQuery.test.ts'],
  [presetTasks, 'src/desktop/cli/presetQuery.test.ts'],
  [languageTasks, 'src/desktop/cli/languageQuery.test.ts'],
]) {
  for (const task of tasks) {
    assert(!queryProofs.has(task), 'duplicate P3 task ' + task);
    queryProofs.set(task, proof);
  }
}
const hostProofs = new Map([
  ['center.recycle', 'src/desktop/cli/deviceQuery.test.ts'],
  ['center.backups', 'src/desktop/cli/deviceQuery.test.ts'],
  ['recent.list', 'src/desktop/cli/deviceQuery.test.ts'],
  ['map.basemapSummary', 'src/desktop/cli/deviceQuery.test.ts'],
  ['map.providerSummary', 'src/desktop/cli/deviceQuery.test.ts'],

  ['creation.catalog', 'src/desktop/cli/hostQuery.test.ts'],
  ['workspace.filterSegments', 'src/desktop/cli/hostQuery.test.ts'],
]);
const writeProofs = new Map([
  ['layers.create', 'src/desktop/cli/layerCreateWrite.test.ts'],
  ['layers.setHosts', 'src/desktop/cli/hostsWrite.test.ts'],
  ['layers.clearHosts', 'src/desktop/cli/hostsWrite.test.ts'],
  ['layers.place', 'src/desktop/cli/hostsWrite.test.ts'],
  ['layers.replaceLaneLocks', 'src/desktop/cli/laneWrite.test.ts'],
  ['layers.clearLaneLocks', 'src/desktop/cli/laneWrite.test.ts'],

  ['assets.reminder', 'src/desktop/cli/reminderWrite.test.ts'],
  ['assets.patch#shared', 'src/desktop/cli/assetWrite.test.ts'],
  ['assets.patch#roster', 'src/desktop/cli/assetWrite.test.ts'],
  ['notes.editUnits#batch', 'src/desktop/cli/textNotesWrite.test.ts'],
  ['notes.editUnits#batch/body', 'src/desktop/cli/textNotesWrite.test.ts'],
  ['notes.editUnits#batch/bodies', 'src/desktop/cli/textNotesWrite.test.ts'],
  ['notes.editUnits#update', 'src/desktop/cli/textNotesWrite.test.ts'],

  ['project.metadata.update#membership/general', 'src/desktop/cli/metadataWrite.test.ts'],
  ['manuscripts.metadata.update#title', 'src/desktop/cli/metadataWrite.test.ts'],
  ['layers.metadata.update', 'src/desktop/cli/metadataWrite.test.ts'],
  ['orthographies.create', 'src/desktop/cli/catalogWrite.test.ts'],
  ['orthographies.update', 'src/desktop/cli/catalogWrite.test.ts'],
  ['bridges.create', 'src/desktop/cli/catalogWrite.test.ts'],
  ['bridges.update', 'src/desktop/cli/catalogWrite.test.ts'],
  ['assets.link', 'src/desktop/cli/assetWrite.test.ts'],
  ['assets.patch#languages', 'src/desktop/cli/assetWrite.test.ts'],

  ['units.record.update', 'src/desktop/cli/recordWrite.test.ts'],
  ['units.language.mark', 'src/desktop/cli/languageWrite.test.ts'],
  ['units.clearSourceRangeReview', 'src/desktop/cli/rangeReviewWrite.test.ts'],

  ['units.setSkipProcessing', 'src/desktop/cli/unitFlagsWrite.test.ts'],
  ['units.setManySkipProcessing', 'src/desktop/cli/unitFlagsWrite.test.ts'],
  ['units.setCertainty', 'src/desktop/cli/unitFlagsWrite.test.ts'],

  ['points.create', 'src/desktop/cli/pointWrite.test.ts'],
  ['points.move', 'src/desktop/cli/pointWrite.test.ts'],
  ['points.updateLabel', 'src/desktop/cli/pointWrite.test.ts'],
  ['notes.create', 'src/desktop/cli/noteWrite.test.ts'],
  ['notes.update', 'src/desktop/cli/noteWrite.test.ts'],
  ['naming.edit#create', 'src/desktop/cli/namingWrite.test.ts'],
  ['naming.edit#update', 'src/desktop/cli/namingWrite.test.ts'],
  ['layers.rename', 'src/desktop/cli/namingWrite.test.ts'],
  ['participants.save#create', 'src/desktop/cli/participantCreate.test.ts'],
]);
const verified = [
  ...hostProofs.keys(),
  ...writeProofs.keys(),
  ...queryProofs.keys(),
  'cli.inspect',
  'cli.doctor',
  'cli.diagnosePreview',
  'cli.diagnoseWrite',
  'cli.exportJyt',
  'cli.exportJym',
];
// Explicit delivery decisions, never inferred from the method prefix or route.
const planned = {
  slice2: '切片 2 标注与分析',
  slice3: '切片 3 词典及词条附件',
  slice4: '切片 4 语料检索',
};
const gates = {
  P2: '独立写待验',
  P3: '查询待范围、版本及字段裁剪',
  P4: '写者转交或会话状态未接入',
  P5: '需文件授权或跨资源恢复',
  restricted: 'P5 须桌面独立确认',
};
const text = (v) => String(v).replaceAll('|', '&#124;').replaceAll('\n', ' ');
const table = (...cells) => '|' + cells.map(text).join('|') + '|';

export function baseline({
  history,
  sites,
  hostKeys,
  host,
  traces,
  decisions = outcomes,
  excluded = exclusions,
}) {
  const witnesses = new Map();
  for (const [method, ids] of Object.entries(history.methods)) {
    for (const id of ids) {
      const c = history.cases[id];
      assert.equal(c.method, method);
      const key = ids.length === 1 ? method : method + '#' + c.branch;
      assert(!witnesses.has(key), 'duplicate branch ' + key);
      witnesses.set(key, c);
    }
  }
  const rows = [],
    seen = new Set(),
    labels = new Set(),
    mapped = new Map();
  function add(id, label, status, evidence) {
    if (Object.hasOwn(planned, status)) {
      assert(evidence, 'missing planned evidence ' + id);
      evidence = planned[status] + ' · ' + evidence;
      status = 'planned';
    } else assert(status !== 'planned', 'missing delivery slice ' + id);
    assert(
      id &&
        label &&
        evidence &&
        ['excluded', 'gap', 'covered', 'restricted', 'planned'].includes(status),
      'invalid task ' + id,
    );
    assert(!seen.has(id), 'duplicate id ' + id);
    seen.add(id);
    if (status !== 'excluded') {
      assert(!labels.has(label), 'duplicate result ' + label);
      labels.add(label);
    }
    assert.equal(status === 'covered', verified.includes(id), 'invalid CLI claim ' + id);
    rows.push({ id, label, status, evidence, domain: id.split('.')[0] });
  }
  function reference(id, isTask) {
    const [key] = id.split('/');
    const c = witnesses.get(key);
    assert(c, 'unknown branch ' + key);
    assert(!mapped.has(key) || (mapped.get(key) && isTask), 'conflicting decision ' + key);
    mapped.set(key, isTask);
    const locations = sites.get(c.method) ?? [];
    const location = locations.filter(
      (p) => !/(transcriptionViewMethods|desktopTranscriptionViewHost)\./.test(p),
    );
    if (isTask) assert(location.length, 'missing renderer site ' + id);
    return [
      (location.join('、') || locations[0]) ?? '仅合同线索',
      c.branch,
      c.entry,
      c.test.split('/').pop(),
    ].join(' · ');
  }
  let phase;
  for (const line of decisions.trim().split('\n')) {
    if (Object.hasOwn(gates, line) || Object.hasOwn(planned, line)) {
      phase = line;
      continue;
    }
    const [id, ...words] = line.split(' ');
    const label = words.join(' ');
    assert(phase && label, 'unclassified ' + line);
    if (writeProofs.has(id)) {
      const proof = writeProofs.get(id);
      assert(phase === 'P2' && existsSync(proof), 'missing P2 evidence ' + id);
      add(id, label, 'covered', 'P2 · ' + proof + ' · ' + reference(id, true));
      continue;
    }
    const proof = queryProofs.get(id);
    if (proof) {
      assert(phase === 'P3' && existsSync(proof), 'missing P3 evidence ' + id);
      add(id, label, 'covered', 'P3 · ' + proof + ' · ' + reference(id, true));
      continue;
    }
    if (Object.hasOwn(planned, phase)) {
      add(id, label, phase, reference(id, true));
      continue;
    }
    add(
      id,
      label,
      phase === 'restricted' ? 'restricted' : 'gap',
      (phase === 'restricted' ? '' : phase + ' ') + gates[phase] + ' · ' + reference(id, true),
    );
  }
  for (const [reason, keys] of [...excluded, ...Object.entries(traces).map(([k, v]) => [v, k])]) {
    for (const key of keys.split(' ')) add(key, reason, 'excluded', reference(key, false));
  }
  const missing = [...witnesses.keys()].filter((k) => !mapped.has(k));
  assert.deepEqual(missing, [], 'unmapped ' + missing.join(','));
  const channels = new Set();
  for (const [id, label, status, refs, proof] of host) {
    for (const channel of refs) channels.add(channel);
    assert(existsSync(proof.split(' ')[0]), 'missing host source ' + id);
    if (status === 'covered') {
      const testPath = proof.match(/src\/desktop\/cli\/[\w.]+\.test\.ts/)?.[0];
      const expected = hostProofs.get(id);
      assert(
        testPath &&
          existsSync(testPath) &&
          (expected ? expected === testPath : proof.includes('#858')),
        'missing CLI proof',
      );
    }
    add(id, label, status, proof + (refs.length ? ' · ' + refs.join('、') : ''));
  }
  assert.deepEqual([...channels].sort(), hostKeys, 'host channel drift');
  assert(
    verified.every((k) => seen.has(k)),
    'missing CLI result',
  );
  return rows;
}

export function summarize(rows) {
  const count = (status) => rows.filter((r) => r.status === status).length;
  const covered = count('covered');
  const total = covered + count('restricted') + count('gap');
  assert.equal(
    total + count('planned') + count('excluded'),
    rows.length,
    'unclassified delivery status',
  );
  return {
    total,
    covered,
    restricted: count('restricted'),
    gap: count('gap'),
    planned: count('planned'),
    excluded: count('excluded'),
    rate: total ? ((100 * covered) / total).toFixed(2) + '%' : '—',
  };
}

export function report(rows) {
  const gui = summarize(rows.filter((r) => r.domain !== 'cli'));
  const domains = Object.entries(Object.groupBy(rows, (r) => r.domain)).sort(([a], [b]) =>
    a.localeCompare(b, 'en'),
  );
  const sections = {
    covered: '已验收',
    restricted: '受限待验',
    gap: '普通缺口',
    planned: '待随模块交付',
    excluded: '归并与排除',
  };
  return [
    '### P0 业务结果基线',
    '',
    `正式图形界面任务中，具备完整同结果 CLI 证据的有 ${gui.covered}/${gui.total}（${gui.rate}）。首程命令的独有或局部结果单列在 cli 域。下表合计为桌面产品全部入口的可程序化率。inspect 只读数量，不能顶替完整仪表盘。旧交换面板不算正式图形入口。`,
    '',
    '以 e827d5c25 校准。分子只计有 CLI 对等验收证据的结果。分母为已验收、普通缺口和受限待验之和。待随模块交付、归并与排除均不进分母，无当前任务的域显示 —。场景或通道未映射、同名结果重复或纳入任务缺少入口线索时审计失败，不发布新比率。归并与排除列按证据条目计。',
    '',
    '|域|已验收|应覆盖|普通缺口|受限待验|待随模块交付|归并与排除|未映射|覆盖率|',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...[...domains, ['合计', rows]].map(([domain, items]) => {
      const s = summarize(items);
      return table(
        domain,
        s.covered,
        s.total,
        s.gap,
        s.restricted,
        s.planned,
        s.excluded,
        0,
        s.rate,
      );
    }),
    '',
    '任务 ID 的 # 表示历史场景，/ 表示同一合同下额外核对的界面结果。渲染进程位置仅为入口线索，按方法回查下方合同、处理链与测试。P2 允许单个说话人和完整普通人员独立新增，以及标记点新增、移动和改标签，片段笔记及命名预设创建与更新、层重命名，以及单条和批量跳过处理、片段文本确定性、片段记录、文本语言标记和解除来源范围待核标记。另支持项目和文稿基本信息、层元数据、自建正字法与生效表映射的创建和更新、资料关联、语言、共享信息、人员和回收提醒已阅确认，以及批量片段和层内文本笔记、单条文本笔记更新。层支持创建、同级排序、设置和解除依附、按说话人设置和解除轨道锁。P3 首批开放文稿、层、片段、说话人目录与成员，第二批开放项目身份、项目／文稿／层元数据和片段记录，第三批开放人员、资料、田野记录和自定义字段查询，第四批开放语言、正字法、转换方案和层关联查询，第五批开放片段与文本笔记、时间标记点、媒体和口述录音查询，第六批开放材料术语、命名预设与预览、项目完整概览。第七批开放轨道锁、帧边界、来源对齐与转换预览。补齐安装目录候选和文稿片段筛选。另验收设备连接摘要、最近项目、回收站与备份查询。同意和证明分支另计。',
    '',
    ...Object.entries(sections).flatMap(([status, title]) => [
      '#### ' + title,
      '',
      '|ID|业务结果或归并原因|依据与依赖|',
      '|---|---|---|',
      ...rows.filter((r) => r.status === status).map((r) => table(r.id, r.label, r.evidence)),
      '',
    ]),
  ].join('\n');
}
