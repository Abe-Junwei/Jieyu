# 解语使用说明（user-guide）

面向使用者的 VitePress 站点。源码在本目录的 `src/`，配置在 `.vitepress/config.mjs`。

仓库里的 [`docs/`](../docs/README.md) 继续放工程师文档（ADR、架构、开发、执行、wayfinder）。不要把 `docs/` 改成 VitePress 源码，也不要用本站替换 [DeepWiki](https://deepwiki.com/Abe-Junwei/Jieyu)。

| 读者           | 去哪里                                                                            |
| -------------- | --------------------------------------------------------------------------------- |
| 使用解语       | 本目录，发布后为 <https://abe-junwei.github.io/Jieyu/>                            |
| 改代码、看架构 | [DeepWiki](https://deepwiki.com/Abe-Junwei/Jieyu) 与 [`docs/`](../docs/README.md) |

包管理与仓库根目录一致，使用 **npm**（根目录没有 pnpm workspace）。本目录有自己的 `package.json`，不写入应用依赖。

## 本地预览

Node 22（与根目录 [`.nvmrc`](../.nvmrc) 相同）。

```bash
cd user-guide
npm ci
npm run docs:dev
```

开发服务器带有站点 `base`，打开 <http://localhost:5173/Jieyu/>。

```bash
npm run docs:build
npm run docs:preview
```

`docs:preview` 固定读取 `.vitepress/dist/web/`（与 `docs:build` 一致）。若尚未构建，命令会直接失败并提示先 build。

`docs:build` 的产物在 `user-guide/.vitepress/dist/web/`；`docs:build:desktop` 在 `.vitepress/dist/desktop/`（均已 gitignore）。`guide:check desktop|web` 会核对文章是否齐全，以及 build-info 中的版本、源摘要与当前源码是否一致。打包前 `electron-builder` 的 `beforePack` 会强制重建并检查桌面说明。

## 加一页

1. 在 `src/` 新增 Markdown（英文页面放在 `src/en/`）。
2. 在 `guide.json` 登记稳定 ID、源文件、文章状态和关联场景；导航由清单生成。草稿只在开发预览中可见，不进入交付构建。boundary 文章须在 H1 后紧接 `::: info 适用范围`（英文页用 `Scope`），写明已核对与未核对的部分；缺少时 `guide:check` 失败。
3. 再跑一次 `npm run docs:build`。

## GitHub Pages

2026-10-24 查询仓库 API：`has_pages=false`。本目录和工作流**不会**替你打开 Pages。没有仓库管理权限的 token 也改不了这个开关。

发布靠 [`.github/workflows/user-guide-deploy.yml`](../.github/workflows/user-guide-deploy.yml)，拉取请求的构建检查在 [`.github/workflows/user-guide-pages.yml`](../.github/workflows/user-guide-pages.yml)：

- 拉取请求里只构建，用来确认 VitePress 能编过。
- 推到 `main`，或在 `main` 上手动运行部署工作流时，才会部署。
- 在 Pages 仍关闭时，部署作业会失败。构建作业不依赖 Pages 开关（故意没用 `actions/configure-pages`，那个动作在 Pages 未配置时会直接失败）。

### 打开 Pages

1. 打开 <https://github.com/Abe-Junwei/Jieyu/settings/pages>。
2. **Build and deployment → Source** 选 **GitHub Actions**（不要选 Deploy from a branch）。
3. 保存后，等 `main` 上的 `user-guide-deploy` 工作流成功，或在 Actions 里手动重跑它。
4. 预期地址：<https://abe-junwei.github.io/Jieyu/>。
5. 若设置页给出的 URL 路径或大小写不同，把 `.vitepress/config.mjs` 里的 `pagesBase` 改成该路径（前后都要有 `/`），再构建部署。

站点 `base` 现为 `/Jieyu/`，对应上面的项目页地址。

## Electron 内嵌帮助验证

先在本目录运行 `npm ci`，再回到仓库根目录：

```bash
npm run test:e2e:desktop-project -- --grep "manual:"
```

运行器先构建桌面说明，再启用测试用帮助入口；产品 flag 默认值不受影响。本机窗口默认隐藏。
用例验证无项目时打开、权限隔离、阻断外网请求后的本地阅读与中文标题搜索、章节跳转、重载/重复打开/关闭，以及编辑草稿保留。
草稿用例在断言后显式保存临时项目用于清理，不代替带草稿退出或重开读回验收。
另可设置 `JIEYU_PACKAGED_APP` 为构建出的可执行文件，直接用 Playwright 运行 `manual-flow.spec.ts` 的 `guide is embedded` 用例；会移除开发服务器地址。macOS 未签名目录包已定向验证，仍不代表 DMG 安装、Windows、所有中文词语的搜索召回或录音中窗口保护通过。

### 保存读回与候选图

`manual:` 用例包含 en-US、zh-CN 两条显式保存后关闭重开测试，检查真实翻译控件、保存后列表以及新进程打开后的正文。
候选图只在读回断言成功后生成到 `test-results`，旁边 JSON 记录合成 fixture、语言、主题、窗口尺寸/缩放、运行时、脏工作区状态和主进程/preload/图片摘要；CI 同时保存两类工件。
快速开始工作区候选：`npm run test:e2e:desktop-project -- --grep "from-empty import"` → `from-empty-practice-candidate.png` + `.json`（zh-CN、light、1440×960）。显式保存用例另有候选图。`dirty: true` 不得提升。按 [ADR-0145](../docs/adr/0145-formal-user-guide-synthetic-images-in-git.md)，审过的合成图写入 `src/public/images/`，并登记 [`screenshots.manifest.json`](./screenshots.manifest.json)；`guide:check` 校验关联、sha256、未登记 PNG 与体积预算。首张正式图：`getting-started-practice-edit`（快速开始「播放并编辑」）。

## 随功能变更维护

`npm run check:changed` 会根据 `guide.json` 的场景源文件与文章 `dictKeys` 提醒受影响文章（字典改动按 key 精确命中，不再扇出整棵 `src/i18n/`）；也可单独运行根目录的 `npm run check:user-guide-impact`。`tokens.css` 变化会提醒复核整套正式截图（尚未登记时明示）。桌面 CI 对 PR 基线或 push 前后版本执行同一提醒。
场景的 `sourcePaths` 需显式登记影响教学画面的局部 CSS（如转写工作区与波形样式）；仅登记 TSX 不会自动追踪其样式依赖。新增正式图时核对这些关联，避免样式变化只得到未映射提示。
文章同次修改仍需人工核对，不会被自动认定正确；只改映射不算更新正文。没有映射的产品文件另列待评估提示，不能把“没有命中”当成文档完整。
首轮按 ADR-0051 只提醒。新增提示不会阻断合并，原有结构、资源与测试检查仍可失败。CI 只读，不会代写教程。作者或开发 Agent 核实真实入口、适用条件、正常与失败路径，涉及写入须重开读回，交付时列出实测与未验范围。即使没有命中，也要复核新入口和规则变化。

### 开关与提交处置

在场景的 `flagKeys` 写具体属性名，别把整份开关注册表写进 `sourcePaths`。比较两端属性、本地默认值和直接导入的相对路径 TypeScript 模块，按两端场景映射查文章。只改 CI、打包环境的 VITE_* 或间接依赖可能漏报，实际开放条件需复核。新主题可以用整篇 draft。现有公开文章没有章节草稿，未开放的步骤在功能 spec 记教学目标，开放时再更新正文、导航与示例。

试行基线为 `3304543359a882e5974bf4a0e363e1178f0daf65`。基线后的 ADR 用完整文件名去掉扩展名，spec 用目录名（active、accepted 及其撤下），开关用属性名。每个对象在提交消息里写一行，从第一列开始，按需选择下列写法。可同批补记。整段示例不要直接复制到提交正文。

```text
Guide-Impact: flag/desktopTextLanguagesEnabled update transcription-layers#text-languages 说明标记范围
Guide-Impact: adr/0184-basic-orthography-conversion plan desktop-fieldwork-metadata-model 仅替代原决定的转换范围，待入口开放
Guide-Impact: spec/desktop-user-guide-sync none 仅调整开发检查，读者操作不变
```

- update 写稳定文章 ID 和显式章节锚点（Markdown 标题末尾的 `{#id}`），多个目标用英文逗号分隔。只改日期、标题、空白、清单或其他章节不能证明已同步。整页增删才用裸文章 ID。
- plan 写规格目录和教学目标。没有承接规格可用短横线代替目录，记录本身不会创建待办。none 必须解释原因。局部替代写清覆盖和保留范围。
- 扫描整条提交消息，包括 squash 拼接的中间段落，允许与共同作者隔空行。引用示例请缩进、加引用符或使用代码围栏。合并时若删除记录，推送后会报缺项。

### 复核范围

- `npm run check:user-guide-impact -- --base HEAD` 预览工作区，不判断未提交内容缺记录。默认命令另查上游共同基线至 HEAD。
- `npm run check:user-guide-impact -- --base HEAD^ --head HEAD` 只查已提交区间。PR 用目标分支与实际 head 的共同祖先，push 用前后提交。区间不同，结论可能不同。
- 目标未包含试行基线时只预览，历史缺失报 INCOMPLETE。仅回放旧样本时显式传 `--replay --base f87cabd67^ --head f87cabd67`。MISSING 查缺项，INVALID 查理由或目标，CONFLICT 查同一提交内同对象多种记录，UNMAPPED 查缺映射。任何提示都不能证明内容正确。

### 教学表达

按读者的问题选原生 SVG、语义 HTML 或组合。空间对齐、时间边界、结构关系适合 SVG；条件对照、步骤和核对清单优先用 Markdown 表格与列表。控件定位可配真实截图，不规定配图数量。内联 SVG 保留可访问名称、描述和等价正文，标明示意数据。检查窄窗、明暗、放大、打印和检索。现有索引可能重复计入 SVG 文字，记录问题时核对章节文本，不能为去重删除无障碍信息。

转写行内编辑已由真实工作区用例验证：选中后再点击进入编辑，停顿保存，帮助往返，关闭后用新进程读回。保存与恢复文章仍含尚未逐项验收的异常分支，保留 boundary 状态。

### 保存异常与关闭窗口

`manual-recovery.spec.ts` 在真实转写工作区，通过既有 IPC 边界注入写入前失败、回执丢失和核实失败；验证保留输入、开关帮助、原生关闭窗口的留下/重试/放弃选择，并在新进程重开项目读回结果。
注入仅在测试进程中存在，不等于真实磁盘写满、断电、系统崩溃或强制结束进程已经验证。结果未知时不提供放弃关闭选项；异常分支与正常保存场景共同维护说明。

## 同源打印版与 PDF

在根目录已安装开发依赖、Chromium 已通过 `npx playwright install chromium` 准备后：

```bash
npm --prefix user-guide run docs:build:print
npm --prefix user-guide run guide:pdf
```

打印版使用同一 `guide.json` 可用文章与 Markdown 渲染结果，当前仅收录中文，英文页与 draft 不进入 PDF。输出在 `.vitepress/dist/print/`：自包含 `index.html`、`jieyu-user-guide.pdf`、`build-info.json` 与字体许可。它是独立构建产物，尚不随应用打包，也不自动发布。
跨文章 ID 加稳定前缀、内部链接改为 PDF 内部目的地；段落、表格、提醒与短小节使用打印分页规则。构建检查字体加载、断链、坏图和横向溢出；实际发行前仍需逐页渲染目检。

字体使用 Google Fonts 官方 Noto Sans SC，锁定到脚本中的提交与 SHA-256，OFL-1.1 许可同时保留。首次构建下载约 17.8 MB 字体到忽略的 `.vitepress/cache/pdf-fonts/`，后续可断网复用经摘要校验的缓存；不进入 npm 依赖或桌面应用包。更新字体需同时复核来源、摘要、许可、导出体积与中文渲染。

PDF 由既有 Playwright/Chromium 打印同一份 HTML，记录浏览器版本、根/子包锁文件摘要、文章源摘要、样式/字体与 PDF 摘要。dirty 构建明确标为开发预览，`npm --prefix user-guide run guide:pdf -- --release` 要求干净检出；不能用开发 PDF 冒充发行验收。

### 快速开始的验证范围

快速开始仍以从零导入录音为主线（填写「新建项目」、导入、创建成功后已有默认转写层、拖建句段、播放编辑、关闭重开），并保留「打开已有练习项目」。没有录音时的「新建转写稿」写在同一页，并登记对应桌面场景；提示框关闭和录音原名等待手测复核，写在适用范围里，不记成已保证行为。首页没有空项目向导。启动时会尝试恢复上次还能用的项目；恢复不了时会说明原因，不会自动打开。新建转写稿的表单不填写起始转写层名称。创建成功后默认转写层已经在，名称是 Transcription；「新建转写层」只在这一层没有自动建立时使用。
候选图可放大隐藏窗口后按实际控件区域裁切，必须同时记录窗口与裁切边界；此操作不把开发截图提升为正式发行资产。

## 用户可见的更新提示

`updates.json` 是已确认批次的唯一内容源。功能切片验证完成后，由开发者确认批次及条目；只修字、排版或重建不发新提示。批次用稳定 `id` 和独立递增 `sequence`，显示版本可以相同；已确认条目不复用 ID 或原位改写含义，后续修正另发新条目。每条记录类型、标题、摘要、文章与真实锚点；当前只允许 `quick-start-guide` 对应快速开始入口标“新”。新增重要入口先确认设计和成功显示信号，不从按钮点击自动推断。

首次启用时建立当前内容基线，不显示整本未查看。以后主帮助入口有未查看内容时先打开更新摘要；摘要实际成功显示后确认展示快照，情境文章不清摘要。重要功能的“新”在目标章节成功显示后单独清除，下一批撤下旧标记。目录“新增／已更新”只反映最新批次，与个人查看无关。历史一直可查看，同版本多批合并展示，纯文章更新不强迫使用写入操作。

本机状态由主进程保存在应用 userData 下的 `help-updates.json`（不是同名项目文件），不进项目数据库，也不依赖非持久帮助 session 的 localStorage。损坏记录重建基线；写入失败保留本次会话状态并提示可能在重启后再次出现，不影响项目保存。帮助依旧没有主应用 preload；仅允许带加载快照票据的本地 POST 确认，校验当前帮助页面与实际条目。

更新清单与文章同次构建到 web/desktop/print；`guide:check` 核对内置更新 JSON 与当前内容，旧目录不能仅靠正文摘要蒙混。桌面验证使用 `npm run test:e2e:desktop-project -- --grep "manual: updates"`，包括首次基线、摘要/功能独立确认、新进程读回和加载失败；断言成功才算验证，不手工删除使用者记录来制造“新”。

### 转写内容维护

桌面转写按任务拆成短主题：`transcription-workspace.md`（打开、播放、底栏、快捷键、缩放、粘贴与录音关联）、`transcription-layers.md`（层与显示）、`transcription-segments.md`（边界、拆分、合并、补时间）、`transcription-time.md`（口头翻译与时间点）、`transcription-extended.md`（多选、说话人指派、确信、备注和多段合并；「句段」搜索与筛选默认可用，步骤也在这一篇）。侧栏顺序以 `guide.json` 的 `navigation` 为准，不按 `articles` 数组的历史先后。批量编辑、会话人指派和正文语言标记默认开启。播放滚屏默认可用，已关联录音时播放栏默认显示剪刀按钮；不以测试关掉这两项来写成全体用户都没有入口。滚屏模式在波形左侧切换。设置分为界面、快捷键和备份。扩展编辑保留 boundary 和适用条件。无录音建稿、待对齐补时间写在对应短主题里，不放进扩展编辑。`settings.md` 与 `en/settings.md` 为中英文对照草稿，不进导航；已发布的快捷键步骤在转写工作区。启动时会尝试恢复上次还能用的项目；恢复不了时会说明原因，不会自动打开。相关场景登记在 `guide.json`。功能切片收尾应列出已更新文章或无需修改的具体理由；提醒通过与正文存在都不能代替实际操作验证。

### 视觉教学截图与图解

候选图命令：`npm run test:e2e:desktop-project -- --grep "manual: visual transcription tutorial"`。该场景用合成项目执行真实菜单、拆分、合并与重开读回，原生 2× 采集；菜单/对话框/卡片使用组件截图，组合区域无额外外扩。`visual-candidates.json` 记录源提交、dirty、显示/像素尺寸和摘要，dirty 不得提升。

图片精度对照 Apple Logic Pro 教程的实际阅读效果；2× 是本项目采集目标。正文用定位总览与局部细节图配合，原图由本地原生 popover 放大，支持原始像素和键盘关闭。无能力时隐藏放大按钮、保留图片；打印不包含预览浮层或重复图。

关系图和保存决策图的可编辑源在对应 Markdown 的 SVG 中，静态进入三种产物，正文保留文字等价说明。不要在 `public/images` 混放未登记的 SVG 或候选图；PNG 按 ADR-0145 审阅后提交。

截图清单中的 `captureRevision` 必须能从远端取得，不能只存在采集者本机。重排／拆分提交时保留真实来源，不把 SHA 换成并未采集图片的新提交；非主线来源用专用 `guide-capture-*` 标签保留并随 PR 推送。当前九张转写图来源由 `guide-capture-20261129-974acdc7` 保留；标签只证明来源可取，不代表候选图获批或发布。构建 CI 必须完整检出历史与标签（`fetch-depth: 0`）；新克隆需包含标签，不能只靠本机缓存通过 `guide:check`。

圆角组件采集使用透明背景与实际圆角裁切，避免四角混入父面板或模态遮罩。放大入口放在图片内部，悬停或键盘聚焦时显示；触摸输入常显。采集和阅读用例分别核对 PNG 透明角、hover/focus 状态及既有键盘关闭行为。
