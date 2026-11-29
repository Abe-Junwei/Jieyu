---
title: 解语内置使用说明：广泛调研与完整落地方案
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-11-29
source_of_truth: execution-plan
depends_on:
  - ../specs/desktop-user-guide/requirements.md
  - ../specs/desktop-user-guide/design.md
  - ../specs/desktop-user-guide/tasks.md
---

# 解语内置使用说明：广泛调研与完整落地方案

研究日：2026-11-26。状态：调研与候选实施方案，尚未获实施确认。本文不是已接受 ADR；没有实现帮助窗口、文档自动更新、截图管线或 PDF 导出。外部事实使用就近一手来源；“建议”“拟”均为对解语的适配判断。研究过程使用当前含未提交业务改动的工作区，只修改本方案及关联规格，不将其他改动归为本次成果。

## 1. 决策摘要

1. **复用已有 user-guide，不重建文档平台。** 当前已有 VitePress 1.6.4、Vite 6.4.5、中文专题与英文占位、本地 MiniSearch、侧栏和 GitHub Pages 流水线。优先以同一内容源构建在线版、桌面离线版和打印版；不新增 Starlight、Docusaurus 或第二套 React 阅读器。
2. **桌面首选独立只读帮助窗口。** 帮助与编辑器可并排，主编辑器不换路由、不重载、不卸载。复用 Electron，帮助窗口无 preload、无 Node、无项目 IPC，使用受控本地帮助协议。窗口位置和视觉仍待 Pixso 精稿确认。
3. **更新发生在功能切片内。** 设计时列用户目标与预期结果，实现时改说明并跑相关教程；UI 稳定后刷新关键插图，发布前做全覆盖核对。不是每次改代码都重拍全部图片。
4. **自动化负责确定性事实。** 自动构建、链接、锚点、图片、搜索、版本绑定和真实流程；AI 起草候选说明；维护者确认语义与可读性。不存在能从任意代码 diff 可靠推导完整手册的门禁。
5. **先遵守现有治理。** ADR-0051 规定文档漂移提醒而非一律硬拦；实运行截图不进 Git。若采用正式手册插图入 Git 的低维护方案，必须先用新 ADR 明确窄范围例外，同步规则后才执行；本轮不修改已接受 ADR。
6. **#263 的最终范围仍含 PDF。** 分阶段交付可以先验内置阅读闭环，但 PDF、中文核心教程及安装说明未验收前不把用户手册总任务计为完成。

实施规格：[requirements](../specs/desktop-user-guide/requirements.md)、[design](../specs/desktop-user-guide/design.md)、[tasks](../specs/desktop-user-guide/tasks.md)。现有任务：[013-manual](../../wayfinder/trial-handoff/tickets/013-manual.md)。本轮未核实远端 issue 的最新状态，不调整主路线图优先级。

## 2. 本仓核查与纠正

### 2.1 已读事实

- 内容维护源已存在于 `user-guide/src/`：11 个 Markdown 文件，含首页、快速开始、录音、标注、词典、语料库、导出、设置、协作边界、FAQ 与英文占位；不能把“已有页面”解释为当前桌面教程已验收。
- `user-guide/package.json` 和独立 lock 锁定 VitePress 1.6.4、Vite 6.4.5；不是 monorepo/workspace，不往根应用塞 Vue/VitePress 依赖。
- `user-guide/.vitepress/config.mjs` 已配置中文侧栏、页内目录、本地搜索、英文入口和网站 base `/Jieyu/`。README 关于 Pages 未开启是历史说明，本次未据此宣称线上当前可用或不可用。
- `.github/workflows/user-guide-pages.yml` 只在说明目录等路径变化时构建，主分支另部署 Pages；产品代码变化不会仅凭这条 workflow 触发说明审查。
- `.github/pull_request_template.md` 已有“合并后抽查 user-guide”，力度偏后置；建议改为用户可见变更在同批交付前核对，不新增重复模板段落。
- 桌面实际入口为 `src/main.desktop.tsx` → `src/DesktopApp.tsx`。主应用用 createBrowserRouter；不是 HashRouter。页面按需加载，项目页可能有会话与草稿保护。
- `electron/main.ts` 主窗口的第二次 did-finish-load 会清理项目会话；帮助不能通过主窗口 loadURL 或原生整页链接加载文档站。新帮助窗口也不能直接复用附带项目生命周期副作用的主窗口创建器。
- 已有 `jieyu-app` 协议、路径校验、CSP、禁止新窗口与跨域导航；`electron-builder.yml` 目前只打包 dist、electron/dist 等明确文件，新增帮助输出必须显式纳入并验收。
- `tests/e2e-desktop/project-flow.spec.ts` 已有真实 Electron 操作截图；CI desktop-flow 在 Linux 运行并上传 test-results 图片，尚非正式说明插图流水线。
- `src/utils/searchTextNormalization.ts` 已有 NFC/混合文字分词，根应用已有 MiniSearch；可以复用纯算法，但文档子包不应导入带 AI、DB、i18n 大图的领域服务。
- `copilot-instructions.md`、ADR-0051、ADR-0086、ADR-0118、DESIGN.md 分别约束落位、文档治理、当前范围和 UI 精稿。纯研究可继续；上线接线须核对当时执行队列与 UI 准入。

### 2.2 现有内容有漂移，不能直接打进安装包

`user-guide/src/getting-started.md` 仍描述从转写工具栏新建项目和旧首页进度；`export.md` 仍讲逻辑时间轴/文献秒。ADR-0122 已取消文稿到录音的映射并规定整数毫秒，桌面项目入口也已不同。以上是明确的复核线索，不是本轮逐条审计所有旧文章。

现有 FAQ 含“为什么以前太水”等开发对话痕迹，首页还有源码启动和旧冻结说明；英文页面宣称 Pages 状态。这些内容需改为用户真正要执行的操作、支持范围与当前安装版本。第一阶段逐篇标记“已按当前桌面验证 / 待重写 / 仅边界说明”，待验证文章不能以正常教程出现在内置导航、搜索和 PDF。

### 2.3 需要撤回的初步选型

前次讨论建议“现有 React + Markdown”时漏查了根目录 user-guide。发现已维护的 VitePress 后，继续新建 React 帮助渲染器会增加两个渲染器的内容兼容和维护负担；本方案改为复用。若后续实测证实 VitePress 打包协议/CSP无法低成本适配，再以试验结果重开选型，不能凭偏好推翻复用。

## 3. 业内通用做法与适配结论

### 3.1 Docs as Code 与持续交付

Write the Docs 将 Git、纯文本标记、评审和自动测试纳入文档工作流。GitLab 要求用户体验、UI/API、流程、弃用和删除的变更同步文档，倾向同 MR；纯后台改动不一概要求更新用户说明。[Write the Docs](https://www.writethedocs.org/guide/docs-as-code/)、[GitLab 工作流](https://docs.gitlab.com/development/documentation/workflow/)

**适配：**同一功能切片修改代码、说明与教程用例。单人项目由实际操作、自检与机器检查承担质量责任，不复制多人签字制度。先写用户目标，功能合入前完成说明；发布前统一做的是完整性验收而非首次撰写。

### 3.2 以用户任务组织内容

Diátaxis 区分教程、操作指南、参考与解释；它不是强制页面目录模板。[Diátaxis](https://diataxis.fr/)

**适配：**导航仍用“开始使用、录音与转写、标注、词典、语料库、文件与恢复、设置、排错”。首次教程完成一个目标；选项表单独做参考；“录音层、转写目标、翻译层的关系”放解释页，操作页只按需链接，避免在每篇重复术语大全。

### 3.3 同版本帮助与上下文入口

GitLab 的实例 /help 对应实例版本，应用通过 helper 构造文章与章节链接。Oleafly 示例具备专题导航、选项表、页内章节与截图链接，适合借鉴信息结构而非照抄视觉。[GitLab /help](https://docs.gitlab.com/development/documentation/help/)、[Oleafly 编译说明](https://oleafly.com/docs/compiling/#compile-options)

**适配：**UI 请求稳定 topic ID，例如 save-recovery / transcription-target；主进程只接受登记过的 ID，不接受任意 URL 或文件路径。文章标题可改，外部入口使用的 section 显式固定锚点；改名保留映射。帮助可在未打开项目、保存失败或离线时使用。

### 3.4 截图与可执行例子

GitLab 有专用 docs_screenshots 场景和截图脚本，先等待内容再截相关区域；其规范明确图片应补充文字，容易过期且本地化成本高。Playwright 原生支持页面/元素截图和视觉比较。[GitLab 图片与截图生成](https://docs.gitlab.com/development/documentation/styleguide/images_and_diagrams/)、[Playwright Screenshots](https://playwright.dev/docs/screenshots)

**适配：**复用 Playwright Electron，教程关键动作走真实 UI，截图发生在业务断言成功后。每篇一般只拍必要的辨认位置；不要求每个按钮一张图。自然语言说明和测试操作不强行共用 DSL，只以 article ID / scenario ID / image ID 关联。

Sphinx doctest 证明“示例有可运行证据”是成熟模式；但执行成功不能证明文字完整易懂，解语不因此引入 Python 文档工具链。[Sphinx doctest](https://www.sphinx-doc.org/en/master/usage/extensions/doctest.html)

### 3.5 版本化、国际化与隔离练习

Docusaurus 允许版本快照，同时警告复制版本树增加构建与维护成本。其 i18n 也把整篇文档翻译与 UI 消息分开。[Docusaurus Versioning](https://docusaurus.io/docs/versioning)、[Docusaurus i18n](https://docusaurus.io/docs/i18n/introduction)

**适配：**当前分支一份正文，Git tag 留历史；安装包绑定本版内容，先不建多版本站。中文正文优先，英文未翻译时明确回退中文，不能搜索显示英文标题却点进空白页。文档正文留 Markdown，帮助按钮、菜单和运行态文案仍走 dictKeys/字典。

Obsidian 的 Sandbox 是隔离练习空间。[Obsidian Sandbox](https://help.obsidian.md/sandbox)

**适配：**截图与验收使用有意义的合成项目；未来练习项目每次复制到独立目录。手册链接不直接改当前用户项目，也不把内部测试 fixture 当成已交付示例；真实木雅材料仍按现有授权边界处理。

## 4. 方案比较、复用与依赖

| 路线 | 优点 | 代价/风险 | 结论 |
| --- | --- | --- | --- |
| 现有 VitePress + 独立只读帮助窗口 | 复用已有侧栏、目录、搜索、样式和11页内容；可并排阅读 | 新增受控窗口/协议与离线目标；仍需内容重验 | **首选适配** |
| 现有 VitePress 嵌入主窗口 iframe | 视觉上可内嵌 | sandbox、CSP frame-src、键盘焦点和消息桥复杂；仍需独立资源与导航策略 | 首版不选 |
| React 新阅读器 + Markdown | 与应用组件完全统一 | 要重做目录/搜索/锚点与第二套渲染；已有 VitePress 使收益降低 | 仅技术试验反证首选后重评 |
| Starlight | 完整内容站、Pagefind、i18n | 新增 Astro/主题/构建迁移；现有站点替换成本 | 不选 |
| Docusaurus | React/MDX、多版本成熟 | 新构建、主题、版本管理；需求尚不足 | 不选 |
| MkDocs/Sphinx | 文档/PDF/测试生态成熟 | 新增 Python及插件链，脱离已有维护源 | 不选 |
| 外部网站链接 | 接入最短 | 断网、版本错配、不满足内置帮助 | 仅补充 |

VitePress 1.6.4 官方已支持 MiniSearch、搜索分词选项和自定义锚点，无需为这些能力升级到2.0 alpha。[1.6.4 搜索](https://github.com/vuejs/vitepress/blob/v1.6.4/docs/en/reference/default-theme-search.md)、[1.6.4 Markdown](https://github.com/vuejs/vitepress/blob/v1.6.4/docs/en/guide/markdown.md)

Starlight 的 Pagefind 没有搜索服务器，索引随构建分发；不能以“必须联网”否决它。否决依据是已有方案与迁移成本。[Starlight 搜索](https://starlight.astro.build/guides/site-search/)、[Pagefind](https://pagefind.app/docs/)

### 4.1 依赖、许可与测量

- `user-guide/package-lock.json` 中 VitePress 1.6.4、Vite 6.4.5、Vue 3.5.44、MiniSearch 7.2.0 均记录 MIT；保留锁文件与完整第三方 notice，实施时复核传递依赖。应用仍 AGPL，自有示例/截图权利另核对。[VitePress LICENSE](https://github.com/vuejs/vitepress/blob/v1.6.4/LICENSE)、[MiniSearch](https://github.com/lucaong/minisearch)
- 根应用不新增 Vue、react-markdown、Astro、Pagefind 等依赖；桌面只附 VitePress 已构建静态产物。若检查器直接用 markdown-it/MiniSearch，应在使用它的子包显式声明锁定依赖，不能从偶然提升的传递依赖路径偷用。
- 不在此轮做依赖升级。锁定版本不等于无漏洞；正式实施照依赖升级手册检查安全与兼容性，必要安全更新单独验证。
- 记录当前站点构建基线、离线新增静态字节、脚本gzip、图片总量、帮助首开/搜索耗时和内存；首版推荐资源预算见§12。未做实验的数据不写成实测。
- 内容仅使用已有 Markdown、VitePress提示块和有限显式锚点；不引入任意用户 Markdown加载、任意Vue组件、远程script或CMS。源码可执行扩展只允许受审维护者提交，CI不带发布凭据执行不可信PR。

## 5. 推荐架构与端到端数据流

### 5.1 内容维护源与构建目标

继续维护 `user-guide/src/`，保留工程文档在 docs。拟在子包增加 target=web/desktop/print 的构建配置：web沿用 `/Jieyu/`；desktop用独立协议根 `/`、明确 `.html` 路径，不依赖HTTP重写或file协议；各目标分别输出，构建顺序不互相覆盖。

文章需要稳定 id、title、kind、locale、releaseState（draft/verified/boundary）、scenarioIds；场景和图的关联见§7。一开始只给已交付的桌面文章设 verified；旧内容不能批量改状态冒充重验。kind/order不是安全依据。

构建从实际可用能力配置派生导航、搜索、正文链接和PDF包含列表；P1仅包含已验证稳定能力，不先造通用条件文本语言。后续按整篇文章划分能力，混有不可用操作的文章先拆篇；使用VitePress源文件排除或受控临时源树真正排除正文产物，并校验剩余内链。允许清单也约束public图片、page chunks、索引和print corpus；未知能力键或未声明状态失败，负例直接请求被排除页面和chunk。普通帮助不展示不可用能力的操作教程，明确标记的边界说明可以存在。不能只隐藏侧栏，未开放正文仍进入搜索或PDF。[GitLab feature flags](https://docs.gitlab.com/development/documentation/feature_flags/)

构建产生 help-topics.json（UI topic→文章路径/锚点）、build-info.json（产品版本、source revision/dirty标志、content digest、asset digest、flags、语言）。本地预览明确 dirty，正式发布从干净固定提交构建；元数据自动派生，不手写每篇应用版本。

### 5.2 打开帮助

主界面帮助按钮 → preload只读 openHelp(topicId) → 主进程校验 sender及topic枚举 → 找到/创建唯一帮助窗口 → loadURL受控本地路径 → VitePress导航/搜索/锚点。

新增独立 `jieyu-help://local/` 协议，复用受限文件解析思路，但只能读取打包的 help 根；允许 index.html、已生成文章.html 和白名单静态资源，缺失文件返回404，不回退主应用 index.html。验证host、编码、目录穿越、文件后缀和MIME；首版图片统一PNG，其他格式按显式MIME表添加。

帮助窗口 contextIsolation=true、sandbox=true、nodeIntegration=false，**不挂主应用preload**；不调用 createWindow() 中绑定项目会话/保存清理的逻辑。新窗口/导航仅本地help origin及已登记资源，外链见§5.4。维持单实例，重复请求定位章节并聚焦；不使用main.loadURL。

协议注册必须在ready前声明standard/secure和实际需要的supportFetchAPI/corsEnabled，禁止bypassCSP，handler安装在实际使用的session。首版使用独立非持久化session partition（例如jieyu-help），在该session注册handler与帮助CSP。现有installCsp在defaultSession全局写入主应用CSP，不能只给Response写另一个CSP并假设不会被覆盖。独立session也隔离项目请求/媒体、权限和存储；权限请求默认拒绝，不假设全局handler继承。[Electron protocol](https://www.electronjs.org/docs/latest/api/protocol)

帮助不依赖项目已打开；帮助开关/重载/关闭不能释放主项目锁、清除草稿、提交正文、停录音或改变选区。主窗口关闭/退出时仍走原保存保护；帮助窗口关闭不触发项目关闭。测试帮助未关闭时的应用退出、macOS重新激活与新主窗口流程。

### 5.3 阅读与交互

沿用VitePress默认侧栏、正文、页内目录；仅对齐解语字体/token与阅读宽度，不做一套新主题框架。帮助在独立窗口可与编辑器并排。深链固定topic→文件+显式anchor，目录跳转由站点完成，避免在React Router里再实现文档路由。

提供全局帮助入口、少量重要对话框“查看说明”、搜索、返回/前进、目录、图片放大；图片放大复用成熟主题能力或最小可访问dialog，待UI精稿后定。F1等快捷键先核对已有冲突，不能无条件拦截所有按键。搜索快捷键只在帮助窗口生效。

中文搜索用VitePress现有MiniSearch接线，参考现有纯tokenizer；需同时验证**构建索引和客户端查询**的分词一致，以及VitePress对函数序列化的限制。已在1.6.4分发代码核实：配置函数序列化为_vp-fn_并由new Function恢复，直接配自定义tokenizer可能要求unsafe-eval（[1.6.4函数序列化源码](https://github.com/vuejs/vitepress/blob/v1.6.4/src/node/utils/fnSerialize.ts)）；自包含函数也不能消除这项CSP冲突。P1须先验证默认搜索的中文召回，再仅对不足部分试用静态编译/导入的客户端与索引配置适配，避免函数进入可执行序列化配置；若无法保持严格CSP，停止该适配并评审替代，不自动加入unsafe-eval。不能把引用外部闭包的函数直接塞进配置后以开发预览通过宣称完成。若必须共享函数，显式封装轻量模块并测子包build，不导入根领域服务。

### 5.4 安全、外链和离线

Electron官方建议custom protocol、隔离、限制导航、新窗口和外部URL处理。[Electron Security](https://www.electronjs.org/docs/latest/tutorial/security)

帮助窗口使用独立CSP，script/style/font/img/connect仅允许随包资源需要的最小范围；VitePress主题若需inline样式或内联启动片段，先检查产物与nonce/hash可行性，不能直接放宽主应用CSP或关闭webSecurity。索引/字体/favicon也须本地；不引分析埋点、远程字体或视频。

外链点击由main的导航/新窗口handler解析：只接受URL解析后https、无userinfo、允许的外部文档目的地；交给系统浏览器，不在help窗口加载，也不把任意字符串传给shell.openExternal。拒绝javascript/data/file、项目media和自定义写入deep link。若首版不接外链，明确提供复制地址，不静默点击无反应。

“静态”不保证离线；Material的官方离线指南特别提醒file下fetch等能力和功能配置限制，VitePress现行在线文档已是2.0 alpha，不可拿alpha能力证明已锁定1.6.4可用。[Material offline](https://squidfunk.github.io/mkdocs-material/setup/building-for-offline-usage/)、[VitePress当前配置页](https://vitepress.dev/reference/site-config)

## 6. 内容范围、教程和维护模板

### 6.1 首发内容范围

- **开始使用**：Mac/Windows安装（仅已验证的发行形态）、项目文件夹、新建/打开、导入短录音、手动建段、写正文、保存重开。
- **转写与层**：录音层/转写目标/口译关系、手动编辑、切分合并/撤销、说话人；本机模型仅写当前包实际可用路径与限制。
- **标注**：选择句段、分词与gloss、词典链接、核对与保存；正文以当前桌面可达能力为准。
- **词典与语料**：新增/查询/引用、临时工作集和导出，明确各自写入边界；不把未来查询语言或格式写成现有菜单。
- **保存、恢复与文件交换**：已保存/草稿/结果未知区别、关闭提示、备份、恢复为新目录、可恢复删除、媒体缺失。以实际发布能力为准。
- **设置与排错**：快捷键、语言、主题、录音权限、诊断反馈、明确不支持场景；真实ASR/系统权限问题与模拟教程分开说明。

按功能验收逐步补，首条选择“已有合成项目→编辑一句→保存→关闭重开读回”。它避开尚未稳定的安装/首启设计，但不替代最终从零快速开始。当前旧首页、导出、FAQ至少重审；不要通过把旧页面原样搬入内置窗口交差。

### 6.2 单篇模板

稳定articleId / 标题 / 适用能力 / 前提 → 目标 → 有编号的操作 → 应看到的结果 → 必要截图及说明 → 失败与恢复 → 下一篇。

重要参数、默认值、危险操作、恢复方法优先用文字；颜色/位置不是唯一识别依据。按钮名称用实际当前界面语言；高频关键按钮可由登记的dictKey在构建时核对，先不引通用文本插值DSL。普通教程不展示IPC、schema或源码路径。

### 6.3 内容生命周期

新增功能：先目标与用例，再说明草稿，代码验证后改verified；修改：审受影响文章、截图和入口；删除：移除教程并维护topic重定向/解释；flag放量：同步可用范围；补丁：修同分支内容，安装包在下次补丁更新。不会自动改变已安装离线包，首版不做文档热更新。

内容既要版本准确，也要持续更新；last_reviewed只是复核记录，不可只改日期。“路径没变、文案没改”不证明教程有效，发布时按功能清单实际走读。

## 7. 截图、用例与证据

### 7.1 只维护一份关联，不重复维护操作步骤

文章frontmatter引用稳定scenarioIds；`user-guide/scenarios.json` 记录scenarioId、articleId、测试标题、关键imageIds、少量领域路径提示。测试负责动作和断言，Markdown负责解释，不再生成一份平行的JSON步骤列表。路径只用于提示/选择测试，公共样式或壳层变化扩大影响范围，漏网由发布全套教程核对兜底。

图元数据统一manifest：imageId、scenarioId、captureRevision、captureEnvironment、locale、theme、window尺寸、scale、Electron版本、fixtureId、sha256、维护者审阅记录。dirty拍摄只作候选，正式提升图必须来自隔离的固定提交，不能只记HEAD冒充当前脏工作区实现；另记录实际build-input digest。captureRevision指生成图时的提交，允许正文-only修正后沿用；本次release manifest另记最终releaseRevision。不能要求“先把PNG和manifest提交，再让capture SHA等于该提交SHA”，这会自引用循环。

发布时，正式图对应的用例必须在本次releaseRevision上通过；若相关UI/字典/fixture改变则重新生成或明确审阅复用原因。摘要和SHA提供可追溯性，不能替代对语义与视觉的检查。失败用例不产生“已验证”图片条目。

### 7.2 截图规则

固定Linux CI镜像/字体、锁定Electron、zh-CN、浅色、窗口尺寸、缩放和演示数据；Mac/Windows独有系统对话框在目标平台单独采集。时间、UUID、用户名等从合成数据固定；等待目标可见、字体和波形就绪，再截元素或相关区域；禁止用任意sleep冒充就绪。动态闪烁可禁动画，不能把教程要展示的错误/状态mask掉。[Playwright视觉比较](https://playwright.dev/docs/test-snapshots)

截图采集≠像素baseline门禁；首版只对关键阅读布局和稳定状态选择性比较，不让每篇图都成为跨OS像素测试。UI有意变化必须看差异，不能自动更新baseline消除失败。官方Electron支持仍标experimental，版本升级要回归现有启动封装。[Playwright Electron](https://playwright.dev/docs/api/class-electron)

### 7.3 正式资产存储选择（需确认的治理变更）

**推荐：**合成数据生成、已审阅的少量正式手册图放 `user-guide/src/public/images/` 并随正文进入Git；原始候选、失败图、trace继续只在test-results/CI。不是本轮直接放PNG，先新ADR窄化现有“运行截图不进Git”规则，并更新copilot指针/PR模板/相关门禁。

理由：同提交代码评审、克隆即可离线构建、无需维护图床和下载锁定，适合单人少量插图。PNG体积预算与裁剪控制仓库增长，不一开始引Git LFS。

**若坚持零运行图入Git：**用不可变版本asset pack保存正式图，Git锁定地址/资源hash/manifest；CI校验并提取到build目录，拒绝路径穿越，缺包则失败。安装后不依赖下载；干净构建需缓存或可访问资源库。Actions artifacts有保留期限，不是永久图床；禁止从“最近一次成功任务”盲取图片。[GitHub artifacts](https://docs.github.com/en/actions/tutorials/store-and-share-data)

这是两条互斥的资源维护策略，选定后只实现一条，不把两套都建出来。推荐第一条，第二条为保持现有禁令的备选。

### 7.4 教程验证矩阵

| 场景ID（拟） | 文章 | 必须从UI完成 | 业务结果 | 关键图 |
| --- | --- | --- | --- | --- |
| manual-save-reopen | 保存与恢复 | 编辑、保存、关闭并重开合成项目 | 正文读回一致；草稿状态正确 | 保存反馈 |
| manual-first-transcription | 快速开始 | 建项目/导入/建段/写字 | 媒体可播、正文持久化 | 入口、首段 |
| manual-layer-target | 录音与转写 | 选择目标、启动/停止受控录音 | 目标层正确；重开仍可回放 | 目标选择 |
| manual-split-merge | 转写编辑 | 预览/确认拆并、撤销 | 各层正文、时间和撤销读回正确 | 影响预览 |
| manual-annotation | 标注 | 分词/gloss/保存 | 当前句段标注读回 | 标注结果 |
| manual-lexicon-corpus | 词典/语料 | 收词/查询/工作集 | 词典保存；语料只读边界保持 | 关键操作 |
| manual-backup-restore | 文件与恢复 | 导出/恢复到全新临时目录 | 重新打开、正文与媒体可读 | 恢复选项 |
| manual-help-offline | 帮助自身 | 开帮助/搜索/锚点/放大/关闭 | 主项目和草稿/焦点保持 | 阅读布局 |

这是目标矩阵，不宣称现有路径全部可用。准备已有项目可用DB fixture，教程核心动作不能绕过UI直接写库；保存路径需写→关闭/重开→读回，导出需重导入/外部工具验证对应承诺。第三方模型可模拟网络/编排，但不能宣称验证真实模型准确率。[Playwright best practices](https://playwright.dev/docs/best-practices)

## 8. 自动同步机制与CI分层

### 8.1 开发闭环

需求/spec标注用户目标和受影响article → 开发并更新Markdown → 相关真实Electron用例 → 生成候选图及差异 → 维护者核对步骤/图/限制 → 按选定策略提升正式资产 → 轻量检查 + 对应回归 → 同PR合入。AI可起草和提示，不自动推送、发布或虚构验收。[GitLab AI规范](https://docs.gitlab.com/development/documentation/ai_guide/)

### 8.2 与ADR-0051兼容的第一版

复用 `scripts/check-changed.mjs` 的实际diff范围，补user-guide的检查选择；为关联领域变化生成“请核对文章/场景”的摘要。修改现有PR模板使用说明段，记录更新文章、场景证据，或“内部重构、入口/默认值/操作无变化 + 具体理由”。开始只提醒，不做“文件改了就必须改Markdown”的门禁。

以下可以硬失败：断链、无效ID/anchor、缺图/alt、图manifest不符、无效能力配置、已发布文章用例失败、离线资源加载失败。它们验证确定性事实，不抵触ADR-0051第4条。若未来硬要求每个PR提交impact声明，先提出新ADR明确边界；本轮没有暗改接受决策。

### 8.3 检查分层

| 层级 | 触发 | 检查 | 失败处理 |
| --- | --- | --- | --- |
| L0本地快检 | 修改文章/映射/脚本 | frontmatter/ID/链接/锚点/图/能力/本地build | 确定性错误阻断 |
| PR轻量 | 始终提供聚合状态，内部选工作 | guide结构校验、文档影响提示；代码help入口校验 | 结构错误失败；漂移只提醒 |
| PR相关流程 | 命中文章/场景/公共UI | 对应Electron业务断言、候选截图、主编辑状态保护 | 修产品/测试，不机械skip |
| 发布 | 固定releaseRevision | 全部正式教程、web+desktop+print、离线包、平台抽验 | 任一承诺不成立则不放行 |
| 按需/周期外链 | 独立任务 | 外部URL可达、重定向与域名 | 429/网络故障独立分类，不混入本地断链 |

GitHub required workflow如果被paths跳过可能保持Pending；轻量聚合始终运行，内部按diff决定重任务，最终汇总失败不被needs/skip掩盖。[GitHub路径过滤说明](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onpushpull_requestpull_request_targetpathspaths-ignore)

扩展现有 `.github/workflows/user-guide-pages.yml` 和 electron-smoke，避免第二套CI调度器。官方GitLab也把结构、代码引用和重定向分别校验；现有VitePress构建不应被误当成跨页锚点/语义完备检查。[GitLab testing](https://docs.gitlab.com/development/documentation/testing/)

### 8.4 无循环的打包顺序

受审正文与正式图为输入 → npm ci（根/子包各自lock）→ 校验图与topic → 构建web/desktop静态帮助到独立目录 → 构建桌面应用/主进程 → electron-builder显式带入help输出 → 打包产物断网验收 → 生成打印版/PDF并核对 → 汇总最终release manifest → 发布。PDF首版作为同tag独立发行附件，帮助中说明获取方式；不承诺包内已含PDF。若要PDF随包离线打开，则将PDF生成/验证移到electron-builder之前，并明确包内路径，不能引用尚未生成文件。

候选截图刷新单独执行“运行相关桌面场景→生成test-results候选→审阅→提升”。普通npm build不启动Electron录教程，也不依赖上一份文档HTML；截图场景操作产品界面，帮助自身截图在静态帮助已构建后拍。PR工件只供审查，正式发行不下载不可信PR产物。

根app、子包、图、索引、PDF在manifest记录同一releaseRevision与flags；web和desktop必须从同一内容树构建，各自记录target和产物摘要；base不同，不能要求两个目标的产物hash相等。不要先发新版网站，再让旧安装包默认展示新版操作。正式发布脚本若不存在，在#277发布集成切片接入；不把release-gates.yml的legacy build当成桌面打包成功。

## 9. PDF与在线文档

PDF属于#263交付，不另写正文：按导航顺序生成打印HTML，合并相同源文章；跨页引用转换到文档内唯一ID，路径带article前缀避免多个“操作步骤”锚点重名；本地图片/中文字体嵌入并等待加载后打印。明确封面版本、生成日期、目录和页码，打印样式处理分页、表格和宽图。

可复用Electron webContents.printToPDF（构建工具窗口，无用户数据/项目preload），不引第二种论文排版引擎。官方标记tagged PDF和outline能力为experimental，API成功不保证PDF/UA或阅读顺序正确；目标平台版本须实际检查。[Electron printToPDF](https://www.electronjs.org/docs/latest/api/web-contents#contentsprinttopdfoptions)

验收：目录/内部链接可点，中文无缺字，图可辨认，页不截断，目录和正文对应；至少用独立PDF阅读器检查，不仅内置预览。核心说明网页也必须有标题层级、键盘导航、可见焦点和图片文字替代；复杂信息在正文说明，不能只写“截图”。[W3C Images](https://www.w3.org/WAI/tutorials/images/complex/)

在线版沿用VitePress Pages，发行主页只从明确release tag/releaseRevision构建部署；main/PR仅产预览artifact（首版不另建公开preview站），不能让现有main自动部署覆盖“当前发行版”。发布前尚无正式版本时，站点明确标“开发预览”并不宣称匹配安装包。不默认维护每个补丁版本副本。网页发布权限、域名和Pages可用性单独核实；本轮未配置或发布网站。

## 10. 拟落位与职责边界

以下均为**实施时拟新增/修改**，不是已存在文件清单。

| 位置 | 职责 |
| --- | --- |
| user-guide/src/*.md、src/en/ | 原位校正/扩写教程和边界说明，不搬到docs/manual |
| user-guide/.vitepress/config.mjs | web/desktop/print目标、现有主题与local search、过滤和版本信息 |
| user-guide/topics.json | 稳定help topic到文章/锚点映射，UI与main共享生成枚举 |
| user-guide/scenarios.json | 教程到真实场景和图的少量关联 |
| user-guide/screenshots.manifest.json | 正式图来源、hash和审阅信息（策略确认后） |
| user-guide/src/public/images/ | 经治理确认的正式插图；不是test-results整包 |
| user-guide/scripts/check-guide.mjs、其最小测试 | 验证结构/内链/构建HTML锚点/图片/入口映射，尽量复用站点parser |
| user-guide/scripts/build-guide.mjs | 确定目标/元数据/输出；少量逻辑，不自造SSG |
| user-guide/scripts/print-guide.mjs | 同源打印HTML/PDF，按实际复杂度再拆 |
| src/pages/useDesktopHelpController.ts | 请求帮助、失败反馈；UI-only状态与动作，不带DB |
| src/DesktopApp.tsx、相关对话框 | 仅按钮装配和openHelp(topic)，不累积帮助业务逻辑 |
| src/desktop/helpTopics.ts（生成） | topic类型与受控路径，不从用户文本拼接URL |
| electron/helpWindow.ts、helpProtocol.ts、其测试 | 独立只读窗口与本地资源权限、路由/生命周期，避免main继续膨胀 |
| electron/preload.ts、桥接类型 | 窄openHelp入口，无任意URL/目录读取接口 |
| tests/e2e-desktop/manual-flow.spec.ts、manual fixtures/helper | 少量教程与帮助状态用例；复用启动器，避免继续堆巨型project-flow |
| scripts/desktop-project-flow.mjs、playwright.desktop-project.config.ts | 验证现有runner可选新spec；需打包模式再加明确入口，不假装dev等于release |
| scripts/check-changed.mjs、PR模板、既有workflows | 文档选择与提示、实际打包CI接线 |
| electron-builder.yml、.gitignore | 显式包入帮助产物、忽略临时图/输出 |

state=打开请求/错误反馈；derived=topic/文章可用性；effect=窗口/协议生命周期；actions=打开/定位/打印；routing=独立帮助站路径，不改产品编辑路由。页面只装配；纯校验进helper，主进程能力单独模块。无schema迁移，不读真实用户材料。新增controller/flag和Electron服务边界触发SDD，已起draft三件套。

## 当前内容补齐顺序（2026-11-29）

帮助入口已按用户要求提前开放；P0–P2 基础机制已有实现，不将下文历史拟落位当成未开工清单。当前优先推进 P3 内容覆盖：

1. 转写：重写 recording，按层、句段、时间点与正文组织；批量编辑默认关闭，扩展功能显式限定启用版本。以实际桌面操作、查询读回和重开用例核实，登记 guide.json 关联。
2. 标注、词典、语料、导出、设置：逐篇对照当前可达入口，不把旧网页草稿直接发布；按已核对范围发布 boundary。
3. 每个后续功能切片收尾时明确受影响文章、实际操作证据与限制，需补正文或写明无需更新的具体理由；不能用影响提醒通过代替内容覆盖。
4. 正文更新后重建离线帮助与同源 PDF；更新摘要只在语义内容经确认后发布，不自动制造通知批次。

具体勾选与剩余范围统一维护在 [tasks](../specs/desktop-user-guide/tasks.md#6-随主功能扩展)。

## 11. 分阶段计划与退出条件

每阶段拆成可独立审阅的小任务，不承诺虚构工时；一个功能切片配对应文档，不为手册延后已排业务主线。

### P0：内容校正与治理（先做）

审现有11页，识别旧浏览器/旧时间轴/不可达入口；登记首批稳定article/topic/scenario；确认截图策略与只读窗口；为截图窄例外起新ADR并确认规则同步范围。首条save-reopen教程先文字+结果断言。**退出：**不把旧内容当当前桌面事实，已列清承诺、缺口和待测范围。

### P1：最小离线帮助与设计

先在隔离目录试建现有站，测试desktop base、动态chunk、search tokenizer和CSP。读取DESIGN/tokens并用Pixso MCP读取组件/规范，补帮助窗口精稿，经确认后实施。新增窗口/协议/openHelp并打包，先只含首页、save-recovery和一篇教程。**退出：**断网冷启动能读/搜/跳，开关帮助不动项目草稿/会话；无需公开网站和模型下载。

### P2：一条截图与持续维护闭环

复用桌面runner新增独立教程spec；验证保存重开，生成固定中文截图；按确认策略审阅提升。轻量检查和变更提醒进现有workflow/PR段。**退出：**有意改按钮或文章锚点会产生正确提醒/失败；文章、业务结果和图片可追溯；不强制无关代码制造文档diff。

### P3：核心覆盖与PDF

按当时已发布能力覆盖快速开始、录音目标、编辑撤销、标注、词典/语料、备份恢复和安装差异；生成同源PDF，检查分页/链接/中文。**退出：**每个首发核心目标有已验证说明；#263范围含PDF完成才计整体完成，模拟模型和平台未测限制明确。

### P4：发布集成与持续维护

#277发布流水线固定提交/flags，显式带帮助资产；Mac与Windows实际安装包断网抽验、系统对话框文档、主窗口退出与帮助窗口生命周期；Pages发行版同步。**退出：**产品/文档/索引/图/PDF版本一致，资料可重建；新功能遵循同一机制。未来公开多版本站、英语全文、演示视频、AI问答仅在需求明确时再做。

## 12. 验证命令、预算与发布门槛

### 12.1 已存在命令（实施时按触及范围运行）

- `npm run typecheck`；新增helper/controller/桥接的定向Vitest；脚本逻辑必须留一个能失败的最小测试。
- `npm run check:docs-governance`；`npm run check:architecture-guard`；`npm run check:changed -- --dry-run` 与 `npm run check:changed`；`npm run check:desktop-selectors`。
- 现有说明子包：`npm --prefix user-guide ci`、`npm --prefix user-guide run docs:build`。根typecheck不会替代这个独立子包的构建。
- 桌面定向：`npm run test:e2e:desktop-project -- --grep "manual:"`（新增用例后的拟过滤名）；本机默认隐藏窗口，整套靠CI。用例标题统一manual:前缀，登记scenario恰好匹配一个测试；选择数量必须大于0，不用pass-with-no-tests掩盖空选择。
- 旧网页仍走其必要Chromium回归；帮助主路径以Electron和打包产物为准，不能拿旧网页测试代验。

### 12.2 拟新增命令（本轮尚未实现）

- 子包 `guide:check`：结构、topic、构建后跨页锚点、图片manifest与本地资源。
- 子包 `docs:build:desktop`、`docs:build:print`：同源独立输出。
- 子包 `guide:pdf`：从打印目标输出PDF并校验资源。
- 根 `test:e2e:manual`：复用桌面runner只选择manual场景；截图输出候选目录。
- 发布 `check:manual-package`：核对帮助路径、资产hash/flags/版本和无远程核心依赖。

### 12.3 首版建议预算（待P1测量确认，不是现有成绩）

正式截图PNG优先局部裁剪，建议每图≤500KiB、首发总图≤10MiB；超出先看必要性与分辨率，再登记理由，不硬压到文字模糊。静态帮助总体积建议≤20MiB（不含PDF），主编辑器首屏不加载帮助站JS。帮助本地首开与首次搜索建议p95≤1秒，在明确设备/安装包/冷暖缓存/样本次数后测量，首轮先记录基线再确认门槛。独立窗口进程有额外内存，须实测，不承诺“零成本”。

### 12.4 必测负例

非法topic/anchor、文章改名、坏图hash、同名打印锚点、恶意scheme/目录穿越、缺静态chunk、首次离线搜索、中文混排检索、关闭flag仍被直接打开、保存失败时打开帮助、录音中开关帮助、反复开窗、帮助关闭/主窗口退出、PDF中文缺字和截页。

盲人/键盘场景：目录landmark、标题层级、焦点可见、页面切换标题、图片alt、放大图Esc和焦点恢复；不同窗口不互抢快捷键。采用modal时遵循APG，独立普通窗口不错误声明aria-modal。[W3C APG Dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

## 13. 避坑清单与失败处置

| 常见误区 | 后果 | 本方案处理 |
| --- | --- | --- |
| 开发完一次性写整本 | 细节遗忘、旧入口写进教程 | 随切片更新，发布前统一验收 |
| 已有文档直接随包发 | 旧浏览器步骤误导桌面用户 | 先逐篇校正并验证 |
| 为文档换一套框架 | 双构建/主题/内容维护 | 复用现有VitePress |
| 路径变化=必须改文档 | 凑数修改/反复误报 | 路径提醒、语义自检、确定性门禁 |
| AI自动发布说明 | 推演出不存在行为 | 候选diff+真实用例+维护者确认 |
| 截图成功=功能正确 | 保存丢失仍可能有漂亮图 | 业务断言、重开读回 |
| 自动覆盖snapshot | 掩盖回归 | 看差异后显式更新 |
| 测试fixture替代核心操作 | 教程路径没被测 | fixture只准备前提 |
| Linux截图证明三平台 | 权限/原生窗口误导 | 平台差异独立验收 |
| 把关闭功能只从侧栏隐藏 | 搜索/PDF/直链仍可进入 | 统一可用列表与负例 |
| 线上最新版替换本地说明 | 老用户按新步骤操作 | 内置绑定版本，在线明确标记 |
| Actions artifact当正式图床 | 到期后缺图无法重建 | Git正式图窄例外或锁定asset pack |
| 同一源码就默认产物一致 | 旧索引/图片错配 | release manifest与包内离线验收 |
| 直接main.loadURL打开帮助 | 会话清理/编辑卸载 | 独立只读窗口 |
| VitePress有HTML输出就算完成 | chunk/搜索/CSP可能失败 | 实际协议+ASAR+断网冷启 |
| 依赖线上2.0文档改1.6项目 | API不匹配 | 官方tag1.6.4核对与锁版本试验 |
| 自制解析器/步骤DSL | 维护成本超过手册 | 原生Markdown和Playwright，用ID关联 |
| 拍所有状态/语言/主题 | 图片爆炸且难更新 | 默认中文浅色，系统差异按需 |
| 一次printToPDF成功=可交付 | 断页/字体/链接/阅读顺序错误 | 独立PDF阅读器逐项核对 |

故障时：结构/资源/用例失败阻断对应交付，保留合成数据trace/log；外链网络失败单独分类；帮助资源损坏提供主界面可读错误/重试，不影响项目保存。回滚帮助功能flag或安装包时保留项目数据，不引schema迁移。Trace可含路径和正文，仅使用合成项目并限制留存。[Playwright Trace](https://playwright.dev/docs/trace-viewer)

## 14. 尚待确认与本轮验证边界

需在实施计划确认时拍板：独立帮助窗口是否接受；正式合成手册插图是否允许窄范围入Git（推荐）；第一批已稳定教程范围。默认保留中文优先、在线与PDF同源，不增加云端同步、强制多版本网站或独立文档更新器。

UI目前没有已读的帮助精稿，本稿只有结构与行为提案，不声称已完成UI精稿对照。实施UI前必须Pixso MCP读取并写入非draft spec，MCP不通则停止UI实施；这是项目现有规则，不是本次新增审批层。

本轮只研究/写规格，没有安装到根项目、修改应用代码、生成正式截图、调整CI/规则、提交或推送。独立临时目录的说明构建实验及最终文档检查结果见后续追加的“本轮验证记录”；任何未跑的打包、搜索、CSP、平台、模型和PDF验收仍为待执行。


## 14. 本轮验证记录

- 在隔离临时目录复制现有user-guide，按原lock执行npm ci --ignore-scripts --no-audit --no-fund；仅安装到临时副本，没有改项目package/lock。
- 原配置 npm run docs:build 成功；计量轮VitePress报告1.15秒，含npm启动墙钟约1.64秒。原始输出57文件、1,445,512字节（约1.38MiB）；全部JS逐文件gzip相加147,525字节（约144KiB），不等于首开下载量或安装包增量。
- 输出确有中英文localSearchIndex和搜索组件chunk；这些只证明生成资源存在，尚未在浏览器/帮助协议下验证中文召回或离线搜索。
- 12个HTML输出含内联站点元数据脚本；1.6.4分发代码的serializeFunctions/deserializeFunctions可把配置函数转为new Function。P1必须验证内联脚本hash/nonce与函数配置策略，不能直接照抄主应用CSP。
- 根 npm run typecheck 已通过；本轮纯文档并未新增需运行的业务Vitest，未运行整套桌面流程。
- npm run check:docs-governance 已通过；现有其他文档缺失路径仍有WARN，不属于本稿新增问题。新增相对链接目标与AI_QUICKSTART≤200行检查通过；最终定稿后再复核一次diff与文档检查。
- 未验证：新help协议/窗口/CSP、打包ASAR、真实中文搜索、截图提升、正式PDF、Mac/Windows安装权限、真实模型；没有把构建成功记成这些验收通过。


## 15. 内容与功能更新提示（产品规则与精稿已确认，实施另验）

本节回答“用户怎样发现说明新增或改变”，不替代面向开发者的文档影响提醒。2026-11-29 已补 Pixso 三张精稿并逐项获得用户确认；摘要和历史的三类分类 chip 内加图标，首批收录练习项目教程、内嵌说明和切换工作区保存保护，仅「查看快速开始」入口标“新”。具体节点与对照见[design](../specs/desktop-user-guide/design.md#首批内容与-pixso-精稿已确认发布另验)。本次确认只授权更新设计与记录，不表示已接 UI 或发布，也不替代其他实施任务的证据。

### 成熟模式与边界

| 模式 | 官方证据 | 解语适用性 |
| --- | --- | --- |
| 集中更新摘要 | VS Code 以版本提供 release highlights 和分节说明；`update.showReleaseNotes` 控制更新后展示，源码说明其内容来自在线服务。[更新页](https://code.visualstudio.com/updates)、[配置源码](https://github.com/microsoft/vscode/blob/main/src/vs/platform/update/common/update.config.contribution.ts) | 适配为包内“说明更新”摘要，链接到文章锚点；复用集中发现模式，不照搬联网加载或每次启动自动打开。 |
| 数字 badge 与文字状态分工 | Atlassian 将 badge 用于数量，非数字状态使用 lozenge，并要求高显著性标记克制使用。[Badge usage](https://atlassian.design/components/badge/usage)、[Lozenge](https://atlassian.design/components/lozenge/lozenge/) | 导航旁用低显著性的“新增／更新”文字标签；确有可清除的未查看数量时才显示数字，不用错误红色表达普通更新。 |
| 颜色之外提供语义 | WCAG 1.4.1 要求不能仅以颜色传递状态。[W3C Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html) | 标签含文字；图标／小点须有可访问名称，键盘可达，避免闪烁、抢焦点或自动滚动。 |

VS Code 另在应用级存储维护 `lastVersion`，仅在跨主／次版本且启用 `showReleaseNotes` 时自动展示；这是“版本级发现”的参考，不等于逐文章已查看机制。[官方实现](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/contrib/update/browser/update.ts)

### 已确认产品规则

本节取代先前“静态提示优先／以后再做个人状态”的建议。用户已逐项确认下表及完整共识；授权本轮完善规划，不代表已授权或完成 UI 实施。

| 决策 | 已确认行为 |
| --- | --- |
| 目的 | 告知新增内容与功能、操作方式变化、重要修复和新补齐的实用教程；错字、纯排版、重建不触发。 |
| 主入口 | 帮助入口用低强调小点并提供“有更新”提示，不自动弹窗、不抢焦点。 |
| 默认落点 | 有未查看更新时点主帮助入口先看摘要；无更新时进说明首页。保存异常等情境入口仍直达原章节，不被摘要截走。 |
| 摘要组织 | 自上次查看以来的有效更新聚合，按版本分组、最新在前；同一开发版本可有多批，批次稳定 ID 与顺序独立于版本字符串。历史始终可主动回看。 |
| 小点清除 | 对应摘要成功渲染后仅确认这次实际展示的更新；不等同已读。仅打开首页、加载失败、跳到情境文章不清空未查看状态。 |
| 首次使用 | 主应用首次启用机制时建立当前可用内容基线，不亮小点、不给旧功能贴满“新”；仍能主动看历史。 |
| 目录与正文 | 最新确认批次涉及的文章标“新增／已更新”；重要正文变化加短说明。目录标签不随个人查看消失，下一批替换；旧变化留在历史。 |
| 重要功能入口 | 仅少数经明确选择的重要新功能加一次性“新”；只面向经历更新的已有用户，成功打开目标界面后清除，不要求执行写入操作，看摘要不清除此标记。下一批撤下旧批次标记。 |
| 发布节奏 | 开发者在功能切片验证后整理并确认批次；提交、AI 草拟、重建均不自动发布通知。 |
| 本机与离线 | 状态属于应用级本机偏好，不进项目，不云同步；更新内容随对应离线产物发布。 |

### 边界与落地原则

- 内容变化与个人查看状态分开：稳定 batch/change/article/feature ID，人工判定的语义修订，不用 contentDigest 或 Git SHA 推断值得通知的变化。修订已发布后不原位改含义，勘误用新条目。
- 统一采用现有文章/能力可用性过滤，draft、未开放功能不计入小点或功能标记；边界教程继续展示适用范围。功能“新”不等于支持承诺或验收完成。
- 当前帮助使用非持久 jieyu-help session 且无主应用 preload；跨重启记录复用主应用持久 UI 偏好，通过受控帮助动作同步，不把帮助 localStorage 当持久保证，不开放项目 IPC。
- 已展示确认按加载时快照中的稳定 ID 交集处理，不能清除后来出现或未渲染的更新。回滚不降低已查看记录；将来能力启用时再对新可用条目判断，不将隐藏内容提前标为已查看。
- 偏好损坏/缺失按首次基线恢复，不刷出整本未查看；保存失败不影响编辑和项目保存。摘要不承诺用户读懂了正文。
- 普通更新不用错误红色；小点带可访问名称，标签有文字，键盘、深浅主题和缩放均纳入验收。PDF/在线说明可显示静态历史，不携带本机个人状态。

### 实施顺序与退出条件

1. 更新现有 requirements/design/tasks，明确批次清单、主应用偏好与窄通信边界；不另造 CMS/通知平台。
2. Pixso 补帮助入口有/无更新、摘要及历史、目录标签、少量重要功能入口新标记，先确认再接 UI。首批内容和具体功能标记需结合已开放能力选定，未选定不凭空发布。
3. 先实现清单校验及纯状态推导，再实现本机偏好与离线确认链路，再接设计；高觉察改动按既有 flag 规则默认关闭自用。
4. 验证首次基线、跨批升级、同版本多批、跨版本遗漏、摘要渲染成功/失败、打开首页不清空、重启读回、功能入口成功/失败、回滚、隐藏能力、损坏偏好与断网；新批替换目录/功能标签但保留历史。
5. 更新维护 README，记录开发者确认批次的步骤；没有更新条目仍按 ADR-0051 仅提醒，不强迫每次提交制造更新摘要。
