---
title: 转写片段搜索与筛选 requirements
doc_type: execution-spec-requirements
status: active
owner: repo
last_reviewed: 2026-12-01
source_of_truth: desktop-segment-search-filter-spec
---

# Requirements — 转写片段搜索与筛选

## 1. What & Why

- **要做什么**：右侧上下文栏「片段」区加入搜索与筛选。可按层搜索语段正文，并按说话人、确定度（当前层）、有无备注过滤。结果同时作用于片段列表和主区各层轨道。
- **为什么现在做**：长文稿里只能按说话人筛，找不到某句话或某类待核对段。说话人目录单占一区，且藏在批量编辑开关后。
- **不做什么**：不做正则、全词或模糊匹配；不按机器置信度 `confidence` 筛；不保存筛选条件；不做跨文稿搜索；不改语段数据结构。

## 2. 用户场景

1. 转写者在「所有层」里搜「老人」，命中藏在汉语译文层的段也能找到，行内多显示一行「汉语 · …老人…」。
2. 核对者勾选「说话人 A」和「不理解」，逐条改。改完说话人的段不会立刻消失，而是标「已不符合」；点刷新后才重算。
3. 选中独立切分层（如国际音标）时，正文只显示这一层，其他层隐藏。

## 3. 验收标准

- [ ] 层选择默认「所有层」，覆盖主层、依附层和全部独立切分层；手动选择时可多选依附层，独立切分层只能单选，与其他层互斥。搜索为子串、忽略大小写、NFKC 归一，命中高亮，所选范围内任一层命中即算。
- [ ] 「所有层」下只在独立切分层命中的段也能找到：列表按切分分组（主层在前），组头显示层名和命中数；「命中/总数」合计全部切分；点行定位到该层轨道上的该段。
- [ ] 高亮、摘要和预览都落在原文的正确位置，含连字展开（如 `ﬃ`）、组合字符和全角字符。
- [ ] 选了备注条件时，第一次读取成功前不应用条件；读取中或失败时显示状态，失败可重试，成功后才生成结果。已经生成结果后，再次读取失败保留原结果和可写范围，恢复后不自动更换成员。
- [ ] 条件之间 AND，同一条件内多选 OR；空选等于不限。
- [ ] 确定度读所选层的 `self_certainty`：确定 / 不确定 / 不理解 / 未标记。选多层时任一层符合即算。
- [ ] 备注只分有 / 无：统计 unit 备注和所选各层的 `unit_text` 备注。
- [ ] 说话人多选（含计数、名称搜索、「未指派」）移入筛选弹层；原「说话人」区移除。「新建说话人」只留在轨道右键菜单。
- [ ] 整段在全部关联层一起显示或隐藏。
- [ ] 标题显示「命中/总数」和清除图标；有生效条件时显示可删除的条件签。
- [ ] 编辑使某段不再符合时，该段保持可见并标「已不符合」；此时出现刷新图标。改任何条件或点刷新后重算。
- [ ] 筛选期间屏幕上可见的段都能编辑，包括「已不符合」的段；改动若会连带隐藏段，则拒绝并提示。
- [ ] 筛选期间禁用新建语段和新建时间点；拆分、合并等结构操作先清除条件再执行。
- [ ] ⌘F 展开片段区并聚焦搜索框；Esc 离开搜索框，不清除条件。
- [ ] 切换文稿或重开项目后条件清空。
- [ ] 无命中时显示空状态和「清除条件」。
- [ ] 悬停片段行时弹出预览，显示该段的完整时间、说话人、所选范围内各层全文（命中高亮）、确定度与备注；移开即收起，不抢焦点。
- [ ] 不加 feature flag，功能默认上线。说话人筛选随之与 `desktopTranscriptionBatchEditingEnabled` 脱钩。

## 4. 受影响代码地图

| 类别 | 文件 / 目录 | 改动性质 |
| --- | --- | --- |
| 页面 / Orchestrator | `src/pages/DesktopTranscriptionWorkspacePage.tsx` | 仅装配：替换说话人筛选控制器 |
| 纯函数 | `src/pages/desktopSegmentFilter.ts` | 新增：匹配、投影、命中摘要 |
| Controller | `src/pages/useDesktopSegmentFilterController.ts` | 新增：取代 `useDesktopTranscriptionSpeakerFilterController.ts` |
| 组件 | `src/pages/DesktopTranscriptionSegmentFilter.tsx` | 新增：搜索行、弹层、条件签 |
| 组件 | `DesktopTranscriptionContextColumn.tsx`、`DesktopTranscriptionSidePane.tsx`、`DesktopTranscriptionSpeakerDirectory.tsx` | 修改 / 移除说话人区 |
| 视图守卫 | `src/pages/desktopTranscriptionViewHost.ts` | 修改：快照 scope |
| 写入合同 | `src/db/desktop/operationContract.ts`、`src/db/desktop/unitViewScope.ts` | `UnitViewScope` 新增 `kind:'units'`，移除 `'speakers'` |
| 说话人写入 | `src/pages/useDesktopTranscriptionSpeakerController.tsx` | 去掉立即隐藏提示 |
| i18n | `src/i18n/dictKeys.ts`、`src/i18n/dictionaries/*` | 新键；删废弃 `speakerFilter*` |
| 测试 | 同名 `*.test.ts(x)`、`tests/e2e-desktop/*` | 新增 / 修改 |

## 5. 已知风险与依赖

- 工作区页已 789 行；新逻辑必须落在控制器和纯函数里。
- 取代 1b-6 §6b 的说话人目录 UI 和「立即隐藏」行为（见其 design.md §6b）。
- 备注数据在页面顶层也要读，需与元数据控制器共用 React Query 缓存。
