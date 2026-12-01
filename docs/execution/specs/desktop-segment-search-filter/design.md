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
- 已不符合：每次读模型更新后用当前条件重算一次，结果与快照比对，快照内但不再匹配的段标记；不改快照。
- 备注：顶层控制器用与元数据控制器相同的 query key 读 `notes.list`，共享缓存，不新增请求。确定度直接读 `read.model.layers[].units[].selfCertainty`。
- 层选择为集合：`null` 表示所有层；依附层可多选，行内正文取所选层中排序最前者，命中在其他所选层时加「层名 · 摘要」行。
- 独立切分层与其他层互斥（语段身份不同，无法按同一段匹配）：选中时投影只保留该层，并按该层语段身份匹配。

## UI 精稿对照

- DESIGN.md：右侧上下文栏、表单控件、标签与弹层章节；颜色只用语义 token。
- Pixso 文件 `va44BZLBUSYRQ7KoiO3PJw`，精稿页画板 `161:1722`「17 转写 · 片段搜索与筛选 · 定稿」，用户 2026-12-01 确认 A–H、弹层、层菜单与悬停预览：

| 帧 | 节点 | 状态 |
| --- | --- | --- |
| A | `161:1726` | 默认无条件，标题「12」 |
| B | `161:1881` | 筛选弹层打开，条件签，「1/12」+ 清除 |
| C | `161:2036` | 搜「ka」+ 说话人签，命中高亮 |
| D | `161:2191` | 「所有层」命中译文，第二行「汉语 · …」 |
| E | `161:2346` + 预览 `162:60` | 已不符合标签 + 刷新图标；悬停该行弹出完整内容预览 |
| F | `161:2501` | 无命中空状态 + 清除条件 |
| G | `161:2656` | 选独立切分层，只显示该层 |
| H | `161:3085` + 菜单 `161:3235` | 层多选：依附层复选、独立层分组单选，选择器显示「转写 +1」 |
| 弹层 | `161:3015` | 说话人 / 确定度 / 备注三组 + 页脚命中数 |

- 搜索区两行：第一行搜索框（填满）+ 筛选切换，有条件或弹层开着时为 `--brand-tint` 底、`--secondary` 漏斗并带条件数；第二行只放层选择（28px）；有条件时第三行放条件签（`--selection` 底胶囊），超宽换行，不与层选择同行。
- 悬停预览：行悬停为 `--selection` 底，下方 4px 弹出 224px 卡（`--surface` 底、`--border` 描边、6px 圆角、菜单同款阴影）：时间区间 + 说话人，各层「层名 / 全文」，分隔线下确定度状态片与备注。行内截断的正文都靠它读全；悬停约 400ms 后出现，移开即收，键盘聚焦行时同样显示。
- 头部「命中/总数」：命中数 `--secondary`，「/总数」`--muted`。「已不符合」为 20px 状态片：`--selection` 底 + `--warn` 色点 + `--fg-2` 12px 字。空状态与弹层页脚的「清除条件」为 28px 次要按钮。行右内边距 14px，给 6px 滚动条让位。

- 有意差异：精稿高亮用强调色加粗（Pixso 文字无底色），代码用 `<mark>` 配 `--text-selection`。漏斗与刷新图标用 lucide `Funnel` / `RefreshCw`。
- 留白：主区轨道不加横幅；说话人区整体移除。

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
