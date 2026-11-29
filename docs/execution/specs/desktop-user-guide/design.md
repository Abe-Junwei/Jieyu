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

- `desktopHelpEnabled` 默认 false，沿用现有 featureFlags 机制。
- 内部验收后自用至少一周再开默认，稳定一个release cycle后清理；内容可用性从现有能力与构建派生。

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
