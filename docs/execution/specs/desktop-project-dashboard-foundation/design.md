---
title: 1d-1 Dashboard与创建流程 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-03
source_of_truth: desktop-project-dashboard-foundation-spec
---

# Design — 1d-1 技术方案

## 1. Research、现状与复用

[SQLite外键](https://www.sqlite.org/foreignkeys.html)用于语言身份、复合引用及延迟约束；[原子提交](https://www.sqlite.org/atomiccommit.html)仅覆盖DB，文件和内存采用先准备、提交后发布。[Electron app](https://www.electronjs.org/docs/latest/api/app)的userData承载本机定位；不把系统recentDocuments当项目身份库。[Qt命令栈](https://doc.qt.io/qt-6/qundostack.html)借鉴稳定命令、分组和索引，不引Qt或新撤销依赖。
旧HomePage→ProjectSetupDialog→TranscriptionAppService→storagePortServiceProjectBootstrap可复用字段组织，不能搬Dexie项目模型／默认1800秒。旧音频入口文件名＋und自动建项目须撤掉；旧AnnotationDocumentDialog建的是标注文稿，不作为转写稿接口。
现projectIdentity按目录名补身份，manuscripts.create无回执；manuscripts.createText仅写稿件并有createText回执；两者都未完成本表单。project.settings_json有键白名单，languages允许无ISO。sessionEdit仅稿件内存栈、Frame={edit}、redo重建frame；500ms/5s保存不是输入分组。
采用既有ModalPanel／FormField、主进程领域操作、editReceipts／operationContract及安全媒体发布；不新增表单库。打开／预览不初始化项目，不从Dashboard读路径补数据。

## 2. 格式和语言模型（本片固定形状）

[ADR-0155](../../../adr/0155-dashboard-creation-format.md)已固定精确DDL、候选格式37／完整hash和拒绝矩阵；实施时更新schema／formatFreeze.record及独立schema合同。当前无migrator；不兼容旧库及旧包拒绝且原字节不动，合成样本新目录重建，真实项目转换另定门禁。DDL设计已确定，产品现行格式未切换，运行时冻结仍待实施。

| 表／字段 | 本片结构与约束 |
| --- | --- |
| project_languages | project_id FK、role∈object/working、language_id FK、orthography_id可空、sort_order≥0；PK(project_id,role,language_id)，同角色顺序唯一 |
| manuscript_languages | manuscript_id FK及同上role／language／orthography／sort；PK(manuscript_id,role,language_id)，同角色顺序唯一；创建拷贝列表，之后独立修改 |
| layer_languages | layer_id FK、language_id FK、orthography_id可空、sort_order；PK(layer_id,language_id)，同层顺序唯一；1d-4直接复用，不再改集合形状 |
| layers默认 | 保留language_id并明确定义默认；(id,language_id)延迟复合FK→layer_languages；有正文的文本／混合层必选一个，音频／point等无正文层不强造语言；默认更新与成员更新同事务 |
| 正字法 | 绑定归各语言关联行；去掉layers.orthography_id双真源，所有读写投影改读默认成员；FK及领域校验确保正字法属该语言，未选为NULL |
| 项目回执 | edit_receipts新增必填project_id，manuscript_id可空表示项目级；不造假稿件ID，operationId全项目唯一；领域验证稿件归属，保留清除后去重身份 |
| 名称／修订 | 沿title_json表达显示名／可选英文备用名；项目、稿件增加metadata_revision非负整数，用于后改保护；JSON仍仅存既定多语名称，不装语言关系 |

每个项目／稿件对象、工作语言均至少一项，由唯一领域写操作检查；关联去重，角色可同时选同一语言。languages.id为稳定身份，不用ISO充主键；名称必填，ISO／canonical_tag可空，不把显示名或und冒充研究代码。
表单内新增语言是未提交草稿，与本次项目／稿件及列表同事务登记；取消不留半条目录。既有目录只引用不改写；不在本片内嵌正字法完整编辑器，只选已有或留空。删除语言或绑定先核所有消费者，有使用阻断并指示处理位置。
起始层保存对象语言集合及逐语言可选正字法，用户明确默认（仅一种时预填）；不按语言建多个层。1d-4交集合完整设置与正文范围，不回填／重新建模本片列表；项目列表变更不自动同步已建稿／层。

## 3. 创建、写入口与失败协议

新操作拟注册project.metadata.get/update、manuscripts.createConfigured/metadata.get/update、project.overview、history.state/undo/redo；沿storagePort业务客户端→operationContract→desktopCall→领域模块。主进程封闭字段校验、同项目身份与写锁，不给页面表名、事务回调或任意路径。现startTextProject、importRecording(null)、空目录打开及manuscripts.create/createText的生产创建入口统一接新准入，不能留绕过表单的快捷路。
项目创建由宿主选目录授权→填表→确认实际新目标→主进程私有准备→单库事务建项目／目录语言／列表／初始化回执→验证读回→发布→打开Dashboard。目标必须新目录，存在即拒绝，不覆盖空目录或已有项目。复用openProject的临时DB和排他文件发布，禁止open自动补ensureProjectIdentity。
创建跨fs与DB不是事务原子：以operationId绑定本次宿主授权／目标和摘要，记录私有准备身份；独占创建目录内只有本次文件可清，成功发布后绝不按失败清除。崩溃残留识别为未完成创建并提示恢复／另选，不当正常空项目；不扫描删除未知目录。精确协议和实验证据见[ADR-0156](../../../adr/0156-project-creation-publication-recovery.md)：本机持久意图＋SQLite创建协调锁、排他发布、受控双链接收尾；发布尝试后缺文件仍unknown，不按缺失重建；[ADR-0157](../../../adr/0157-creation-failure-abandonment-and-record-retention.md)补真实link明确失败退staged、未知放弃、90天压缩／代次清理及摘要编码。
新稿件可选已登记录音、导入录音、无录音。媒体先在项目内安全发布，稿件＋语言列表＋起始层／集合＋回执一次事务；失败不留稿件／半列表，字节孤儿沿既有发布保护收尾，不把新资料库作为前置。取消原生选择器不创建稿件；已有录音不重复复制。
project.metadata.update等输入operationId、目标ID、expectedRevision、patch；规范化后算digest，拒绝同号异载荷。事务内校验基准／目录归属，写metadata_revision、历史前后态所需数据及回执；返回结果＋新revision。提交前错误全回滚，结果未知查询原operationId，不新号重试；重放不重复登记历史。
新建整个项目不提供撤销删目录；新稿创建进入稿件历史，撤销采用现有可恢复生命周期并拒绝任何后续内容／引用变更。资料原件／目录语言若被别处使用保留，不以撤销创建删共享对象。信息编辑按字段和使用基准检查，时间戳不当唯一revision。
UI请求绑定projectId/sessionId/requestEpoch；迟到结果只更新回执状态，不切回旧项目。离开／切稿／关闭复用现草稿守卫，保存失败保输入，取消返回发起焦点。建段保持现有直接入口及校验，无新增确认。

## 4. 1d-1必须交付的历史底座（无面板）

新增sessionHistory维护会话内记录表与索引：Frame={frameId,scopeIds,edit,groupId,operationIds}；Book={undoIds,redoIds,revision}。scope封闭project/projectId与manuscript/id；既有词条合同保持，跨词条时适配同一协调入口，不复制反向命令。frameId在首次成功操作时生成，undo/redo不变，redo只替换edit载荷。
项目纯信息进项目栈，稿件纯信息／正文进独立稿件栈；一次跨对象操作共享同frame，在所有相关索引记一次。执行须在所有相关栈处于同一可退／可进边界且各对象未后改，否则整体stale。修改栈、合组、分支清理、显式放弃、undo/redo都递增相关revision；旧revision拒绝执行。
一次新编辑使相关redo分支失效时，同步移除其共享记录在其他scope的redo索引，再重算文件持有，不能保留半条可重做记录；不清除无关稿件历史。单步请求包含frameId与相关scope revision，不能数组下标定位；1d-5复用此协议做多步。
复用sessionEdit领域反向执行，分离出不改栈的DB演算；候选栈／frame载荷／代际／文件持有先隔离准备，业务＋回执事务commit后无await发布候选再通知。失败原栈不动；回执重放不重复移栈；commit后崩溃允许丢会话栈，重开正文正确。禁止原pop/push函数直接嵌外事务。
E04分组由编辑事件携groupId／IME边界，不用保存计时器推断；同字段停顿>1s、光标／选区变动、失焦或其他操作切组，IME／粘贴／结构明确一步。组保首次前态和最终后态，每次保存仍有独立回执；现有正文入口本片接该基础，不留“一个字一条”到1d-5。
底座退出须以真实project.metadata.update、稿件信息／创建、已有正文操作验证；跨对象两稿共用一次操作用注册测试入口／领域集成夹具验证索引和后改拒绝，不给产品新增无需求批量按钮。单步快捷undo/redo本片可用，面板／多步跳回留1d-5。

## 5. Dashboard、最近项目与落位

最近项目主进程存userData/preferences/recent-projects.json，复用userDataLayout目录：schemaVersion=1，entries含projectId、absolutePath、displayTitle、lastOpenedAt；上限20，成功打开后去重／移至首项。身份相同路径不同不得自动吞合，realpath同位置可归一；显式重定位核项目ID，移除只删本机记录。
串行写、同目录唯一私有临时文件、flush／原子替换、损坏／未知版本保原文件拒写并提示；可继续显式打开，列表写失败是独立警告。断卷／失效／权限不足不自动删记录。路径仅本机定位、完整路径按需展开，不进项目包、遥测或默认日志。
启动只尝试列表首项一次；先安全验证再开，失败回最近页说明原因；锁busy不强开、不自动只读。已有项目切换用prepared session保留旧会话直到新会话可用，并协调宿主锁／媒体授权／离开守卫；失败不丢旧稿。
project.overview在同一SQLite读事务取有效稿列表、录音按mediaId去重／已知时长、项目语言及metadataRevision；缺失与0分开，不读页重建业务数据。1d-2资料总量未知则不画假0；本片资料入口接现有可用导航，未来资料库替换。

| 准确落位（新增为计划路径） | 职责 |
| --- | --- |
| src/pages/DesktopDashboardPage.tsx；src/pages/useDesktopDashboardController.ts | 页面装配；查询／启动／导航协调，业务写入下沉 |
| src/pages/useDesktopProjectCreationController.ts；src/components/desktop/DesktopProjectCreationDialog.tsx | 项目／稿件表单草稿、提交状态、错误与焦点；组件只渲染 |
| src/db/desktop/projectMetadata.ts；projectLanguages.ts；layerLanguages.ts | 项目／稿件信息、规范化列表／默认语言、最小目录登记及后改检查 |
| src/db/desktop/projectCreation.ts；projectOverview.ts；sessionHistory.ts | 新稿事务、同版本概览、历史记录／索引协调；sessionEdit保留领域反向执行 |
| src/desktop/skeleton/projectCreation.ts；recentProjects.ts | 宿主新目录创建／恢复身份、本机列表；electron/main.ts只注册委托，preload与projectReadHost同步类型 |
| 既有接替点 | storagePort客户端／operationContract／desktopCall、projectSession／projectIdentity、layers／projectRead／交换／dailyBackup、桌面入口路由及草稿守卫／i18n |

创建SQLite／fsync在独立执行进程，主进程仅授权／消息协调；真实better-sqlite3、IPC及打包重跑是F1硬退出，不以Promise包装同步I/O。
每hook≤300行／12 hooks；大文件仅加委托，领域操作不进页面。新增文件同名定向测试，既有结构守卫覆盖新controller；不建features目录或跨片通用框架。

## 6. UI准入、任务和验证

精确DDL及格式ADR已定并通过SQL探针；创建发布实验已通过，1c基线已按§7核销；Pixso精稿与用户实施Plan确认仍是开工门，status保draft。只读协调D11归查询执行，本片与1d-5均不创建observer。
创建实验：`node --test scripts/experiments/desktop-1d1-creation-publication.mjs`，32项合成故障／真实SIGKILL通过，仅本机文件协议，不冒充F1或Electron验收；跨平台及设备级故障仍是实施验证。
UI精稿对照：旧首页任务组织已核；用户已选独立Pixso页179:706的B布局；暗色／窄窗／长多语及交互状态详见[requirements §5](./requirements.md#5-b界面状态对照静态稿待整体验收)，整套精稿与实施Plan仍待确认，不把布局选择当实施通过。
现有回归：`npx vitest run src/db/desktop/openProject.test.ts src/db/desktop/projectIdentity.test.ts src/db/desktop/projectRead.test.ts src/db/desktop/editReceipts.test.ts src/db/desktop/unitTextUndo.test.ts src/pages/DesktopProjectReadPage.test.tsx`；新增projectMetadata/projectLanguages/layerLanguages/projectCreation/projectOverview/sessionHistory及宿主recentProjects同名测试。
DDL设计探针：`node scripts/check-desktop-1d1-format-proposal.mjs`，仅SQL设计／原排序循环复现与已知延迟边方案，非产品ZIP往返；实施同步回执助手、JYT作用域过滤、精确包表列校验和跨格式旧备份保留。
必须测注册业务入口写→undo/redo→关闭重开；两稿共享步骤任一后改拒绝、redo身份不变、旧revision拒绝、分支清理／文件持有、IME跨多次保存；创建同名竞争／发布中断／回执失败／响应丢失，旧格式／旧包原件hash不变及完整交换／备份读回。
Electron新增1d-1命名用例：多语无ISO填表→取消零提交／重放→修改信息→快捷撤销→关会话重开→启动恢复／锁占用回退；原直接建段、1c切稿对读播放回归。仅相关用例本机隐藏运行，全套交CI。
依赖及D01/D02销账只见[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md#项目工作区五片执行与销账)／[账本](../../governance/project-workspace-forwarded-scope.md)；本片历史基础退出不勾D10面板完成。


## 7. 1c实际基线核销（2026-12-03）

[PR #710](https://github.com/Abe-Junwei/Jieyu/pull/710)在head `6cf3fd8c`全绿后合并为`da0e342d`，本地main与origin/main已快进到同一提交；本片后续从该基线另分支推进。[完整desktop-flow](https://github.com/Abe-Junwei/Jieyu/actions/runs/47084462283/job/144176674368)207通过／3项条件跳过，`playback-views.spec.ts`的1c-1/2/3和`paired-reading.spec.ts`的1c-4a/4b中英8项实际通过，未以skip冒充覆盖；quality、Chromium、三平台smoke及文档门均过。
`src/ai/config/featureFlags.ts`中播放控件／JKL／对读按既有用户决定默认开启，新波形滚屏默认关闭；后者一周观察／后续放量、1b观察及旧台账仍独立保留，不据本门关闭。此前用户手测证据沿1c原tasks，本轮新增证据为CI与本机合成Electron，不冒充新增用户验收或Windows完整UI验收。
运行时`src/db/desktop/schema.ts`仍为36；37及创建恢复／历史基础仍是本片设计与实施任务。此门只解除“核1c基线”，Pixso新精稿和用户实施Plan确认仍未通过，不提前勾产品功能或前移销账。


### 界面方向与细化（2026-12-03）

按用户“开新页面做”在同一Pixso文件新增独立页`179:706`；未改旧精稿。入口`179:707`；用户已选B项目侧栏`179:786`并授权暗色／窄窗／交互细化；按用户要求已移除未采用A/C与被替代的三张首轮参考板，现行对照不再指向已删除节点。B承接旧HomePage／WorkbenchFilePane的项目→稿件组织，不搬旧ISO准入／单正字法约束。
共用流程及状态节点见requirements §5。用户指出先前创建稿只复用小控件、未按Modal尺寸／布局，撤回960×1020全页创建及760窄表单依据；上一轮截图审阅未检查容器，不能证明系统合规。本轮16个创建／语言选择／信息面板改用Modal主实例11:29920，默认480宽，1280×800窗内高640、960×720窗内高600，短登记332；正文Auto Layout组距12、字段距8、横排距6，仅正文滚动。16面板及主资产17张原尺寸截图已重新独立审阅，静态容器／表单布局通过；主组件与代码既有padding差异保留说明，不宣称像素一致。正文为领域组合槽而非新增slot组件；用户再次指出其余状态板遗漏外壳检查，已撤回状态说明板例外：27张原状态板原位替换为25个Modal及2个Toast，整页现有41个Modal、2个Toast；Modal均宽480，Toast单段15/22文字、底部64，原状态内容外壳清零。25个状态Modal已独立静态复核通过，两张Toast修订后单独复核通过（文字／动作完整及底部64）；不把原16表单审阅扩大为整页通过。用户要求提交校验提示走Toast，180:976／180:2125中英默认语言错误已移除字段下红字，改用11:29866实例（错误色点、单段15/22、52高、操作栏上方12），保留字段错误边；提交失败定位首个错误并播报，输入不清空，重复提交不堆叠通知。按用户要求，短表单不固定拉高：添加语言／无匹配180:1026／180:1051为324高，默认选择180:1080为237高，文稿信息180:2316为373高，登记179:1133为321高；均按现有正文与壳层间距计算并居中，长表单仍受85vh上限及正文滚动约束。仍待用户整体确认，未实现产品。
复用[VS Code最近工作区入口](https://code.visualstudio.com/docs/editing/getting-started/tips-and-tricks)的本机定位组织，适配本项目ID核对／锁失败回退；按[WAI表单校验](https://www.w3.org/WAI/tutorials/forms/validation/)保留显式标签、错误与输入。不上大指标卡／商业图表，不显示尚未交付的资料总量；未知创建的放弃沿ADR-0157保文件，不能套普通草稿丢弃。

方向合同：THESIS本机项目→稿件直接回工作；OWN-WORLD继承52px左轨／纸色墨色与同源亮暗变量；STORY恢复、创建、修改且失败保稿；FIRST VIEWPORT为1280侧栏228＋列表、960侧栏临时覆盖、480默认模态≤85vh、正文滚动＋固定操作栏；FORM为用户明确选B，seed:none(pinned)；FINISH为静态审阅与记录，非产品验收。覆盖层／菜单借鉴[WAI Dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)及[Menu Button](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/)，不加依赖、不改既有DESIGN。
