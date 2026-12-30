---
title: 解语工程规范
doc_type: agent-instructions
status: active
owner: repo
last_reviewed: 2026-12-30
applies_to: ["cursor", "github-copilot", "kimi-cli"]
---

# 解语工程规范

## 权威范围与单一事实来源

- **本文件**是解语仓库内 **项目级工程约束**（编排层与 controller 边界、目录落位、复杂度阈值、`check:architecture-guard`、面板 CSS 双层边框规则等）的 **唯一完整正文**；按影响范围查阅相关章节。
- [AGENTS.md](AGENTS.md) 定义授权、验证和审查边界。

- **若摘要与本文不一致**，以本文为准；更新项目级约束时只改本文正文，并同步检查 `AGENTS.md` 中的交叉引用是否仍正确。
- **UI 文案与 AI 内部 formatter 文案分层**：用户可见字符串走 `dictKeys` / `src/i18n`；面向模型/工具输出的固定句式放在 **`src/ai/messages/`**（如 `structuredAnswerCopy.ts`），勿与界面字典混在同一命名空间。

本规范适用于在解语仓库中工作的 AI 编码代理。

## 0. 适用范围

页面和组件遵循 §一至四，风险与交付见 §五，路径检查见 §8.1，面板边框见 §九。桌面及旧 Web 用例按 [AI_QUICKSTART §4](AI_QUICKSTART.md) 分流，完整 desktop-flow 交给 CI。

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

## 五、按风险组织工作

### 5.1 范围

核对真实入口、已有实现与约束。重要产品行为、架构选择、兼容性或授权未决时集中询问。已批准范围直接推进，不重复审批。

### 5.1.5 Research

按风险和不确定性调研，已有实现或仍有效的研究可直接复用。新技术、算法、存储、外部集成等存在实质不确定性时查证成熟实现和规范。说明复用、适配或自研依据及相关风险。新增依赖交代维护、体积、许可和集成成本。命中 SDD 则在 design.md §1 记录结论或引用和适用范围。

### 5.2 方案与验收

明确行为、落位边界和验证方式。桌面精稿及实现遵循 §5.2.2。运行截图不入 Git，正式教学图例外仍按 [ADR-0145](docs/adr/0145-formal-user-guide-synthetic-images-in-git.md)。

#### 5.2.1 SDD 三件套触发条件

跨模块新功能、重大架构调整（含 ReadyWorkspace 装配和时间轴单 host 合同）、持久化格式或迁移、复杂交互需要 [规格三件套](docs/execution/specs/_template/)（requirements.md、design.md、tasks.md）。可更新对应的现行规格，实施依据须脱离 draft。

守卫识别 schema、迁移和页面 controller 同时触及 service 或 db 的跨层风险。其余风险按实际行为判断。单独新增 controller、service、flag 或文件数量不决定是否立项。低风险局部改动直接说明验证范围。桌面 UI 的既有精稿证据门禁独立适用，可关联已有规格。

#### 5.2.2 精稿：先核实 → 定差异 → 出稿 → 采用与清退

适用于画稿、改稿、评审、反向同步及代码实施，不以出现源码 diff 为前提。采用／清退合同见 [设计正文 §10.1](design/jieyu-paper/DESIGN.md#101-稿件生命周期与变更收尾) 与 [ADR-0182](docs/adr/0182-design-evidence-and-current-only-workspace.md)。

1. **核实现状**：读取设计正文相关章节、`src/styles/tokens.css`、Pixso 阅读入口、现行组件和适用状态，核对局部替代依据。按本次影响范围实际走入口及正常、取消、失败／重试路径；纯视觉调整核对受影响显示状态。记录代码 revision、工作区相关改动、命令／操作、截图或 trace 位置和观察结果。相关实现或设计变化后重新核实。运行态说明现在发生什么，已确认决定说明应该发生什么；现存 bug 不自动成为规范。
2. **定差异与授权**：记录保留行为、拟改外观、新增行为和未验证项。有明确有效的用户决定／ADR／局部替代，按依据处理并记录；实质冲突交用户决定。行为、主要分栏和操作入口的变化先提交方案；体系内字号、间距、颜色、对齐和组件复用自主完成。既有行为不可核实或 Pixso MCP 不通时，只能继续有明确缺口的候选分析；不得定稿、更新现行依据或据此实施。新功能核实现有相关部分，新增部分凭用户确认的正常／取消／失败／返回行为方案及成稿进入实施，产品运行验收另记。
3. **出稿与复核**：使用现行主组件实例、语义变量和样式，记录组件 ID 与 token；每次新画或修订精稿，每个涉及的业务场景都画齐青绿亮、青绿暗、墨色亮、墨色暗，逐一复核窗口／字号及本次相关状态。不能由组件存在、变量已绑定或静态图推断实现／运行通过。模板的依据字段适用于纯 Pixso 任务；没有产品 spec 时写入现行设计台账的任务记录，不为画稿建立无关 controller/service 或三件套。
   - **评审返修**：首次送审按场景登记 `candidate` 的文件键、范围与四态画板 ID，保留评审问题与恢复条件。收到修改意见后先读回原稿和人工修改，按 [§10.1](design/jieyu-paper/DESIGN.md#101-稿件生命周期与变更收尾) 在原节点修改，复核后用原链接送审。退回修改不等于否决，继续评审期间不得清退原稿。
   - **出稿粒度**：新工作区、主要布局变化及依赖上下文的交互保留完整场景。菜单、弹窗、按钮及局部差异优先用现行实例和局部稿。连续流程保留关键场景与可操作原型，触发器、目标、浮层和返回路径一起维护。主题、语言、字号、错误恢复和可达性差异保留必要视觉证据。按风险覆盖运行测试，不按用例数量复制整屏，也不为减少图层移除有效证据。
   - **定位与权限**：按[业务分页面索引](design/jieyu-paper/DESIGN.md#精稿页排布)和[台账](design/jieyu-paper/design-registry.json)核对业务区、文件键、节点及核准目标页。工作台和转写分别在各自页面维护。写前核对文件与用途，克隆或新建后读回父页。跨文件操作按 [ADR-0193](docs/adr/0193-pixso-workspaces-and-node-identity.md) 核实授权、依赖和读回。生成变量清单不授予远端写入或发布权限。
4. **采用与清退**：行为／主要布局／入口变化须用户确认成稿；纯对齐已有决定可由 agent 验证后采用并报告范围。定稿当次按设计正文 §10.1 整合状态、迁移引用，每个场景只留墨色亮，删除其余三态及已被替代的旧稿。复查原型并读回后再报告清退结果。返修期间保持候选状态，评审结束时明确采用、否决或延期；未决项集中交用户拍板，延期写待决问题与恢复条件。历史积压只有明确否决／废弃／完整替代依据才自主清理，缺少接受记录只进入待决清单。

**AI 出稿时如何选择证据**

先在现有任务记录中说明本次改变什么、沿用哪个完整场景、需要补哪些视觉差异和行为验证。按[设计正文 §10.1](design/jieyu-paper/DESIGN.md#101-稿件生命周期与变更收尾)核对工作区与副本。下表用于选择场景和画幅，可组合使用。局部稿同样出四态，表中保留项均指墨色亮定稿。

| 本次变化 | Pixso 中保留 | 另行验证 |
| --- | --- | --- |
| 新入口、主要分栏、窗口适配 | 完整工作区及发生布局变化的关键尺寸 | 实际入口、缩放、焦点顺序和遮挡 |
| 既有控件的状态或文案 | 复用实例，保留能看出变化的局部。长文本改变相邻布局时补足上下文 | 相关主题、语言、字号与键盘状态 |
| 菜单、弹窗、批量操作 | 触发位置、作用对象、关键选择及结果。若锚点、遮罩或可用空间影响操作，保留完整场景 | 取消回焦、冲突是否写入、失败重试和返回后的选择 |
| 连续或跨区流程 | 保留关键场景，关联可操作原型。可用独立 HTML 演示复杂分支 | 从真实起点走到结果并返回。模拟行为、Pixso 跳转和产品运行各自记录 |

例如批量设置受话人，完整稿交代入口和选中范围，局部稿并列呈现三段原值、部分选中与补齐结果。冲突定位涉及时间轴时保留高亮语段、上下文和返回入口。重复提交、撤销和重试用交互验证，不为每条断言复制工作区。

交付前从现行入口反查一次。若还要拼接旧稿才能理解行为，先把有效状态补齐。核对目标文件、父页、主件关联、各模式值、样式覆盖及引用。原型目标为空、仅有占位编号或不能播放时，列出受影响的起点和未验证路径，不用交互条数、截图一致或 HTML 测试代替原生跳转验收。将采用结论、实现进度、运行结果和遗留风险分别写回现有记录。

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

### 5.3 实施与验证

按完整行为单元验证。交付前完成类型检查、受影响领域回归和 §8.1 适用门禁。编排或复杂度变化运行架构守卫，风险跨域时扩大覆盖。合并与发布要求保持不变。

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

交付时说明实际入口、业务结果、相关失败／取消／重试、未验证范围及命令证据。持久化另注明重开层级和读回结果。

### 5.5 Feature flag 工作流

见 [ADR-0207](docs/adr/0207-completed-work-ships-enabled.md)。

- 开发完成并入 `main` 的功能默认开放。默认构建直接可用。
- 除非用户明确要求，不新增 feature flag。
- 已有 flag 仍登记在 [src/ai/config/featureFlags.ts](src/ai/config/featureFlags.ts)。默认值以该文件为准。改默认值或清理开关须用户明确要求。
- 构建期默认来自 `import.meta.env` 的 `VITE_*`。`localStorage` 只覆盖 `jieyu.aiAgentRuntimeV2Enabled`，不是每个 flag 的运行时开关。
- CI 主路径（`electron-smoke.yml` 的 `smoke` / `desktop-flow` 分片，以及 `windows-installer` 调用的 `scripts/test-windows-ffmpeg-installer.ps1`）不得设置 `VITE_DESKTOP_*`。默认构建跟 `featureFlags.ts`。仍默认关闭的桌面开关由 `desktop-flag-rollback` 显式打开覆盖。`npm run check:desktop-default-flags` 守这条。
- 用户要求保留的 flag：稳定后清理 flag 与所有分支，不留长期 dead 分支。

### 5.6 CLI Native 业务能力对等

- 从正式合同派生可公开的参数，显式隔离会话凭据、目标约束与确认信息。UI 引入联动、默认值、筛选或多步写入时，检查业务逻辑是否应共享。即使方法名未变，也要核对影响范围、失败路径及重开结果。每个变更说明遗漏 CLI 时哪项反例会失败。

按 [ADR-0208](docs/adr/0208-agent-native-desktop-parity.md)，新增或改变正式业务任务时，按用户结果与风险分支登记，覆盖页面、宿主、worker、文件交付和恢复路径。适用于新增入口及已有入口行为变化。

- 在所属规格或 PR 记录任务 ID、触发动作、领域合同、读写与文件副作用、独立 CLI／转交／助手／MCP 各自资格、预演、回执、撤销、真实读回证据。未开放项列出具体缺口、依赖、负责模块和关闭批次。纯视觉、内部维护和旧兼容项写明排除原因。
- 权限声明随正式操作与查询登记维护。运行时默认拒绝未声明的入口和分支。禁止从历史策略、名称、类型字段或审计表自动授予权限。禁止独立 SQL 写路径和绕锁重试。
- 普通 CLI 写默认预演，确认时重验。永久清理、覆盖恢复、授权变更和对外发送研究数据只能发起请求，由桌面独立审阅，审批不可跨目标复用。无宿主或授权失效时拒绝。MCP 仍不得直写或自行采纳。
- **分母按正式交付结果核定**。逐项核对默认桌面入口、实际业务结果、所属切片验收和产品决定。页面可达、存在处理器、历史用例通过均不足以证明交付。未开发或仅有基础实现的结果列为“待随模块交付”，标明切片、证据和依赖，不进入当前分母。纯视觉、内部维护、重复及退役结果另列。混合模块按任务分支判定，已交付的受限操作和缺口不得移出分母。
- **存量分批补齐，增量同步交付**。存量以 [1e-2 校准矩阵](docs/execution/specs/desktop-cli-contract-access/design.md#p0-业务结果基线) 为准。此后新增、扩展或改变正式业务结果，包括未来模块首次交付，须在同一切片实现 GUI 与 CLI 能力。规格列出任务 ID、目标范围、稳定身份、发现及输入输出 Schema、权限、副作用、错误恢复和回归命令。复用统一操作与查询合同，权限按入口独立声明。不得仅登记缺口后宣告新功能完成。
- **交付验收**。同一合成项目从 GUI 和真实 CLI 比较结果，验证公开参数能表达桌面业务请求，覆盖越权与失败。按风险验证预演、审批、幂等回执、重开、撤销或恢复。受限操作以发起、桌面独立决定与核实为等价路径。助手和 MCP 未获准的能力保持拒绝。同步更新任务分组、矩阵与反例测试。复用合成项目及预期，Agent 自主任务评估留到智能体开发阶段。移入当前分母时仅通过验收的结果进分子，缺失证据须明示并补齐，禁止将已覆盖项静默降级。

## 六、结构治理

结构拆分按职责降低复杂度，避免薄 hook、mega-hook 平移和提前抽象。保留 focused tests、结构守卫或测试、必要文档、类型和相关回归检查。

## 七、协作

主代理核对受影响入口和合并后的证据，确保独立改动在同一版本上成立。

## 八、提交前检查

### 8.1 按改动触发本地检查

- **桌面业务对等**按 §5.6 核对登记与缺口。触及 1e 合同、桥接、历史登记、调用路径或交付范围时跑 `node --test scripts/cli-baseline.test.mjs` 和 `node scripts/audit-desktop-cli.mjs --check --base origin/main`，有差异先审分支和资格，再运行无参数版本更新[矩阵](docs/execution/specs/desktop-cli-contract-access/design.md#能力矩阵)并复核差异。脚本逐项对照基线，拒绝新增普通缺口、已覆盖结果退化和已纳入任务消失。变更任务身份或风险分类须先核实兼容性和审批依据。运行 `npx vitest run src/desktop/cli/deliveryParity.test.ts` 核对公开合同。静态快照和示例无法保证运行时语义。新增、变更和已覆盖任务另以同一合成项目分别从 GUI 与真实命令执行，比较对象、关联、文件、拒绝路径和重开结果。授权受限项验证无批准零副作用和批准后单次执行。保留现有持久化独立复审与合并门禁。
- **桌面持久写入**按入口追到真实写者，核对历史效果、作用范围、业务回读和回放。clear 同步更新独立名单与穷尽解析，禁止前缀兜底。跑 typecheck、operationContract、sessionHistory 和受影响领域测试。不可逆、preserve 或放宽检查须按 [ADR-0183](docs/adr/0183-desktop-write-history-coverage.md) 逐项确认并留证。按[桌面写入历史覆盖门禁](docs/execution/specs/desktop-history-coverage/tasks.md)核对入口和例外。
- **历史登记**：新增桌面契约方法和持久写点须登记独立场景。UndoPolicy 无 keep，门禁拒绝任何待迁方法。运行 `npm run check:desktop-history-coverage -- --base origin/main` 和 `npx vitest run src/db/desktop/historyCoverage.test.ts`；静态检查仅核登记与写点差异，仍须实际执行场景。

- **入口**：编辑期间运行 `npm run check:changed`；`--base <ref>` 指定比较起点，`--dry-run` 显示计划。默认比较 upstream 的 merge-base（无 upstream 时依次找 origin/main、main、HEAD），包含暂存、未暂存和未跟踪文件。命中的检查读取整个工作区，不声称只校验暂存内容。
- **push 前**：`.husky/pre-push` 按 Git 传入的真实本地/远端 SHA 触发同一入口；新分支比较现有主线，远端对象缺失则保守检查全部路径，删除引用不跑源码检查。待推送 commit 须是当前 HEAD，且工作区干净，避免未提交修复掩盖待推送版本。不要自动 stash 或移动用户改动。
- **CSS**：CSS、生产 TSX、样式工具、token 与 CSS 检查配置触发 `check:css-architecture` / `check:css-a11y` / `test:visual-css`。最后一项只是源码哈希，不是渲染验收；桌面 UI 仍跑相关 `test:e2e:desktop-project -- --grep "<用例>"` 并核对界面。门禁逐项报告耗时，首版保持 pre-commit 轻量，不把 CSS 三件套或全量 vitest/desktop-flow 塞入其中。
- **基线**：先修新违规，再评估基线变化。CSS 哈希仅在核对实际界面后手动更新；a11y 等违规白名单须逐项说明接受原因与偿还方式。入口不自动运行 `write-baseline`，不得用重写白名单接受新违规、放宽断言或取消严格类型来消除失败。
- **桌面默认构建**：自用或核对默认界面时跑 `npm run desktop:dev`，不要在命令里写 `VITE_*`。该命令启动时打印提交号、工作区是否干净、以及当前 `VITE_*` 覆盖项。报告须含提交号、`git status` 是否干净、以及构建时 `env | grep VITE_` 是否为空。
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
