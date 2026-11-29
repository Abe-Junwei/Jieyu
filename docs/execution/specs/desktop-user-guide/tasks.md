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
- flag：`desktopHelpEnabled` 基线提交后开始自用，一周后改为默认开启。

## 已实现并验证

- [x] 内嵌帮助视图与 `jieyu-help` 协议：非持久分区、无 preload、按页面 hash 的 CSP、外链白名单；主进程校验 sender。验证：`helpDocument.test.ts`；`manual: guide is embedded…`（断网阅读、非法 topic/缺页、重复打开不累积视图）。
- [x] 桌面壳层帮助按钮与字典文案，flag 默认关闭。验证：typecheck、`check:desktop-selectors`、manual 用例中英文选择器。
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

- [ ] 草稿文章随对应功能切片按真实入口重写：目标、入口、步骤、结果、限制、关联场景；未开放功能保持草稿（recording/annotation/lexicon/corpus/export/settings/collaboration/faq 仍 draft，本轮无对应切片故不重写）。
- [x] 正文与正式图变化后重建 PDF：`guide:pdf` → 8 页 A4、~1.55 MB、`dirty: false`、`brokenImages: 0`、`brokenLinks: []`；Poppler 抽出中文标题/适用范围，第 4 页含 `getting-started-practice-edit` 插图。开发产物不入 Git。
- [ ] flag 自用一周后改为默认开启；稳定一个周期后清理（自用起点约 `68cfab8b` / 2026-11-28；满一周前保持 `desktopHelpEnabled` 默认 false）。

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
