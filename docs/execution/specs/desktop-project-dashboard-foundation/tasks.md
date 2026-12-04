---
title: 1d-1 Dashboard与创建流程 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-04
source_of_truth: desktop-project-dashboard-foundation-spec
---

# Tasks — 1d-1

## 技术定稿与开工门

- [x] 产品访谈落ADR-0153，按[ADR-0154](../../../adr/0154-workspace-foundation-format-and-coordination.md)明确历史底座、格式政策／语言表形状和D11移交。
- [x] 核现创建／空目录初始化／语言schema／sessionEdit与宿主目录；准确落位、失败协议和验证矩阵写入design。
- [x] [ADR-0155](../../../adr/0155-dashboard-creation-format.md)定精确DDL、候选版本／完整hash与库／包拒绝矩阵；SQL探针验证约束、循环导入排序方案和SQLite关闭重开，非产品流程验收。
- [x] 创建故障实验按[ADR-0157](../../../adr/0157-creation-failure-abandonment-and-record-retention.md)修正真实link注错／脏页对照、放弃出口／记录清理和摘要规范；不勾F1产品交付。
- [x] 核1c实际退出基线：#710全绿合并后本地main／origin/main同为da0e342d；1c中英8项在完整desktop-flow通过，范围与未退出事项见design §7。
- [x] 2026-12-04用户“开始落地吧”确认实施准入；独立Pixso页179:706已选B；现行129张、62个Modal，内容高度／85vh、表单间距、菜单、图标热区和关闭／取消／IME合同统一；已清理被替代稿并统一顶部摘要与语言目录；独立Finish-Gate完成117基线逐图＋修后复验＋3新增样张，静态PASS且无新增必须产品决策，节点见[requirements §5](./requirements.md#5-b界面状态对照静态稿待整体验收)。仅静态设计及属性读回，原型／真实焦点与业务行为待实施；实施已获用户授权，静态通过不替代运行验收。

- [x] 用户已确认design §8双视图规划：项目内容默认卡片且可切列表，本机记忆，最近侧栏不改；规划／字段合同已同步1d-2。
- [x] 2026-12-04用户授权按现行双视图精稿实施；本轮静态审阅证据见design，运行行为另按U1／U3验证。

## 实施单元（各项按半天左右验收，超时再拆）

- [ ] A1 候选37读写适配已接且保留36兼容分支，切换同次移除过渡分支／候选schema mock；正式schema与冻结尚未切。按ADR-0155落语言表／默认复合FK、metadata_revision及项目级回执；冻结记录、受控样本、SQL约束反例及独立schema合同同步。
- [ ] A2 目录前置已接：现catalog注册入口支持无ISO自定义条目＋草稿稳定id重试，同名不合并；真实会话关闭重开与类型／身份冲突验证通过，中英隐藏Electron登记→重试→同名分立→重启读回2项通过；本批catalog／交换／冻结／备份41项Vitest、候选SQL探针11组及smoke evals 7/7通过。37层成员创建／默认正字法读写及稿件永久清除适配已接，候选库关闭重开验证通过；完整列表修改／表单仍待实施。projectLanguages／layerLanguages：复用旧目录浏览与language-scope搜索，打包内置目录＋catalog.listLanguages项目条目适配，空搜索分页、多选去重／已加入／键盘IME／无ISO自定义／取消零提交；双角色列表、每语言正字法／默认一致性，注册入口事务与重开读回。旧ISO强制与Dexie缓存不搬入桌面。
- [ ] A3 projectMetadata及稿件信息patch／expectedRevision；回执重放／异载荷拒绝／删除使用中语言阻断。
- [x] H0 历史／信息领域底座已接：稳定frameId、scope版本、共享边界与redo联动；SQL／回执提交后发布候选，失败层创建不清历史；异步口述提交段与文件清理分离。history.state/undo/redo、候选37项目信息／稿件信息及Configured创建撤销已注册；实际SQL共享两稿、失败回滚／不重复移栈和后续使用拒绝已测，正式36隐藏Electron验证输入分组／原生快捷键。完整H1–H3、A3与A4仍须正式37和新UI退出，不以此提前勾选。
- [ ] H1 sessionHistory稳定frameId、scope索引和revision；适配sessionEdit且redo同ID，项目栈及各稿栈独立。
- [ ] H2 跨对象共享frame／后改拒绝、候选提交发布、共享redo失效与文件持有；事务／回执失败所有栈不动。
- [ ] H3 正文编辑事件分组／IME／粘贴、基本快捷撤销重做；500ms保存不切组。基础不等面板片。
- [ ] A4 配置事务与注册业务入口已接：名称／双角色非空、内嵌登记与草稿ID解析、逐语言正字法／默认校验；稿件＋起始层＋成员＋回执同事务，文本／已登记录音、重放／丢响应查证／关闭重开及晚失败整体回滚已在候选37验证。mode回执提供文字稿正向证据，不猜mediaId空值；现行36拒绝且不改库。85项定向Vitest及中英隐藏Electron 2项通过；Electron仅验证现行36拒绝新创建且原字节不变，候选37仍为业务SQL验证。实际媒体导入、UI和创建撤销仍待接，暂不勾退出。新稿Configured事务：稿件＋起始层集合＋列表＋回执，已有／导入／无录音三路；撤销创建保后续使用。
- [ ] F1 SQL内核createConfiguredProject与configuredProjectDigest已接，宿主必须先持久化自生成projectId及已授权canonical目标，再共用该摘要函数；原位置仅参与摘要不写项目库，不由SQL内核读目录名自动命名；宿主私有记录须保同一规范化输入、语言草稿ID及顺序供重启恢复。私有执行器／排他发布／副本回放与utilityProcess入口已接，候选37的20项定向Vitest与隐藏Electron 12个SIGKILL点通过；真实link ENOTSUP退回staged、未知放弃不删项目、普通打开拒绝创建残留已覆盖。原生初建目录授权及renderer桥接已接，跨重启恢复授权／UI仍待接，见F1初建宿主与记录项，不勾F1退出。按ADR-0156／0157接独立创建执行进程、宿主新项目目录授权／创建协调锁／持久意图／排他发布／恢复状态；取消、同名竞争、发布中断及重放不覆盖已有目录。
- [ ] F1验证：本机候选37独立进程12个创建＋3个记录SIGKILL点、日志缺失损坏对照／原件不变、重启回放及活动写入停点期间主窗口响应已通过，正式36 worker拒绝且零落盘；测试harness独立构建，不替换生产冻结。打包、跨平台及完整UI仍未验收。候选37用真实better-sqlite3＋宿主IPC重跑故障矩阵，核原生模块打包和主窗口响应；不能拿Node实验或36基线替代。
- [x] F1记录内核：独立进程list／abandon／compact／clear已接；未知放弃不依赖坏意图、90天终态压缩／最小墓碑、清单revision及逐项未知确认、持久generation先轮换后删除、清理中断续作和旧号失效已验证。16项记录＋20项创建＋3项进程协调Vitest及候选37隐藏Electron 15个SIGKILL点通过，原项目字节不变；不删项目、不按年龄清未决项。用户授权／清理确认UI归U1，历史管理仍未注册renderer入口，不勾完整F1。
- [x] F1初建宿主：窗口／frame及sessionEpoch绑定原生父目录grant、宿主生成ID／目标及封闭载荷、同号并发去重、独立进程提交／检查／恢复／取消／放弃和明确prepared打开已注册；不接受renderer路径／ID或任意worker命令，创建不自动导航，取消／刷新／选择迟到／被换目录／busy保原会话。21项宿主＋39项创建记录／进程Vitest通过；中英真实Electron经正式36与隔离37完整main／worker／preload验证创建→明确打开→最近列表→busy保旧会话→重启读回。跨重启恢复授权、创建历史管理入口及打包／跨平台仍待，不勾整个F1。
- [ ] F2 本机最近项目：版本化私有文件／串行发布／损坏保原件及可信会话记入桥接已实施；16项定向Vitest及中英Electron桥接重启／移除2项通过；已有项目的选择／显式打开会话已自动记入并返回独立偏好警告，18项定向测试通过；最近记录安全打开已接宿主：持久记录授权＋expectedSessionId＋持锁身份校验，缺失／身份不符／busy保原会话，26项定向测试通过；启动恢复宿主已实施：首项一次／并发共用／不轮询不重试，sessionEpoch阻断开关会话后的迟到恢复，22项定向测试通过；重定位宿主已接原生选择／只读身份验证及原子记录替换，取消／busy／错ID／过期／已移除与重复位置均有保护，42项定向Vitest及中英Electron移动→重定位→打开2项通过；首批最近页现已接启动恢复／失败、打开已有库、重定位、路径及仅移除本机记录，公共Modal与菜单按精稿适配，中英Electron含空目录零创建／移动重启／重定位移除通过；51项定向测试、开关关态中英2项和开态中英2项Electron通过；明暗窄窗截图经独立Finish-Gate范围内PASS，菜单hover无边框／Esc还焦点／Shift+F10已实际验证，跨重启创建恢复入口及完整Dashboard仍待接，未完成前不勾退出。
- [x] Q1 只读project.overview一致读模型已注册desktopCall／client；同事务身份／语言／有效稿件／批量填写统计，唯一统计层与共享宿主去重、Unicode空白／草稿排除、零分母／部分未知、录音按mediaId去重与缺失区别0均已实现。38项定向Vitest含真实并发快照／query_only零写入、保存undo/redo／拆合／删恢复／重开及候选37列表顺序；中英原生preload→IPC的概览／修改撤销／缺失录音与重启读回2项通过。现行格式关系／字段修订未知返回null，最近活动来源尚不完整故不伪报时间，附件总量仍null；此项只销读模型，Dashboard订阅刷新／排序／卡片列表仍归U1。
- [x] U1a 项目创建表单接入试验首页：名称／原生保存位置／多对象与工作语言必填，逐语言可选正字法，无ISO登记仅草稿；单输入候选、Toast校验、IME、取消零写入、未知结果与迟到保护。随包目录检索及同事务正字法登记已接，旧空列表摘要兼容；144项定向Vitest（含共享Toast队列与嵌套呈现宿主）与中英隔离候选37 Electron创建→打开→重启读回通过。默认关闭态中英与宿主中英／SIGKILL回归5项通过，smoke evals7/7及独立整改复审ship；完整Dashboard、跨重启恢复管理与其他生产创建入口仍待，不勾U1整体。
- [x] U1b 试验Dashboard浏览批：真实Q1概览、顶部汇总、标题搜索／IME／清除、默认卡片与密集列表、本机视图偏好、当前项目侧栏、指定稿件深链、只读信息与原有管理备份入口；窄窗覆盖及嵌套弹窗Esc归属已修。独立Finish-Gate五项整改复审ship，仅覆盖本批；相关中英创建／最近项目与Dashboard隐藏Electron5项通过，卡片3／2列、明暗／140%、文字稿与配录音类型、菜单悬停、重启偏好及实际目标正文已验证。新建文稿／信息编辑／回收菜单／活动排序及完整恢复仍待，U1整体不勾。
- [ ] U1 Dashboard和创建controller／表单按精稿接线；所有旧生产创建入口统一准入，迟到不切旧项目。核正文活动时间来源，禁止用仅元数据更新时间冒充；稿件类型须核createConfigured媒体模式证据／旧createText回执与缺失录音映射，不能按mediaId为空猜文字稿；转写进度须核统计层识别、宿主去重、无录音／零分母／部分未知、同事务聚合与保存／undo／拆合／删恢复后刷新；标题搜索须核完整集合／分页、IME／清除／空结果与概览不受筛选，主操作只随集合变更，正字法窄控件长名与键盘可读，原有helper测试不冒充SQLite集成通过。
- [ ] U3 菜单共用对象动作表及右键定位／避让／键盘还焦点；当前／非当前／失效项目和写入／任务状态矩阵、路径展示／最近移除；接既有文稿删除预览／90天回收恢复及管理区入口，未知先核生命周期、失败保条目；中英／窄暗定向验证菜单目标不串、取消零提交、回收→管理区恢复→重开读回。
- [ ] U2 启动恢复／失败回最近页、prepared切项目、离开守卫、字典／键盘／焦点；建段无新增确认。
- [ ] X1 交换前置已接独立载荷写入器：精确表集含空表、精确行列、已知复合默认边排序及FK核验；候选37完整DDL经better-sqlite3写入／重开与失败整体回滚通过，单稿导出过滤项目回执；候选37已补真实JYM备份还原：仅format-37组内保3份，旧根／其他格式及未知包保原字节，同名未知包拒绝覆盖，格式组符号链接拒绝；项目回执带真实project_id、允许项目级NULL稿件、摘要含项目身份，登记编辑可重放且跨项目复制拒绝，失败回滚。97项定向Vitest含8项候选37流程通过（备份还原保正文／语言成员／项目回执）；现行36的隐藏Electron备份恢复→播放编辑及中英语言登记重启3项通过，smoke evals 7/7通过；现行库版本未切，不冒充37 Electron／业务核验通过。项目包交换／dailyBackup及层读写适配：延迟边排序、精确表列／业务核验、JYT项目回执过滤、跨格式旧备份保护；语言关联与默认往返／重开读回，旧库和旧包拒绝原字节不变。

## 每片退出门
本批仅开放试验开关下的最近项目页，公开首页／入门／更新说明与截图暂不宣称新Dashboard或创建已交付；完整入口落地后再同步教程，未以帮助影响扫描代替用户流程验证。

- [ ] 历史基础H1–H3为本片硬退出：稳定ID、版本、项目栈、共享记录及真实项目／稿件入口undo/redo通过；不以mock次数替业务结果。
- [ ] `npm run typecheck`及design指定现有／新增定向Vitest；记录实际注册入口、故障注入与关闭重开证据。
- [ ] `npm run check:changed`、`check:architecture-guard`、`check:desktop-selectors`、`check:docs-governance`、`check:dev-agent-workflow-verify`、`check:agent-evals:smoke`及`check:old-path-exit`。
- [ ] 中英／明暗／窄窗／键盘／取消失败未知的相关隐藏Electron；CI desktop-flow及仍有效Chromium门，原建段／1c不回退。
- [ ] 新UI flag默认false且两态可用，领域数据保护与格式不随flag回退旧语义；无observer前锁占用回退。
- [ ] 按[销账账本](../../governance/project-workspace-forwarded-scope.md)同次更新D01/D02原路线图细项与旧路径ported证据；H基础不冒充D10历史面板完成。
- [ ] 提交附真实验证；实施全验后按ADR-0051删除本目录，长期决定／证据留ADR／账本，不以规划勾产品完成。
