---
title: 转写片段搜索与筛选 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-01
source_of_truth: desktop-segment-search-filter-spec
depends_on:
  - ./requirements.md
  - ../desktop-4ws-slice1b-transcription-editing/design.md
---

# Design — 转写片段搜索与筛选

## 1. 成熟方案扫描 / Research

- 仓库既有：`desktopTranscriptionSpeakerFilter.ts` 的投影、`desktopTranscriptionViewHost.ts` 的写入守卫与 `visibleUnitIds`、`DesktopTranscriptionSpeakerDirectory.tsx` 的 NFKC 名称搜索、1b-6 §6b 的 APG 复选研究。
- 同类产品：ELAN「Find」按层（tier）搜索并逐条定位；Praat 按 tier 文本查找；Transcriber 按说话人轮次过滤。共同点是先选层再搜正文。
- 筛选形态：VS Code 问题面板、Finder、Linear 用「搜索框 + 筛选图标 + 可删除条件签」，多选条件内 OR、条件间 AND。
- 「编辑后不立刻消失」：邮件客户端（Apple Mail、Gmail 未读筛选）和 Linear 视图都保留刚改过的行，直到用户刷新或改条件，避免列表在光标下跳动。
- 反模式：编辑后立即隐藏（当前 `speakerFilterAssigned` 提示即为补救）；前后端各写一份筛选逻辑导致不一致；把搜索词持久化后用户忘了自己在筛选。
- 坑：独立切分层与主层语段身份不同；空正文载体；层被软删除；大文稿快照体积；IME 组字期间不应触发重算。
- 决定：**适配**。复用投影与守卫，扩展为通用条件；无新依赖。

## 2. 架构选择

- 落位：derived 约 50%（匹配、投影、命中摘要），state 30%（条件、快照、已不符合集），actions 20%（清除、刷新、结构前清除）。
- **可见范围用快照**（用户已定）：控制器在应用条件或刷新时冻结可见语段 id 集，作为 `UnitViewScope { kind:'units', manuscriptId, unitIds }` 随写入提交。库端只核对受影响语段都在快照内、层未删除、basis 未过期。
  - 好处：筛选逻辑只在前端一份；「已不符合」的段仍在快照里，可继续编辑。
  - 拒绝库端复算：要在主进程重写文字 / 确定度 / 备注判断，且会拒绝「已不符合」段。
  - 拒绝只拦说话人：隐藏段会被连带改动而无提示。
- 说话人筛选改走同一快照，移除 `kind:'speakers'`。该合同只在渲染进程与主进程之间，无持久化，可直接替换。
- 已不符合：每次读模型更新后用当前条件重算一次，结果与快照比对，快照内但不再匹配的段标记；不改快照。快照外新命中的段保持隐藏，直到刷新或改条件。
- 备注：顶层控制器用与元数据控制器相同的 query key 读 `notes.list`，共享缓存，不新增请求。确定度直接读 `read.model.layers[].units[].selfCertainty`。
  - 备注状态分 `loading | error | ready`，不得用 `data ?? []` 代替未知。有备注条件且还没有快照、状态又不是 `ready` 时：不应用任何条件、不冻结。列表区沿用空状态 F 的版式，显示「正在读取备注…」或「备注读取失败」+「重试」（调 `refetch`）。第一次转为 `ready` 时按当前条件冻结一次。已有快照后备注重读失败保留原快照和写入范围，只暴露错误与重试；恢复或备注内容变化都只重算「已不符合」，不自动更换成员。
  - 无备注条件时备注状态不影响筛选；备注装饰仍按原逻辑显示。
- 层选择为集合：`null` 表示所有层，含全部独立切分层；依附层可多选，行内正文取所选层中排序最前者，命中在其他所选层时加「层名 · 摘要」行。
- 独立切分层在手动选择时与其他层互斥：选中时投影只保留该层，并按该层语段身份匹配。点击结果定位使该层成为当前层后，显式单层范围仍保留；刷新也不恢复其他轨道。纯文字稿即使当前主层无命中，也渲染有命中的独立层轨道。
- 「所有层」跨切分的规则：
  - 匹配单位是「切分 + 语段」，键为 `(切分层 id, unitId)`。主层语段连同其依附层算一段；每个独立切分层的语段各自连同其依附层算一段。同一键只出一行，多层命中合并为一行。说话人、确定度、备注按该段自身判定。
  - 列表按切分分组：主层在前，独立层按层面板顺序；组头为层名 + 本组命中数，只显示有命中的组；只有主层组时不显示组头。
  - 计数：无条件时标题只显示主层语段数，列表不变；有条件时「命中/总数」都合计范围内全部切分。
  - 点行：选中该层轨道上的该段，并滚动到其时间；与在轨道上点击该段同一入口。
  - 主区：每个切分的轨道只显示自己的命中段及其依附层；没有命中的切分保留轨道、内容为空。
  - 快照存全部命中 `unitId`（各切分的语段 id 本身唯一），写入守卫不变。
- 文字匹配：查询和正文都做 NFKC + `toLowerCase`。正文先用 `Intl.Segmenter`（grapheme）切成字素簇，逐簇归一后拼接，并记录归一后每个位置所属的原文簇。匹配函数返回**原文**的 `[start, end)` 范围，命中落在簇中间时扩到整簇。列表高亮、「层名 · 摘要」截取和悬停预览共用这一结果，不在归一化字符串上切原文。

## UI 精稿对照

- DESIGN.md：右侧上下文栏、表单控件、标签与弹层章节；颜色只用语义 token。
- Pixso 文件 `va44BZLBUSYRQ7KoiO3PJw`，精稿页画板 `161:1722`「17 转写 · 片段搜索与筛选 · 定稿」，用户 2026-12-01 确认 A–H、弹层、层菜单与悬停预览；同日评审后补 I 帧（「所有层」跨切分分组），菜单把英语移入独立层组：

| 帧 | 节点 | 状态 |
| --- | --- | --- |
| A | `161:1726` | 默认无条件，标题「12」 |
| B | `161:1881` | 筛选弹层打开，条件签，「1/12」+ 清除 |
| C | `161:2036` | 搜「ka」+ 说话人签，命中高亮 |
| D | `161:2191` | 「所有层」命中译文，第二行「汉语 · …」 |
| E | `161:2346` + 预览 `162:60` | 已不符合标签 + 刷新图标；悬停该行弹出完整内容预览 |
| F | `161:2501` | 无命中空状态 + 清除条件 |
| G | `161:2656` | 选独立切分层，只显示该层 |
| H | `161:3085` + 菜单 `161:3235` | 层多选：依附层复选、独立层（国际音标、英语）分组单选，选择器显示「转写 +1」 |
| I | `162:80` | 「所有层」搜「ŋa」：主层组 1 段 + 国际音标组 2 段，「3/24」 |
| 弹层 | `161:3015` | 说话人 / 确定度 / 备注三组 + 页脚命中数 |

- 搜索区两行：第一行搜索框（填满）+ 筛选切换，有条件或弹层开着时为 `--brand-tint` 底、`--secondary` 漏斗并带条件数；第二行只放层选择（28px）；有条件时第三行放条件签（`--selection` 底胶囊），超宽换行，不与层选择同行。
- 悬停预览：行悬停为 `--selection` 底，下方 4px 弹出 224px 卡（`--surface` 底、`--border` 描边、6px 圆角、菜单同款阴影）：时间区间 + 说话人，各层「层名 / 全文」，分隔线下确定度状态片与备注。行内截断的正文都靠它读全；悬停约 400ms 后出现，移开即收，键盘聚焦行时同样显示。
- 头部「命中/总数」：命中数 `--secondary`，「/总数」`--muted`。「已不符合」为 20px 状态片：`--selection` 底 + `--warn` 色点 + `--fg-2` 12px 字。空状态与弹层页脚的「清除条件」为 28px 次要按钮。行右内边距 14px，给 6px 滚动条让位。

- 有意差异：精稿高亮用强调色加粗（Pixso 文字无底色），代码用 `<mark>` 配 `--text-selection`。漏斗与刷新图标用 lucide `Funnel` / `RefreshCw`。
- 留白：主区轨道不加横幅；说话人区整体移除。
- 2026-12-01 修复复核：Pixso MCP 读取 G 帧 `161:2656`，沿用独立层状态；本次仅修正轨道可见性判断，不新增视觉样式。

## 3. 落位清单

| 文件 | 职责 | 复杂度估计 |
| --- | --- | --- |
| `src/pages/desktopSegmentFilter.ts` | 条件类型、NFKC 匹配、投影、命中摘要、已不符合判定 | < 250 行 |
| `src/pages/useDesktopSegmentFilterController.ts` | 条件 state、快照、view host 包装、清除 / 刷新 / 结构前清除 | < 250 / < 10 hooks |
| `src/pages/DesktopTranscriptionSegmentFilter.tsx` | 搜索行、层选择、弹层、条件签 | < 250 |
| `src/pages/desktopTranscriptionViewHost.ts` | 改用快照 scope | 净增 < 20 |
| `src/db/desktop/unitViewScope.ts` | `units` 校验 | 净增 < 20 |

- [ ] 单 hook < 300 行、< 12 hooks；工作区页只装配
- [ ] 不引入 `src/features/…`；复选沿用说话人目录的 `role="group"` + 原生 checkbox 结构

## 4. ADR 引用

- 相关：[ADR-0148](../../../adr/0148-transcriber-certainty-lucide-solid-badges.md)（确定度三态与图标）。
- 新建 ADR：否。`UnitViewScope` 仅为进程间临时合同，不落库，可逆。

## 5. Feature flag

- 不加（用户决定）。合并即默认上线。
- 连带：说话人筛选不再受 `desktopTranscriptionBatchEditingEnabled` 控制；该开关只管其余批量操作。1b-6 design §6b 同步改注。

## 6. 失败模式 / 兼容性

- 快照与库端不一致（他处改动）：沿用 basis 过期检查，提示后刷新。
- 结构操作：守卫遇快照 scope 时仍拒绝 `VIEW_BLOCKED_METHODS`；UI 先清除条件再调用。
- 大文稿：快照随每次写入提交，上万语段约数百 KB 的 IPC 负载；实现时实测，超出预期再另议。
- 回滚：整体回退本 PR 即恢复说话人区和 `'speakers'` scope，无数据迁移。

## 7. 验证矩阵

| 验证类型 | 命令 | 期望 |
| --- | --- | --- |
| typecheck | `npm run typecheck` | 0 errors |
| 单元 | `npx vitest run src/pages/desktopSegmentFilter.test.ts src/pages/useDesktopSegmentFilterController.test.ts src/pages/desktopTranscriptionViewHost.test.ts src/db/desktop/unitViewScope.test.ts src/db/desktop/speakerInheritance.test.ts` | pass |
| 结构守卫 | `npm run check:architecture-guard` | OK |
| 文档 | `npm run check:docs-governance` | OK |
| E2E | `npm run test:e2e:desktop-project -- --grep "片段搜索"` | green |

2026-12-01 菜单分支同步复核：MCP 重读 `161:1722`，合入 `bd5c4e26` 的孤立 CSS 合同清理（移除无样式的计数 class 及退役说话人目录选择器），不改变片段筛选布局或行为。菜单禁用原因的应用提示对照另见 1b 转写编辑 spec；CSS 哈希按合并后的两组样式共同生成，不接受任一侧过时基线。
