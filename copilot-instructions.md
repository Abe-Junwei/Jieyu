---
title: 解语 Copilot 项目级开发约束（canonical full text）
doc_type: agent-instructions
status: active
owner: repo
last_reviewed: 2026-12-13
applies_to: ["cursor", "github-copilot", "kimi-cli"]
---

# 解语 (Jieyu) — Copilot 项目级开发约束

## 权威范围与单一事实来源

- **本文件**是解语仓库内 **项目级工程约束**（编排层与 controller 边界、目录落位、复杂度阈值、`check:architecture-guard`、面板 CSS 双层边框规则等）的 **唯一完整正文**；在本仓库工作时，AI 工具应 **通读并遵守** 本文，不得以仅读过摘要替代。
- **通用代理基线**（Karpathy 风格：Think / Simplicity / Surgical / Goal-Driven，及代码审查数据流要求）以根目录 **`AGENTS.md`** 为唯一权威；Cursor / GitHub Copilot / Kimi-cli 三工具均原生自动加载。本文与 `AGENTS.md` 互补：`AGENTS.md` 是跨工具简短基线，本文是 Jieyu 项目级详细约束。
- **若摘要与本文不一致**，以本文为准；更新项目级约束时只改本文正文，并同步检查 `AGENTS.md` 中的交叉引用是否仍正确。
- **UI 文案与 AI 内部 formatter 文案分层**：用户可见字符串走 `dictKeys` / `src/i18n`；面向模型/工具输出的固定句式放在 **`src/ai/messages/`**（如 `structuredAnswerCopy.ts`），勿与界面字典混在同一命名空间。

本文件用于约束在本仓库中运行的 AI 编码代理（GitHub Copilot、Cursor、Kimi-cli）。

## 0. 高优先级硬规则（启动即生效）

### 0.1 通用代理基线指针

> **Karpathy 4 rules（Think / Simplicity / Surgical / Goal-Driven）与代码审查硬规则**：见 [AGENTS.md](AGENTS.md) §1–4，本文不重复。
> **新任务工作流（Explore → Research → Plan → Implement → Commit）**：见本文 §五 详细展开；[AGENTS.md](AGENTS.md) 有简短引用。Research 只在新功能、新交互、新算法、新存储、新集成、新架构时强制。

### 0.2 Jieyu 项目级硬规则（每次任务默认启用）

以下规则优先级最高；若与后文的展开说明重复，以本节作为快速执行版本：

1. 编排层强制分离，不是 Hook 强制分离。
页面、Orchestrator、复杂组件只负责组装、透传、事件绑定；重业务逻辑必须下沉。

2. 不要把所有复杂逻辑机械抽成 custom hook。
下沉目标按职责选择：纯函数 / service / controller hook / shared hook。

3. 页面或 Orchestrator 中，禁止继续累积成簇业务回调。
凡是 create / mutate / delete / split / merge / routing / speaker / batch / waveform 这类同类回调成组出现时，优先提取 dedicated controller。

4. 允许留在组件内的只有：纯渲染、简单事件绑定、轻量 UI 状态、严格 UI-only effect。
数据库写入、异步流程、跨状态协调、重派生计算，不允许继续留在页面层。

5. 单个 hook 超过 300 行，或 `useEffect/useMemo/useCallback` 总数超过 12 个时，必须拆分。

6. 本仓库遵守现有目录结构，不引入外部教程式 `src/features/...` 体系。
页面专属 controller 放在 `src/pages/useXxxController.ts`。新 hook 放进 `src/hooks/<域>/`，不在 `src/hooks/` 根上新增文件，也不建 `src/hooks/index.ts` 全量 barrel。领域写路径在 `src/services/`。

7. 中等及以上复杂度任务，默认先定落位文件，再写代码。
优先顺序：先 controller/service，后 UI 接线。

8. 任何结构性拆分，默认必须补：focused tests、结构守卫、必要文档、类型检查与相关回归验证。

9. 禁止制造“薄 hook”或“mega-hook 平移”。
拆分的目标是减少复杂度，不是转移复杂度。

10. 若 `check:architecture-guard` 已出现 hotspot warning（接近上限），同一任务默认优先处理拆分或给出显式例外，不允许继续在该文件上无上限叠加功能。
11. **面板 CSS 最多 2 层可见容器边框**。从外壳到最内层内容，同一视觉路径上最多只允许 2 层带 `border` 的容器嵌套（如 Shell → 区域面板）。第 3 层及更深层级的容器**禁止**再添加 `border`，必须改用背景色差异（`background` / `color-mix`）或间距（`gap` / `padding`）来区分层级。此规则适用于所有语言资产面板及未来新增的面板 CSS。
目标不是“把所有逻辑都塞进 custom hook”，而是强制执行：

1. 编排层只做组装，不承载重业务逻辑。
2. 复杂逻辑必须从页面或组件中下沉。
3. 下沉目标按职责选择：纯函数 / service / controller hook / shared hook。

`npm run dev` / `npm run build` 是桌面入口。`dev:legacy` / `build:legacy` / `preview:legacy` 只给尚未迁走的 Chromium 用例。桌面页面、壳层和 `src/db/desktop` 跑 `npm run test:e2e:desktop-project`（以 CI `desktop-flow` 为准；本机只用 `-- --grep` 跑相关用例，窗口默认隐藏）。`npm run test:e2e:chromium` 只覆盖仍走旧网页构建的组。

## 一、核心原则

### 1. 编排层强制分离，不是 Hook 强制分离

对于 React 页面、Orchestrator、复杂组件：

- 允许保留：
  - 纯渲染逻辑
  - 简单事件绑定
  - 轻量 UI 状态
  - 严格 UI-only effect（例如 focus、尺寸同步、纯展示层 localStorage）
- 不允许保留：
  - 持久化写操作
  - 异步业务流程编排
  - 跨多组状态的协调逻辑
  - 较重的派生计算
  - 成簇的 split / merge / delete / create / routing 业务回调

这些逻辑必须下沉，但下沉目标不局限于 custom hook。

### 2. 按职责选择下沉目标

优先使用最合适的抽象，而不是默认一律抽 hook：

- 纯函数：适合无 React 依赖的计算、映射、格式化、规则判断。
- service：适合数据库、存储、外部接口、任务执行、领域写操作。
- controller hook：适合页面级状态协调、回调路由、局部编排。
- shared hook：适合跨页面复用的通用 React 行为。

禁止出现“只是为了满足拆分要求而新建的薄 hook”。

## 二、复杂度阈值

沿用仓库现有纪律，并将其视为强约束：

1. 单个 hook 超过 300 行时，必须拆分。
2. 单个 hook 中 `useEffect/useMemo/useCallback` 总数超过 12 个时，必须拆分。
3. 页面或 Orchestrator 中若出现一组同类业务回调（例如 create/mutate/router/speaker/batch/waveform），必须优先考虑提取 dedicated controller。
4. 若新增逻辑会让页面层继续膨胀，应优先视为“架构未完成”，而不是“功能已完成”。
5. 若文件进入 architecture hotspot 区（默认达到硬上限的 85%），应在同一 PR 内优先拆分、降复杂度，或明确登记为暂时例外并给出回收计划。
6. 为满足行数上限，优先提取并 export/reuse 现有纯函数或按职责拆分；保持 `exactOptionalPropertyTypes` 的缺省值语义。不得以放宽类型、删除必要的可选属性条件展开、合并多条语句压行或削弱业务断言换取门禁通过。

## 三、目录与落位规则

本仓库不使用通用 `src/features/...` 约定。必须遵守当前真实结构：

- 页面专属 controller：`src/pages/useXxxController.ts`
- 新 hook：`src/hooks/<域>/useXxx.ts`。不在 `src/hooks/` 根上新增文件，不建 `src/hooks/index.ts` 全量 barrel
- 领域服务与持久化写路径：`src/services/XxxService.ts`
- 纯工具函数：`src/utils/` 或页面侧 `Xxx.helpers.ts`
- UI 组件：`src/components/` 或页面对应 section/component 文件

### 页面逻辑的推荐拆分方式

对于类似 `TranscriptionPage.Orchestrator.tsx` 的大页面，优先按职责切刀：

1. creation controller
2. mutation controller
3. interaction controller
4. runtime props/controller
5. speaker/batch/media/project lifecycle controller

## 四、现有代码风格优先级

AI 生成代码时，必须优先模仿仓库中的真实范式，而不是套用外部教程结构。

当前优先参考的真实模式包括：

- `src/pages/useTranscriptionSegmentCreationController.ts`
- `src/pages/useTranscriptionSegmentMutationController.ts`
- `src/pages/useTranscriptionTimelineInteractionController.ts`
- `src/pages/useSpeakerActionRoutingController.ts`
- `src/pages/useBatchOperationController.ts`

如果新逻辑和上述模式相似，优先延续这些边界，而不是重新发明目录结构。

## 五、新任务的默认工作流（Explore → Research → Plan → Implement → Commit）

中等及以上复杂度任务必须按五阶段推进；**Research 阶段仅在"新功能 / 新交互 / 新算法 / 新存储 / 新集成 / 新架构"时强制**（即"成熟方案优先"原则适用的场景），纯 bug 修复 / UI 微调 / 既有逻辑重构可跳过 Research。小修复（单文件 ≤ 10 行）可跳过 Explore + Research，但 Commit 阶段的验证证据不可省。

### 5.1 Explore（仅读不改）

**目标**：在动手前对齐"我知道什么 / 我假设什么 / 我不知道什么"。

**只读资源**：
- `src/`（仅扫读，不改）
- [仓库现状](docs/architecture/仓库现状与代码地图.md)，以及 [AI_QUICKSTART](AI_QUICKSTART.md) 路由表里本任务那一行。不把 [docs/architecture/](docs/architecture/) 整目录当现状读完
- 与本任务有关的 [docs/adr/](docs/adr/)
- 相关 [docs/execution/specs/](docs/execution/specs/)（如有）
- 既存模式锚点见上文 §四

**三工具对应模式**：
- Cursor：Plan / Ask mode；可委托 `Task` subagent_type=`explore` 做广搜
- Kimi-cli：`--explore` 模式或主 agent + grep tool
- GitHub Copilot：主 chat 用 codebase search / ask 模式（无独立 readonly 子 agent）

**产出**：一份 ≤ 20 行的"已读事实"清单，至少含：
1. 受影响的页面 / controller / service 列表
2. 既有最相似的模式参考
3. 与本次改动冲突的硬约束（编排层 / ReadyWorkspace / 双层边框 / hotspot ratchet 等）
4. 已确认的假设 vs 待澄清问题

### 5.1.5 Research（业内成熟方案调研 — 新功能 / 新能力 / 新算法 / 新集成时）

**目标**：进入 Plan 之前，先把"业内 / 同类产品怎么做"摸清，避免闭门造车与踩已知坑。本阶段是 [AGENTS.md](AGENTS.md)「成熟方案优先」原则从一句话升级为**有产出、可被 Plan 承接的门禁阶段**。

**触发（分两层，避免靠模糊判断"是不是新功能"）**：
- **机器强制层（L3，可被守卫拦截）**：任一 §5.2.1 SDD 触发条件命中（≥ 1 新 controller / ≥ 1 新 service / 跨 ≥ 3 controller / 触 schema 迁移 / 新 feature flag）→ **必须**做 Research 并写入 spec `design.md` §1；`npm run check:spec-research-filled` 会拦截"非 draft 但 §1 仍留模板占位符"；`npm run check:dev-agent-workflow-verify` 会在 diff 出现 SDD 信号却无 spec 活动时拦截（Cursor stop hook 亦会跑）。
- **人工闸门层（L2）**：其余"成熟方案优先"场景（新交互 / 算法 / 集成 / 架构但未触发 SDD）仍应做 Research，由 Plan 评审时人工把关（无产物，机器查不到）。

Explore（仅读本仓库）回答"我们现在有什么"；Research（向外调研）回答"业内成熟做法是什么"，两者共同喂给 Plan。

**调研维度（综合后产出，缺一不可视为未完成）**：
1. **同类产品 / 标杆实现**：该功能在业内产品、知名开源项目、框架原生模式里如何实现。
2. **业内 best practice / 事实标准 / 规范**：相关库、协议、W3C / ISO / 领域规范。
3. **公认不可行 / 反模式 / 已弃用方案**：以及"为什么不行"（避免重蹈覆辙）。
4. **潜在的坑**：边界条件、性能 / 兼容性 / 隐私陷阱、长期维护成本、许可与体积成本（新增依赖时）。
5. **候选方案对比 + 倾向结论**：复用 / 适配 / 自研，附理由、代价与已知坑规避。

**三工具对应模式**：
- Cursor：WebSearch + context7（库文档）+ 可委托 `Task` subagent_type=`explore` / `generalPurpose`
- Kimi-cli：web / search tool + 主 agent
- GitHub Copilot：主 chat web search

**产出**：一段 ≤ 20 行的"调研综述"，直接承接到 §5.2 Plan 的「成熟方案结论」字段；**SDD 触发时**写入 spec 的 [design.md](docs/execution/specs/_template/design.md) §1「成熟方案扫描 / Research」（不强制新增独立 `research.md`，除非调研体量大）。

**与 mature-solution-first 的关系**：只有在本阶段明确说明"复用不适合"后，才允许自研；新增依赖必须在产出里说明维护、体积、许可与集成成本。

### 5.2 Plan（产出落位 + 验证方式，等用户确认）

**目标**：把"做什么"落到具体文件 + 具体验证命令，等用户拍板后才进入 Implement。

**Plan 必含字段**：
1. 成熟方案结论（承接 §5.1.5 Research 综述）：复用 / 适配 / 自研 + 理由 + 已知坑规避；新功能未做 Research 不得进入 Plan
2. 新增逻辑类别归属：`state / derived / effect / actions / routing`
3. 落位文件清单：`src/pages/useXxxController.ts`、`src/services/XxxService.ts`、`src/hooks/...` 等具体路径
4. 拆分边界：哪些进 controller、哪些进 service、UI 保留哪些
5. 验证方式：具体 `npm run` / `vitest` / E2E 命令
6. 触发 SDD？（见 §5.2.1 触发条件）；触发则同时在 [docs/execution/specs/<slug>/](docs/execution/specs/) 起草三件套
7. 画桌面精稿、改桌面页面／样式或新建共享组件：先执行 §5.2.2，再把依据写入 spec 的「UI 精稿对照」。有整页精稿写节点 ID 和适用状态；局部控件写 DESIGN.md 章节与「组件」「设计系统」页。实施必须引用非 draft spec。**实运行验收截图**不进 git，PR 正文记录实际命令与证据位置。正式教学图仅按 [ADR-0145](docs/adr/0145-formal-user-guide-synthetic-images-in-git.md) 的窄例外；旧浏览器版 ReadyWorkspace 不在此列。

#### 5.2.1 SDD 三件套触发条件（中等及以上复杂度）

满足任一即触发 [docs/execution/specs/<feature-slug>/](docs/execution/specs/) 三件套（`requirements.md` / `design.md` / `tasks.md`，模板见 [docs/execution/specs/_template/](docs/execution/specs/_template/)）：

- ≥ 1 新 controller hook
- ≥ 1 新 service 模块
- 跨 ≥ 3 个 controller 的改动
- 触及 ReadyWorkspace 装配 / 时间轴单 host 入口
- 触及持久化 schema / 迁移
- 新增 feature flag

未触发的中等改动允许直接以 Plan 文本说明（不强制建 specs/ 目录）。

#### 5.2.2 精稿：先核实 → 定差异 → 出稿 → 采用与清退

适用于画稿、改稿、评审、反向同步及代码实施，不以出现源码 diff 为前提。采用／清退合同见 [设计正文 §10.1](design/jieyu-paper/DESIGN.md#101-稿件生命周期与变更收尾) 与 [ADR-0182](docs/adr/0182-design-evidence-and-current-only-workspace.md)。

1. **核实现状**：读取设计正文相关章节、`src/styles/tokens.css`、Pixso 阅读入口、现行组件和适用状态，核对局部替代依据。按本次影响范围实际走入口及正常、取消、失败／重试路径；纯视觉调整核对受影响显示状态。记录代码 revision、工作区相关改动、命令／操作、截图或 trace 位置和观察结果。相关实现或设计变化后重新核实。运行态说明现在发生什么，已确认决定说明应该发生什么；现存 bug 不自动成为规范。
2. **定差异与授权**：记录保留行为、拟改外观、新增行为和未验证项。有明确有效的用户决定／ADR／局部替代，按依据处理并记录；实质冲突交用户决定。行为、主要分栏和操作入口的变化先提交方案；体系内字号、间距、颜色、对齐和组件复用自主完成。既有行为不可核实或 Pixso MCP 不通时，只能继续有明确缺口的候选分析；不得定稿、更新现行依据或据此实施。新功能核实现有相关部分，新增部分凭用户确认的正常／取消／失败／返回行为方案及成稿进入实施，产品运行验收另记。
3. **出稿与复核**：使用现行主组件实例、语义变量和样式，记录组件 ID 与 token；复核亮暗、窗口／字号及本次相关状态。不能由组件存在、变量已绑定或静态图推断实现／运行通过。模板的依据字段适用于纯 Pixso 任务；没有产品 spec 时写入现行设计台账的任务记录，不为画稿建立无关 controller/service 或三件套。
4. **采用与清退**：行为／主要布局／入口变化须用户确认成稿；纯对齐已有决定可由 agent 验证后采用并报告范围。先完成 §10.1 的状态整合、引用迁移和旧稿清退，再报告更新完成。每个新候选在任务收尾明确采用、否决或延期；未决项集中交用户拍板，延期写待决问题与恢复条件。历史积压只有明确否决／废弃／完整替代依据才自主清理，缺少接受记录只进入待决清单。

**桌面整改范围**。先核对主路线图文首执行队列和本次用户确认的开发阶段，再从 `src/main.desktop.tsx` 沿桌面导航和默认功能开关逐个打开已交付入口。测试数据仅补充已开放功能的业务状态。壳页、注册路由、旧测试、模拟数据或手动打开开关均不能证明功能已交付。旧网页版、未开发阶段和无当前入口的组件不纳入本轮整改。批量检查须记录实际操作路径和排除理由，避免只凭文件名前缀扩大范围。

桌面布局改动须用中英文长文本、亮暗主题和 140% 字号复验。窗口未设最小尺寸时用 800×600 内容区做压力测试。检查折叠内容聚焦后能否读全、操作能否完成。涉及失败处理时，核对错误归属、无重复 Toast、重试和数据回读，并注明故障注入边界。

**桌面 UI 落地按控件验收**：在实际 Electron 产品入口逐个核对字段标题、输入框、多行文字、下拉、单选与复选、操作按钮和错误提示。记录使用的公共组件或样式。专用交互保留行为，复用公共边框、焦点、字体、间距和状态色，并说明局部覆盖的依据。逐入口记录亮／暗、键盘焦点和可触发的字段、面板或页面错误证据。无对应状态写明原因，未复验留作待办。公共弹窗壳只证明壳层接入，不能替代控件验收。已有 `capturePanelThemes` 的桌面用例可同时设置 `JIEYU_PANEL_THEME_AUDIT=1 JIEYU_PANEL_FOCUS_AUDIT=1`，按入口定向运行。逐控件聚焦检查会核对公共按钮、图标按钮、复选和单选的石墨环颜色、1.5px 粗细及 2px 偏移。贴边内框、程序返回焦点和视频深底用 `capturePanelThemes` 的 `focused` 参数指定实际目标，另验 Tab 顺序、关闭后焦点返回和业务错误。比对亮暗实际计算样式，检查字号、行高、文字色、圆角、边框、投影、间距和悬停／选中／禁用；复合行逐项核对对齐与遮挡，覆盖有数据、超限和恢复状态。

**桌面集合展示**。首页与项目中心的居中空态复用 `DesktopEmptyState`，稿件和资料双视图复用 `DesktopDashboardEntry` 与 `DesktopCollectionState`。分别验证首次读取、已确认空集合、搜索无匹配、首次失败、刷新失败保留内容与重试。核对不同对象的文案、空白区聚焦、标题 Space 不打开、Enter 打开、Shift+F10 菜单和 Esc 焦点返回。故障注入只用于隔离测试项目。

**桌面页面与浮层**。一级标题用 `DesktopPageHeader`，首页工具栏用 `DesktopDashboardToolbar`，视图切换和稿件／片段选择用 `PanelButton` 的 `choice`。横向标签用 `DesktopTabs`，保留首页分段、层属性下划线和设置纵向导航的区别。媒体可用性用 `DesktopMediaQualification`，缺失文件不得显示可用。菜单用 `ContextMenu` 或 `desktop-action-menu`，非菜单浮层复用 `desktop-popover` 外框，保留滑杆和列表框的语义。逐入口打开 Electron，记录亮暗截图，实测标题换行与操作区对齐、筛选及清空、选中与悬停叠加、禁用、方向键／Home／End、浮层视口边界和 Esc 焦点返回。检查公共组件及调用方，更新验收记录后再写 CSS 基线。

**面板代码门禁**。运行 `npm run check:panel-controls -- HEAD` 看本地差异。常规 `check:changed`、推送前检查和 CI quality 使用各自比较基点。新增或修改的原生表单控件先用 `FormField`、`PanelButton` 等公共组件。选择器、单选行及专用交互按公共样式接入。桌面操作菜单复用 `context-menu` 或 `desktop-action-menu`，图标提示复用 `IconTipButton` 或 `IconTipTrigger`，避免重复原生 title。展开浮层后核对边缘点击命中、键盘焦点和 Esc 返回。业务 CSS 和内联样式不要覆盖公共控件外观。确需例外时在[面板验收记录](design/jieyu-paper/panel-acceptance.json)的 `exceptions` 按报错指纹逐条写交互依据和复用方式。指纹绑定文件及控件或样式声明，不接受整文件放行。

1. 在对应 `tests/e2e-desktop/*.spec.ts` 调用 `capturePanelThemes(panel, '入口名')`。用上述两项开关运行定向 Electron 用例，查看亮暗截图并实际操作键盘与错误分支。
2. 用 `npm run check:panel-controls -- --proof <测试输出目录>/panel-入口名` 读取两套 PNG 和焦点结果。把输出的 `capturedAt`、`light`、`dark` 连同 `spec`、`scope`、检查输出的 `files` 源码指纹记入验收记录。一次场景只关联确实覆盖的文件。更新 `keyboard` 中的 Tab 顺序与关闭焦点落点，在 `error` 写实测错误与恢复结果。没有对应状态写具体原因。未完成的分支保留在验收清单。删除入口时同步删除失效记录。
3. 重新跑检查。门禁比对静态差异、用例调用和记录完整性，无法判读截图或替代实际操作。不得改时间戳、沿用旧截图或批量放行来消除失败。CSS 基线最后单独核对。

**证据门禁**：新模板与本次改桌面 UI 所关联的 spec 须填设计状态、设计依据、运行证据、变更与授权、组件与变量、清退与引用、结案。候选不能满足实施前置；延期不能以空泛“待审”结案。`check:ui-design-draft` 校验台账结构与仓库引用；纯 Pixso 任务另传当次 MCP 盘点 `--snapshot <JSON>` 核对节点与入链。静态通过只证明记录约束，不证明已操作应用或读过最新画布；人工复核实际证据。存量 spec 不伪造历史证据，下一次相关 UI 改动时补齐。

### 5.3 Implement（执行 Plan，逐步验证）

- 严格按 Plan 中的落位文件清单执行；不顺手"改进"无关代码（Surgical Changes）。
- 每完成一个落位文件就跑相关 `typecheck` / 定向 `vitest`，**不要憋到最后**。
- 涉及 `src/ai/**` 改动时跑 `npm run check:agent-evals:full`；其余改动跑 `npm run check:agent-evals:smoke`。
- 触及编排 / 复杂度时跑 `npm run check:architecture-guard`。
- 高风险或 UI 觉察大改默认套 feature flag（`src/ai/config/featureFlags.ts`），`false` 合并，自用 1 周后切默认 `true`；详见 §五.5 feature flag 工作流。

#### 5.3.1 Agent evals 分层（L1 pre-merge 接线）

`npm run check:agent-evals` 分两档：

- `check:agent-evals:smoke`（suite 里 `tiers` 含 `smoke` 的 case；当前覆盖错读路径、业务逻辑落到编排层、UI 文案落到 `src/ai/messages/`，外加语义 case）：
  - `typecheck`
  - `architecture-guard-core`
  - `ai-messages-isolation`
  - `agent-evals-semantic-cases`
- `check:agent-evals:full`：跑 [suite.v1.json](scripts/agent-evals/suite.v1.json) 里的全部 case。档位和个数以该文件为准，不在这里记死。

**接线**：smoke 接 L1 pre-merge（与 `AGENTS.md` 单人合并门槛一致）；非 `src/ai/**` 改动只跑 smoke 即可，full 仅在 AI 改动或 release 前跑。

#### 5.3.2 纠错 → 确定性约束与回归验证

每个 AI 引入的产线 bug（包括"明明 typecheck 过了却线上炸"、"明明 lint 过了却行为错"等）必须遵守：

1. **先定位根因，按以下顺序选择防复发手段**：能用业务接口／类型消除错误选择，优先收紧接口；能机械识别的错误，加静态检查；行为错误，补定向 vitest／E2E／性质测试；仍需判断的事项，最后才补文字规则。不为单个失误叠加所有层，也不把文字说明当作验证。
2. **修复前建立可复现检查**，确认它能捕获原失误，再修根因并验证结果。接口约束和静态检查同样需要反例证明能拒绝错误用法；已有检查能复现时直接复用。
3. 需要 agent eval 调度的检查在 `scripts/agent-evals/suite.v1.json` 引用（tiers 至少含 `full`，高频且轻量的检查可含 `smoke`）；已有领域测试会被 CI 执行时，无须仅为登记再包装一个 eval case。
4. PR 描述记录 bug 现象、防复发手段和实际验证命令／结果；新增 eval case 时附 ID，便于追溯。

#### 5.3.3 使用说明同步（首轮只提醒）

作者或执行开发的 Agent 在提交前运行 `npm run check:user-guide-impact -- --base HEAD` 预览未提交影响。新增或修改用户任务时主动查找未映射入口，核对实际可用条件、步骤、结果、失败和重试。写入操作须重开读回。按教学需要同步正文、示例、图表、截图及场景。未开放功能不提前写进公开操作步骤。交付时说明已改文章、无需修改的依据、验证证据和未验范围。

按[手册维护约定](user-guide/README.md#随功能变更维护)，对变更的 ADR、有效 spec 和具体开关键，在提交消息中按对象独立写 `Guide-Impact:` 行，区分 update、plan、none。示例必须缩进或放入代码围栏。提交后用 `npm run check:user-guide-impact -- --base HEAD^ --head HEAD` 复核本次提交，跨提交用共同基线。脚本只提示，遗漏和文字准确性由作者与审阅者负责。

### 5.4 Commit（commit msg 附验证证据）

**目标**：让审阅者（即使是未来的自己）能从 commit msg 一眼看到"做了什么 + 验证过什么"。

**Commit msg 必含**：
1. 标题：祈使句 ≤ 72 字
2. 正文：改动动机（"为什么"，而不仅是"什么"）
3. 验证证据：实际跑过的命令 + 关键结果摘要，例如：
   ```
   Verified:
   - npm run typecheck → 0 errors
   - npx vitest run src/hooks/transcription → 142 passed
   - npm run check:architecture-guard → OK
   ```

**禁止**：未跑实际命令就在 commit msg 写 "verified" / "tested"。

**交付四问**：PR 描述与任务交付说明逐项回答；不适用时写明原因，未验证时明确范围，不以已有测试文件代替运行证据。

1. **入口**：用户从哪里触发？实际验证了哪个 UI／命令／业务入口？
2. **结果**：检查了什么业务结果？附实际验证命令与结果。
3. **读回**：涉及持久化时，是否关闭重开后核对？注明重开范围（连接／会话／进程）。
4. **失败分支**：验证了哪些失败、取消或重试场景？哪些尚未覆盖？

### 5.5 Feature flag 工作流

- 高风险或 UI 觉察大改：在 [src/ai/config/featureFlags.ts](src/ai/config/featureFlags.ts) 注册 `boolean | enum` flag（项目的 flag 注册表，AI 与非 AI 共用）。
- 新 flag 默认 `false` 合并 → 自用至少 1 周 → 再切默认 `true`。已有 flag 的默认值以该文件为准。
- 构建期默认来自 `import.meta.env` 的 `VITE_*`。`localStorage` 只覆盖 `jieyu.aiAgentRuntimeV2Enabled`，不是每个 flag 的运行时开关。
- Flag 收口：稳定 1 个 release cycle 后清理 flag 与所有分支，不留长期 dead 分支。

### 5.6 默认工作流（小任务跳过 Explore）

对于小修复或单点抽离（单文件 ≤ 10 行，无新落位文件）：
1. 跳过 Explore（但仍需说明假设）。
2. Plan 可压缩到 1–2 句（改哪个文件 + 验证命令）。
3. Implement 同上。
4. Commit 验证证据**不可省**。

## 六、禁止模式

禁止以下模式在本仓库中继续扩散：

1. 直接在页面组件中写数据库或 service 编排细节。
2. 在 Orchestrator 中继续累积新的成簇业务回调。
3. 把大块业务逻辑包进一个新的 mega-hook，只是把问题从组件平移到 hook。
4. 因为“想复用”就过早抽象，导致边界更模糊。
5. 引入与当前仓库不一致的目录体系（如强行切到 `src/features/...`）。

## 七、拆分后的必做项

任何结构性拆分完成后，默认应同步完成：

1. focused tests
2. 结构守卫或结构测试更新
3. 必要文档更新
4. 类型检查与相关回归验证

如果用户没有明确排除测试或文档，代理应默认补齐这些项。

## 八、提交前自检

在结束任务前，代理应自问：

1. 新增业务逻辑是否还留在页面编排层？
2. 下沉目标是否选对了，而不是机械抽成 hook？
3. 是否触发了 300 行 / 12 hooks 阈值？
4. 是否补了 focused tests、结构守卫、文档？
5. 这次改动是在减少未来复杂度，还是只是转移复杂度？

如果答案不理想，应继续重构，而不是直接停止。

### 8.1 按改动触发本地检查

- **桌面持久写入**按入口追到真实写者，核对历史效果、作用范围、业务回读和回放。clear 同步更新独立名单与穷尽解析，禁止前缀兜底。跑 typecheck、operationContract、sessionHistory 和受影响领域测试。不可逆、preserve 或放宽检查须按 [ADR-0183](docs/adr/0183-desktop-write-history-coverage.md) 逐项确认并留证。按[桌面写入历史覆盖门禁](docs/execution/specs/desktop-history-coverage/tasks.md)核对入口和例外。
- **历史登记**：新增桌面契约方法和持久写点须登记独立场景。UndoPolicy 无 keep，门禁拒绝任何待迁方法。运行 `npm run check:desktop-history-coverage -- --base origin/main` 和 `npx vitest run src/db/desktop/historyCoverage.test.ts`；静态检查仅核登记与写点差异，仍须实际执行场景。

- **入口**：编辑期间运行 `npm run check:changed`；`--base <ref>` 指定比较起点，`--dry-run` 显示计划。默认比较 upstream 的 merge-base（无 upstream 时依次找 origin/main、main、HEAD），包含暂存、未暂存和未跟踪文件。命中的检查读取整个工作区，不声称只校验暂存内容。
- **push 前**：`.husky/pre-push` 按 Git 传入的真实本地/远端 SHA 触发同一入口；新分支比较现有主线，远端对象缺失则保守检查全部路径，删除引用不跑源码检查。待推送 commit 须是当前 HEAD，且工作区干净，避免未提交修复掩盖待推送版本。不要自动 stash 或移动用户改动。
- **CSS**：CSS、生产 TSX、样式工具、token 与 CSS 检查配置触发 `check:css-architecture` / `check:css-a11y` / `test:visual-css`。最后一项只是源码哈希，不是渲染验收；桌面 UI 仍跑相关 `test:e2e:desktop-project -- --grep "<用例>"` 并核对界面。门禁逐项报告耗时，首版保持 pre-commit 轻量，不把 CSS 三件套或全量 vitest/desktop-flow 塞入其中。
- **基线**：先修新违规，再评估基线变化。CSS 哈希仅在核对实际界面后手动更新；a11y 等违规白名单须逐项说明接受原因与偿还方式。入口不自动运行 `write-baseline`，不得用重写白名单接受新违规、放宽断言或取消严格类型来消除失败。
- **语言**：desktop-flow 各 Electron 启动默认显式 `locale: 'en-US'`，小范围 locale smoke 同时验证 en-US / zh-CN。英文用例允许精确英文标签，共用双语用例使用双语选择器。`check:desktop-selectors` 检查 UI 标签调用中的纯中文字符串、正则及可解析常量；中文文稿名/正文等测试数据使用紧邻的 `// desktop-selector-data: <原因>`，明确中文断言使用 `// desktop-selector-locale: <zh-CN 原因>`。动态标签、旧英文和两种语言的正确性仍靠定向运行验证；改字典时 grep 相关 key 的旧中英文文案并复核测试，不能只靠该静态门。
- **schema / UI**：schema 变化必须运行独立的 `src/db/desktop/schema.test.ts` 合同，保留人工审阅的预期清单，不能从同一 schema 自动生成预期使断言自证。删除/改名入口时，同 PR 复核并运行相关测试；业务行为仍存在就改入口继续验证，不机械删测，也不强制测试文件必须改动。路径门运行现存同名领域测试和已修改测试，不替代代理补查跨模块行为与端到端路径。
- **失败分类**：安装/网络日志已确认的基建 flake 可重跑一次并保留首轮日志；产品断言、类型或确定性检查失败先修复，不将未知失败归为 flake。CI 保留现有兜底，不另造流程。
- **Research / adapt（2026-11-24）**：复用仓库门禁与 TypeScript AST，不加依赖。Git 原生 [pre-push 输入合同](https://git-scm.com/docs/githooks#_pre_push) 提供实际待推送引用；Playwright 原生 [Electron locale](https://playwright.dev/docs/api/class-electron#electron-launch-option-locale) 固定浏览器语言，无需在产品里加测试专用语言开关。

## 九、面板 CSS 视觉层级规则

### 最多 2 层可见容器（Two-Layer Visible Container Rule）

面板从外到内的视觉嵌套中，**同一路径上最多只允许 2 层带显式 `border` 的容器**：

- **第 1 层**：面板外壳（Shell），如 `.la-shell`、`.dialog-card`
- **第 2 层**：区域面板（Region Panel），如 `.ob-list-panel`、`.ob-bridge-panel`、`.om-browser`、`.lm-history-panel`
- **第 3 层及以下**：禁止使用 `border`，必须用以下替代手段区分层级：
  - 背景色差异（`background` + `color-mix` 调整明度/饱和度）
  - 间距（`gap`、`padding`）
  - 圆角（`border-radius`）配合背景色
  - 状态边框除外：交互态（如 `active`、`focus-visible`、`error`）可临时显现边框

### 适用范围

- 所有 `language-asset-section-contract.css` 合约层样式
- 所有 `language-metadata-workspace.css`、`orthography-bridge-workspace.css`、`orthography-manager-panel.css` 页面样式
- 未来新增的任何面板 CSS

### 判断方法

新增带 `border` 的容器前，沿 DOM 路径向上数已有显式 `border` 的祖先容器数量。若已有 ≥ 2 层，则当前容器不得再加 `border`。

### 例外

- 语义性边框：`<hr>`、分割线（`border-top` 作为逻辑分隔线）不计入容器层数
- 交互反馈边框：`:focus-visible`、`:active`、`-active`、`-error` 等状态可临时显现
- 表单控件原生边框（`<input>`、`<select>`、`<textarea>`）不计入容器层数
