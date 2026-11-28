---
title: 解语内置使用说明 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-11-28
source_of_truth: desktop-user-guide-spec
---

# Tasks — 内置说明与持续更新

每项拆成可独立检查的小变更；若超出一次短切片继续拆。完整范围与退出条件见[方案](../../plans/desktop-user-guide-research-and-delivery-2026-11-26.md)。下方仅勾选已完成并有验证证据的项，其他仍待实施或完整验收。

## 后续执行顺序（优先于下方原阶段分组）

当前先建立可追溯基线、完善随功能维护的闭环；安装包与发行验收留到主功能具备交付条件时。下方旧条目中有“实现 + 整体验收”混合项，未勾选不代表实现不存在，须在第 1、3 步拆分核对，不重复开发。

### 1. 按切片提交现有实现

- [ ] 核清说明功能涉及的已修改和未跟踪文件，追踪入口、构建、正文、场景及 CI 依赖，划分可独立验证的提交；排除其他未完成业务改动，不自动 stash、回退或混入提交。
- [ ] 提交前做必要的记录校正，避免将已知过时描述固化；各切片运行适用的类型、脚本、领域测试和定向 Electron 检查，提交说明只记录实际命令、结果与未覆盖范围。
- [ ] 将本文件末尾历史验证记录中仍有价值的证据归入对应提交说明后，删除日期流水段；不再向 tasks 追加验证日志。未转移前保留原记录，避免丢失证据。

### 2. 落实正式截图存储决策（正式图前置）

- [ ] 按本轮选定方向起草“正式合成教学图窄范围入 Git”新 ADR；明确仅限经审阅、使用合成材料、被正文引用且有来源清单的图片。候选图、测试截图、trace 和真实用户材料继续不入 Git。
- [ ] 完成决策确认后，同步 copilot 约束、PR 模板与本 spec 的 design；规则生效前不提升正式图片。若例外未接受，重新决定锁版本与摘要的资产包路线，不用临时 CI 工件作正式图床。

### 3. 校正维护入口与原任务

- [ ] 修正 user-guide/README.md 中“快速开始从已有练习项目起步”等过时描述，核对实际从零导入教程、文章状态与场景登记。
- [ ] 将下方 helpWindow、搜索、guide:check、check-changed、候选元数据和 PDF 等混合任务拆成“实现验证”与“剩余验收”；依据源码及对应提交证据勾选，不因脚本存在就勾整项。
- [ ] 核对所有文章的 draft / boundary / verified 及各自验证边界；未实现或未验证能力不进入正式承诺，不以完成页数替代内容核对。

### 4. 精准关联与影响提醒

- [ ] 扩展既有 guide.json 的文章—场景—字典 key—界面源文件关联，复用现有检查脚本，不引入自定义步骤 DSL 或第二套清单。
- [ ] 用实际变化的字典 key 匹配替换 check-user-guide-impact 对整个 src/i18n/ 的宽匹配；无法可靠解析时显式降级提醒。验证：改单个按钮 key 仅命中关联文章，解析失败不静默漏报。
- [ ] 用组件/场景关联替换整个 src/styles/ 的宽匹配；局部样式指向相关文章和图片，全局 token、字体、主题变化才提醒正式图集合。保留未映射产品变化的单独评估提示。
- [ ] guide-lib 严格拒绝 manifest 未知字段；新增 dictKeys 引用须存在于 src/i18n/dictKeys.ts，场景 ID、源路径与图片引用也须有效。验证：字段名拼错、未知字典 key、失效引用均失败。
- [ ] 复用 check:changed 与既有桌面 CI，输出受影响文章、场景、图片及待人工复核项。遵守 ADR-0051 第 4 条：语义漂移只提醒；没有正文 diff 不阻断，正文同次修改也不自动视为正确。

### 5. 跑通一张正式教学图

- [ ] 从快速开始的真实工作区选一个有教学价值的状态；固定合成材料、语言、主题、视口和缩放，真实操作并先断言业务结果，再生成候选图。
- [ ] 以现有候选 JSON 元数据为起点补正式图片清单：稳定 ID、文章、场景、来源版本、语言、视口/裁切、摘要与复核依据；候选与正式资产分离，不自动覆盖正式图。
- [ ] 按第 2 步生效策略审阅提升首图并在正文引用；核对清晰度、隐私、替代文字和实际步骤。业务用例失败不得提升；dirty 候选不能冒充固定版本正式证据。
- [ ] 接入图片影响复核：关联界面变化 → 生成候选/查看差异 → 更新正式图或记录旧图仍适用的依据。复用已有 alt/本地来源校验，补缺图、摘要不符及无效关联反例。
- [ ] 补最小回归反例：字典/局部样式正确命中、未映射变化提示、旧构建失效、场景零匹配失败。复用已有内容摘要检查及 Playwright 零匹配失败行为，不另造重复机制。

### 6. 随主功能扩展，交付时统一验收

- [ ] 每个已开放功能切片同步维护用户目标、真实入口、步骤、业务结果、限制和关联场景；正文/用例随行为更新，必要图片在界面相对稳定后加入，未开放功能保持草稿。
- [ ] 根据内容选择提示块、表格、流程图与图标，不按篇堆组件；局部阅读体验调整遵守设计系统与 Pixso 精稿流程，验证键盘、焦点、放大和小窗口阅读。
- [ ] 正文/正式图/打印样式变化后重建同源 PDF，检查中文、分页、目录及内链；开发产物标明预览，不当作完整产品手册。
- [ ] 主功能具备交付条件后再执行原 P3 的固定版本全教程、平台安装离线验证及在线发布核对；不提前把安装包验收设为当前开发前置。

## P0 内容与准入

- [ ] 核对#263/#255与主路线图实施窗口，确认只读帮助窗口与正式图策略。
- [ ] 按当前桌面真实入口审清单内全部文章，列旧时间轴/菜单/恢复语义差异 → 验证：逐篇对照代码和发布能力。
- [ ] 起正式合成图窄例外ADR并确认，同步copilot/PR模板及相关门禁；禁令保留则只选asset-pack路线。
- [ ] 写首条save-reopen教程、topic/scenario映射 → 验证：目标/步骤/业务结果可追溯。

## P1 离线最小闭环

- [ ] 锁现有依赖试建web/desktop，记录体积与CSP/动态资源风险，不升框架 → 验证：两目标独立输出。
- [x] Pixso MCP读取组件/规范并制作帮助精稿；用户确认调整后的 HTML 预览，已记录 design「UI 精稿对照」。
- [x] 配置desktop目标、topic清单与build-info → 验证：子包build和稳定锚点。
- [ ] 新增helpProtocol及负例 → 验证：host/穿越/缺文件/MIME测试。
- [ ] 新增独立helpWindow与窄preload请求 → 验证：sender/topic、重复开窗与关闭生命周期。
- [ ] 桌面壳层帮助按钮接线/字典文案 → 验证：定向UI测试和中英文选择器。
- [ ] 中文搜索分词/回退 → 验证：构建索引与客户端同词命中、混排/IPA/无结果。
- [ ] builder包入help → 验证：真实包断网冷启文章/图/搜索/锚点。

## P2 图文与持续更新

- [x] 新增manual-flow独立spec，复用合成项目 → 验证：内部页与真实转写工作区 UI 保存、关闭重开读回。
- [ ] 候选图helper与manifest → 验证：失败不提升、环境/hash/来源齐全。
- [ ] 审阅首批图并按已确认策略保存 → 验证：清晰度、alt、无真实材料和个人信息。
- [ ] guide:check与最小反例测试 → 验证：坏链接/锚点/图/topic/关闭能力被发现。
- [ ] 扩展既有workflow/check-changed/PR模板 → 验证：轻量状态始终产生，漂移提醒不强制凑diff。
- [ ] 窗口保护场景 → 验证：草稿/保存失败/录音中开关帮助，主项目锁和内容保持。

## P3 内容覆盖与PDF总交付

- [ ] 逐功能覆盖转写、标注、词典、语料、文件与恢复 → 验证：各已发布教程真实场景。
- [ ] Mac/Windows安装与系统差异说明 → 验证：目标平台实际操作证据。
- [ ] 同源print HTML与PDF → 验证：中文字体、目录/内链、分页、图；独立阅读器打开。
- [ ] 固定releaseRevision跑全部正式教程并打包 → 验证：内容/图/索引/flags/PDF清单一致。
- [ ] 用户完整走读与#263覆盖核对；未完成PDF不关闭总任务。

## 合并与交付门禁

- [ ] npm run typecheck；触及域Vitest（帮助安全/控制器/内容检查器）。
- [ ] npm run check:changed；npm run check:architecture-guard；npm run check:desktop-selectors。
- [ ] npm run check:docs-governance；npm run check:agent-evals:smoke。
- [ ] 相关Electron manual定向用例；发行包离线及平台检查；未覆盖范围逐项报告。
- [ ] 新增flag默认false、自用至少一周后再开默认；稳定一cycle清理flag。
- [ ] commit证据只写实际命令和结果，不提交其他未完成业务改动。
- [ ] 完成/放弃时按ADR-0051删除本spec与研究计划，将长期约束留在user-guide维护说明/代码/已接受ADR。

## 2026-11-27 定向验证记录

- `test:e2e:desktop-project -- --grep "manual:" --timeout 60000 --trace on`：2 条 Electron 用例通过；包含实际本地资源、标题词「保存」搜索、无效 topic/缺页、严格 CSP 与编辑草稿保留。
- 首轮草稿用例在退出清理超时；改为断言后显式保存临时项目再清理后通过。不据此声称带草稿退出问题已修复或验证通过。
- `typecheck`、`check:desktop-selectors`、`check:architecture-guard`、帮助路径/CSP Vitest（2 tests）通过。
- 运行器及 CI 已接入说明构建依赖；完整 CI、DMG 安装/签名、Windows、录音中保护、广泛中文分词召回及 PDF 仍未验收。

- 未签名 macOS arm64 目录包（`/tmp/jieyu-help-package`，测试构建启用帮助 flag）：独立冷启动运行同一离线帮助用例，1 条通过；未运行开发服务器。原生 better-sqlite3 已恢复 Node ABI。

- `check:changed`：CSS/可访问性/基线/选择器检查通过，39 个 Vitest 文件、272 tests 通过。子包 Node 测试使用 `guide.node-test.mjs` 命名，避免根 Vitest 误收集；CI 显式运行子包测试。`agent-evals:smoke` 4/4 通过，docs-governance 通过（其余规格已有失效路径警告仍保留）。

## 2026-11-27 保存读回切片

- 新增 `manual: saved text is read back after closing and reopening (en-US/zh-CN)`：通过真实保存按钮写入，核对刷新后的列表，关闭窗口并启动全新进程打开同一项目，正文与列表一致；同时断言对应语言的保存按钮。
- 两条定向用例均通过。生成候选截图与元数据，实际目检确认来自内部验证页，尚未达到正式工作区插图准入，因此不提升、不嵌入帮助页面。文章仍保持 boundary，未将未测的错误恢复内容标记为 verified。
- 本轮不声称已修复首轮带草稿退出清理超时；显式保存后关闭与带草稿直接退出是不同路径。

- 最终 `test:e2e:desktop-project -- --grep "manual:" --timeout 60000`：4/4 通过（窗口隔离、草稿保留、英/中保存重开）；guide:check 登记 3 个可执行场景。候选 JSON 随 PNG 进入既有 CI 工件，未触碰正式图禁令。

## 2026-11-27 真实工作区与变更提醒切片

- 追踪 `/transcription` → DesktopTranscriptionLane 行内输入 → draft guard/timers → saveText → storage → refresh。确认不使用内部验证页的独立保存按钮；正文新增 `inline-edit` 操作步骤。
- `manual: transcription inline editing saves and reads back in the real workspace`：真实界面停顿保存、帮助往返、关闭及新进程重开读回均通过。最终 `manual:` 5/5 通过。
- 真实工作区候选图已经目检，仍属 dirty capture，且部分控件/短句段文字受视口宽度限制；未提升为正式图，不用假截图填文档。
- `check:user-guide-impact` 复用 changedPaths，对场景映射、共享 UI 与尚未映射的产品变动发出提醒；加入 check:changed 与既有 desktop-flow CI。正文同次变化不代表正确，映射变化不抑制正文未改提示。
- 提醒遵循 ADR-0051，不因无文档 diff 阻断；无效基线/结构错误仍可失败。新增标准库实现，无新增依赖。其他主题教程、正式图策略与 PDF 仍未完成。

- 收尾检查：check:changed（40 files / 285 tests）通过；其中影响提醒与 CLI/pre-push fixture 13 tests。typecheck、agent-evals:smoke（4/4）、docs-governance、dev-agent-workflow-verify、子包测试及 desktop 资源检查均通过。本轮未重打包先前的临时 macOS 目录包，未提交或部署。

## 2026-11-27 真实工作区异常恢复切片

- 提取仅供 manual 场景共用的启动/打开工作区 helper；没有改变产品保存代码。
- 新增真实工作区的写入前失败后留下/重试、明确放弃保留原正文、回执及核实失败后保留最新输入三条用例。均通过实际输入、帮助往返、原生窗口关闭请求和新进程重开读回断言。
- 最终 `test:e2e:desktop-project -- --grep "manual:" --timeout 60000`：8/8 通过；typecheck、desktop-selectors、子包测试、guide:check（7 scenarios）、docs-governance 通过。
- 正文按实测细化“关闭窗口”的三种选择；结果未知时只有留下/重试，不提供放弃关闭。文章保留 boundary，不把模拟故障当作磁盘写满、断电、强制结束或所有草稿冲突验收。
- 这验证了原生窗口关闭路径，不声称此前 Playwright `app.close()` 带草稿清理超时已修复；退出菜单/系统关机等入口仍需独立证据。

## 2026-11-27 同源 PDF 导出切片

- 新增 `docs:build:print` / `guide:pdf`，复用可用文章清单与相同 Markdown 配置。当前中文 2 篇进入打印版，英文占位与 draft 排除；没有新写第二份说明正文。
- 跨篇锚点去重、目录与正文内链重写、字体/图片自包含、短小节/表格/提醒分页；记录源文件、锁文件、字体、样式、HTML 与 PDF 摘要。dirty 明确标开发预览，release 模式要求干净检出。
- 当前 PDF：3 页、约 1.07 MB。Chromium 检查字体加载、坏图、断链、横向溢出；独立 Poppler 渲染 3 页并逐页目检，中文无缺字、提醒/表格无截断，短小节不跨页拆散。
- pypdf 独立检查：7 条内部链接均能解析到 13 个命名目的地，目录大纲存在；中文经 Unicode NFKC 归一化后可提取。字体随 PDF 嵌入；同时保留官方 OFL 许可。
- 字体固定提交 + SHA-256，17.8 MB 仅忽略缓存；已在 Node fetch 禁用的条件下成功复用缓存构建。PDF 测试覆盖跨篇同名 ID、根首页链接、缺失目标与危险协议；子包 2 tests、desktop 构建和资源校验通过。
- 这是当前已整理内容的开发 PDF，不是完整产品手册。尚未随包/发布，未打开独立 GUI 阅读器验收，其他功能内容与正式插图仍未齐；不勾选 P3 总交付项。

## 2026-11-27 快速开始切片

- 替换旧浏览器版快速开始：明确从已有练习项目副本开始，核对打开文件夹、选择文稿、进入转写、播放/暂停、再次点击进入行内编辑、停顿保存、关闭与新进程重开。没有宣称从零新建/导入已核对。
- 复用并扩展真实工作区场景，增加播放时间推进与暂停断言。getting-started 关联该场景并转 verified；导航按首页→快速开始→保存与恢复组织。
- Electron 定向 `--grep "isolated offline help|real workspace"`：2/2 通过；确认新篇能在离线搜索「快速」命中、章节跳转可用，编辑结果重开一致。此前恢复用例本轮未改动，未重复全套。
- 候选图在实际放大的隐藏窗口采集，短合成文字与真实裁切边界写入元数据，避免控件截断和大量空白；仍是 dirty capture，不作为正式发行图。
- 同源 PDF 已更新为 3 篇中文、5 页，14 条内部链接可解析，5 页均经 Poppler 渲染目检；子包测试、desktop 资源校验和文档治理通过。

## 2026-11-27 交付可靠性修复（审查 6 项）

- Vite 运行器默认占用临时端口，必须见到本进程 listen 横幅才继续；`--strictPort` 失败即退出，不再误用占用 5199 的旧服务。
- `guide:check desktop|web`：文章齐全、appVersion、articles、contentDigest、lockDigest、sourceRevision；缺页/旧版本失败已复现。`beforePack` 强制 `docs:build:desktop` + check。
- 中文搜索：构建后按字重建 MiniSearch；主题以真实模块注入 tokenize（无 `_vp-fn_` / unsafe-eval）。用例覆盖「恢复」「句段」。
- `docs:preview` 固定 web 产物目录；CI 上传 `*-candidate.json`；帮助窗关闭时移除 owner `destroyed` 监听，12 次开关不累积。
- 验证：user-guide 4 tests；desktop build + check；`manual: isolated offline|from-empty` 与全量 `manual:` 通过。未重打安装包、未查远端 Pages。

## 2026-11-27 交付可靠性修复（审查 4 项）

- `beforePack` 改为导出 `beforePack` / `default` 异步函数；`app-builder-lib resolveFunction` 解析为 function（不再把模块对象当钩子）。
- 关闭帮助时的 `show()`/`focus()` 遵守 `JIEYU_DESKTOP_HIDE_WINDOW=1`；用例在隐藏模式下断言 12 次开关 show/focus 均为 0。
- 搜索索引改为 `readGuide` 的 Markdown 正文 HTML，不再扫整页外壳；「恢复」结果不得出现侧栏「开始使用」。
- 监听器回归改为本功能绑定计数（`__jieyuHelpOwnerDestroyedBindings`），不再断言主窗全部 `destroyed` listenerCount。
- 验证：`node --test scripts/electron-builder-before-pack.node-test.mjs`；user-guide 5 tests；索引「恢复」chrome hits=0；typecheck；`manual: isolated offline help` 通过。未重打安装包。

## 2026-11-27 从零建立练习项目切片

- 入口核对：桌面首页**没有**单独「新建项目」。空白路径为「转写 → 导入录音…」；`desktop:import-recording` 在 `Documents/解语/<录音名>` 建项目并打开。导入后层列表为空，需「新建转写层」；句段靠波形拖拽（≥约 50ms）。
- 重写 `getting-started.md`：主导从零导入→建层→拖句段→播放编辑→关闭重开；保留「打开已有练习项目」；`#gaps` 明确不可达步骤（空项目向导、自动建层、批量/AI 分句等）。
- 新增 `manual: from-empty import creates a practice project you can edit and reopen`：合成静音 wav → 导入 → 建层 → 波形拖建 → 播放/暂停 → 行内停顿保存 → 关窗 → 新进程「打开文件夹」读回。
- `desktop-project-flow.mjs`：Vite/测试环境打开 `VITE_DESKTOP_HELP_ENABLED`，跑用例前执行 `user-guide docs:build:desktop`（帮助窗读该产物）。离线帮助锚点随教程改为 `#play-edit`。
- 定向 `manual: isolated offline|transcription inline|from-empty import`：3/3 通过。`guide.json` 场景 `from-empty-practice-import-reopen`；getting-started verified（inline-save + 从零）；修正本分支缺失 impact 路径；`guide:check` 12 篇 / 8 场景。
- 候选图 `from-empty-practice-candidate.png` + JSON：真实转写工作区、合成字 `practice`、dirty=true。目检可用作流程证据，**不提升、不嵌入正文**（脏工作树；静音波形信息量低；正式图仍待 clean-revision + 插图 ADR）。
- 未声称本机麦克风录制、标注/词典从零路径已核对；本轮未重跑全部 recovery 套件。
