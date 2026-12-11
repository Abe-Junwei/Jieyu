---
title: 桌面右键上下文整改 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-11-29
source_of_truth: desktop-context-menus-spec
depends_on:
  - ./requirements.md
---

# Design — 桌面右键上下文整改

## 1. 成熟方案扫描 / Research

- [一手来源调研](../../plans/context-sensitive-menus-research-2026-11-29.md)覆盖 Apple、Microsoft、VS Code、GNOME 和 WAI APG。
- Apple 右键优先隐藏不可用项；VS Code 区分 when/enablement，且允许编辑器菜单禁用项；不存在行业一律置灰的规则。
- 借鉴明确菜单目标与命令参数，按用户已确认规则采用无关隐藏、相关暂不可用项保留置灰并解释；承接已确认禁用状态精稿。
- 仓库已有 ContextMenu、segmentMenuTargets、splitOpen、mergeTargetIds、层拖动 reason 和业务 preview，可适配。
- 反模式：投放同一菜单点击再报错；猜首个正文层；显示时与执行时使用不同选区；只设 aria-disabled 不阻止执行。
- 边界：正文空载体、关联层共享 unit、音频 role、子段、筛选隐藏影响、跨会话、编辑控件冒泡、原生菜单缺失。
- 结论：适配既有模块，无新依赖、无 schema、无 command registry；领域校验保持。完整细节以[方案](../../plans/desktop-context-menu-remediation-2026-11-29.md)为准。

## 2. 架构选择

- `state`：沿用已有 menu 状态附明确身份；右键选区外句段同次切成单选后构造菜单，选区内保留多选，不额外建全局 store。
- `derived`：纯函数区分 unit/text/point/layer 目标、适用能力与禁用原因；整组共同/混合状态由目标集派生。
- `routing`：右键层/正文层/宿主显式传递；转写宿主用自身，多宿主只取合法首选并标明名，无合法首选禁用，不回退活动层/其他链接。
- `actions`：已有 controller 接收冻结目标，执行前校验，仍走原业务操作/事务/预览/回执。
- `effect`：项目/稿件/选择变化关闭陈旧菜单，焦点/原生监听随宿主销毁清理。
- 菜单初判与领域 preview 分工，不每帧读库；必要异步结果按菜单身份防串写。
- 简单点菜单优先复用 ContextMenu；层头复杂表单保留渲染，只共享必要行为，不强行变为通用 item schema。

## UI 精稿对照

- 确信程度：用户采用 `145:493` 金黄白线外圈版；右键徽标槽仅排版，无额外按钮底/边/内边距；实施前MCP已重读16px背景/0.5px内描边。复用SelfCertaintyIcon＋JieyuIcon及共用foundation样式，时间轴/菜单一致；决定见ADR-0148，研究见确信程度调研。54文件/434项回归通过，中英明暗桌面2项及字号缩放1项通过；类型/smoke/CSS/文档通过，整体changed仅另两处无关CSS哈希未通过。

- DESIGN.md 的菜单、输入、焦点及语义 token；沿用既有 264px / 32px / 14–22 / 8px 外观。
- 2026-11-29 Pixso MCP 已实读 `19:6184`、`11:29132`、`0:1`；目标 `140:18204`、`140:78082`、`81:4726`、`81:5615`、`124:1`、`121:608`、`19:12991`。
- 保留无数量标题、单一 skip 切换和 A1。语段记录开关关闭时保留说话人菜单；开启时按 [1d-3 已交付会话人合同](../../adr/0164-layer-metadata-and-segment-records-format.md#默认开放与验证补记2026-12-11) 合并两个角色。
- 实施前 MCP 重读并导出 `140:18204`，新增 `144:208` 复用原帧，补多选拆分禁用原因；其余目标/能力规则按已确认方案，外观不重做。
- 六项产品规则已确认（完整方案 §1.1）；实施前已重查源码并补禁用状态局部稿 `144:208`（沿用原菜单外观）。用户已授权按方案实施；MCP 不通不进入 UI 编码。

## 3. 落位清单

| 文件组（均在 src/） | 职责 | 复杂度目标 |
| --- | --- | --- |
| pages/desktopTranscriptionMenuContext.ts、desktopTranscriptionSplitContext.ts | 明确目标、能力与拆分纯判断 | <200 行，无 hooks |
| pages/DesktopTranscriptionMenuFlyout.tsx；LayerRows 的 MainHeader | 层头 UI 装配与定位，控制既有壳层复杂度 | UI-only，无业务写入 |
| pages/desktopTranscriptionSegmentMenu.ts | 精确集合，不静默部分操作 | 沿用模块 |
| pages/useDesktopTranscriptionMetadataController.tsx / useDesktopTranscriptionSpeakerController.tsx | 按范围操作元数据/人物 | 每 hook <300行、≤12 hooks |
| pages/desktopTranscriptionEdgeActions.ts / useDesktopTranscriptionSplitController.tsx / useDesktopTranscriptionMergeController.tsx | 句段、拆合与冻结目标 | 沿现边界，超限按职责拆 |
| pages/desktopTranscriptionLayerCommands.ts / useDesktopTranscriptionLayerController.ts | 层目标、可用性、创建路由 | 沿现模块 |
| pages/DesktopTranscriptionWaveMenu.tsx / EdgeChrome / LayerStyleMenu / PointTrack | 适用项与菜单行为 | 仅呈现/绑定 |
| pages/desktopSpeakerLanes.ts / DesktopTranscriptionLane.tsx / LayerRows / WorkspacePage | 正文与 unit 范围透传 | 不新增业务回调簇 |
| components/ContextMenu.tsx / TimelineAnnotationItem.tsx / transcription/TimelineLaneDraftEditorCell.tsx | 菜单键盘/编辑隔离 | 共享消费者回归 |
| electron 现有窗口装配（条件性） | 原生 edit-role 上下文 | 缺失才补，避免读取剪贴板 |
| i18n/dictKeys.ts、dictionaries/en-US.ts、zh-CN.ts | 范围/原因/混合状态 | 不硬编码 UI 文案 |

## 4. ADR 与约束

- 沿用 ADR-0132 按层正文身份、ADR-0147 按正文层确信度、既有事务/回执/撤销与筛选合同。
- 无新增难逆决定，无需新 ADR；不修改既有已接受结论。
- 分轨锁不是只读；音频卡不拥有正文确信；空文本不等于不可标记。
- 页面仅装配，纯函数不查库，不引入 features 目录；样式沿既有 token/双层边框。

## 5. Feature flag

- P0 正确性修复不新增 flag；沿用已有批量能力 flag，不改默认值。
- 如实施范围扩大为新交互/菜单框架，则重审方案与 flag，而非夹带实施。

## 6. 失败 / 兼容

- 对象/项目/选区变化关闭菜单；执行服务仍验证存在、关系、范围与 fingerprint。
- 保留草稿准备、失败重试、撤销 stale 检查和提交结果检查，不以关闭菜单丢弃草稿。
- 不支持全选集时相关操作禁用、整体阻止；不部分执行或切换宿主。
- 关联正文卡保留本层及所属句段操作，排除宿主删除；编辑区域仅标准文字菜单，非编辑区域才开卡片菜单。
- 共享组件改动保留旧消费者行为，桌面专有规则显式接线。

## 7. 验证矩阵

- [完整方案 §8](../../plans/desktop-context-menu-remediation-2026-11-29.md)给出区域/目标/持久化/结构/键盘/双语及具体命令。
- typecheck、定向 Vitest、相关 desktop-flow（本机 grep）、architecture/changed/selectors/smoke/docs 门禁。
- 本地已实施；`check:changed` 中 44 文件 / 389 项 Vitest 通过，补充键盘 4 文件 / 24 项及选区、波形、异步删除预览 3 文件 / 48 项通过（与前述有重叠）；数据库 6 文件 / 93 项通过（含于回归，不相加）。
- `test:e2e:desktop-project -- --grep "context menu"` 4 passed：en-US/zh-CN 选择、正文确信、原生文字菜单、键盘、暗色小窗；多宿主创建/重复录音层禁用；译文活动层的波形整段删除/撤销；含关闭重开核对。
- 实读运行截图 `/tmp/jieyu-context-disabled-en-US.png`、`/tmp/jieyu-context-small-dark-zh-CN.png`；主/子菜单 264px，禁用原因可见且未越界，仅同步本次 context-menu.css 哈希。
- `typecheck`、架构守卫、CSS architecture/a11y、selectors、定向 ESLint、smoke、docs 已执行；以最新输出为准。`check:changed` 仍受其他工作区 app-shell-layout.css / desktop-help-updates.css 哈希差异阻断，未接受它们的基线。
- CI、整合提交/推送与用户实材验收未进行；不将本地通过写成完整发布验收。

用户后续调整（2026-11-29）：联动共用边界、拆分句段、清空文本仅在可执行时出现；拆分所有正文和草稿为空时直接提交，有正文或草稿时显示预览；合并所有正文、草稿、录音和备注为空时直接提交，否则预览。复用原提交校验与撤销。UI 精稿复读 `144:208`，其中多选拆分置灰由本次明确要求改为隐藏。

本次后续验证：5 文件 / 34 项定向测试及 9 项菜单/拆分桌面流程通过。全工作区 check:changed 首轮为 400 passed / 1 failed，失败为并行新增 units.previewViewEdit 的操作目录预期，随后该合同测试 4/4 通过；早期 typecheck 曾在 desktopCall.ts 的 UnitViewGuard 参数类型处失败；并行改动更新后，最新 smoke 内 typecheck 和全部 4 项 smoke 已通过。未修改其实现。

空内容补充桌面验证通过：2 项空文本拆分（含 formalCuts/baseline）和 1 项空内容直接合并；合并回读时间范围/空正文，并由共用夹具关闭重开核对。

最终 check:changed 复跑：46 文件 / 401 项测试全部通过，仅剩并行壳层/帮助页两处 CSS 基线差异；本次未改 CSS。

无说话人合并后续确认：仅可合并时间顺序上紧邻的无说话人句段，遇到有说话人句段即停止；多选不得跨越，服务端同样拒绝。明确同一说话人的跨其他说话人合并规则保留。

无说话人修正验证：49 项定向测试通过（含服务入口拒绝、零写入、关闭重开及明确说话人跨段回归），2 项桌面入口通过（无说话人阻断、空内容直接合并）；typecheck、架构、ESLint、docs 通过。录音卡标签重叠后续：实读 Pixso `112:3571`（控件随可用宽度收起），控件复用卡片 flex 排列并让出说话人栏；桌面几何用例先复现控件侵入标签 70px，修复后 2 项几何/标签及 1 项播放/列表/删除桌面测试通过，录音控件 18 项测试通过；实读 `/tmp/jieyu-recording-speaker-strip.png` 后仅同步本次 workspace.css 哈希。
