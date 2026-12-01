---
title: 解语内置使用说明 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-11-29
source_of_truth: desktop-user-guide-spec
---

# Tasks — 内置说明与持续更新

完整范围与退出条件见[方案](../../plans/desktop-user-guide-research-and-delivery-2026-11-26.md)。只勾选已实现且有验证证据的项；验证细节写进对应提交说明，本文件不追加验证日志。

## 已定决策（2026-11-28）

- 基线：现有实现已作为单独提交入库，后续校正和改进在其上进行。
- 正式截图：[ADR-0145](../../../adr/0145-formal-user-guide-synthetic-images-in-git.md) 允许审过的合成教学图进 `user-guide/src/public/images/` 并设大小预算；运行截图、候选图、trace 和真实材料仍不入 Git。
- 语言：暂只做中文；英文界面的帮助入口标注「中文」，帮助页面标题由文档决定。
- 文章状态：保留 draft / boundary / verified；boundary 页首必须有「适用范围」说明，由 `guide:check` 检查。
- 情境入口：保存失败或结果未知 → `save-recovery` 对应章节；空项目 → 快速开始。入口按局部控件处理，复用现有样式，spec 写明 DESIGN.md 章节和 Pixso「组件」页，不画整页精稿。
- 草稿文章：随对应功能切片按真实入口重写，之前不发布。
- 影响检查：字典改动只按文章登记的 `dictKeys` 精确命中；只有 `tokens.css` 等全局样式改动才提醒复核整套截图。
- 主题：帮助视图跟随应用主题，去掉独立切换。
- flag：2026-11-29 用户要求提前开放使用说明，覆盖原一周排期；稳定一个周期后清理。

## 已实现并验证

- [x] 内嵌帮助视图与 `jieyu-help` 协议：非持久分区、无 preload、按页面 hash 的 CSP、外链白名单；主进程校验 sender。验证：`helpDocument.test.ts`；`manual: guide is embedded…`（断网阅读、非法 topic/缺页、重复打开不累积视图）。
- [x] 桌面壳层帮助按钮与字典文案；用户要求提前开放后的开关决定见上文。验证：typecheck、`check:desktop-selectors`、manual 用例中英文选择器。
- [x] `guide.json` 清单、可用性过滤、web/desktop 构建与 `guide:check` 新鲜度（contentDigest、lockDigest、sourceRevision）。验证：子包 node 测试；缺页/旧版本失败已复现。
- [x] 中文搜索分词与按正文重建索引，不需要 unsafe-eval。验证：`guide-search.node-test.mjs`；「保存」「恢复」「句段」命中，侧栏不计入结果。
- [x] 打包前构建并检查桌面说明（`beforePack`）。验证：`electron-builder-before-pack.node-test.mjs`；未签名 macOS arm64 目录包断网冷启动通过一次。
- [x] 真实工作区教程场景：从零导入练习项目、行内编辑保存、帮助往返、关闭后新进程读回；保存失败后留下/重试、明确放弃、结果未知三条恢复路径。验证：`test:e2e:desktop-project -- --grep "manual:"` 全部通过（8 个场景登记在 `guide.json`）。
- [x] 影响提醒接入 `check:changed` 与桌面 CI，遵守 ADR-0051 只提醒不阻断。验证：`check-local-gates.test.ts`。
- [x] 候选图与来源 JSON（fixture、语言、视口、裁切、dirty 状态、摘要）进入 CI 工件，不入 Git。
- [x] 同源打印 HTML 与开发 PDF：跨篇锚点去重、内链可解析、中文字体锁定摘要并嵌入。验证：子包测试；Poppler 逐页渲染目检、pypdf 内链检查。
- [x] Pixso 帮助精稿已读取并写入 design「UI 精稿对照」。

## 后续顺序

### 1. 校正记录

- [x] 删除本文件的日期验证流水，证据移入提交说明；README、design 落位表与 requirements 现状描述按实现校正。
- [x] 逐篇核对 boundary / verified 文章的验证边界，写入页首「适用范围」（home、getting-started、save-recovery、english）。

### 2. 修复帮助窗口实现问题

- [x] 协议处理器改用异步文件读取，不阻塞主进程。
- [x] owner 的 `destroyed` 监听随最后请求者重绑（当前只会有一个主窗口，属防御性修正）。
- [x] 测试计数钩子只在 `JIEYU_DESKTOP_TEST_HOOKS=1` 时注册。
- [x] 开发时按应用根目录而非 `process.cwd()` 定位说明产物。
- [x] 区分「说明文件缺失 / 页面不存在 / 其他打开失败」的错误提示。验证：`useDesktopHelpController.test.ts`。
- [x] 搜索索引重建校验 VitePress 版本、MiniSearch 大版本与 chunk 格式，不符时构建失败。验证：`guide-search.node-test.mjs`。

### 3. 按已定决策调整设计

- [x] 情境入口：离开对话框（失败/未知）与空项目已接入，精稿见 design「应用内情境入口局部精稿」；空项目有定向 Electron 用例。离开对话框入口由 manual-recovery 的真实故障场景验证，打开失败的行内错误在对话框与空状态内就地显示。
- [x] 帮助窗口跟随应用主题（打开时由主进程带 `?theme=`），移除独立切换。验证：`manual: help opens topic anchors in the app theme`。
- [x] 英文界面的帮助入口标注「中文」（`User guide (Chinese)`）。窗口标题由页面 `<title>` 决定，说明只有中文，不再走字典。
- [x] 专题入口 `topics`（`guide.json`）支持文章内锚点，构建期校验锚点存在且文章非草稿；验证：`guide.node-test.mjs`。
- [x] `guide:check` 要求 boundary 页首有「适用范围」；验证：`guide.node-test.mjs` 缺失时失败。

### 4. 精准影响关联

- [x] `guide.json` 文章登记 `dictKeys`；`guide-lib` 拒绝未知字段，字典 key、场景 ID 与源路径须有效。验证：字段拼错、未知 key、失效引用均失败。
- [x] `check-user-guide-impact` 用实际改动的字典 key 替换对 `src/i18n/` 的宽匹配；解析失败时显式降级提醒。验证：改一个按钮 key 只命中关联文章。
- [x] 局部样式指向关联场景；只有全局 `tokens.css` 提醒整套正式图。保留未映射产品变化的评估提示。
- [x] CI 摘要列出受影响文章、场景、图片（尚未登记时明示）和待人工复核项。

### 5. 正式截图

- [x] 起草并确认正式合成教学图窄例外 ADR（[ADR-0145](../../../adr/0145-formal-user-guide-synthetic-images-in-git.md)），同步 copilot 约束、PR 模板与 design；清单落地前不提升正式图。
- [x] 从快速开始的真实工作区选一个状态，固定材料、语言、主题、视口和缩放，从干净提交生成候选图（路径：`from-empty import` → `from-empty-practice-candidate.*`；`dirty: false`）。
- [x] 正式图片清单：`user-guide/screenshots.manifest.json`；`guide-lib` 校验关联、sha256、未登记 PNG、体积预算；影响报告列出命中文章的正式图 id。
- [x] 审阅提升首图 `getting-started-practice-edit` 并在 `getting-started.md` `#play-edit` 引用；影响报告可带出正式图 id。

### 6. 随主功能扩展

- [x] 将 recording 按当前桌面入口重写为 boundary，补层与依附、句段、时间点、正文、口译录音及扩展编辑说明，登记真实场景和影响路径；明确批量编辑默认关闭。
- [ ] annotation / lexicon / corpus / export / settings 按各自已开放入口逐篇核对并重写；不得再以“无对应切片”笼统延期。
- [ ] collaboration / faq 按实际开放范围确认；未开放内容继续 draft。
- [x] 正文、正式图和更新清单变化后重建同源开发 PDF；自动检查坏图/内链/字体，新增更新与历史页经 Poppler 提取中文并渲染核对。页数/体积/dirty 状态看产物元数据，开发产物不入 Git，不代替独立阅读器发行验收。
- [x] 按用户 2026-11-29 指令提前开放使用说明入口。
- [ ] 稳定一个周期后清理帮助 flag。

## 交付时再做

- [ ] 固定 releaseRevision 统一构建应用、说明、索引、图片与 PDF，核对打包资源与源码版本。
- [ ] Mac/Windows 安装后离线验证与系统差异说明；DMG 签名包断网冷启动。
- [ ] 录音中打开帮助的窗口保护场景；带草稿直接退出（`app.close()`、退出菜单、系统关机）路径的独立证据。
- [ ] 在线版发布策略，避免网站误导旧版应用用户。
- [ ] 核心教程全量走读与 #263 覆盖核对；PDF 在独立阅读器验收前不关闭总任务。
- [ ] 完成或放弃时按 ADR-0051 删除本 spec 与研究计划，长期约束留在 user-guide 维护说明、代码和已接受 ADR。

### 8. 帮助改为主窗口内嵌（2026-11-28）

- [x] 取代独立 `BrowserWindow`：`electron/helpView.ts` 用 `WebContentsView` 覆盖主内容区，沿用 `jieyu-help` 分区、CSP、无 preload；渲染进程量取 `<main>` 矩形随尺寸同步；左侧栏保留。
- [x] 返回：帮助页右上角「×」图标、再点入口、点左侧栏任一项或路由变化都离开帮助；主界面不卸载、`inert` 期间不可聚焦，焦点回到触发前元素。
- [x] 允许在有未保存草稿时打开，返回后草稿原样在。验证：`manual: guide is embedded…`、`manual: opening and closing help returns to the unsaved text draft`。
- [x] Pixso 精稿：已补「05 帮助 · 内嵌于主界面 · 侧栏保留」（节点 137:8745），见 design「UI 精稿对照」。
- [x] 对话框层叠：manual-recovery 三条真实故障路径验证离开确认 → 情境帮助 → 返回同一确认 → 留下后草稿不变；useHelpViewLayout.test.tsx 验证帮助期间新模态触发关闭及观察器清理。
- [x] 帮助关闭时移除主窗口 closed 监听；manual 内嵌用例连续 12 次开关核对实际监听数量回到初值。
- [x] 侧栏跨工作区导航草稿保护：统一录音与正文为单一 blocker；guard 测试覆盖录音空闲、录音单独及录音后正文确认；manual-recovery 三条故障场景验证侧栏到词典的留下、情境帮助往返、重试/放弃继续导航及新进程读回，未知结果禁止放弃。

## 9. 内容与功能更新提示（已接入，发布另验）

- [x] 完成产品决策：帮助入口低强调小点、摘要成功展示清除、首次基线、按版本聚合与历史、最新批次目录标签、少数重要功能入口一次性“新”、人工确认批次；范围与消退规则见 requirements U01–U08、design 更新提示节和方案 §15。
- [x] 核对首批三条候选及来源：练习项目教程、内嵌离线说明、侧栏导航保存保护；提出仅 quick-start-guide 入口标“新”和目标显示成功信号，详见 design 首批内容表。
- [x] 2026-11-29 用户确认首批三项内容及仅 quick-start-guide 入口标“新”。
- [x] home#read-help 正文和首批目标已补齐，web/desktop 构建、锚点与产物更新 JSON 对照检查通过。
- [x] Pixso 已补摘要 140:973、历史 140:1055、局部状态 140:1133，MCP 读回、导出目检并写入 design「UI 精稿对照」对应新增部分。
- [x] 2026-11-29 用户确认三张精稿：摘要保留布局，三类 chip 内加图标；历史统一 chip；局部提示外观通过。本实现聊天另有用户明确授权按稿实施；本片仍不执行发布。
- [x] 批次清单与严格校验：稳定 ID、独立顺序、类型/摘要、文章/锚点、可用性与功能映射；增加失败反例，contentDigest 纳入更新清单。
- [x] 纯状态与本机偏好：首次基线、未查看、最新批次标签、功能打开确认、回滚/损坏/重启；不进项目、不依赖非持久帮助 localStorage。
- [x] 窄通信与真实展示确认：受控帮助动作、发送视图/页面/快照与 ID 校验；成功渲染才确认实际展示项，失败和普通首页不清全量；功能确认独立于摘要。
- [x] 按确认精稿接主入口、目录/正文、摘要/历史及少数重要功能入口；情境 topic 原样直达；不自动弹窗、不抢焦点。
- [x] 真实 Electron 更新用例：首次/升级/多批/历史、断网、失败不消标、重启读回、新批撤旧标签由状态/分组测试覆盖，功能成功/失败和草稿保护由定向 Electron 验证；定向运行 --grep "manual: updates"，不以 mock 调用次数替代结果。
- [x] README 已写批次整理、确认、本机偏好与验证流程；纯修字/排版不触发，无摘要仍按 ADR-0051 只提醒。定向类型/测试/构建与规则检查已跑，实际结果随提交记录。
- [ ] 全工作区 CSS 基线收口：check:changed 仍报并行侧栏 app-shell-layout.css 的旧哈希；本片只登记自己新 CSS，经目检后更新对应基线，不接受其他改动。

### 2026-11-29 使用说明入口开放

用户明确要求开放入口，覆盖原定自用一周后再开默认的排期；`desktopHelpEnabled` 默认开启，环境变量仍可覆盖。稳定一个周期后清理 flag 的任务保留。

## 视觉教学补齐（2026-11-29）

- [ ] 按[视觉教学调研](../../plans/user-guide-visual-learning-research-2026-11-29.md)补工作区定位、菜单范围、层关系、拆合前后及保存处理图示。
- [ ] 截图分辨率与精度对照 Apple Logic Pro 官方教程；按实际显示尺寸原生高像素采集，逐图核对中文、控件与细线，桌面/网页/PDF 三端验收。2× 是项目采集目标，不冒称 Apple 指标。
- [ ] 交互样例在产品落地前完成独立设计与静态降级；会话中可查看的样例不计作离线帮助已交付。

### 首批视觉预览的交付边界

- [x] 9 张候选图：总览、正文/波形/三段选择菜单、拆分前/预览/后、合并预览/后；在固定干净提交采集，真实操作及重开读回通过。区域无额外外扩，组件直接 screenshot。
- [x] 层/宿主关系与保存结果处理的静态 SVG 进入正文，保留文字等价说明与打印内容。
- [x] 原生图片放大与原始像素查看；断网桌面场景核对加载、Escape/焦点返回及窄窗口。
- [ ] 按 ADR-0145 对 9 张候选图取得维护者审阅确认，再将 PNG 与清单作为正式教学图提交。当前工作区用于候选预览，不记为已完成正式图提升。
- [ ] 口译录音三帧与交互教学模型作为后续增量，尚未交付；不以本批静态图代替全部视觉教学。


### 图片放大图标入口（2026-11-29）

- [x] 核实 Lucide、PhotoSwipe、Adobe Spectrum 与 WAI 一手说明；采用 ZoomIn 而非全屏图标，32px 按钮 / 16px 图标，保留读屏名称、悬停与焦点提示。
- [x] 9 个截图入口同步替换；Electron 断网定向用例通过：图标、按钮尺寸、图片内定位、悬停/聚焦显现、键盘打开、原始像素和 Escape 返回焦点；帮助测试 12 项、桌面构建/结构检查、PDF、typecheck、文档治理和桌面选择器检查通过。
