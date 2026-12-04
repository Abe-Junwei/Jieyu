---
title: 1d-1 Dashboard与创建流程 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-04
source_of_truth: desktop-project-dashboard-foundation-spec
---

# Design — 1d-1 技术方案

当前实施基线：正式格式37、无36兼容分支／迁移器；所有生产创建入口已接必要信息，旧JYB桌面批量建库残留已撤除。下列Research基线及各批记录保留当时构建与验证范围，最新正式37状态、入口和未退出项见末节。资料管理／句内语言标记／历史面板仍归后续切片。
## 1. Research、现状与复用

[SQLite外键](https://www.sqlite.org/foreignkeys.html)用于语言身份、复合引用及延迟约束；[原子提交](https://www.sqlite.org/atomiccommit.html)仅覆盖DB，文件和内存采用先准备、提交后发布。[Electron app](https://www.electronjs.org/docs/latest/api/app)的userData承载本机定位；不把系统recentDocuments当项目身份库。[Qt命令栈](https://doc.qt.io/qt-6/qundostack.html)借鉴稳定命令、分组和索引，不引Qt或新撤销依赖。
旧HomePage→ProjectSetupDialog→TranscriptionAppService→storagePortServiceProjectBootstrap可复用字段组织，不能搬Dexie项目模型／默认1800秒。旧音频入口文件名＋und自动建项目须撤掉；旧AnnotationDocumentDialog建的是标注文稿，不作为转写稿接口。
现projectIdentity按目录名补身份，manuscripts.create无回执；manuscripts.createText仅写稿件并有createText回执；两者都未完成本表单。project.settings_json有键白名单，languages允许无ISO。sessionEdit仅稿件内存栈、Frame={edit}、redo重建frame；500ms/5s保存不是输入分组。
创建语言目录复用随包发布的ISO目录、显示名／别名及已审核正字法种子，主进程异步加载、按名称／别名／代码检索并每页最多40项；仅复用LanguageCatalogSearchService的搜索规范化函数，不读取其旧浏览器缓存，也不读取其他项目的自定义语言。新项目没有现存正字法行，故配置创建的封闭载荷可选携带newOrthographies，由同一事务登记并解析draftId，错误语言引用整体回滚；空列表从规范载荷中省略以保持旧encoding-v1摘要不变，无新DDL／依赖。

语言选择对照[React Aria ComboBox](https://react-aria.adobe.com/ComboBox)的输入＋候选一体和[Mantine MultiSelect](https://mantine.dev/core/multi-select/)的searchable／hidePickedOptions：适配为行内可输入多选，不在弹出列表中再放搜索框，已选项在上方保留且从候选排除；只借交互，不新增依赖。采用既有ModalPanel／FormField、主进程领域操作、editReceipts／operationContract及安全媒体发布；不新增表单库。打开／预览不初始化项目，不从Dashboard读路径补数据。

[Electron原生dialog](https://www.electronjs.org/docs/latest/api/dialog)复用现有目录选择器，并按[IPC sender校验](https://www.electronjs.org/docs/latest/tutorial/security#17-validate-the-sender-of-all-ipc-messages)仅接应用窗口主frame；不新增文件选择库。目录授权借既有exchangePathGrant／desktopMediaGrant的不透明令牌模式，打开复用openPreparedDesktopSession及最近记录桥接。旧projectFolderForNewImport会清洗名称、复用已有目录，不能用于本次排他创建；宿主验证必要名称、保留字符／路径分隔／控制符、尾点、保留名与单组件字节上限，不静默改名或拼接renderer路径。

### Q1 统一概览实施批（2026-12-04）

复核[SQLite读事务](https://www.sqlite.org/lang_transaction.html)及[隔离](https://www.sqlite.org/isolation.html)：显式deferred读事务包含身份、有效稿件、语言角色、录音和填写统计，禁止逐卡IPC后拼快照；复用既有project.get／manuscripts.list语义、媒体路径安全检查与注册的desktopCall/client出口，不加依赖、表或observer。现有projectOverviewStats的Dexie句段身份和注释聚合不适合SQLite投影，因此仅沿用“同宿主一次／先加数量再算比例”的口径，在SQLite分组聚合。

落位：src/db/desktop/projectOverview.ts负责统一只读快照／角色语言和录音观察；projectOverviewProgress.ts负责唯一统计层识别与批量数量聚合；operationContract.ts／desktopCall.ts注册project.overview（keep、闭合空载荷），client.ts提供getProjectOverview。无页面／controller／CSS改动，本批UI精稿对照N/A，Dashboard接线仍待后续批次。

仅time-aligned或symbolic-association、非audio的有效transcription层参与候选；time/symbolic-subdivision、词素、定位点与有parent_unit_id的子单元排除。结构parent_id不作为排除条件：现有嵌套／旧录音文本层仍可承载合法宿主正文，未新增统计层选择器，也不将导入tierRoles／tx名称冒充统计选择。唯一候选才统计；symbolic-association按其有效直接宿主取单位并按稳定unitId去重，仅该文本层已保存且trim后非空的transcription正文计分子，草稿／其他语言文本不计。无候选、多候选或无有效宿主明确unknown；项目未知稿不当0，部分可统计不给全项目百分比，D=0百分比为null。

文稿mediaId存在仍归录音转写稿，文件丢失不改文字稿；无mediaId须有现有createText／createConfigured(mode=text)来源回执才归文字稿，否则unknown。录音统计取所有未软删media，以mediaId去重，不按文件哈希或文稿引用数合并；已知元数据时长与文件missing／unavailable状态独立，不伪造0。文件可用性是本次安全路径观察，不宣称文件系统与SQLite原子快照；单个文件观察失败不使其他稿失败，非法路径不透传。

现行格式缺少项目／稿件角色表及metadata_revision时返回null，绝不把全目录当项目语言；候选格式按已有格式常量读取真实关系。现有时间戳不能证明覆盖删除／全部正文活动，lastActivityAt明确null，暂不启用最近修改排序。revision为返回内容的SHA-256变更标识，只供本机读模型比较，不当业务修订／撤销代际／跨会话写授权。字段修订单列metadataRevision。验证：真实36与候选37客户端入口、关闭重开、同事务／只读零写入、保存／undo/redo／拆合／删恢复、空／部分／多层／投影／Unicode空白、录音共享／丢失／越界、语言顺序及非法载荷；相关隐藏Electron只验正式preload→IPC→client概览，不据此声称Dashboard已接。

验证结果：38项定向Vitest通过，包含真实WAL探针连接在读取中途提交后，旧概览仍与原快照完全一致、下一次读取才见新标题和正文；生产日志模式未改。query_only模式下读模型可用且total_changes不变，读取不清空撤销栈。候选37角色顺序／无ISO名称／真实metadataRevision及重开读回通过。中英隐藏Electron各1项经正式preload／IPC读取、正文修改与撤销、同录音多稿／文件丢失、重启相等读回通过；不宣称新Dashboard UI已可用。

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

每个项目／稿件对象、工作语言均至少一项，由唯一领域写操作检查；关联去重，角色可同时选同一语言。languages.id为稳定身份，不用ISO充主键；名称必填，ISO／canonical_tag可空，不把显示名或und冒充研究代码。catalog.ensureProjectDefinition现已允许无ISO／Glottocode的user-custom，必须携表单草稿生成且重试复用的稳定id；同id返回已有条目且不覆盖后改，同名不同id不合并，已有代码身份不允许冒充无代码条目；此调用只供确认提交事务使用，不能选择候选时就落库。
项目创建／项目信息中的语言选择采用可输入多选ComboBox，统一位于本组全部已选语言／正字法行下方；输入名称、别名或代码即筛，空查询可浏览目录。候选浮层仅有48px语言行（名称14／22、别名12／18、右对齐代码或无ISO）及分隔后的登记入口，不再套第二个搜索框；已选成员从候选隐藏，移除仍在上方标签处理。选择即更新父表单草稿、清查询且留输入焦点；外点／Esc只收起，不回滚已选。按角色独立去重，IME确认不添加；方向键移动候选、Enter添加，Space在输入框正常输入；combobox／listbox关联及aria-activedescendant、读屏数量明确，候选高度受可见区约束并内部滚动，保持在字段下方；短窗底部打开先为候选临时预留滚动空间、将字段滚入可用区，关闭恢复锚点，不遮固定动作；960工作语言183:21308据此验证。183:17167原位改稿，暗183:19052、输入命中183:19338、无匹配183:19624、失败保选择183:19911；加载／错误不伪装成空目录，无匹配才给按查询登记，错误只重读。文稿创建179:1070/180:791/976/2125/2165/2240的“修改语言…”及编辑信息180:2316的同名入口仍打开独立“修改文稿语言”Modal；原12张目录稿恢复为这条现行流程，先前“完全替代／无入口”结论撤回，项目行内选择不替代文稿编辑面板。面板对象／工作语言标签可切、两组分别保草稿；选中语言行88高并附逐语言正字法Select（未选128／长名最多192），未选候选48高，不能只可选语言而漏稿件级正字法；当前勾选可取消，数量表示本角色已选总数，应用时两组一起回父表单，取消不改父草稿、不写DB，实际稿件保存后才持久化，不修改项目或已有层。复用旧LanguageIsoInput的字段内候选／键盘行为、LanguageMetadataWorkspace的目录组织、LanguageCatalogSearchService的language scope排序和去抖；主进程合并内置只读目录与当前项目自定义条目并按稳定ID去重，catalog.listLanguages仅项目登记项、不能冒充内置全量，也不读旧Dexie缓存。新项目候选不注入其他项目语言；对象／工作可查全目录，初始层限稿件对象语言、默认限本层。无ISO可登记但不把输入文字直接当身份；新登记留父表单草稿、随项目／稿件同事务保存，取消不留半条。正字法逐语言可选，默认128px／32高、长名最多192px且焦点／菜单可读全名，无障碍名含语言用途，不撑满行；32个既有选择器不改公共Select主件。目录12状态继续覆盖浏览／搜索／多选／角色／亮暗窄窗／读取失败保选／登记返回／英文，短状态按内容收缩；新稿中的目录变化不改变无ISO、登记与取消合同。删除语言或绑定先核消费者，有使用阻断并指示位置；旧ProjectLanguageListsDialog的强制known-ISO校验不能复用。
起始层保存对象语言集合及逐语言可选正字法，用户明确默认（仅一种时预填）；不按语言建多个层。1d-4交集合完整设置与正文范围，不回填／重新建模本片列表；项目列表变更不自动同步已建稿／层。

## 3. 创建、写入口与失败协议

新操作拟注册project.metadata.get/update、manuscripts.createConfigured/metadata.get/update、project.overview、history.state/undo/redo；沿storagePort业务客户端→operationContract→desktopCall→领域模块。主进程封闭字段校验、同项目身份与写锁，不给页面表名、事务回调或任意路径。现startTextProject、importRecording(null)、空目录打开及manuscripts.create/createText的生产创建入口统一接新准入，不能留绕过表单的快捷路。
项目创建由宿主选目录授权→填表→确认实际新目标→主进程私有准备→单库事务建项目／目录语言／列表／初始化回执→验证读回→发布→打开Dashboard。目标必须新目录，存在即拒绝，不覆盖空目录或已有项目。复用openProject的临时DB和排他文件发布，禁止open自动补ensureProjectIdentity。
创建跨fs与DB不是事务原子：以operationId绑定本次宿主授权／目标和摘要，记录私有准备身份；独占创建目录内只有本次文件可清，成功发布后绝不按失败清除。崩溃残留识别为未完成创建并提示恢复／另选，不当正常空项目；不扫描删除未知目录。精确协议和实验证据见[ADR-0156](../../../adr/0156-project-creation-publication-recovery.md)：本机持久意图＋SQLite创建协调锁、排他发布、受控双链接收尾；发布尝试后缺文件仍unknown，不按缺失重建；[ADR-0157](../../../adr/0157-creation-failure-abandonment-and-record-retention.md)补真实link明确失败退staged、未知放弃、90天压缩／代次清理及摘要编码。
新稿件可选已登记录音、导入录音、无录音。`src/db/desktop/projectCreation.ts`已接候选37配置事务，`src/db/desktop/projectLanguages.ts`负责内嵌登记／草稿ID解析、两组非空去重／正字法归属和有序落表；公开manuscripts.createConfigured沿client→operationContract→desktopCall注册并复用回执查证，项目创建仅供私有执行器调用。名称trim＋NFC、空白可选译名省略，同用于摘要及保存，格式编码1；宿主先持久化projectId／authorizedTarget，再以configuredProjectDigest共用完整摘要，绝对路径只参与哈希，不写项目内容。初始文本层保存完整对象语言集合和显式默认，不自动建语段；mode写入回执作为无录音来源证据。现行36明确拒绝且原字节不动；候选37业务SQL已验，UI、实际媒体导入／文件发布、创建撤销与正式格式切换仍未交付。媒体先在项目内安全发布，稿件＋语言列表＋起始层／集合＋回执一次事务；失败不留稿件／半列表，字节孤儿沿既有发布保护收尾，不把新资料库作为前置。取消原生选择器不创建稿件；已有录音不重复复制。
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
首批运行入口为DesktopHomePage→DesktopRecentProjectsPage／useDesktopRecentProjectsController，开关见featureFlags.desktopDashboardV1Enabled；只替换无会话首页，已开项目暂沿DesktopProjectReadPage，配置创建表单已在同一试验开关下接入，不以此批替代U1整体退出。新首页chooseExistingProject只选已有库，原生目录授权后持锁只读核格式／唯一身份，再prepared打开；空目录拒绝且不初始化，取消不动原会话。启动跳过时返回现有sessionId供渲染重载接回；失败携带确切projectId＋absolutePath，列表变化不误标其他条目。路径／移除用公共ModalPanel局部适配24px内距、14/22正文及480宽；右键／三点共用ContextMenu，失效条目的首项统一重定位，正常项只显示打开。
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
执行器现落`src/desktop/skeleton/projectCreation.ts`，私有记录／SQLite协调锁落`projectCreationFiles.ts`，SQL暂存与私有副本回放落`projectCreationDatabase.ts`；`electron/projectCreationProcess.ts`通过utilityProcess启动`projectCreationWorker.ts`，一条命令一个进程，收到结果后回收，意外退出返回unknown且不自动重试。初建原生授权及4个renderer桥接已注册，见下段；实际表单与跨重启恢复授权仍待接。普通openProject在锁／初始化之前拒绝任何创建标记目录（含坏符号链接），不把残留当空项目。
SQLite协调锁覆盖整次文件操作，不靠主进程事件循环计时续租。创建项目租约仅在协调锁内、目录／唯一owner及持久token全部匹配时回收；租约写入后但token未持久的崩溃窗口保持拒绝，不能按10秒超时强认领。marker已写但目录身份未持久的窗口同样保持unknown；显式放弃只记私有终态、不删项目。私有记录排他写用wx及flush，不要求目标卷硬链接；只有正式库发布用link，ENOTSUP／EOPNOTSUPP／EXDEV同步失败且最终文件不存在时持久退回staged并拒绝原位置重试。
`tests/e2e-desktop/project-creation-process.spec.ts`使用隔离候选DDL构建故障harness，真实Electron utility process／better-sqlite3执行12个SIGKILL点并重启检查；事务中断另核不带日志副本确实损坏，再由私有副本回放恢复，原暂存库和日志字节不变。每个停点保持子进程阻塞时，主进程仍成功调用窗口document.readyState，再SIGKILL；正式36 worker另核unsupported-format及零创建。此为本机开发构建证据，非打包／跨平台、原生授权UI或完整F1验收；记录生命周期内核后续证据见下段；用户入口仍待接。
创建记录内核落`src/desktop/skeleton/projectCreationHistory.ts`，与创建器共用SQLite协调锁；所有创建／查询／取消／放弃先在锁内核持久generation，再核目录授权，不因原目录失效掩盖过期请求。generation只用于撤销旧请求，不等于原生目录授权凭据；由宿主新授权流程通过独立进程prepare-history取得，不由renderer自报。私有generation.json损坏／未知版本或已有记录却缺代次时保原件拒绝初始化。
list-history返回按操作ID分组的终态／未决／未知清单和内容修订摘要，不默认暴露路径、名称或完整意图；abandon-history须携未变化的清单revision，坏意图可独立记abandoned且digest=null（表示原请求不可核实，只封闭该ID，不猜路径），不覆盖原件或删项目。满90天的可信终态才compact，墓碑只含schemaVersion／operationId／digest／state／terminalAt，先flush再删完整意图；published缺terminalAt、未决、坏墓碑和未知版本不按年龄清理。压缩后查询closed-committed只表示过去已完成且自动定位信息已清理，不伪造当前会话／结果对象；项目走最近列表或显式打开。
clear-history须核同代次及清单revision，未决项先解决或逐项放弃；未知项须在abandonUnknown中逐项明确放弃并确认清理，未列出／多列项均拒绝，不把一次普通确认当全部放弃。仅删除本机记录；未知目录拒绝递归清理，符号链接只删本身。先原子flush新generation和待删文件名清单，再删记录；进程中断后旧代次立即expired，新授权prepare继续完成此前明确授权的清理，不重用旧号或初始化旧目标。创建器、记录命令均在utility process；历史管理未注册renderer入口，不冒充用户已可清理历史。
`projectCreationHistory.test.ts`以真实创建／重开记录核90天边界、坏记录独立放弃、两类清理中断、旧号失效／新号新建、未决与未知保护；`project-creation-process.spec.ts`在原12点之外加墓碑已写、代次已轮换、记录已删3处真实SIGKILL，通过候选37生产worker的历史命令恢复、旧号拒绝和新号创建，并核原项目字节不变。仅本机开发构建；打包／跨平台、原生授权与清理UI仍未退出。
初建宿主落`src/desktop/projectCreationHost.ts`、中立类型`projectCreationTypes.ts`和`electron/projectCreationIpc.ts`；main只注册委托并复用项目打开后的媒体／任务／最近列表桥接，preload／DesktopReadHost同步类型。每窗口只保一份当前原生父目录授权；取消不替换旧授权，较早选择器迟到不覆盖新选择。授权绑定窗口ID、会话ID及sessionEpoch；销毁或跨文档刷新撤销，空会话open→close往返也过期，同文档路由不冒充新文档。主frame／已登记应用窗口之外拒绝调用，不只信renderer传来的grantId。
chooseProjectCreationParent只选已有父目录、异步realpath／dev:ino核身份，返回不透明grantId与显示路径，不创建项目或本机意图。第一次submit由宿主生成operationId／projectId并用规范化名称确定该父目录下的一级目标，renderer只能交名称／双语言列表／新登记和字段值；不接受路径、项目ID或操作ID。规范化载荷首次提交即封闭，等价并发请求共用进行中Promise，换载荷拒绝；prepare-history在独立进程取得持久代次，异步等待后再核会话，目录身份最终由创建内核在协调锁内复验。现行格式36提交拒绝且零创建，不在native选择阶段写历史。
创建、同授权inspect／resume／cancel／abandon与明确openCreatedProject分开；创建结果不自动切换。打开前独立进程核回执及收尾，再核原会话代次，用prepared打开；目标busy／失败保原会话，成功后才重绑媒体和任务并自动记最近项目；最近记录失败独立警告，迟到结果不切换新会话。公开command只允许这4个操作，不透传任意worker命令或历史清理权限。跨重启恢复仍须从私有意图重新核原生授权，不靠此内存grant续命，恢复入口／完整表单和历史管理UI仍待实施。
`projectCreationHost.test.ts`真实候选37事务核创建后不导航／明确打开重开、并发去重、换载荷拒绝、伪造路径／跨窗口拒绝、取消零写、选择及worker迟到／窗口撤销、父目录被换和busy保旧会话；`project-creation-host.spec.ts`以中英两种窗口语言经真实preload／IPC核36拒绝且零落盘、非主frame拒绝、刷新撤销，再用隔离候选37完整main＋worker构建跑创建→明确打开→自动最近记录→busy保原会话→切换→关应用重开读回。生产schema和UI未切换；本批不冒充已可见创建表单或打包验收。
每hook≤300行／12 hooks；大文件仅加委托，领域操作不进页面。新增文件同名定向测试，既有结构守卫覆盖新controller；不建features目录或跨片通用框架。
## 6. UI准入、任务和验证
精确DDL及格式ADR已定并通过SQL探针；`src/db/desktop/projectExchangePayload.ts`接替载荷写入／精确表列校验，只延迟已知默认成员排序边且保留FK与触发器顺序，缺空表同样拒绝；候选37完整DDL经真实better-sqlite3写入／关闭重开及约束失败全回滚验证，单稿导出不携项目级回执。此为A2／X1前置；`format37ReadWrite.test.ts`另在候选37下验证层成员创建／默认正字法投影及样式更新、稿件永久清除成员、项目作用域回执与失败回滚、格式分组备份／真实JYM还原；现行36分支保留，按格式常量选读写而非UI flag，切37同次移除过渡分支／候选mock。现行schema／冻结仍36，配置创建、业务完整性与实际格式切换未交付。创建发布实验已通过，1c基线已按§7核销；2026-12-04用户已授权按现行Pixso与本方案实施，status切active；静态设计不替代真实流程验收。只读协调D11归查询执行，本片与1d-5均不创建observer。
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
## Dashboard 浏览实施批（2026-12-04）

本批按已确认B稿交只读浏览闭环：Q1同版本概览→标题搜索／卡片列表→真实稿件深链，项目侧栏复用AppSidePane注册与当前左轨开关；新建项目复用已交表单，打开／重定位／移除仅本机最近项复用已交宿主。管理及备份保留显式原有工具入口，不撤销尚未替代能力。资料归1d-2不假接导入，新建文稿／信息写入／回收菜单及完整最新活动排序仍待本片其他实施批；只显示真实信息，编辑不可用时明确禁用，不假称只读会话。主操作文稿始终为新建文稿且本批禁用，资料页未开放不切成导入。首次浏览按已建时间稳定显示并明确该口径，lastActivityAt未知不冒充“最近修改”。

Research承接本文件Finder／Carbon及既有TanStack Query用法：复用桌面queryKeys／零自动重试／同会话缓存、统一unit.textSaved失效表与每次挂载重取；不造平行数据缓存或轮询。openProjectSession增加订阅，让已开项目／关闭时壳与首页同步；域写与格式不随UI开关变。视图偏好用原生userData/preferences/workspace-view.json，schemaVersion=1、cards/list，读写仅可信窗口固定路径；同目录排他私有临时文件、fsync及原子替换、竞争锁和串行发布。损坏／未知版本返回默认卡片并保原件拒写，失败保当前内存选择并提示，不进项目包。

落位：DesktopDashboardPage.tsx只装配，useDesktopDashboardController.ts管Query／搜索IME／偏好与导航，DesktopDashboardContent.tsx及DesktopDashboardProjects.tsx渲染内容／侧栏与共用ContextMenu；壳通过现行AppSidePane注册，固定272上下文栏，≤1024展开为覆盖且主区不让位，最左轨顶部44/20开关。Native workspaceView.ts及小IPC适配只存本机视图，无新依赖；稿件深链由既有useDesktopProjectReadController解析，完整语段定位优先，不扩张已到行数上限的转写壳。验证以中英隐藏Electron的1280／960、亮暗、键盘、卡片列表、搜索／清除／IME、进入指定稿件后返首页重取进度、重启记忆、菜单还焦点和失效项目保会话为准；定向Vitest及typecheck／changed／架构／docs／workflow／smoke均跑。UI对照MCP已读181:27907／28113／29081，图标用当前JieyuIcon（FileVolume与FilePenLine分开），不照抄旧字体／侧栏，不以静态源代替实际截图。

方向合同：THESIS项目资料身份与文稿填写进度服务继续工作；OWN-WORLD继承纸本田野笔记的语义token、现行52左轨及灰上下文栏，不改DESIGN；STORY先辨认项目与内容，再筛／切呈现／打开原稿；FIRST VIEWPORT为1280左轨52＋272上下文、主区32内距，标题20/28、正文14/22、卡片16内距／16间距、列表常规48高；FORM用户“B，按项目侧栏＋稿件区继续细化”“默认卡片”，seed:none(pinned)，Operate既有精稿实施；FINISH真实截图、独立Finish-Gate及文档更新，未审未记不完成。本批不宣称整个Dashboard或U1退出。

实施验证（2026-12-04）：Dashboard浏览及原有中英创建／最近项目共5项隐藏Electron通过；1280卡片三列、960收起两列、列表、无匹配、信息Modal、菜单hover及暗色展开／140%均看运行截图。数据预置沿现行36业务IPC生成文字稿；旧库语言／统计层未知如实呈现，不冒充候选37覆盖。原生偏好写入后重启读回列表，指定Take通过真实转写页面显示three而非Clip的one；Space／空白双击不打开，Enter打开。窄侧栏路径弹窗首次Esc只关上层、下一次Esc收栏还焦点；共用焦点钩子排除根外portal事件，避免底层抢键。视图切换按当前首个可见稿件ID保持滚动锚点；该锚点已实现，尚无长列表原生自动断言，不列为本批运行通过项。项目菜单沿已交最近列表宿主，管理／备份继续原路，不假称未实施删除入口已替换。

定向Vitest30项通过；check:changed -- --base HEAD另跑触及测试30项（含原有独立波形改动），typecheck、架构、CSS／a11y／哈希、desktop-selectors、docs／workflow／old-path及smoke evals7/7通过；默认关闭态中英最近页2项Electron另验通过。未跑完整desktop-flow或Chromium，不声称CI已绿。

独立Finish-Gate首次FIX／HOLD：列表缺类型文字、非标题意外打开、暗侧栏旧token、菜单旧对象与140%动画中间态。整改后复审五项均resolved、范围内ship，未作全Dashboard／U1通过结论。保留现行DESIGN与tokens；本批仅按gray-3修局部上下文映射，不重写设计系统。公开帮助保持现行默认关闭入口说明，新Dashboard教程随完整入口另交。

## 历史底座与信息领域实施（2026-12-04）

用户本轮明确持续推进至1d-1退出。历史复用既有sessionEdit反向领域操作，新增sessionHistory协调稳定frameId、封闭scope、revision及共享记录；redo保留ID，丢弃共享redo同步移除各scope索引，文件持有只读已发布状态。采用惰性候选副本，SQL／回执提交后同步发布；失败保原栈与数据库，未知回执重放不重复移栈。既有失败层创建提前清空历史的行为被替代：校验／事务失败不得清历史。普通读取不复制会话载荷；当前首个历史修改复制整个会话，代表性大载荷若超工程响应预算，再改为仅复制触及记录，不以此免除性能门。

异步边界由operationHandlers实际Promise返回类型约束显式清单：口述录音attach／detach在自己的SQL提交段发布候选，识别等待后重验会话并另包提交，文件清理仍在DB提交后。异步操作不跨await占用同步SQLite事务；原有导入／附件文件协议保持独立协调。单步history.state/undo/redo及client已注册，命令携frameId与全部相关scope revision，回执相同请求不再执行。

project.metadata.get/update和manuscripts.metadata.get/update在候选37接同一事务／修订／回执／历史；名称修订保留既有其他语名、双角色有序语言与正字法、字段值合并及使用阻断，撤销／重做只恢复值，revision单调增加。共享双稿领域夹具验证整体边界及分支失效，不加产品批量入口；现有自定义字段写入口同步触及项目／稿件revision，拒绝打开中的旧信息稿。新稿Configured成功才登记创建frame，撤销走90天保留生命周期，重做复用原稿／层ID；后续内容、语言／层／字段或录音变化拒绝撤销创建，原件与共享目录不删除。

输入事件携groupId贯穿草稿→按层适配→client→SQL历史；1秒停顿、光标／选区变化、失焦、粘贴与IME分别切组，500ms保存计时器不决定分组。IME期间不自动提交，结束后整体保存。保存前发生分组边界时先排队保留每组最终文本，再顺序提交；draftBasis显式绑定该次正文基准和需推进的后续草稿，SQL仅在基准相符或新草稿明确等待这次写入时推进，不自动覆盖其他写入。新字段纳入文本回执摘要，旧无该字段的摘要保持字节兼容；未知not-submitted重试原载荷／原号后再写新输入。原300行草稿guard的写入／未知协调抽到desktopTextDraftWriter，输入分组不依赖保存计时。正式36的隐藏Electron已验证两次自动保存同一步、超过1秒分步及原生快捷撤销／重做（renderer时间虚拟化，preload／IPC／better-sqlite3与页面真实）；候选37信息／创建领域与共享记录、回执故障另有定向SQL测试。后续正式37与信息表单仍需实际验收，不勾H硬退出。

本批MCP已重读项目编辑180:1608、稿件编辑180:2316、新稿179:1070：480 Modal随内容增高、最大85vh，项目编辑保目录只读；稿件语言走独立选择子面板，起始层成员／默认受限于稿件对象语言。新表单后续沿公共Modal／FormField／PanelButton及现有语言字段，不重画旧壳。尚未交表单时，本段仅记录实现依据。

## UI 精稿对照

### 创建记录／恢复入口补稿（2026-12-04）

现有B状态稿已有创建未知、活动创建者及180:1732放弃二次确认，但没有本机记录管理页。当前任务要求完整F1退出，故在同一179:706页复用公共Modal与Button补候选188:1创建记录列表、188:247清理逐项确认；MCP写后读回宽480、标题16、列表面板内容高469／确认345，正文24内距及14/22、辅助12/18，修正初次克隆的行高／组件占位标签后再取图。该补稿未扩大项目文件管理范围，待真实界面与独立Finish-Gate；明暗／窄窗沿现有语义token及85vh公共Modal验证。

记录入口放在最近项目和已开项目底部的本机工具区，保留既有项目新建／打开位置与图标。列表显示已保存的创建名称／目标、未决／未知／终态及终态时间；90天前已完成记录可整理为最小防重记录，未决项不按时间自动清理。恢复必须经私有worker核原请求，再由原生选择器重新授权相同canonical父目录及文件身份；沿原operationId／projectId，不由renderer提供路径或生成身份，查证成功后仍需明确打开。失效／取消／目录不符保文件与当前项目。

清理只影响本机创建记录，未决项须先核对或明确放弃；每条未知记录逐项确认，不预勾、不把全部同意压成单个checkbox。server持有window／epoch／session及清单revision能力票据，renderer只得opaque reviewId；任一记录变化拒绝旧确认。发布结果未知先刷新清单，不自动重复清理。普通创建状态的放弃也落实180:1732二次确认，默认继续核对；原项目及录音一律不删。


### 信息／文稿与回收入口实施（2026-12-04）

经Pixso MCP读取180:1608、180:2316、179:1070、183:450和184:6665后，项目信息／文稿信息由只读说明替换为真实版本化编辑；移除旧DesktopDashboardInfo。项目仍用已选行下的ComboBox，稿件用独立语言Modal；应用只回父草稿，登记／应用／取消还原入口焦点，Tab方向键及Home／End、连续Space勾选后保焦点。选中语言88高、候选48高；checkbox／radio沿公共控件，不被文本输入外观覆盖。Toast校验配aria-invalid及首个错误控件焦点，不调用浏览器校验气泡。默认语言只选本层成员，起始层可取稿件对象语言子集并独立选正字法；旧缺省载荷仍取完整对象集合，保已有编码1摘要。

Configured文稿现接无录音、原生导入和已有录音复用；导入先安全复制并登记录音，尚未创建文稿，取消表单保留已导入录音，后续资料生命周期沿1d-2；稿件／列表／层／回执仍同事务。移除使用中语言与写入共用依赖查询，提示具体稿件／层位置；不自动删除消费者。项目／稿件菜单共用右键与三点，回收先预览并带生命周期基线；本次补持久操作回执，丢响应先查原号及当前生命周期，重放不清后来的历史。项目菜单接信息及既有回收管理区，普通菜单不放永久清除。

公共units.inspectEdit补回信封中的operationId再验载荷，修正必带操作号的新命令在已知失败时误入未知；未提交、已提交与冲突仍区分。信息保存未知禁丢弃，只查询；离开提示发起保存后遇未知／版本冲突会回原面板，冲突仍允许继续编辑或显式丢弃。持久化成功通过领域事件统一失效查询，不把回读失败当未写入。项目／聚焦稿件的基础快捷撤销使用既有键位匹配及scope版本，文本输入保系统编辑行为。

本机候选37中英隐藏Electron已通过创建项目、改名／撤销／重做／重开、语言连续Space与角色键盘、创建无录音稿及真实WAV导入稿、回收取消／确认→既有管理区恢复原ID（2项）；共享SQL及UI故障用例另验未知、冲突、语言引用阻断和回执重放。独立Finish-Gate修正未知丢弃、返回焦点、控件选中态、Tab叠加间距和88高行；修后独立复审本轮候选界面PASS，中英完整扩展链2项通过（34.0s），运行读回选中行88px；已有录音复用后录音数量仍1，文稿改名不改项目名。本段不勾正式37、旧创建入口替换、完整F1或整片退出；默认开关仍关闭。


### 创建面板实施对照（2026-12-04）

本批经Pixso MCP读取完整创建面板183:16867与语言候选183:17167；只实现前景表单，背景仍是现有最近项目页，完整B项目侧栏／稿件区另验收。复用ModalPanel／FormField／PanelButton：480宽、≤85vh、24px内距、固定标题和操作栏、正文按内容增高并滚动；标题16/24、正文14/22、辅助12/18、控件32高，局部适配覆盖公共dialog-field内距，未改全局设计系统层级或控件规范。对象与工作语言各自多选、每种语言正字法可选，已选项在输入框上方；单个可搜索combobox，无列表内第二搜索框。登记无ISO语言仅入表单草稿，取消不写项目或操作记录，登记结束焦点回原角色输入框；IME组词不提交。

提交后等待、暂存、不完整、未知结果仍用同一自适应Modal外壳；校验和失败走Toast。独立复审发现公共Toast在模态遮罩下不可读，因此ModalPanel增加局部Toast呈现宿主：单队列在最新打开面板内呈现，关闭后回前一宿主／全局，不提高全局z-toast、不改变全局层级。候选展开时在正文内滚动留足列表空间，关闭恢复原滚动锚点；操作栏不被候选覆盖。活动创建者未退出时禁止放弃且明确等待；成功但打开失败保留显式重试打开，已结束记录可关闭。控制器按组件存活、请求代次与会话身份拒绝迟到自动切换。正式格式未切换时宿主拒绝配置创建；真实创建／正字法落库／重启验证只在隔离候选37应用进行，不修改产品格式常量。跨重启恢复授权、创建记录管理与全入口准入仍未实现，不勾完整F1／U1。

验证：144项定向Vitest通过，含53项既有Toast队列及嵌套宿主关闭还原、迟到结果不打开、归档成功不重写；中英隔离候选37 Electron各1项通过，覆盖创建→打开→重启读回、正字法、无ISO草稿、取消零写入、短窗候选边界／Enter选择／Esc恢复滚动锚点。创建与登记校验Toast的中英亮暗截图已实际查看，并以elementFromPoint确认可见反馈未被遮挡；未知活动创建者截图使用显式合成IPC响应，仅证明前景状态、不作为真实崩溃恢复证据。独立UI Finish-Gate Reviewer复审将Toast可读、底部候选滚动及前景状态证据三项均判resolved，disposition: ship，结论只覆盖三项整改；未重新宣称整片／全Dashboard完成。CSS哈希只在此轮真实截图及复审后更新两处已变样式。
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

### 既有转写入口的创建准入接线（2026-12-04）

已通过Pixso MCP重读179:1070（新建稿件完整表单）及既有179:926项目表单。转写页原“新建文字稿”与未加载录音时的“导入录音”均进入同一已实现的配置表单；后者仅预选“导入录音”，不自动提交。没有项目先完成项目表单，明确打开后继续稿件表单；取消稿件表单保留已经创建的项目。项目／稿件名称、双角色语言和起始文本层准入与Dashboard一致；粘贴、Enter及新建语段的高频路径继续直接执行，不新增确认。

### 必填字段与标准标注导入补稿（2026-12-04）

用户确认没有历史数据、没有向后兼容需求。JYB迁入早已由ADR-0086取消，生产交换入口也不允许该分支；清除仅被测试直调的旧JYB创建实现，不迁移、不新增兼容排期，保留拒绝且原件不变的验证。标准EAF／TextGrid／FLEx／Toolbox仍是有效交换输入：导入当前项目之前须给新稿名称、对象／工作默认语言及启用必填字段；语言集合沿用当前项目，默认分别从对应集合选择，不编造源文件未声明的语言。

已通过Pixso MCP补齐189:1（导入创建信息）、189:256（启用字段控件）、189:511（引用对象选择）并读取截图；均沿用B页的480 Modal／32控件／14正文与12辅助文字，内容适高并受85vh约束，非新视觉体系。引用选择使用独立Modal中的单一搜索输入与结果，取消不改父草稿、返回原触发点；普通类型用现有FormField和原生input/select，布尔空值／false／true分别保存，不以unchecked冒充未填写。三稿为候选，须独立Finish-Gate核真实明暗／窄窗／键盘后才能计UI完成。

调研复用结论：[WAI-ARIA Modal模式](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)约束嵌套选择的初始焦点、关闭还焦点与背景不可交互，复用仓库ModalPanel及现有焦点栈；不新增选择器依赖。[SQLite JSON函数](https://www.sqlite.org/json1.html)的json_each用于既有词义／图节点引用候选，复用当前字段校验与目标类型白名单，查询只读、参数化、分页，禁止renderer传表名或SQL。

文本层创建的格式前置采用189:762：可唯一确定的对应角色语言沿用已选文稿列表；无法唯一确定默认语言，或层上启用了必填字段时，先显示同一Modal补齐名称／默认语言／必填值，再提交一个原层创建事务。点层不强制语言；完整18项层元数据与结构撤销仍归1d-3，多语言范围归1d-4，不在这里扩展设置面板。创建语段不受此门影响。

口译转文字中新建目标层也复用上述189:762门（本轮MCP复读）：使用工作语言，不绕过默认语言／启用字段校验；取消返回原目标选择，未知先查原操作，查明已提交后才继续转文字。保持原目标选择面板外观，补齐时使用既有嵌套Modal，不新增另一套创建表单。正文关闭订阅归既有useDesktopWorkspaceTextDraft，页面只装配建层回调。
取消子创建后，在父级busy解除的提交后归还原「写入」按钮焦点；不对正常写入成功或任意busy结束抢焦。Finish-Gate已实际复现修前焦点失败，增强隐藏Electron用例保留此断言。


### 正式37切换与既有入口验证批（2026-12-04）

用户明确无历史数据／向后兼容需求。正式schema／冻结已切37，旧36仅固定拒绝样本；所有候选schema mock、运行时36分支与JYB测试专用批量建库残留已移除。按ADR-0086，桌面JYB仍明确拒绝并保源文件，不重开兼容规划。标准EAF／TextGrid／FLEx／Toolbox导入当前项目填写文稿名、两类文本层默认语言和已启用文稿／层字段；从当前项目角色列表选择，唯一值可预填，多个必须明确选。LIFT只导词典，不强造稿件字段。导入使用原操作回执，未知不关闭、不重建；确定失败需重新选择源文件，取消释放未消费的opaque grant，不删源文件。

共享启用字段组件覆盖text／url／number／boolean／select／multiselect／ref；false与0保留，未填不从默认值自动补。引用采用现有17类对象和纯校验器，通过只读白名单查询返回人类可读标签，50项分页，已选对象另解析；不让renderer指定SQL／表名，不展示内部ID。界面189:256/189:511保持候选状态直到实际窄暗／键盘复审通过。

公开打开／交换增加业务核验，暂存内核仍允许不完整私有库。热日志先在副本回放并核业务资格，拒绝时不回放原库。非可撤销写入只失效实际相关稿件历史及共享frame，不丢独立项目／其他稿件历史；导入新稿不清除旧稿撤销。正文、删段及undo/redo在原事务内更新稿件活动时间，概览同一快照聚合并按活动倒序／ID排序；失败与只读查询不伪造活动。

原生关闭回执在preload按flush token汇总所有活动表单／正文守卫，stay／unknown优先于saved；重复和迟到回复忽略，React重订阅不提前认定完成。中英正式37创建／信息／文稿／回收／记录恢复2项原生回归通过（41秒），并实际验证活动创建阻止原生关闭；末尾合成活动创建无worker可结束，仅在断言stay后销毁隔离测试窗口。全片验证、默认关闭入口和新增导入精稿复审仍待，不以此批勾整片退出。


正式37补验：中英原生创建宿主、实际better-sqlite3独立进程SIGKILL恢复、片段搜索、正文输入分组／IME／原生undo/redo共5项通过（22.8s）；默认关闭态的新项目→配置文字稿→写正文→重开中英2项通过，录音上手完整流程另1项通过。活动时间、跨对象索引、回执失败不发布候选，以及格式业务核验由真实SQL测试覆盖。备份保留判定复用内存SQL恢复＋业务核验；精确37但缺语言关系的备份拒绝覆盖，亦不纳入自动轮换清除。

新增导入／引用的实际初始焦点、应用还焦点、逐键`-0.5`／`1e-3`、140%字号22.4/19.6/16.8及分组19.6、Toast到固定操作栏外边缘12px均通过原生断言；独立Finish-Gate已审6张中英／窄暗图，本UI范围PASS。参考字段改用同一17类白名单对象；定义过期明确取消／重开，不给无效Retry；确定失败原位重新选择源文件保留所有字段，取消选择不改草稿，未知期间仍冻结。Toast独立反馈槽和字号缩放已同步DESIGN。


### 本地最终关账核验（2026-12-04）

- `check:changed`：100个文件通过、888项通过；1项仅供桌面seed harness使用的测试在普通Vitest中跳过，原生harness带环境执行通过。该总数包含其他工作流原有波形回归，不归因为本片新增功能。
- 末轮lint整改后，导入／必填字段／引用／建层／Dashboard／业务完整性6文件41项补验通过；`typecheck`、`check:all`、`lint:ci`、`check:knip:ci`与13项guide检查分别记录，不把单元测试当原生操作。
- 完整Chromium首次出现3项失败，trace均证实公共Toast移位遮挡底部操作。重试确认正文宿主仍因fixed定位遮挡，公共Modal统一使用独立反馈槽；创建表单横24px，其余横20px，反馈下缘离操作栏12px。原失败用例等待进入动画结束后断言Toast下缘在取消按钮上方并正常点击，7.0s通过；修后整套重跑结果另记，不使用force-click绕过遮挡。
- 工作区正文输入导致侧栏重建已在建层controller处稳定引用；既有33项选择／建层／正文测试通过。格式37建层测试显式声明稿件角色语言，不给生产加入默认假语言。
- 独立Finish-Gate已审建层4张中英／窄暗运行图并PASS，导入／引用6张已PASS；新层标签改为“文本层名称”，不再写“起始层”。CI开态选择增加Dashboard浏览及标注创建用例，确保默认关闭的测试仍有实际执行路径。

本地检查不替代CI desktop-flow、三平台smoke或打包验收；全片及D01／D02须待交付门全部成立再销账。当前开关默认false，资料功能仍归1d-2、完整层操作归1d-3／4、历史面板归1d-5。


最后的UI精稿对照：Pixso MCP再次读取189:256的完整上下文（现有480 Modal、控件／正文／辅助字号与语义token）；沿现行Toast实现权威ADR-0147保持颜色／字重／动画，只将模态内反馈改为不覆盖正文或footer的公共槽。原JYB浏览器回归只保护仍有效的旧Web测试门，不恢复桌面JYB迁入。`useDesktopWorkspaceSidePane.tsx`接出原侧栏装配和选段同步，不改可见布局；避免每次正文输入重建侧栏，工作区经Prettier仍800行，建层controller285行／建层准入273行，架构守卫通过。新稿与必填字段、语言范围不变。

公共Modal反馈槽独立复审：已查看等待动画结束后的最终浏览器运行图，正文／取消／导入均不遮挡，普通20px／创建24px／底12px，空队列零占位；独立Finish-Gate判本范围PASS，无新产品决策。复审后才更新两处CSS hash基线。侧栏装配抽出后关态文字稿创建中英＋片段搜索3项真实Electron通过（15.2s）；此前开态中英表单／宿主／最近／新增引用与建层8项通过（50.7s）。


### 最新main整合核验（2026-12-04）

交付分支`codex/1d1-delivery`以ac07a4d5接本片实现a1fd1ae4（原检出617bdc27），排除其他任务f601493f，再合并origin/main的6b14f847。保留main的DesktopRailSubnav、波形双击适配／选择修复、guide补全；项目创建／身份保护／最近标题刷新沿本片较新合同。文档冲突保留实施证据与已交新建准入，不恢复导入录音自动建项目。主检出其他5处波形工作不挪动、不提交。

合并后`typecheck`通过；触及106个测试文件中105通过、1项fixture-only跳过，929项通过；CSS快照先报main的3处已交样式差量，按main已审样式合并并重算基线后`check:all`通过。合并后中英标注字段／引用／建层2项、Dashboard浏览1项、项目创建2项、最近页2项共7项真实Electron通过（49.7s）；guide13项通过。合并前的完整Chromium为123通过／1项Firefox专用条件跳过（5.2m），最终合并提交的Chromium和跨平台／desktop-flow由PR CI验证，不将本地结果冒充CI。


全量Vitest补验发现并修复遗漏：标注／分析／ASR测试夹具缺少显式语言，沿既有测试专用callDesktopFixture声明合成语言；路径哈希备份测试改为实际格式37 JYM写入，不让随机字节被列为有效备份。公共Modal增加tabIndex=-1让只读说明内容亦有初始焦点；focus trap对document级事件使用当前activeElement判断归属，仍拒绝其他portal的键盘事件。时间指定测试按公共反馈槽核Toast，正文内没有行内错误。14文件101项定向补验通过，类型检查通过；全量重跑另记，生产格式约束未放宽。PR #717的三平台Electron smoke已通过，desktop-flow／最终提交其余CI继续等待。


### 打包创建与跨平台门补齐（2026-12-04）

全量Vitest重跑：1253文件通过、4文件条件跳过；8847项通过、61项条件／性能测试跳过，无新skip。项目seed在原生harness环境另执行通过。7/7 smoke evals通过，生成机器导出恢复HEAD，不混入提交。

三平台原有Electron smoke不执行完整创建，所以在现有矩阵追加两项`1d-1 native creation host`，不把骨架启动当发布事务证明。macOS本机另外以真实electron-builder产物验证：先`npm run build`（flag默认false），构建main／preload，再`CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac --arm64 --dir --publish never -c.electronDist=node_modules/electron/dist -c.directories.output=/tmp/jieyu-1d1-package`；复用已安装的同版本Electron44.10.0分发，避开重复下载校验等待。未签名测试产物不发布。

`JIEYU_PACKAGED_APP=/tmp/jieyu-1d1-package/mac-arm64/解语.app/Contents/MacOS/解语 npm run test:e2e:desktop-project -- --grep '1b7 start empty without a recording'`中英2项通过（13.3s）：实际打包renderer、app.asar内主进程／创建worker和asarUnpack的better-sqlite3执行原生授权→配置项目→未知稿件回执／关闭保护→保存→退出重启读回；窗口隐藏、不使用开发服务器。该证据不冒充Windows／Linux安装包、签名分发或外置盘硬件验证。三平台宿主创建与最终PR CI结果另记。


Windows跨平台补验（2026-12-05）：CI第一次在浅克隆缺少教程截图captureRevision处失败，矩阵改完整历史；随后Windows在spawnSync npm.cmd处退出，复用仓库已有npmLaunch（6项node测试通过）并记录spawn错误，本机创建宿主1项通过。静态核对原生刷盘API后，syncPath仅在Windows普通文件请求写权限、目录沿既有平台限制不flush；POSIX保持，文件错误不吞。平台模拟＋创建／恢复37项通过，真实Windows以最新CI结果为准。全量Vitest先前8847通过，新增1项Windows回归另计，不伪称实际Windows已绿。
