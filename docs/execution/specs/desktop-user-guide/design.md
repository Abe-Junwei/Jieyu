---
title: 解语内置使用说明 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-11-29
source_of_truth: desktop-user-guide-spec
depends_on:
  - ./requirements.md
---

# Design — 内置使用说明

## 1. 成熟方案扫描 / Research

- 完整来源、比较与避坑见[调研方案](../../plans/desktop-user-guide-research-and-delivery-2026-11-26.md)。
- 既有模式：user-guide已是VitePress1.6.4独立包，有导航/页目录/local search/Pages；桌面已有协议和Playwright截图。
- 标杆：GitLab同MR文档、版本匹配/help、专用截图场景；Oleafly按任务/选项组织；Obsidian隔离练习。
- 规范：Docs as Code、Diataxis、Playwright用户可见行为、W3C文字替代/键盘、Electron安全协议。
- 反模式：从diff自动发布散文、只测截图、旧站原样当桌面手册、路径变化强制凑文档diff、Actions工件作永久图床。
- 坑：主窗口重载清会话；网站base/动态资源/索引/CSP；函数序列化；跨OS截图；PDF锚点/字体；功能flag泄漏。
- 决定：**复用+适配**已有VitePress和Electron；不新建React阅读器/站点框架。不升依赖，实际体积/性能须测，MIT和传递notice须核对。

## 2. 架构选择

- state：打开请求/错误反馈；derived：topic与可用文章；effect：窗口/协议；actions：打开/定位/打印；routing：独立帮助站。
- 单一内容源user-guide/src；web保留/Jieyu/，desktop独立根与.html；print按同一导航内容生成。
- 帮助以内嵌 `WebContentsView` 覆盖主窗口内容区（左侧栏保留），不再开独立窗口（2026-11-28 取代原独立 BrowserWindow 方案）；主界面保持挂载但 `inert`，关闭后回到离开时的界面、焦点回到触发入口；不用主窗口createWindow附带的会话清理，不改产品路由。
- 点左侧栏任一项或路由变化即离开帮助；帮助页右上角仅图标的「×」（无文字、无按钮边框；`aria-label`「关闭使用说明」）经 `jieyu-help://local/__return__` 通知主进程关闭（面板 dismiss，不是文档内 Back）。
- 内嵌帮助无顶栏汉堡：说明目录侧栏在任意窗口宽度下保持停靠，正文 `padding-left` 与侧栏同步，避免窗口模式下侧栏收起后留下空白槽。
- main校验sender/topic；help无preload、nodeIntegration=false、sandbox/contextIsolation=true；只读jieyu-help协议限定打包根。
- 帮助使用独立非持久session，其protocol/CSP在该session注册，隔离主应用defaultSession全局CSP；
- 独立CSP/导航与外链白名单；不降低主应用CSP。缺文件404，不回退产品index；帮助不依赖项目打开。
- 稳定topic→路径+显式anchor；导航/索引/PDF/直链共用可用列表。暂只做中文；英文界面入口标注「中文」，窗口标题走字典。
- 帮助窗口跟随应用主题，不提供独立主题切换。
- 复用VitePress local search；1.6.4函数配置会用new Function恢复，P1先测默认中文召回/严格CSP，必要时静态导入适配，不默认unsafe-eval。
- image/scenario/article以稳定ID关联，不自造步骤DSL；真实UI完成核心动作，保存后重开读回。
- 正式图走 [ADR-0145](../../../adr/0145-formal-user-guide-synthetic-images-in-git.md) 窄例外入 Git：仅审过的合成教学图并设大小预算；候选/失败图仍只进 CI 工件。清单与首图提升尚未落地前正文可不含正式插图。
- 轻量结构错误阻断；代码变更影响提示保持ADR-0051，不新增无文档diff硬拦。

## UI 精稿对照

- 2026-12-02 用户采用并授权落代码：Pixso `172:1` 的实际场景稿；现行帮助 `136:1` / `136:132` / `137:8745` 与备注 `143:349` 已同步。帮助普通文章正文 16/28、备注阅读正文 14/24，亮色统一 `--text-reading`（#455A64），暗色沿用次级文字色。保留 Noto 字体、标题、导航、表格、语义提示、时间、编辑输入及带下划线的主题链接；不改变语料与侧栏预览。

- 用户2026-11-27认可三列整体布局，但最新回复明确「调整后再实施」；随后用户确认独立 HTML 预览，并再次回复「可以」授权接入现有使用说明。
- Pixso文件va44BZLBUSYRQ7KoiO3PJw，精稿页19:6184，画板136:1「02 帮助 · 离线说明 · 色彩与内容区块」及136:132「03 帮助 · 正文流程图样式」。已用MCP读取、导出并目检。
- 已读取设计系统导航4:3747、字号4:560、组件导航77:7/控件77:4；正文/字重/语义变量遵循DESIGN.md，颜色复用src/styles/tokens.css。
- 对齐：独立1280阅读窗、专题导航、正文、页内目录、搜索与焦点；窄窗沿用文档主题折叠结构，不做移动产品入口。
- Impeccable按Read模式精修排版、行宽与间距，保留现有产品风格；正式内容以代码与验证为准，精稿演示不代表已有功能交付。

### 应用内情境入口局部精稿

- Pixso 精稿页 19:6184，画板 137:8657「04 帮助 · 情境入口 · 局部控件」，已用 MCP 导出并目检。局部控件，不画整页。
- ① 离开守卫（复用 19:17057）：在「放弃改动」旁加次级按钮「查看说明」（secondary 变体，不用 danger）；保存失败打开 `save-failed`，结果未知打开 `save-unknown`。
- ② 无录音空状态（复用 52:3121）：「导入录音…」下方加次级「查看快速开始」，打开 `import-recording`。
- ③ 打开失败：行内错误（danger-bg / danger-text 语义 token），不阻塞原操作。
- 侧栏导航故障修复沿用上述离开确认外观；本轮 Pixso MCP 重读 137:8657，未新增控件或改动样式。导航只用一个 blocker，录音确认后再走正文保存/放弃确认。
- 沿用现有 Button 组件与 token，不新建共享组件；文案走 `dictKeys`。

### 帮助内嵌于主界面（2026-11-28）

- Pixso 精稿页 19:6184，画板 137:8745「05 帮助 · 内嵌于主界面 · 侧栏保留」，1440×860，已用 MCP 读回截图目检。
- 比例：主界面最左侧栏 52px 保留，帮助入口激活；帮助视图覆盖 main，内部目录 240px（同 02 稿 136:1，搜索框 200px 居中、行高 36px、行距 4px、13px 字）、正文 ≤760px、右侧本页目录 224px；无顶栏（不显示站点标题与「使用说明」链接），搜索框置于目录顶部（外观同 136:1），右上角为仅图标的「×」。
- 依据：≥1440px 时 VitePress 默认按 `--vp-layout-max-width` 居中会把目录推离左缘，故设为 `100vw`；目录 240px（对齐 02 稿）、正文 ~720–760px 与常见文档站（MDN、Stripe Docs）一致。
- 弹窗层叠：帮助打开后新增的渲染层模态会关闭帮助；从已存在的离开确认打开情境帮助时保留确认，关闭帮助后继续选择。不在精稿内画叠层。
- 收尾时已通过 Pixso MCP 重新读取 137:8745 的主栏/帮助区结构与尺寸；布局沿用该精稿。

### 内容区块与视觉调研补充（2026-11-27）

- 参考 [GitHub Docs](https://docs.github.com/en/get-started/using-github/hello-world) 的方向感与任务步骤、[Linear](https://linear.app/docs/start-guide) 的分组导航、[Obsidian](https://help.obsidian.md/Getting+started/Create+a+vault) 的短任务分支、[Stripe](https://docs.stripe.com/payments) 的任务入口，以及 [Primer 语义色彩](https://primer.style/product/getting-started/foundations/color-usage/)。这些是借鉴结论，不复制站点布局或品牌色。
- 当前项使用品牌浅底；提示使用品牌浅底；注意使用 warning 色；危险仅用于真实丢失/覆盖风险。静态说明不加动态 alert role；标题和文字共同表达语义。
- 表格比较状态、条件与处理方式；流程图解释判断分支；图表仅用于存在真实数据、单位和来源的说明。保留文字步骤与替代说明，不以图替代操作说明。
- 本次精稿增加保存状态表、保存结果未知注意块、练习项目提示块和独立流程图样式。演示导航与内容不代表已经交付或通过业务验收。

## 3. 落位清单

| 位置                                                                                     | 职责                                                                      | 状态                                       |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------ |
| user-guide/src、.vitepress/config.mjs、.vitepress/theme/                                 | 正文、站点目标、主题与中文搜索分词                                        | 已实现                                     |
| user-guide/guide.json                                                                    | 文章状态、场景、源路径、dictKeys                                          | 已实现                                     |
| user-guide/scripts/guide-lib.mjs、build-guide.mjs、check-guide.mjs                       | 清单校验（含 dictKeys）、目标构建、新鲜度检查                             | 已实现                                     |
| user-guide/scripts/print-guide.mjs、rebuild-guide-search.mjs                             | 同源打印/PDF、搜索索引重建                                                | 已实现                                     |
| electron/helpView.ts                                                                     | 内嵌视图、协议注册与静态资源                                              | 已实现                                     |
| src/pages/useHelpViewLayout.ts、helpViewState.ts                                         | 内容区尺寸同步、离开帮助、焦点恢复                                        | 已实现                                     |
| src/desktop/helpDocument.ts                                                              | 路径解析、CSP、外链白名单                                                 | 已实现                                     |
| src/pages/useDesktopHelpController.ts                                                    | 打开请求和错误状态                                                        | 已实现                                     |
| src/DesktopApp.tsx、electron/preload.ts、electron/main.ts                                | 帮助按钮、窄 IPC、sender 校验                                             | 已实现                                     |
| tests/e2e-desktop/manual-flow.spec.ts、manual-recovery.spec.ts、manual-support.ts        | 真实教程与恢复场景                                                        | 已实现                                     |
| scripts/check-user-guide-impact.mjs、check-changed.mjs、electron-builder-before-pack.mjs | 影响提醒（dictKeys / 场景路径 / tokens 全局图）、打包前构建               | 已实现                                     |
| 正式图片目录与清单                                                                       | `user-guide/src/public/images/` + `screenshots.manifest.json`（ADR-0145） | 已提升首图 `getting-started-practice-edit` |

## 4. ADR 与规则

- ADR-0051：文档漂移只提醒；user-guide已有位置保持，不新建docs/manual。
- ADR-0145：审过的合成教学图可入 `user-guide/src/public/images/`；实运行验收截图与候选/trace 禁令保留。
- ADR-0086范围冻结不因研究自动解冻；#263/#255排期按主路线图核对，不新增首发阻塞。
- 不改项目schema/存储；ReadyWorkspace接口不碰。

## 5. Feature flag

- 沿用现有 featureFlags 机制；2026-11-29 用户要求提前开放帮助入口，取代原默认关闭的一周自用排期。
- 帮助入口开放不等于所有文章或功能均已验收；稳定一个 release cycle 后清理 flag，内容可用性从文章状态与构建派生。

## 6. 失败、兼容与回滚

- 打包资源坏/非法topic：显示字典错误并允许重试，不影响项目保存；外链拒绝本地/任意协议。
- 帮助视图重载/关闭与主窗口保存退出完全分离；重复请求复用一个帮助视图。
- 本地dirty可预览，正式从固定干净revision构建；captureRevision与releaseRevision分开，避免图manifest自引用SHA。
- 回滚flag/安装包不改项目数据；旧安装包保持旧说明，在线勘误另标版本，不做热更新。
- PDF首版同tag独立发行附件，完成后才写最终manifest；若要随包则先生成后打包。PDF同源打印，去重跨篇锚点，检查字体/分页/内链；未做即保留未完成。

## 7. 验证矩阵

- 现有：npm run typecheck；npm run check:docs-governance；npm run check:changed；check:architecture-guard；check:desktop-selectors；agent-evals:smoke。
- 定向Vitest：help topic/路径安全/生命周期与失败分支；不以mock次数代业务断言。
- 子包：guide:check、docs:build:desktop、docs:build:print、guide:pdf；根：check:user-guide-impact。
- 现有定向入口：npm run test:e2e:desktop-project -- --grep "manual:"；完整桌面套件默认CI。
- 真正发行包：断网冷启/文章/图/中文搜索/章节；保存失败与录音中开帮助；Mac/Win安装/系统差异；独立PDF阅读器检查。
- 性能/体积预算为待测目标，完整负例和证据要求见调研方案§12，不把本稿当测试通过。

### 组件按需使用（2026-11-27 用户纠正后的落实）

- 区块、表格、流程图均为可选表达，不作为每篇文章必备模板；普通段落和列表优先。
- 保存说明保留状态对照表及结果未知的 warning，删除重复 info、将练习 tip 改回正文、移除简单二分流程图及其专用样式。
- 不给每个标题添加 icon；仅 warning/danger 标题保留语义色点，文字明确说明含义。通用操作需要图标时遵循现有 Lucide 规范。

### 真实工作区与影响提醒实施

- 正文保存教程以 `/transcription` 的行内编辑为主；内部 read-page 显式保存场景仅作为补充回归，不作正式工作区插图。
- `scripts/check-user-guide-impact.mjs`：场景 `sourcePaths` 命中、文章 `dictKeys` 与字典/清单 diff 交集、`tokens.css` 提醒整套正式图；不再把整个 `src/i18n/` 或任意样式扇出到全部文章。解析失败显式降级，不扇出。根 `check-changed.mjs --guide-impact-only` 传入 Git base 供 key diff；CI 读 PR base / push before。
- 没有文档 diff 只警告；映射未覆盖的产品文件提示人工评估。文章已改不自动判定正确，不从代码 diff 自动发布操作说明。单元/CLI/本地 pre-push fixture 验证同一路径。

### 同源打印实施

- 复用 readGuide/selectedArticles 与 Markdown 渲染 HTML，不另写手册正文。打印仅收录当前可用中文文章，跨篇锚点用稳定 article ID 前缀去重。
- 使用现有 Playwright 的 [page.pdf](https://github.com/microsoft/playwright/blob/main/docs/src/api/class-page.md) 原生打印（tagged、outline、CSS page size），不加 PDF 生成 npm 依赖；打印进程无产品 preload、不访问项目。
- 官方 [Noto Sans SC 字体与 OFL](https://github.com/google/fonts/tree/5026800714d07231937d92eb4cceabf06e05d74e/ofl/notosanssc) 固定提交/摘要校验，约 17.8 MB 仅缓存及嵌入打印 HTML；PDF 原生子集化，许可并附。缓存命中不联网；首次构建需要网络。桌面包不包含此缓存或打印产物。
- 以同一主题 token + print.css 适配分页；DOM 检查资源、链接、字体和横向溢出，正式发行另需逐页渲染及独立 PDF 结构检查。

## 内容与功能更新提示设计（已接入，发布另验）

### 成熟方案结论与职责

承接[方案 §15](../../plans/desktop-user-guide-research-and-delivery-2026-11-26.md#15-内容与功能更新提示产品规则与精稿已确认实施另验)：适配 VS Code 的集中版本摘要、Atlassian 的状态标签以及既有帮助返回动作，不照搬联网发布。复用 VitePress、清单校验、应用 UI 偏好与现有 Electron 窄入口，无新增 npm 依赖；不引入全文差异、通知 SaaS 或第二份教程正文。

- state：首次基线、已查看 change ID、成功打开的重要 feature ID，以及持久化失败反馈；属应用 UI 偏好，不使用项目存储或 schema 迁移。
- derived：当前可用/未查看更新、按版本分组、最新批次文章标签、重要功能标记；纯推导与用户界面分离。
- effect/actions：主应用管理偏好读写与确认；帮助仅渲染包内清单，成功渲染后发送受控确认动作；功能宿主在界面成功呈现后确认已打开，不在点击时抢先确认。
- routing：主帮助入口按未查看状态选择摘要或首页，情境 topic 不改；历史入口一直可用。仍复用单个内嵌视图，不影响编辑器/路由草稿保护。

### 更新提示落位

| 路径 | 职责 |
| --- | --- |
| user-guide/updates.json | 批次/条目稳定 ID、独立递增顺序、显示版本、类型、摘要、文章/锚点与可选重要 feature ID；复用文章可用性过滤。 |
| user-guide/scripts/guide-lib.mjs、build-guide.mjs、check-guide.mjs | 严格字段/ID/版本顺序/目标校验，生成同产物更新数据；摘要不从源码 diff 自动发布。 |
| user-guide/.vitepress/theme/ 与摘要页 | 新摘要/历史与目录标签；正文重要说明仍人工维护，不做全篇自动着色。具体文件按确认精稿拆分。 |
| src/desktop/helpUpdateState.ts、electron/helpUpdates.ts | 纯状态推导与主进程 userData 偏好读写；不进项目 DB。 |
| src/pages/useDesktopHelpUpdatesController.ts | 装配状态与窄动作，UI 不承载批次解析/持久化；接现有 help controller。 |
| electron/helpView.ts、electron/preload.ts | 主应用窄请求与帮助受控确认；帮助仍无主应用 preload/项目 IPC。 |
| src/DesktopApp.tsx、经选定的重要功能入口 | 只装配提示与跳转，实际目标成功显示后确认，禁止按点击推断成功。 |
| tests/e2e-desktop/manual-updates.spec.ts | 复用 desktop runner，验证真实入口→展示→确认→新进程读回。 |

### 数据、隔离与兼容

- 批次 ID/条目 ID 不复用，顺序不比较 semver 字符串；同开发版本允许多批。展示摘要按版本分组，组内按批次顺序；跨版本看到自上次以来仍有效的条目。
- 用户首次启用时仅对当时可用条目建立基线；功能标记也不对首次用户泛滥。能力后来开放时再考虑通知，不因之前隐藏就吞掉。
- 主应用负责本机持久偏好，非持久帮助 session 只承载视图。使用隔离帮助 session 的本地 POST：帮助渲染后提交展示 ID，主进程校验活动视图页面、确认动作和加载快照票据，并与有效清单求交；仅支持确认这些 ID，不接任意 URL/读写请求。
- 清除主入口小点只确认摘要展示；功能标记独立，成功打开才确认，下一批撤旧标。无“必须执行一次”要求，不为了消标记写用户数据。
- 只清除成功展示快照中的条目，不用“当前最大版本”扫掉尚未展示的条目；回滚不降低记录。损坏偏好重新建立基线，持久化失败不影响保存/编辑，不把临时会话伪装成持久成功。
- 已发布批次不原位重写含义，后续修正用新条目；历史目标若不再可用，展示经校验的退役说明/替代入口，不保留坏链接或未开放功能直达。
- PDF/在线版复用静态更新内容与历史，不带本机未查看状态；内容清单变化纳入产物新鲜度。新增功能/大改的 flag 按仓库现有流程管理，不在此提前切默认。

### UI 精稿对照：2026-11-29 已确认

用户于 2026-11-29 逐项确认摘要布局、历史布局与局部提示外观，并在最后共识卡中确认按此更新稿件和记录。摘要与历史的新增教程、功能改进、重要修复统一为 chip 内「图标 + 文字」，图标分别为 book-open、wrench、bug；共用 Pixso `140:1421` 的三个变体。这是 DESIGN.md 的帮助分类局部例外，不扩展为全局标签规则。主帮助入口有/无小点、失败态、目录最新批标签及深色标签外观已确认。语义 token、文字状态和键盘焦点遵守 DESIGN.md；不新增强制弹窗、闪烁或错误红色。空清单不展示占位“新”。设计确认不代替运行验收；本实现聊天另已得到用户“确认，按这版进入实施”及“继续”的明确授权，验证范围见 tasks。

### 验证

纯函数/偏好测试覆盖基线、同版本多批、跨版本分组、回滚、隐藏能力、新批替换标记和损坏恢复；脚本反例覆盖未知字段、重复 ID/顺序、无效文章锚点/feature；Electron 用例覆盖断网、成功渲染才确认、加载失败/普通首页不清除、情境入口不改、重启读回、功能打开成功/失败与草稿保持。命令：typecheck、定向 vitest、user-guide test/build/check、check:changed、check:desktop-selectors、docs-governance、architecture-guard、dev-agent-workflow-verify、agent-evals:smoke、desktop-project --grep "manual: updates"；用例零匹配必须失败。

### 首批内容与 Pixso 精稿（已确认，发布另验）

首批采用批次 `dev-2026-11-29-guide`，显示为 `1.1.0 · 开发更新`；用户已确认收录下列三项。此处记录内容决定，不执行发布、不变更 flag、不把所有现有功能回溯标新；实际可用性和目标链接仍在实施与发布时验证。

| 候选条目 ID | 类型与标题 | 依据 | 目标 |
| --- | --- | --- | --- |
| practice-project-guide | 新增教程：从零建立一份练习项目 | 已有 from-empty import → 建层/句段/编辑 → 新进程读回场景；正式教学图已登记。 | getting-started#import（现有） |
| embedded-offline-guide | 功能改进：使用说明留在主界面里 | d4e4c2e8；内嵌/离线/关闭返回与草稿保持回归。 | home#read-help；正文已补齐，web/desktop 构建与锚点校验已通过。 |
| protected-workspace-switch | 重要修复：切换工作区前，先确认未保存正文 | 7a6f0be4；保存失败、放弃、结果未知三条侧栏导航与重开读回。 | save-recovery#switch-workspace（现有） |

用户确认仅标记一个重要入口 `quick-start-guide`：无录音空状态中的「查看快速开始」，受 desktopHelpEnabled 与原入口可达性约束；成功显示 getting-started#import 后确认已打开。主侧栏帮助入口只用更新小点，不再叠加“新”。查看摘要不清除此功能标记；不把教程通知误称为新增录音功能。

Pixso 文件 va44BZLBUSYRQ7KoiO3PJw，PAGE「精稿」19:6184 → 分区 140:579「09 帮助 · 文档与情境入口」。从既有 137:8745 克隆布局，在独立新画板中设计，未改旧稿：

| 画板 | 节点 | 设计覆盖 |
| --- | --- | --- |
| 06 帮助 · 更新摘要 · 展示后小点清除 · 已确认 | 140:973 | 主栏保留、三条确认内容、目录最新批标签、摘要跳转、历史/完整说明；摘要成功展示后入口小点消失；三类 chip 内加图标。 |
| 07 帮助 · 更新历史 · 已查看 · 已确认 | 140:1055 | 当前开发版本分组、已查看状态、保留教程链接；没有虚构旧版本；三类 chip 与摘要共用主组件。 |
| 08 更新提示 · 局部状态与规则 · 已确认 | 140:1133 | 小点有/无、首次基线、加载失败保留提示、快速开始入口“新”、深色标签与独立消退规则。 |

复用组件页 RailItem default 11:30036 与图标库实例，帮助图标复用应用现有 Lucide CircleHelp 20px；品牌靛青只用于发现提示与链接，当前导航浅底，普通更新不用 danger。失败态仅实际加载错误使用 danger 语义。三个画板均为 1440×860，用户已确认上述布局和外观；分类 chip 修订后另用 MCP 读回与截图检查。导出预览只留对话/本机，不入 Git。首屏成功展示/历史、局部状态分别表达，静态画板不代表运行已确认。


### 实施边界

- 本片实施时 desktopHelpEnabled 关闭而没有产品入口；随后已按用户 2026-11-29 指令开放。没有项目 schema 迁移。主进程在应用 userData 下原子写 UI 偏好，写入失败标明仅会话有效并保留编辑能力。
- 首批条目都位于当前帮助能力内；未来新增独立 flag 功能时须显式接可用性过滤，不把“登记”当“开放”。旧目标移除前保留锚点或迁移目标，首版未实现通用退役公告。
- 确认用本地 POST 而非取消导航的回执，避免阅读页处于 pending；帮助仍无 preload/require/项目 IPC。主应用状态查询校验主 frame sender，确认校验活动帮助页面、票据与加载快照成员。
- 运行截图只在 test-results/对话；分类 chip 按当前 Pixso 140:1421 的 book-open/wrench/bug 三变体接入，和目录文字标签分开。

## 视觉教学首批交付（2026-11-29）

- Research 承接[视觉教学调研](../../plans/user-guide-visual-learning-research-2026-11-29.md)，用户已同意交付，并要求截图精度对照 Apple Logic Pro。
- 首批是 9 张真实操作截图与 2 张静态图解；截图从固定干净提交、合成材料和中文浅色环境原生 2× 采集，菜单/对话框/单卡片使用 locator 截图，组合区域只取内容边界，不外扩背景。来源、像素与裁切记录在候选 JSON 和正式图清单。
- 图解直接用 Markdown 中可编辑的语义 SVG，沿用当前 token，保留 title/desc 及相邻正文，打印链路不依赖 Vue 组件运行。
- 图片放大复用原生 Popover API 与复选框，不新增框架或第三方依赖。主题只做能力检测；支持时显示放大入口，不支持时仍能阅读原图。原始像素查看、Escape/关闭及焦点返回交给平台；PDF 隐藏放大控件，只保留原图、图注和完整图解。[MDN dialog/popover](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog)
- 此处只调整说明内容与帮助主题，不修改转写工作区界面。图片放大是文档局部控件，沿用 DESIGN.md 的语义色、字体和焦点规则；原有帮助内嵌布局与 Pixso 对照继续有效。
- 实际验收：2× 像素断言、菜单/拆合实际操作与新进程读回；断网帮助阅读、大图原始像素、键盘关闭/焦点返回、窄窗口；网页/桌面/PDF 分别构建并目检。正式 PNG 提升仍按 ADR-0145 审阅要求执行。

### 组件圆角与图片内放大入口（2026-11-29）

按用户反馈，矩形裁切还会保留圆角外的底层背景。组件截图在采集时隔离其他页面元素，启用透明画布，并按组件实际计算的 border-radius 做浏览器原生裁切；保留真实组件内容与 2× 像素，不对文字或控件做生成式修补。采集用例解码 PNG 校验四角近透明及图像仍有内容。组合区域仍按实际内容范围截取。

放大入口位于图片右下角，平时不显示，图片悬停或按钮键盘聚焦时出现；无悬停能力时常显，能力不足时只显示静态图。焦点轮廓保留，原有 popover、原始像素查看与 Escape 返回继续复用；打印隐藏覆盖按钮。


### 图片放大图标入口（2026-11-29）

本轮通过 Pixso MCP 重读 136:1、136:132 及控件区 77:4，沿用既有正文与控件规范；仅调整图片覆盖入口，不重排说明页面。采用已安装 Lucide ZoomIn（16px、1.75 线宽）的静态 SVG，32×32 按钮，文字色与表面色使用语义 token。来源及 zoom / fullscreen 的区分记录在[视觉教学调研](../../plans/user-guide-visual-learning-research-2026-11-29.md#图片放大入口图标调研2026-11-29)。

入口改为纯图标，保留含截图名称的 aria-label；装饰图标与“放大查看”重复提示对读屏隐藏。悬停提示延迟 400ms，键盘焦点立即提示并使用 1.5px 焦点环；触屏保留常显入口，不以提示作为唯一名称。继续用原生按钮与 popover，不加新依赖。
