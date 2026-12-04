---
title: 1d-1 Dashboard与创建流程 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-04
source_of_truth: desktop-project-dashboard-foundation-spec
---

# Design — 1d-1 技术方案
## 1. Research、现状与复用

[SQLite外键](https://www.sqlite.org/foreignkeys.html)用于语言身份、复合引用及延迟约束；[原子提交](https://www.sqlite.org/atomiccommit.html)仅覆盖DB，文件和内存采用先准备、提交后发布。[Electron app](https://www.electronjs.org/docs/latest/api/app)的userData承载本机定位；不把系统recentDocuments当项目身份库。[Qt命令栈](https://doc.qt.io/qt-6/qundostack.html)借鉴稳定命令、分组和索引，不引Qt或新撤销依赖。
旧HomePage→ProjectSetupDialog→TranscriptionAppService→storagePortServiceProjectBootstrap可复用字段组织，不能搬Dexie项目模型／默认1800秒。旧音频入口文件名＋und自动建项目须撤掉；旧AnnotationDocumentDialog建的是标注文稿，不作为转写稿接口。
现projectIdentity按目录名补身份，manuscripts.create无回执；manuscripts.createText仅写稿件并有createText回执；两者都未完成本表单。project.settings_json有键白名单，languages允许无ISO。sessionEdit仅稿件内存栈、Frame={edit}、redo重建frame；500ms/5s保存不是输入分组。
语言选择对照[React Aria ComboBox](https://react-aria.adobe.com/ComboBox)的输入＋候选一体和[Mantine MultiSelect](https://mantine.dev/core/multi-select/)的searchable／hidePickedOptions：适配为行内可输入多选，不在弹出列表中再放搜索框，已选项在上方保留且从候选排除；只借交互，不新增依赖。采用既有ModalPanel／FormField、主进程领域操作、editReceipts／operationContract及安全媒体发布；不新增表单库。打开／预览不初始化项目，不从Dashboard读路径补数据。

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
| 名称／修订 | 沿title_json表达多语显示名；项目创建／信息表单移除英文备用名独立行，不删除既有多语标题数据；项目、稿件增加metadata_revision非负整数，用于后改保护；JSON仍仅存既定多语名称，不装语言关系 |

每个项目／稿件对象、工作语言均至少一项，由唯一领域写操作检查；关联去重，角色可同时选同一语言。languages.id为稳定身份，不用ISO充主键；名称必填，ISO／canonical_tag可空，不把显示名或und冒充研究代码。
项目创建／项目信息中的语言选择采用可输入多选ComboBox，统一位于本组全部已选语言／正字法行下方；输入名称、别名或代码即筛，空查询可浏览目录。候选浮层仅有48px语言行（名称14／22、别名12／18、右对齐代码或无ISO）及分隔后的登记入口，不再套第二个搜索框；已选成员从候选隐藏，移除仍在上方标签处理。选择即更新父表单草稿、清查询且留输入焦点；外点／Esc只收起，不回滚已选。按角色独立去重，IME确认不添加；方向键移动候选、Enter添加，Space在输入框正常输入；combobox／listbox关联及aria-activedescendant、读屏数量明确，候选高度受可见区约束并内部滚动，保持在字段下方；短窗底部打开先为候选临时预留滚动空间、将字段滚入可用区，关闭恢复锚点，不遮固定动作；960工作语言183:21308据此验证。183:17167原位改稿，暗183:19052、输入命中183:19338、无匹配183:19624、失败保选择183:19911；加载／错误不伪装成空目录，无匹配才给按查询登记，错误只重读。文稿创建179:1070/180:791/976/2125/2165/2240的“修改语言…”及编辑信息180:2316的同名入口仍打开独立“修改文稿语言”Modal；原12张目录稿恢复为这条现行流程，先前“完全替代／无入口”结论撤回，项目行内选择不替代文稿编辑面板。面板对象／工作语言标签可切、两组分别保草稿；选中语言行88高并附逐语言正字法Select（未选128／长名最多192），未选候选48高，不能只可选语言而漏稿件级正字法；当前勾选可取消，数量表示本角色已选总数，应用时两组一起回父表单，取消不改父草稿、不写DB，实际稿件保存后才持久化，不修改项目或已有层。复用旧LanguageIsoInput的字段内候选／键盘行为、LanguageMetadataWorkspace的目录组织、LanguageCatalogSearchService的language scope排序和去抖；主进程合并内置只读目录与当前项目自定义条目并按稳定ID去重，catalog.listLanguages仅项目登记项、不能冒充内置全量，也不读旧Dexie缓存。新项目候选不注入其他项目语言；对象／工作可查全目录，初始层限稿件对象语言、默认限本层。无ISO可登记但不把输入文字直接当身份；新登记留父表单草稿、随项目／稿件同事务保存，取消不留半条。正字法逐语言可选，默认128px／32高、长名最多192px且焦点／菜单可读全名，无障碍名含语言用途，不撑满行；32个既有选择器不改公共Select主件。目录12状态继续覆盖浏览／搜索／多选／角色／亮暗窄窗／读取失败保选／登记返回／英文，短状态按内容收缩；新稿中的目录变化不改变无ISO、登记与取消合同。删除语言或绑定先核消费者，有使用阻断并指示位置；旧ProjectLanguageListsDialog的强制known-ISO校验不能复用。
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
首批运行入口为DesktopHomePage→DesktopRecentProjectsPage／useDesktopRecentProjectsController，开关见featureFlags.desktopDashboardV1Enabled；只替换无会话首页，已开项目暂沿DesktopProjectReadPage，配置创建尚未接入，不以此批替代U1整体退出。新首页chooseExistingProject只选已有库，原生目录授权后持锁只读核格式／唯一身份，再prepared打开；空目录拒绝且不初始化，取消不动原会话。启动跳过时返回现有sessionId供渲染重载接回；失败携带确切projectId＋absolutePath，列表变化不误标其他条目。路径／移除用公共ModalPanel局部适配24px内距、14/22正文及480宽；右键／三点共用ContextMenu，失效条目的首项统一重定位，正常项只显示打开。
最近项目主进程存userData/preferences/recent-projects.json，复用userDataLayout目录：schemaVersion=1，entries含projectId、absolutePath、displayTitle、lastOpenedAt；上限20，成功打开后去重／移至首项。身份相同路径不同不得自动吞合，realpath同位置可归一；显式重定位由宿主原生选择目录，持锁只读核格式／项目ID，不打开或初始化目标；同次原子发布替换原定位，保持顺序及lastOpenedAt，原记录已移除则不复活，新位置已单独登记则拒绝合并。取消、身份不符、busy及会话epoch变化不发布；发布结果未知先重读列表确认，不盲重试；系统路径错误不透传IPC。移除只删本机记录。
串行写（复用projectLock目录租约协调同userData的竞争进程，忙碌只报本机偏好失败）、同目录唯一私有临时文件、flush／原子替换、损坏／未知版本保原文件拒写并提示；可继续显式打开，列表写失败是独立警告。断卷／失效／权限不足不自动删记录。路径仅本机定位、完整路径按需展开，不进项目包、遥测或默认日志。
启动只尝试列表首项一次（restoreStartupProject宿主缓存本进程尝试结果，并发共用；sessionEpoch记录开／关周期，已有会话或等待期间发生用户切换则跳过；失败按缺失／busy／身份／格式／偏好读取等原因返回，原记录保留）；先安全验证再开，失败回最近页说明原因；锁busy不强开、不自动只读。已有项目切换用prepared session保留旧会话直到新会话可用，并协调宿主锁／媒体授权／离开守卫；失败不丢旧稿。openRecentProject只从本机记录取目标路径／身份，输入expectedSessionId拒绝迟到切换；openProject在已有文件且持锁后、清理与初始化前以只读连接核身份，拒绝重建失效目录；prepared会话就绪后才替换并重绑定媒体。
project.overview在同一SQLite读事务取有效稿列表、录音按mediaId去重／已知时长、项目语言及metadataRevision；缺失与0分开，不读页重建业务数据。1d-2资料总量未知则不画假0；本片资料入口接现有可用导航，未来资料库替换。
| 准确落位（新增为计划路径） | 职责 |
| --- | --- |
| src/pages/DesktopHomePage.tsx；DesktopRecentProjectsPage.tsx；useDesktopRecentProjectsController.ts；后续DesktopDashboardPage.tsx／useDesktopDashboardController.ts | 页面装配；查询／启动／导航协调，业务写入下沉 |
| src/pages/useDesktopProjectCreationController.ts；src/components/desktop/DesktopProjectCreationDialog.tsx | 项目／稿件表单草稿、提交状态、错误与焦点；组件只渲染 |
| src/db/desktop/projectMetadata.ts；projectLanguages.ts；layerLanguages.ts | 项目／稿件信息、规范化列表／默认语言、最小目录登记及后改检查 |
| src/db/desktop/projectCreation.ts；projectOverview.ts；sessionHistory.ts | 新稿事务、同版本概览、历史记录／索引协调；sessionEdit保留领域反向执行 |
| src/desktop/skeleton/projectCreation.ts；recentProjects.ts；src/desktop/recentProjectsHost.ts | 宿主新目录创建／恢复身份、本机列表；electron/main.ts只注册委托，preload与projectReadHost同步类型 |
| 既有接替点 | storagePort客户端／operationContract／desktopCall、projectSession／projectIdentity、layers／projectRead／交换／dailyBackup、桌面入口路由及草稿守卫／i18n |
创建SQLite／fsync在独立执行进程，主进程仅授权／消息协调；真实better-sqlite3、IPC及打包重跑是F1硬退出，不以Promise包装同步I/O。
每hook≤300行／12 hooks；大文件仅加委托，领域操作不进页面。新增文件同名定向测试，既有结构守卫覆盖新controller；不建features目录或跨片通用框架。
## 6. UI准入、任务和验证
精确DDL及格式ADR已定并通过SQL探针；创建发布实验已通过，1c基线已按§7核销；2026-12-04用户已授权按现行Pixso与本方案实施，status切active；静态设计不替代真实流程验收。只读协调D11归查询执行，本片与1d-5均不创建observer。
创建实验：`node --test scripts/experiments/desktop-1d1-creation-publication.mjs`，32项合成故障／真实SIGKILL通过，仅本机文件协议，不冒充F1或Electron验收；跨平台及设备级故障仍是实施验证。
UI精稿对照：旧首页任务组织已核；用户已选独立Pixso页179:706的B布局；暗色／窄窗／长多语及交互状态详见[requirements §5](./requirements.md#5-b界面状态对照静态稿待整体验收)，用户已授权开始实施，真实业务与运行状态仍按任务验证。
现有回归：`npx vitest run src/db/desktop/openProject.test.ts src/db/desktop/projectIdentity.test.ts src/db/desktop/projectRead.test.ts src/db/desktop/editReceipts.test.ts src/db/desktop/unitTextUndo.test.ts src/pages/DesktopProjectReadPage.test.tsx`；新增projectMetadata/projectLanguages/layerLanguages/projectCreation/projectOverview/sessionHistory及宿主recentProjects同名测试。
DDL设计探针：`node scripts/check-desktop-1d1-format-proposal.mjs`，仅SQL设计／原排序循环复现与已知延迟边方案，非产品ZIP往返；实施同步回执助手、JYT作用域过滤、精确包表列校验和跨格式旧备份保留。
必须测注册业务入口写→undo/redo→关闭重开；两稿共享步骤任一后改拒绝、redo身份不变、旧revision拒绝、分支清理／文件持有、IME跨多次保存；创建同名竞争／发布中断／回执失败／响应丢失，旧格式／旧包原件hash不变及完整交换／备份读回。
Electron新增1d-1命名用例：多语无ISO填表→取消零提交／重放→修改信息→快捷撤销→关会话重开→启动恢复／锁占用回退；原直接建段、1c切稿对读播放回归。仅相关用例本机隐藏运行，全套交CI。
依赖及D01/D02销账只见[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md#项目工作区五片执行与销账)／[账本](../../governance/project-workspace-forwarded-scope.md)；本片历史基础退出不勾D10面板完成。
## 7. 1c实际基线核销（2026-12-03）
[PR #710](https://github.com/Abe-Junwei/Jieyu/pull/710)在head `6cf3fd8c`全绿后合并为`da0e342d`，本地main与origin/main已快进到同一提交；本片后续从该基线另分支推进。[完整desktop-flow](https://github.com/Abe-Junwei/Jieyu/actions/runs/47084462283/job/144176674368)207通过／3项条件跳过，`playback-views.spec.ts`的1c-1/2/3和`paired-reading.spec.ts`的1c-4a/4b中英8项实际通过，未以skip冒充覆盖；quality、Chromium、三平台smoke及文档门均过。
`src/ai/config/featureFlags.ts`中播放控件／JKL／对读按既有用户决定默认开启，新波形滚屏默认关闭；后者一周观察／后续放量、1b观察及旧台账仍独立保留，不据本门关闭。此前用户手测证据沿1c原tasks，本轮新增证据为CI与本机合成Electron，不冒充新增用户验收或Windows完整UI验收。
运行时`src/db/desktop/schema.ts`仍为36；37及创建恢复／历史基础仍是本片设计与实施任务。此门只解除“核1c基线”，后续用户已授权按新精稿实施；不据此提前勾产品功能或前移销账。
## UI 精稿对照
独立Pixso页179:706，阅读入口179:707／状态索引180:2656；用户已选项目侧栏＋稿件区。按本轮要求移除11张被替换旧Dashboard／容量／菜单与重复列表底部稿，以及1个失败操作残留按钮；默认首页现为181:27907，列表181:28113。不保留已删节点作现行对照；旧语言短候选稿180:1026/1051原位换为目录列表，创建／登记／恢复等独立状态保留。新建项目全高完整内容183:16867（1280×960，Modal480×701）供完整字段审阅，原窄窗滚动稿保留；对象／工作语言入口改为可搜索多选下拉，展开状态183:17167；完整稿同时呈现两个下拉、全部语言行及footer，生产窗口仍守85vh与正文滚动。
现行节点只见requirements §5及本节；当前129张、62个Modal关联11:29920；默认480宽、内容自适应≤85vh，标题／底栏固定、正文滚动。默认字级标题16/24、主标题20/28、正文14/22、元信息13/20、辅助12/18；标题距壳顶24／至正文16（正文起点64），组24／字段8，标题宽400给关闭热区留8px。140%面板183:21572按字体与控件内容自然增高（34行高标题、48高控件／动作、正文滚动），仅静态排版样张，不宣称原型或运行字号缩放通过。无动作等待180:1706/1832折叠footer及分隔线，不新增取消，禁用关闭仍跟随标题定位。全页滚动拇指6px、border-strong／悬停border-control、透明无底轨；短语言状态随88高选中项扩容、到85vh才内部滚动，不保留旧48高视口裁掉正字法或新登记条目。菜单与候选浮层绑定亮／暗shadow-popover，Modal绑定shadow-modal，不只切颜色。更多及侧栏底部操作保留28热区；上下文展开／收起另按44/20规范。独立Finish-Gate已逐看117张基线并指出问题，本轮修字体／颜色／箭头／侧栏留位／状态间距／空footer／语境路径／语言漏口／示例身份，独立UI Finish-Gate逐张检查117基线，修后定向复验并检查3新增样张后判静态PASS；菜单穿透、关闭漂移、骨架堆叠、短语言裁切及英文进度溢出均关闭。后续侧栏／下划线差量另对照当前DesktopApp／导航定义／CSS并独立回看8图通过：114侧栏及124文字宽选中线已同步，中英／窄窗／140%无新错位，不扩大为全120重新运行验收；当前无新增必须用户决定项；只作静态设计证据，键盘焦点、原型、草稿、真实保存重开及运行字号缩放仍待实施。
复用[VS Code最近工作区入口](https://code.visualstudio.com/docs/editing/getting-started/tips-and-tricks)的本机定位组织，适配本项目ID核对／锁失败回退；按[WAI表单校验](https://www.w3.org/WAI/tutorials/forms/validation/)保留显式标签、错误与输入。不上大指标卡／商业图表，不显示尚未交付的资料总量；未知创建的放弃沿ADR-0157保文件，不能套普通草稿丢弃。
方向合同：THESIS本机项目→稿件直接回工作；OWN-WORLD按当前src/DesktopApp.tsx、src/pages/desktopShellNav.ts、src/styles/pages/app-shell-layout.css及tokens.css核对52px左轨：六工作区Library／AudioLines／Pencil／BookOpen／NotebookPen／Brain，底部帮助CircleHelp（当前默认开启）／Settings；rail绑定chrome-rail-bg（亮白／暗#0C0C09），项目侧栏按当前转写上下文运行态绑定context-pane-bg（亮F5F5F5／暗161614），当前项目用gray-5与2px品牌靛青标记区分，不能再用旧深浅底或漏语料库／帮助；STORY恢复、创建、修改且失败保稿；FIRST VIEWPORT为1280侧栏272＋列表、960侧栏临时覆盖，展开／收起复用115:1778，固定最左52px应用栏顶部44×44热区（x4/y4，与实际padding4一致）、20px图标；原主区“项目”按钮移除，有开关时导航首项y56、无侧栏开关时y4，导航44高／8间距，底部帮助／设置距底按实际4px外距排列；首页brand实心＋brand-on，视图开态brand-tint＋secondary、480默认模态≤85vh、正文滚动＋固定操作栏；FORM为用户明确选B，seed:none(pinned)；FINISH为静态审阅与记录，非产品验收。覆盖层／菜单借鉴[WAI Dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)及[Menu Button](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/)，不加依赖、不改既有DESIGN。 运行态外观纠正：2026-12-04重新运行隔离Electron，`segment sidebar design and centered navigation zh-CN`1项通过并查看新亮暗截图；现转写上下文底为gray-3（F5F5F5／161614）、选中gray-5＋2px品牌靛青、边界divider-base，无标题底线或边缘小舌，左轨44/20开关负责收起／重开。此前把通用app-side-pane白底／标题线／小舌作为本片外观基准是错误，撤回该外观PASS；设计系统DESIGN.md与Pixso上下文规范88:767、色板及本片82展开面板一并纠正，112旧边缘柄清除（含新增长标题稿）。通用功能页仍有独立白底实现，不把它称为上下文外观；本轮独立复审先查看新运行亮暗截图，再对照亮暗主稿、窄覆盖、收起态及系统29规范，确认外观差量一致；系统15的展开／收起示例另修44/20开关在左轨顶部、232参考栏及8px命中说明。产品代码未改。现首页无此项目侧栏，项目／最近内容仍为新增设计；项目栏272宽及窄窗覆盖是本片已选布局，转写实际默认232宽，不混称运行现状。 项目信息入口：项目标题右侧间隔8px，复用28px IconButton、16px SquarePen（184:706，纸页／方框＋铅笔），替代仅查看含义的circle-i及原摘要右侧文字按钮；111处统一；新增184:2930为960窄窗长项目标题两行＋公共focus态／提示样张，正文随标题增高下移，不挤压图标，标题框至图标间隔读回8px。前轮差量复审覆盖13张及此新增稿，但未正确核上下文外观，其侧栏外观PASS撤回；其他位置／尺寸证据保留，不能当本轮配色通过。悬停提示及无障碍名“查看和编辑项目信息”（英文View and edit project details），键盘Enter／Space打开既有180:1608信息编辑Modal，取消返回发起图标；hover／focus沿公共IconButton，长标题换行且保留图标，不重叠。借鉴[Finder对象信息](https://support.apple.com/en-mide/guide/mac-help/mchlp1774/mac/1000)的对象属性入口语义，结合本产品可编辑事实使用铅笔，不使用全局设置齿轮；截图仅验证静态位置与外观，提示、焦点及打开行为待实施。
## 8. 项目内容双视图规划（用户已确认，精稿待审）
用户已确认项目内容默认卡片且可切列表，本机记忆；最近项目侧栏固定列表；当前项目行从y52起，不留旧顶部按钮占位，菜单随触发点同步；“新建项目／打开其他项目”分别用folder-plus／folder-open图标，复用28px IconButton并排固定侧栏底部（距底部状态区16px，热区间8px）；悬停／键盘焦点显示对应操作名，无障碍名同文案，顶部不再放新建项目，项目列表独立滚动不覆盖底部操作；窄窗展开侧栏同一规则。当前主卡片／列表181:27907/28113、资料181:29433/29674，搜索182:862/1048/1241/1437/1656、进度182:103及182:274。当前129张；原111张已独立逐图复核；新增全高稿另经截图与尺寸读回复核；最近页背景、侧栏遮挡、菜单锚点与英文状态词修正后8张定向复核通过，仅证明静态布局，不证明交互或真实读写。历史37／39／44／68帧仅为旧审阅批次，不再作为现行清单。切换实例181:33137/33162与图标组件181:27552继续复用；现有projectOverviewStats测试4项通过仅为参考能力，不是新增SQLite统计交付。
Research：适配[Finder视图与元信息](https://support.apple.com/guide/mac-help/organize-your-files-in-the-finder-mchle9f0a1b2/mac)及[Carbon视图切换](https://www.carbondesignsystem.com/building-blocks/core/components/content-switcher/guidelines)的同内容多呈现，复用本系统分段控件／JieyuIcon／菜单，不引文件浏览框架。旧ProjectFileBrowser提供类型、录音关联和元信息的业务参考；其Dexie合成稿件ID／推算进度不能移入SQLite。本节方案已经用户确认；具体视觉与真实行为分别验收。
- 组织：项目主区显式“文稿／项目资料”集合标签，默认文稿；同一会话记当前集合，不凭卡片样式／统计或窗口宽度切换。文稿集合主操作固定“新建文稿”，项目资料固定“导入资料”；卡片／列表、搜索有无结果及列表读取失败不改变动作语义。仅当前项目写会话可用时允许写，忙碌保同按钮并显示状态／防重复；未开项目仍走最近项目的新建／打开项目入口。资料页设计归1d-2，对应入口随本片能力真实开放，不能在1d-1假接可点击导入。项目概览摘要固定在标题／语言下、集合标签上；所有集合与搜索同位显示全项目计数／语段填写进度；项目信息入口固定在项目标题右侧，移除内容区底部重复概览。未知／失败／仅部分可统计沿原口径明确标示，不随筛选变0。主区保留“文稿”集合（含录音转写稿与文字稿），1d-2的“项目资料”集合按录音／图片／文档／其他分组，避免稿件与它关联的原录音看成同一对象；同组两视图共享数据、稳定ID、排序和动作。默认最近修改降序，同值用ID稳定排序；只在可证明正文与信息变更均覆盖的业务修订时间接入后启用，不拿当前仅元数据updatedAt冒充正文活动。
- 切换：集合标签下同一工具行放无可见标签／占位文案的搜索框，框内仅16px搜索图标；有输入时保留关键词及清除按钮，控件无障碍名按集合提供“搜索文稿标题／搜索资料标题”，不以图标代替可访问名称；右侧卡片／列表与集合主操作。文稿／项目资料及对象／工作语言标签页的2px选中下划线左端对齐实际文字、按当前字族／字级／文案实测文字宽度，不跨满112／214px热区，也不把左右padding计入；英文及140%同步测量，保持按钮热区与焦点区域原宽。搜索只查当前项目当前集合的显示名及各语言标题，去首尾空白、Unicode规范化且大小写不敏感的字面子串匹配，不搜正文／路径／人物／语言元信息；在完整集合投影过滤，若分页须先筛后分页，不能将当前页冒充全量。输入即筛，IME结束才应用，Enter不提交创建；清除／Esc恢复全部并留搜索焦点。卡片列表共享同查询与排序，集合各自暂存查询，换项目清空；结果显示匹配数／总数，不将无结果误报空项目，也不改变全项目概览和进度。加载／错误不得显示假无结果，名称修改后重算匹配、结果隐去不删除对象。新增搜索有结果卡片／列表182:862/1048、无结果182:1241、资料182:1437、窄暗182:1656；37张原内容画板统一集合与工具行，连同5张搜索稿及2合同共44张；本轮与11张正字法表单共55张独立逐图复核通过。42个内容页主操作／搜索边界及32个正字法控件128／192宽读回无越界，仍为未接线静态稿。合同181:35500同步。集合标题右侧“卡片／列表”互斥分段控件（图标＋可理解名称），新建／导入动作独立。只改展示，不重取媒体、不丢筛选排序／当前对象／菜单草稿；切换前后以对象ID保留定位锚点而非滚动像素。布局偏好存userData/preferences/workspace-view.json（schemaVersion=1，projectContentView=cards/list），主进程沿现偏好写入模式；全项目共用本机偏好，不进项目包，损坏回默认且不覆盖原文件；不新增项目schema字段。
- 类型图标：录音转写稿FileVolume2（文件＋声波／扬声器，182:292）、文字稿FilePenLine（文件＋笔，181:35633）、录音原件FileHeadphone（文件＋耳机，181:35639）、图片Image、文档FileText、其他File，走现有Lucide／JieyuIcon，三类图标已核本机依赖可用，并作为组件区独立主件；卡片／列表共72处实例替换，不再复用左轨NotebookPen／AudioLines；类型旁保留文字。本次13张／39条目已重新独立看图通过，读回26录音转写稿、13文字稿及旧通用类型标签清零，未改运行分类。图标仅表示对象类型，不用文件后缀伪造类型；稿件关联录音另列名称；录音转写稿、文字稿与录音原件三者不共用图标。类型以稿件明确媒体模式／关联及创建证据为准：录音文件缺失或损坏仍为录音转写稿；无mediaId但缺乏明确文字稿证据时显示类型待确认／录音待关联，不冒充文字稿。已有textOrigin由createText回执投影而非完整持久分类；新createConfigured的模式证据与旧稿映射须实施Plan核实，不在UI按null猜测或擅改DDL。此为用户要求的项目条目类型提示，局部替代DESIGN“列表行不用图标”，不推广到菜单／其他列表；异常仍为色点＋文字，不造彩色徽章。
- 文稿必显：显示名、类型、对象语言、已关联录音名／明确无录音、可验证的最近修改时间；工作语言、正字法、创建时间在信息面板。语言多项换行，不因无ISO而空白；不凭无mediaId推断已保存的“无录音”来源状态。用户已确认增加语段填写进度：有已保存正文的有效语段数N／已建有效语段数D，显示数量及floor(100×N/D)%；无录音稿同口径。正文去空白后非空计入，机器生成正文也只表示有文本，不等于人工复核；不据录音时长、字数或最后段时间推估完成率。D=0显示尚未建段，D>0且N=0才显示0%，仅N=D显示100%。每稿仅统计已明确或唯一可识别的转写统计层，排除已删除、定位点、词／素子单元及重复宿主投影；多个候选且未明确时显示统计层待明确，不能取projectRead第一层或叠加多语层。本片不新增统计层选择器；主层识别与投影去重须实施Plan核实。卡片增加一行，列表预留独立进度列且常规48高；项目先加N／D再算比，不平均百分比，不按共享录音去重不同文稿语段。仅部分稿可统计时标明可统计X/Y稿，不冒充全项目比例；加载／失败与0分开，单稿未知不拖垮列表，保存未知保最后已确认统计并标待核。批量聚合随project.overview同读事务返回统计层ID／状态／数量与revision，不逐卡重建或另存可漂移进度字段；undo／拆合／删恢复／保存成功后同步失效刷新。参考既有projectOverviewStats.ts的collectSentences／progressFromSentences／sumCounts，不能照搬Dexie ID及推算时长。
- 资料必显：显示名、类型／格式、文件大小、资料信息修改时间、可用性；录音另有已知时长，图片另有已知像素尺寸，文档不预设页数解析。许可／访问限制以文本显示“未声明”或实际限制，详细来源／全部使用位置在资料信息。旧media无修改时间、图片尺寸等尚无现成载荷，1d-2读模型／格式Plan逐项定来源，未知写“未提供”，禁止从文件mtime或文件名猜测。
- 卡片：内容卡而非指标卡；类型＋名称为首层，必要元信息按稳定顺序分组，“更多”独立命中。图片可用已有安全缩略图，录音／稿件默认类型图形，不造波形、封面或录音文字预览。按内容区可用宽度形成多列，960窗可减列，窄至一列仍保留卡片偏好；名称完整换行，高度随内容，同行可等高但不裁切。卡片不嵌卡片、不加投影，沿系统纸色／边／选中与焦点规则。
- 列表：按用户修订从80收至常规48高，上下4、条目间距0，类型18行高；分类前24、标题到条目8、概览前24，读取骨架同步48。长名称与异常按正文自然增高，不冻结上限。名称＋类型／语言或媒体特有信息／修改时间／更多，依内容分配列宽；窄窗将次级信息折到名称下，名称与更多始终保留。行高随内容，名称不省略到无法识别；卡片与列表必要元信息相同，不把两种视图变成两套业务功能。此次17张列表与10张卡片重新独立看图通过，其余沿上轮结论；72处新图标、旧条目图标清零及边界另有读回，仍非运行验收。
- 打开：名称是明确可激活入口，单击／Enter打开稿件或支持的资料查看，其他区域仅聚焦该对象；不把整个容器按钮包住内部菜单。Space不偷偷打开文件；更多按钮／右键同一动作，Esc还焦点。图片／音频沿已选轻预览／播放，文档／其他仅基本信息与显式系统打开，不自动执行附件。此次不加批量选中、拖动排序或新导出功能。 菜单合同：按[WAI Menu](https://www.w3.org/WAI/ARIA/apg/patterns/menubar/)复用公共MenuItem／Popover，右键与三点共用对象ID和动作表；三点锚按钮下沿，右键锚指针，碰边翻向并保8px安全距，高度不足内部滚动；Shift+F10／菜单键在聚焦条目打开，输入框／可选正文保系统右键。右键仅定位菜单对象，不打开稿件／切项目；再右键另一对象替换菜单，空白处不复用上次目标；查询刷新导致对象消失则关闭。方向键／Home／End移动，Enter／Space激活，禁用项可读原因但不执行；Tab关闭并正常移焦，Esc回按钮或条目。当前项目：编辑项目信息…→180:1608，查看保存位置…→184:6885只展示可选择复制的完整路径（不宣称Finder定位），回收站…→已有DesktopProjectReadPage的DesktopDeletedItemsPanel区域，从最近项目移除…→180:1878只删本机记录；移除当前记录不关闭已开会话，查询刷新不重新加回，下一次显式打开才登记。未打开最近项目：打开项目／查看保存位置…／从最近项目移除…，打开走prepared切换及离开守卫，就绪后才能编辑；路径失效第一项为重新选择项目位置…，校验项目ID，取消／失败不覆盖记录。busy／锁冲突不伪装只读会话；当前项目写入中编辑／回收禁用，查看路径与移除本机记录仍可用，本机列表发布中阻止重复移除；菜单打开后再执行前重验session／对象／权限，迟到结果不作用于新项目。文稿：打开文稿、编辑文稿信息…→180:2316、移入回收站…→先previewManuscriptDelete再184:6665确认，所有类型统一“打开文稿”；重命名包含在信息表单，不另造重复命令。接既有manuscripts.delete／restore（manuscripts.ts、DesktopManuscriptDeleteDialog、DesktopDeletedItemsPanel）90天保留及到期人工处理，普通菜单无永久清除；录音原件保留，任务running阻断且说明，取消／预览失败零删除，提交前再核运行任务；当前正在编辑的稿件先过草稿守卫。成功刷新列表／同事务概览并Toast，可从项目回收站恢复；恢复后按原ID重现并刷新筛选，当前搜索不匹配时提示已恢复但不清筛选。删除／恢复结果未知先查deletedAt及生命周期代次，不重复提交或提前移除UI；异常Toast保原条目，预览失败可显式重读，批量／永久清除仍走既有独立管理合同。补样：右键边界184:5829、未开最近184:6036、任务阻断184:6246、路径失效184:6455、回收确认184:6665、位置184:6885；既有宽／窄／暗菜单同步，交互合同181:35500补同一动作表；独立差量复审六新增及现有宽窄暗菜单，修正顺序／分组及清除继承Delete快捷键后静态PASS。外观复核另纠正：菜单外壳1px border-soft而非border-control；hover仅墨色4%浅底、无条目边框，focus-visible才有1.5px次墨内框，默认／禁用无内框；MenuItem hover主件及本页12菜单同步，亮悬停184:7120、暗悬停184:7333明确对照原键盘焦点稿，不以黑框代替悬停。静态样张非已接线。
- 状态与验证：空／失败／无匹配共享标题16/24→12间距→说明14/22→16间距→操作32，不随视图密度改变；读取用48高候选骨架行，语境文案不暴露实现禁令；项目位置指项目文件夹完整路径，同项目示例原录音统一为亲属称谓访谈.flac。英文180:2125/183:4865前景与背景同步界面文案，用户材料名称保持原文。明暗、1280／960／更窄及字体放大，0／1／多项、长多语名称、缺失元信息、缺失／损坏文件、局部加载／失败、菜单／焦点、切换定位、偏好损坏重开都出对照；加载失败不变0／不清集合，Toast不遮卡片动作，资料入口继续常驻。规划已确认，两视图与切换状态先精稿再实施；实际偏好写→重开读回、键盘／IME及领域行为随各片验证。
交付边界：1d-1只实现文稿双视图与本机视图偏好，project.overview沿单读事务补必要投影，页面controller仅持展示态；1d-2按本节接项目资料／缩略图与生命周期，资料字段未定不前移编码。新增布局／图标及完整精稿分别审，不因这次规划勾产品完成或销账。
