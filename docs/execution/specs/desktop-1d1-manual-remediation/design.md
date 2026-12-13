---
title: 1d-1 手测整改 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-13
source_of_truth: desktop-1d1-manual-remediation-spec
depends_on:
  - ./requirements.md
---

# Design — 1d-1 手测整改方案

## 1. 成熟方案扫描 / Research

- 复用现有Toast队列、ModalPanel、CreationCatalog、正字法登记事务、原生目录授权、项目会话与React Query；不新建通知总线／状态机框架，不加依赖。
- [WAI-ARIA Combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/)用于单个搜索候选的活动项；独立多选采用现有复选列表。已选行里的正字法控件不塞进listbox option，避免违反[APG Listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/)的交互语义。
- [GOV.UK通知指南](https://design-system.service.gov.uk/components/notification-banner/)区分操作相关校验和广域通知；只借鉴范围与纠错可达性，不引入其横幅外观，Jieyu沿ADR-0147公共整窗底部Toast。
- [Node文件系统指南](https://nodejs.org/api/fs.html)要求直接处理排他文件操作错误，拒绝“先exists再普通写”式竞态修复。同名失败必须结合本操作持久记录判断，不将所有EEXIST降为可重试。
- 方案比较：复用并适配共享模块优于逐页dismissAll／新增组件库；目录候选按稳定身份补齐优于把所有候选预写本库；独立任务入口优于继续给旧长页堆分区。
- 原生候选采用[Popover API](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API/Using)与[CSS anchor-scope](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/anchor-scope)，顶层浮层不挤表单，按空间翻转；检测支持，旧运行环境保留内嵌候选，不新增库。
- 全局中心Research：复用[SQLite回滚日志与锁](https://www.sqlite.org/lockingv3.html)和既有项目租约，关闭库临时持锁、当前库走原session；[Electron IPC发送者校验](https://www.electronjs.org/docs/latest/tutorial/security#17-validate-the-sender-of-all-ipc-messages)沿现有主进程门。复用原子偏好发布管理独立登记，优于从最近20项或扫描磁盘推断范围；不加依赖。
- 已知坑：错误静默丢失、父子模态作用域、IME确认误选、无ISO身份误合并、目录候选与已存正字法双身份、创建结果不明时换号重写、窄窗浮层遮住新会话。

## 2. 已读事实与修复边界

| 记录 | 代码事实／证据 | 计划 |
| --- | --- | --- |
| I02 | DesktopCreationLanguageField在打开、busy及候选数变化时改父body.scrollTop，关闭又恢复旧值。 | 在同一打开周期稳定候选视口；只在确有越界时一次避让，候选内部滚动，测加载／失败／添加／140%。根因仍以受控复现确认。 |
| I03/I10 | Toast错误默认常驻，队列全局共享；ModalToastHost只承担层级和焦点归属，无表单归属。 | 复用队列已有key和dismissWhere；对表单反馈暴露最小的按key更新／清除能力。纠正、成功、明确放弃时只清对应反馈；最近项目按控制器归属清旧错误，不清其他表单提示；保独立操作错误与草稿状态。 |
| I09 | useDesktopUntimedCommands和useDesktopUntimedNext在成功路径直接发commandSaved。 | 去掉这两类常规建段成功提示，先grep所有同类调用；失败／未知／刷新失败和保存底栏不变。 |
| I13 | metadata save识别revision冲突后仍落到通用失败Toast；discard只关窗，不刷新最新读模型。 | 冲突分支结束通用失败路径；用已读latest及desktopQueryKeys.overview(sessionId)刷新相关查询，discard不伪造新写事件，不覆盖草稿；成功／unknown查证转换清旧反馈。 |
| I14 | metadata load只组装本库languages与orthographies；creationFields只落库已选正字法。 | 用CreationCatalog按已存语言身份补可选项，保现有ID与选中值；候选携带已存languageId，选后保存走既有newOrthographies事务。自定义无ISO语言不猜目录匹配。 |
| I11 | create先写意图，再mkdir；外层未分类异常返回unknown。 | 捕获mkdir阶段目标已存在且本操作从未占有／发布的确定冲突，给窄型拒绝原因；同一结果贯穿worker／host／UI。旧已未知记录仍核对／放弃，不靠目录内容猜成功。 |
| I12 | 项目名按钮已绑open；<=1024侧栏为modal，成功session改变并不必然改变路由。 | 先原生宽窄双项目复现，观测点击→host→session→读回→浮层；成功提交新会话后收窄窗浮层及还焦点，失败保旧会话。不能用强制刷新、延迟或双击掩盖。 |
| I15 | TextInputGroups明确>1000ms切组，已有测试覆盖700ms同组及1701ms新组。 | 先跑受控时间与焦点回归；手测跨工具停顿不作失败证据，不直接修改分组阈值。现测试1项已通过。 |

## UI 精稿对照

- 设计状态：现行
- 设计依据：本次16px局部修订采用 Pixso `289:8214`、操作历史装配 `298:1`；DESIGN.md §5公共面板标题规则，其他历史状态以各自已有决定为准。
- 运行证据：基线 revision `445bd6de4` 加本次CSS工作区改动；实际入口为设置、新建项目、项目恢复、备注与批量合并；命令 `npm run test:e2e:desktop-project -- --grep` 定向运行，对应亮暗与焦点证据在panel-acceptance.json，原始截图保存在test-results及/tmp/jieyu-heading16-*-proof。
- 变更与授权：2026-12-13用户确认所有面板主heading到首块内容16px并要求落地；仅改公共壳和桌面专用覆盖，不改交互。
- 组件与变量：复用DialogShell、ModalPanel与现行表单组件；16px沿既有间距档，内部区块和字段保持原样，无新变量或组件。
- 清退与引用：24px候选改为16px，289:8214保持现行ID，重复候选298:88已清退，设计台账同步。
- 结案：本次16px局部修订已采用并实施，桌面定向验证通过；旧网页不可达专用面板及本分支尚无实现的操作历史不据此宣称运行通过。

- 权威文件：Pixso `va44BZLBUSYRQ7KoiO3PJw`；已读1d-1页及初始空态、项目表单、冲突／创建记录节点，导出查看原空态与表单。沿DESIGN.md表单、菜单、Toast与项目内容双视图；延续纸本／靛青系统。 自测复核公共Modal实例196:3020：header24/24/0、body16/24/24、footer16/24/24；Dashboard局部样式直接命中公共DialogShell槽位，避免旧私有类失联。
- 新建项目采用紧凑语言行 `196:5`，语言选择位置与四个正字法选择框左侧同列，复用公共 Modal 和控件实例。语言卡内方言／土语的展开、填写与收起回显以四态稿 `223:27893` 为准。用户已确认清退 B 方案的摘要入口与独立语言面板。
- 待出并确认：居中首次空态；最近项目更多菜单；项目信息／回收站／备份恢复独立入口及各完整状态；A语言行的960、暗色、140%、长名／多选及错误；回收目标、恢复入口；同名可纠正失败与未知；窄窗切换；阻断文案及公共整窗底部Toast。
- 最新范围：回收站／备份中心跨所有已登记项目汇总，侧栏底部仅图标常驻（回收站trash、备份中心archive-restore），无项目打开时可进入；项目菜单移除这两类入口。“从最近项目移除”仅在最近项目条目的右键／三点折叠菜单；不在当前项目菜单或最近项目区块更多菜单。本机创建记录仍归最近项目区块更多菜单。
- 先盘点旧manage页的交换、备份、回收、人物、语言、备注、自定义字段、查询与对话：标已有入口／本次迁入入口／原owner，不静默删除或前移其他切片功能；未知归属先补合同。
- 本批局部A已落地：名称／代码分行、正字法／移除分列，控件列152px随字号缩放；英语长文案验证后同步A稿。候选保留最多192px视口，支持时进原生锚点浮层，加载／关闭均不改父滚动。
- 继续改精稿中的整页帧（用户澄清“落地”仅指改精稿，不代表实施批准）：居中首次196:1008；项目菜单196:1610（仅信息／保存位置／其他工具）；最近条目右键／三点菜单196:4242（含移除最近记录）；最近项目下半侧栏196:3649（旧主区稿已被完整替代并清退）；回收卡片196:3174／列表196:1064、空196:1502、恢复中196:1933、成功196:2041、失败196:2132；备份卡片196:3417／列表196:1286、空196:2240、恢复成功196:2342、目标拒绝196:2444、确认196:2546（公共Modal实例196:3020，480px居中＋遮罩，已删除原内嵌块196:2649）。
- A方向及右侧控件列对齐已由用户确认；用户已明确授权开始实施，按最新全局精稿接线并验证。只改候选，不覆盖已接受旧稿；设计截图与真实语料不进git。

- 最新精稿要求：双视图均标所属项目，默认全部项目，可筛选；未连接项目单列且未计入完整汇总，不呈现为0条；恢复Modal显示来源项目与日期，回收回原项目、备份恢复至新目录。最近项目仍在侧栏下半区。
- “所有项目”设计指应用已登记的项目，不扫描全盘；登记范围应独立于最近列表移除。跨项目登记／锁／窗口授权合同见ADR-0160；新实现不能借用单会话API冒充全局。
- 2026-12-07 新建转写稿：现行建稿表单 `225:1` 已获确认。每种语言一行，复选框与录音单选左缘对齐。语言名槽 120px，方言在右侧同一竖线并与名称垂直居中。复选和单选的开态用 `--brand-solid`，不再用 `--action-solid`。下拉当前项用浅灰 `--theme-accent-tint`，不用 `--brand-tint`。不显示录音说明和土语，不填写转写层，也不建立起始层。含起始文本层的旧表单已清退。工作区没有层时再新建转写层。

## 旧管理能力去向

- 回收／每日快照：现有服务仅处理单项目；全局中心已复用单项业务并实现跨项目登记与聚合。七个旧单项目状态帧已隐藏，待按新范围补齐，不能冒充全局状态验收。
- 项目信息与语言：现有MetadataDialog及语言资产页；文稿／层备注、人物、交换、自定义字段等原owner与业务保留，阶段性由项目菜单“其他项目工具…”进入旧manage，不再挂首页底部。
- 查询已有DesktopCorpusPage；分析备注已有DesktopAnalysisPage；对话仍由原DesktopConversationPanel承接。本批不迁移这些切片、不移除深链，也不把旧长页宣称已全部重设计。

## 3. 落位与拆分

| 类别／批次 | 文件 | 职责 |
| --- | --- | --- |
| state/effect · P1 | src/contexts/ToastContext.tsx、src/hooks/useToastQueue.ts、src/contexts/ToastPresentationContext.tsx | 既有队列最小按key反馈生命周期；不造全局路由清空器。 |
| actions/derived · P1 | src/pages/useDesktopMetadataController.ts、DesktopMetadataDialog.tsx、useDesktopProjectCreationController.ts、useDesktopManuscriptCreationController.ts | 表单纠正／冲突／未知／关闭反馈及读模型刷新；控制器接近300行则先提纯格式化函数。 |
| actions · P1 | src/pages/useDesktopUntimedCommands.tsx、useDesktopUntimedNext.ts、src/i18n/dictionaries/{zh-CN,en-US}.ts | 常规建段静默成功、阻断文案双语；不清失效状态。 |
| actions · P2 | src/desktop/skeleton/projectCreation.ts、projectCreationCommands.ts、src/desktop/projectCreationTypes.ts、projectCreationHost.ts、src/pages/useDesktopProjectCreationController.ts | 精确同名拒绝、回执身份及UI纠正，排他发布不放宽。 |
| derived/actions · P3 | src/pages/desktopMetadataDraft.ts、useDesktopMetadataController.ts、useDesktopCreationCatalogController.ts、src/desktop/creationCatalog.ts | 已有语言＋候选正字法映射及按选择登记。 |
| state/routing · P4 | src/pages/DesktopDashboardProjects.tsx、useDesktopRecentProjectsController.ts、useDesktopShellSidePane.ts、DesktopShellSidePane.tsx | 真实会话切换及窄窗浮层成功收起、失败说明、焦点归还。 |
| routing/render · P5 | src/pages/DesktopHomePage.tsx、DesktopRecentProjectsPage.tsx、DesktopDashboardPage.tsx、useDesktopDashboardController.ts | 入口分流与居中空态；优先沿现有首页参数分发，不新造路由框架。 |
| actions/access · G01/G02 | src/desktop/projectCenterHost.ts、projectCenterTypes.ts、src/db/desktop/projectCenterAccess.ts、electron/projectCentersIpc.ts | 主进程登记、身份／锁、备份副本授权；页面只用类型化请求，不传任意库路径。 |
| state/render · G01/G02 | src/pages/useDesktopProjectCenterController.ts、DesktopProjectCenterPage.tsx、useDesktopProjectSidebarController.ts、DesktopProjectSidebar.tsx | 全局双视图／筛选／确认与统一侧栏，按所属项目恢复；沿原生选择器与Modal。 |
| actions/render · P5 | src/pages/DesktopDeletedItemsPanel.tsx、DesktopDailyBackupPanel.tsx | 复用已有回收／备份业务；全局页面沿ProjectCenterHost按项目调用，旧manage深链保留原业务。 |
| render/state · P5 | src/components/desktop/DesktopCreationLanguageField.tsx、src/components/desktop/DesktopManuscriptLanguages.tsx、src/styles/pages/desktop-{dashboard,project-creation,recent-projects}.css | 依选型统一语言呈现／稳定浮层，不换整个设计系统。沿现有语言面板接线。 |

## 4. 顺序、兼容与准入

- R0受控复现／校准 → R1精稿与旧能力去向冻结 → R2依次P1反馈、P2同名、P3正字法、P4切换 → R3按批准精稿P5接线 → R4自动化和问题卡复测。
- 此前“落地”仅指精稿，旧接线曾撤出；用户现明确“开始执行，包括其他要修复的项目一起完成”，授权本轮代码实施。跨>=3 controller与新页面控制器触发SDD，本目录承接；任何新服务／协议／schema须先回规格，不顺便新增。
- 不改项目格式37、不迁移真实库、不加依赖。沿现有desktopDashboardV1Enabled默认false控制新首页；关态创建／信息合同亦回归，flagoff与unitId深链不被粗暴改成全局重定向。
- 同名错误语义若超ADR-0156现有合同，先补窄ADR再实施；不能修改已接受ADR结论或让未知直接重试。
- 发布按批提交，每批验证后再叠下一批；保用户原有未提交改动，本规划不提交／push。

## 5. 验证矩阵

| 批次 | 自动化与运行证据 |
| --- | --- |
| R0/I15 | npx vitest run src/desktop/useDesktopTextInputGroups.test.ts（本次1/1通过）；新增700ms/1001ms及跨保存的真实输入用例，不用跨工具延迟代替计时。 |
| P1 | ToastContext／ToastPresentationContext及DesktopMetadataDialog既有Vitest；补字段纠正、子模态、放弃冲突、未知查证、独立错误不被清；UntimedCommands/Next业务结果与静默成功。 |
| P2 | projectCreation／projectCreationHost及Files测试：现有目录／文件／符号链接、同号重放、意图后崩溃、mkdir竞态、发布前后未知；原件hash和正式37重开。 |
| P3 | metadata／catalog定向测试：未选英语正字法重开补选、稳定ID、逐角色独立、无ISO、仅选中候选入库；保存→关闭重开→读回。 |
| P4/P5 | 中英Electron：800/960/1280、明暗／140%、双项目单击/Enter、真实目标正文、取消／busy／锁占／迟到、回收同ID与备份恢复新目录、旧能力入口与flagoff。 |
| 门禁 | npm run typecheck；触及域Vitest；npm run check:changed；check:architecture-guard；check:desktop-selectors；check:docs-governance；check:dev-agent-workflow-verify；check:agent-evals:smoke；check:old-path-exit。 |
| 本机/CI | 本机仅npm run test:e2e:desktop-project -- --grep "<当批用例名>"，隐藏窗口；完整desktop-flow与仍有效Chromium门交CI。 |
| 人工 | I01–I15逐项问题卡复测；失败记录不自动改通过，受控夹具与原生真实流程分列。 |

## 6. 本次验证限度

P1–P4已落代码：作用域错误清理、冲突外部读回事件、建段静默成功、同名未提交拒绝、正字法按选择登记、窄窗会话切换收起。定向Vitest曾通过96项及后续62项；typecheck通过。新增真实Electron先复现切换后浮层残留，修复后1项通过（7秒），覆盖校验纠正、正字法重开补选、同名更名重试和800宽单击切回／焦点。新全局中心原生桌面跨项目恢复用例通过，覆盖A会话及库字节不变、B恢复读回、移除最近后仍登记、副本显式打开与重启；人工复测及完整CI仍未完成。

## 7. 用户复测第二轮实施对照

用户2026-12-05批准复测修订精稿并授权本轮待修项统一实施。Pixso MCP已读取198:97及以下整页/状态；不使用旧单项目稿替代。

| 精稿 | 落位 | 验证 |
| --- | --- | --- |
| 198:97 / 198:1 侧栏多项目及双向居中空态 | DesktopDashboardProjects / useDesktopProjectSidebarController / openProjectSession | 完整行点击、两项目来回切换、跨转写路由保留、本机recent移除不影响已打开定位 |
| 198:239 / 198:410 / 198:584 / 198:741 回收双视图、空态与筛选 | DesktopProjectCenterPage / desktop-project-center.css | 筛选/卡片列表一致，未连接非空，恢复正文读回 |
| 198:900 / 198:1069 备份双视图 | ProjectCenterHost / dailyBackup / CenterPage | 项目名标题、包manifest.created真实时间、同名路径不同 |
| 198:1244 / 198:1422 / 198:1604 / 198:1786 恢复结果/确认/非空拒绝 | ProjectCenterHost / center controller / CenterPage | 非空先红后绿、原目录字节不变、纠正恢复并打开独立副本 |

成熟方案适配：桌面Chromium支持[customizable select](https://developer.chrome.com/blog/a-customizable-select)，使用appearance:base-select与::picker(select)统一控件及顶层候选外观，保留原生值、标签、键盘及既有selectOption测试；相较新写ARIA选择器避免重复实现[APG键盘语义](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/)。通过@supports检测，旧环境保留可操作原生控件。不加依赖，不新增格式/迁移。

已打开项目只是本窗口已授权定位的renderer读模型，当前写会话仍唯一；打开回收副本后同ID不同路径不可合并。会话权威和锁仍在host，打开已登记定位不从界面接受任意路径。

自测补充：customizable select的键盘Esc仍会冒泡，公共useFocusTrap在select:open时让原生候选先处理，保留父表单；实际Electron先失败再回归。此前模态12px反馈槽及专用淡入属于偏离ADR-0147的错误目标；用户纠正后删除位置/尺寸/动画覆盖，页面和Modal统一整窗底部64px，并验证遮罩之上可见、关闭可达、纠正清除。

## 8. 公共Toast位置纠正

用户明确拒绝Modal位置例外，恢复ADR-0147：CSS仅保留公共fixed、整窗中心、底64px；Modal宿主仅负责层叠和焦点，不占布局。已读Pixso公共Toast组件11:29899与新建项目帧179:926；本项按用户纠正的公共设计合同实施，不沿用切片的12px断言。创建/信息/嵌套Modal均使用同一规则，不动反馈队列与表单归属生命周期。

## 9. 第三轮复测修复对照

用户授权执行R43–R52遗留修复；条目排序明确后续，不在本轮。沿用既有组件，不新增能力、依赖或存储格式。

- Pixso MCP重读198:97、198:900、198:1069、198:1604及侧栏文字节点198:149/150/175：外层标题16px，两个分区统一13px/600/弱文字色，项目名称14px；用户本轮要求覆盖旧稿两个分区颜色不一致处；已同步28处标题色。
- 语言候选沿既有PanelButton：登记在左、加载更多墨色主按钮在右，保留8px容器内边距；精稿196:1004/198:3483已回读验证。
- 共享customizable select箭头光学居中，控件建立inline-flex对齐；实运行检查普通/140%和亮暗。
- 切换沿Query现有session key准备overview/location，读回后再发布session；准备中主区inert，旧会话不会继续编辑；目标读失败仍采用host权威session展示失败，禁止保留假旧项目。
- 非空目标前置readdir检查并返回既有rejected结果；importer保留事务前二次检查，防止竞态。原错误兜底保留，不把其他异常伪装成输入问题。
- 快照时间沿包manifest.created链路，明确标为产生时间并显示本地年月日时分秒；旧包缺失准确时间时明确说明，不采用mtime/恢复时间；精稿198:1048/1055/1063和1217已同步标签。

验证：定向Vitest覆盖延迟双读后切换、目标读失败、非空目录无写入与纠正读回、快照时间格式；隐藏Electron针对侧栏稳定DOM/选中态、双语时间与目标错误、按钮布局和箭头，截图自检后更新CSS哈希。

## 10. R53–R58增量复测修订

- 用户通过分区标题与箭头；剩余颜色/选中态闪动、时间不可用、非空结果未知、按钮贴边。
- 已重新通过Pixso MCP读取198:97、198:150/175、196:1004/198:3483。已选项目的底色不被hover变浅；忙时保留侧栏图标外观，仍禁用重复操作。候选操作行内边距由8px增为16px，登记左/墨色加载右不变。
- 只读检查复测profile的4份format-37包，其manifest.created全部有完整时间。旧d7e157cc主进程不返回createdAt，也不将非空目录转为rejected；与用户两个现象一致。可见窗口启动脚本使用Vite前端地址，但Electron main.js只在启动时载入；不能把前端热更新当作主进程更新。无需再改已经通过真实host测试的时间读取与非空拒绝，必须完整重启后复核。
- 自动化补核视觉状态：选中行hover颜色不变、实际切换时图标opacity不变化；此前只看节点/尺寸的断言不足。启动新版用不附加Playwright/CDP的命令，保留原profile；用户保存退出后再启动，不在手测中自动重启或读取窗口。

## 11. 已打开项目菜单统一

用户要求移除“其他项目工具”并指出当前/非当前菜单不同。Pixso MCP已读取196:1740菜单与196:1763/1772/2657，移除旧工具项并复用原MenuItem，回读为打开/项目信息/查看保存位置三项，当前与非当前共用。最近项目四项菜单及移除归属不变。

实现复用recent.open→adopt的既有切换；信息请求绑定host返回的sessionId，只有该会话采用后才显示弹窗，失败不显示旧项目信息；同名不同目录以absolutePath分辨。菜单展开本身不切换。原管理页仅移除该入口，不在本轮删除功能或改其直接路由。桌面整链路先复现了旧地址/desktop-project→/重定向导致请求丢失，采用已有Dashboard规范地址/，避免路由所有者重挂载。

验证：单元先红复现旧菜单差异；UI菜单/右键目标测试，controller打开成功/失败目标会话测试；隐藏Electron两项目菜单一致及其他项目的信息表单目标，随后继续原中心回归。无新服务、格式或依赖。

## 项目入口清理（2026-12-05）

复用 SquarePen、现有项目切换和 DesktopMetadataDialog；不新增依赖或持久状态。旧组装页仅作为测试夹具，生产包守卫禁止包含它。[Vite 官方别名能力](https://vite.dev/config/shared-options#resolve-alias)用于测试专属配置：正则精确匹配且替换为绝对路径，生产配置不加载夹具。默认首页统一 Dashboard；旧 manage 链接回首页，旧语段链接进入转写工作区。

UI 精稿对照：已读并更新 Pixso 198:97；198:154/162/169 改公共 square-pen 184:706，198:176 创建记录入口与196:1740旧菜单隐藏，184:7118合同同步。保留资料关联入口和侧栏底部全局中心。已打开与最近区分不再依赖不同项目的动态菜单。

测试夹具补充：标注导入表单仍保留原生 E2E 字段／引用／导出读回覆盖。测试专属 Vite 别名在普通路径渲染真实 DesktopHomePage，仅显式 legacy-test-tools 参数挂载既有退役组装；该参数在生产没有处理逻辑。生产构建同时拒绝两种夹具模块，不恢复菜单或管理页。复用现有 React Router 与精确 Vite alias，无新依赖。

### 2026-12-13 公共面板标题间距采用与实施

- 用户确认所有面板主 heading 到首块内容为16px；采用公共精稿 `289:8214`，操作历史亮暗装配 `298:1`。依据为 `design/jieyu-paper/DESIGN.md` 的公共面板规则；字段8px、正文区块12px保持。此项只调整外观，不增加行为、controller或service。
- 实施落位：公共 `dialog-shell.css`，以及桌面新建项目、首页弹窗、项目中心、设置和批量合并的专用覆盖。标题与正文边界只留一份间距；当前桌面不可达的旧网页专用面板不纳入桌面运行验收。
- 验证：`npm run typecheck`、六个相关Vitest文件22项通过；定向Electron验证快捷键保存重开、设置中英文亮暗及800×600/140%字号、新建项目中英文完整流程、项目恢复失败、备注亮暗及合并写入失败重试。亮暗与焦点证据见 `design/jieyu-paper/panel-acceptance.json`。测试启动配置曾导致合并用例找不到旧入口，切回该用例对应的启动配置后通过。
- 候选结案：24px候选改为已确认16px；重复公共候选298:88退出，公共现行节点289:8214原位更新。设计采用不表示历史面板均在本分支可达；操作历史当前仅有精稿，本次不新增其功能。
