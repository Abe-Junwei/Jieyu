---
title: 1d-4 多语言文本标记 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-12
source_of_truth: desktop-multilingual-text-marking-spec
---

# Tasks — 1d-4

## 开工准入

- [x] 产品规则沿ADR-0153：多语言层、必选默认、每语可选正字法、层内选项、移除阻断和局部编辑复核。
- [x] 核当前主线 `82df707bc`、格式47及freeze摘要；1d-3已合并且默认开放。最新主线CI和完整desktop-flow通过，不再沿旧45／“待提交”基线。
- [x] 已有无旧材料兼容决定继续有效；旧库／包拒绝并保原字节，不重复询问格式40材料。
- [x] Research已复核SQLite外键、ProseMirror操作映射和Unicode分段；复用既有编辑器、SQLite、层语言集合、回执和历史，不增依赖。
- [x] 版本取舍已收敛：复用form_revision；语言独立写补分配；层语言摘要参与基准；空槽位ABA、物化身份保留、历史新版本和包插入触发器有明确合同。
- [x] 当前区间统一表＋关系化旧依据的候选DDL、引用、移除保护、安全整数与候选全schema摘要有可复跑探针。见[技术合同](../../../adr/0181-multilingual-text-ranges-format.md)，仅验证设计实验，未替代生产服务验收。
- [x] 用户确认按需显示语言详情；首版外观已按用户纠正撤回；以当前Electron实跑为依据修订18张静态精稿（含审查补入的拆分、只读详情、flag关闭）并导图检查，节点与失败／未知／键盘／窄窗规则见[design](./design.md#ui-精稿对照)。
- [x] 2026-12-12 用户批准修订合同、实施计划和精稿，并授权实施。
- [x] 重核 origin/main 仍为82df707bc；ADR-0181接受格式48、完整表集及批准的DDL摘要，生产schema及freeze同步。

## 领域与UI交付（实现已落地，退出门单列）

- [x] A 格式：安全修订、草稿完整基准5列、两张语言表及同层复合外键／所有权级联；稳定打开／导入校验、完整载荷与坏包拒绝；注册业务入口验证，失败保源。
- [x] B 身份：共用unitTextIdentity，正文／四附着对象及撤销首建保留存活空槽位；读回完成度不按行存在计算，清空→撤销→重做→再输入保持ID。
- [x] B 草稿：units.prepareTextEdit显式准备空身份，不用全项目空基准；textSave put/read/carry/finish及IPC／client完整保存原基准，落盘A→B→A及同ID恢复拒旧，保rawInput；无关自动保存不误拒。
- [x] C 层集合：多语言及无ISO语言、默认、逐语正字法、原子改默认／移除；显式及依据引用阻断，方言／土语／bridge重核，后改拒绝。
- [x] C 范围：选区标记／清除、基准／replacement、正文／范围／依据同事务；无重叠、UTF-16和新写字素；语言独立修改、空操作及重复回执的版本行为。
- [x] C 映射：可信位置、边界插入、纯删除、重复词／无坐标、组合附标／ZWJ、自动化composition守卫；只复核受影响部分，局部修复／明确随默认，保留其他pending。
- [x] D 历史：多个步骤连续undo/redo、后改阻断、新增关联、恢复同一ID拒旧草稿、空槽位出现又消失；回执未知／重试不重复压栈。
- [x] D 结构：拆合／跨层迁移、fingerprint、预览后改、取消零写；同时保1d-3记录、备注、录音；缺目标语言成员先处理。
- [x] D 宿主：layerHosts.countRemoved、layerHistory.stranded及layerMetadata.used的关联文本共用真实载荷谓词；纯空行不挡，有正文／附着内容／草稿仍挡；移除关系清空槽，历史恢复宿主／身份并领新修订；结构迁移不把纯空目标槽误当真实内容冲突，唯一性和备份行数保持原语义。
- [x] D 永久删稿：manuscriptPurge含confirmed／pending／依据；验证两级CASCADE在COMMIT成功、故障全回滚、保他稿并重开；所有可逆结构删除先捕获新表快照。
- [x] D 形式对照：语言-only使unitFormEdits旧修订拒绝，保未提交文字重读确认；形式更新对旧语言基准反向同样验证。
- [x] E 互通：完整包、单稿包及当前每日备份；新表子集与成员／正字法闭包、旧依据引用、多行原版本及项目原计数器恢复（可大于max，不得小于任何行）、草稿有效／失配状态；当前无既有项目导入入口（不新增），后续入口强制review，进程重开及坏包保源。
- [x] E 入口：Enter／段落创建、模型采纳、录音目标、分析恢复、外来导入均接身份与统一写路径；新建沿默认，覆盖映射不漏。
- [x] F UI：接当前层属性常规页内语言成员、正文／纯文本／对读右键选区和标准模态复核；state/routing下沉controller；只读、保留态、焦点返回及草稿保护。
- [x] F 失败：加载／无选区／成员不足、保存失败、未知回执、会话／正文／层变动失效；用户可恢复，未确认结果不显示已保存。
- [x] G 消费：统一confirmed／implicit／pending投影，纯正文查询仍可用；任何实际声明语种的文本消费不把pending当确定，不扩展自动语种识别。
- [x] G 交付：注册默认false新UI风险flag并核两态；关闭仍保护已有范围、可达pending读回及修复；双语字典及使用说明同步。

## 实施退出门

- [x] typecheck及design指定定向Vitest，新增identity／language领域与controller用例；注册业务入口写入、重查、关闭重开。SQL探针不能替代业务测试。
- [x] check:changed、architecture-guard、desktop-selectors、docs-governance、dev-agent-workflow-verify和Agent smoke／触及AI配置则full。
- [ ] 中英、亮暗、窄窗、键盘、真实IME的隐藏Electron定向流程；开关两态、取消／失败／未知，主线完整desktop-flow及仍有效Chromium门。
- [x] 不同分段规则替身验证既存端点打开／导入，新增端点仍验当次字素；长段／大稿批量范围读与历史性能。
- [x] 按[销账账本](../../governance/project-workspace-forwarded-scope.md)核D08/D09及原路线图具名细项，标已实施但退出证据待齐；不勾其他第二程或1d-5。
- [x] 本地提交附真实检查结果；新UI默认false，默认放量另核。
- [ ] 真实OS输入法／人工三视图及远端CI退出证据齐全后，才按ADR-0051删除本目录；原技术计划已转ADR并删除。

## 开工前准入历史（2026-12-12）

以下记录冻结前状态；当前实现与证据见下方实施记录。

- `python3 scripts/probe-1d4-language-contract.py`：PASS；基线47、同层外键／成员阻断、confirmed／pending状态、UTF-16互斥反例、安全整数溢出、共享修订分配、回滚、稳定空载体、包表行恢复及关闭重开。
- 候选完整DDL摘要 `5c68ee91c51cf6508cc6c3ef5cb1400b387c5dc77d1566b0f0eb34a194e16310`；源码与生产freeze未改，48未占用。
- Pixso页 `263:1`，画板及组件变量对照见design；静态画板，未声明已连线原型或运行中产品。
- 本轮定向Vitest：schema／formatFreeze／unitTextLayers／unitTextUndo／projectExchangePayload，5文件42项通过；typecheck、完整architecture-guard、docs-governance、dev-agent-workflow-verify通过，Agent smoke 8/8通过。文档门禁仅有既有失效路径及拟新增模块尚未落地的WARN。
- 运行态纠正：保常规／结构／互通、560px单列及85vh滚动上限；标记语言只经右键动作进入标准ModalPanel。补实线／虚线与既有红绿形式背景、原生选区、IPA／跨行、编辑态及合并tooltip的共存稿；无新增正文底色或标记按钮。18张非空文字横向无越界；滚动正文裁切为有意视口。
- 两轮隐藏Electron各1条中文layer-records流程通过：第一轮采当前层属性、右键、形式面板／背景及复核；第二轮在既有形式mark上临时施加text-decoration，预览真实13px下亮／暗实线和pending虚线。命令为 Node22下 `npm run test:e2e:desktop-project -- tests/e2e-desktop/1d4-current-visual-evidence.spec.ts --grep 'layer records slice zh-CN'`；临时spec复制既有用例并加截图／DOM样式，完成后删除，未改产品源码。候选语言写入、完整新UI、IPA实际选择和真实IME仍未实现／未验收。
- 原生SQLite服务、真实包／IPC、IME和新UI两态属于上方未实施退出项，不由本轮设计验证销账。

## 审查补正证据（2026-12-12）

- 三项P1均在源码确认：textSave／units仅存或比较baseBody；layerHosts及layerHistory按行存在判内容；manuscriptPurge直接删文本且旧候选外键在提交时失败。合同及落位清单已补，产品代码仍未实施。
- 更新探针PASS：草稿基准落盘／ABA／关闭重连、准备槽后其他自动保存不误拒、宿主纯空／真载荷／草稿、关系撤销同ID新修订、旧FK提交失败反例与新级联／回滚／保他稿；多行版本、项目计数器高于max、坏值拒绝及导入草稿review。增量摘要ee0b81a38b44aa77f3959c19871a6376810be597babb1bf784ee0c9a694cacea，旧候选摘要撤销。
- Pixso补3张并导图检查：264:63881拆分、264:63949只读、264:64012开关关闭；总18张。未把画板当作新UI运行验证。
- 本次审查补正的现有领域回归：textSave／layerHosts／layerStructure／manuscriptPurge／projectExchangePayload／unitTextUndo共6文件48项通过，typecheck通过；仅证明当前实现基线未回归，新服务接线仍按未勾选任务验收。

## 实施记录（2026-12-12）

- 最新主线复核并整合a55c1a96f（#765/#766）；其schema仍为格式47，未与48抢占。正式48及SHA-256与批准候选一致，ADR-0181已接受；原技术计划删除并迁移引用。
- 实施提交1b2e27886；主线整合903966f94。默认新UI flag仍false，无新增依赖。18张采用精稿保持现行；已有常规／结构／互通及形式背景保留。
- 完整领域回归：105文件989项通过，1个projectFlowSeed仅专用脚本运行的既有skip；主线整合后8文件191项通过。check:changed按origin/main比较：38文件452项通过；Agent full 26/26及golden85通过。
- 新语言业务用例覆盖写→重查→关闭重开、ABA保草稿、声明后继完整基准、原操作回执版本、独立空槽、语言成员／逐语正字法、拆合后续步骤连续undo/redo、跨层迁移缺成员全回滚及恢复、confirmed/pending永久删稿故障回滚、保他稿及重开、实际完整JYT／单稿JYT／backup JYM往返、坏范围／坏成员／重叠／计数器拒绝与MAX_SAFE计数器恢复。
- 自动化分段替身确认稳定UTF-16校验不依赖当次Segmenter；2万字符／4000范围映射通过。批量读取两次索引查询，不逐段读范围；当前没有既有项目包合并入口，其review规则保留为后续合同。
- 真实OS输入法、IPA跨行三视图完整人工共存、打包应用和本分支远端CI未验证；不以静态精稿、合成composition事件或本地定向桌面通过替代这些退出证据。D08/D09不销账，规格保留active，不标1d-5。

### 最终本地验证

- `npm run typecheck`通过；`check:changed -- --base origin/main`：38文件457项通过。完整architecture-guard、desktop-selectors、docs-governance、dev-agent-workflow-verify通过；文档门禁仅既有WARN。Agent full最新报告26/26、golden85、auditTrace通过。
- `npm run test:e2e:chromium`全量121项通过、3项既有skip（Firefox专用路径、缺Tabaq EAF、缺Sundanese flextext），无新增skip。
- Node22隔离检出真实Electron：新语言中英true／false最终各2条通过；既有layer-records中英2条通过。新动作取消、显式默认、边界编辑pending、已知失败重试、未知查证、关闭态修复／只读及初始焦点／Escape、暗色760px层属性三标签和圆角／透明下线断言均通过。
- 修复StrictMode模拟清理提前归还入口焦点：沿现有形式面板的body焦点保护，仅在真正关闭后回到入口；保留StrictMode组件断言及真实Electron键盘断言。
- 新领域15项通过；额外规模合成稿513段／512范围，业务注册入口写及批量读约4.9秒，50次undo/redo及再读约0.4秒（当次机器测量，非SLA）；2万字符／4000范围纯映射用例通过。
- SQL探针新增生产schema/freeze与批准候选逐字一致断言，仍与真实业务测试分开。
- 并发任务构建说明书曾重置共享目录测试页面，隔离检出后复核；独立依赖消除软链类型推断误报。最终候选与原工作目录具名源文件一致；其他任务的sidebar设计台账未纳入本片提交。

### 实施后七项审查回归（2026-12-12）

- 三项 P1 的回归先在原实现失败。时间轴和对读现在核对显示正文与 SQLite 编辑基准，遇到旧正文或准备失败时提示并刷新，重试后显示已保存的新正文。语言对话框重读后必须重选才能保存。emoji 边界插入的复核依据按完整字素截取。
- 关闭新 UI 时，复核选区必须全部属于待复核范围。界面禁用越界提交，桌面写事务也验证修复范围。合并按拼接后的字素重算受影响区间，覆盖空分隔符接组合重音及区域指示符配对变化。
- 持久化回归经桌面操作保存，关闭会话再开核对两侧 emoji 依据、合并后的整个待复核字素及部分修复后剩余的依据。真实 Electron 另经退出进程、重开项目核对正文和语言状态。失败重试覆盖时间轴旧正文与对读准备失败。
- 性能复测使用 20,000 个 ASCII 字符和 4,000 个互斥显式范围。同一 SQLite 库交替测量 5 轮。旧 SQL 取回 4,000 份正文，共 80,000,000 字节，中位耗时 427.84 ms。新层属性业务入口按语言返回首处位置与摘录，完整响应 1,861 字节，中位耗时 5.23 ms。标记弹窗单独读取语言成员，响应 120 字节，中位耗时 0.14 ms。测量止于业务结果返回，未计 Electron IPC 和界面渲染。正式回归断言定位、返回行数和响应大小。
- 定向 Vitest 10 个文件 184 项通过。Electron 开关两态各 3 条通过，含中英文标记流程、编辑失败重试和进程重开。另跑中英文对读双栏编辑及 1d-3 层记录共 4 条通过。Chromium 123 项通过、1 项跳过。类型、架构、桌面选择器、文档和工作流检查通过，Agent smoke 8/8。
- 按路径门禁移除复核图标的局部尺寸覆盖，沿用标准图标尺寸。在实际 Electron 卡片核对 confirmed 实线、pending 虚线和复核入口，在暗色窄窗层属性核对定位摘录后，更新本片两处样式哈希。
- 真实 OS 输入法、IPA 跨行三视图人工共存、打包应用及远端 CI 继续待验。D08／D09 保持待验。

### 打包与恢复补验（2026-12-12）

- 基于 `1ec2ea793` 在隔离目录构建 macOS arm64 应用，分别编译开启和关闭语言编辑的版本。两版各通过 4 条定向 Electron 流程，覆盖中英、窄窗暗色层属性、保存故障、进程退出重开及 IPA。测试兼容打包版“打开项目…”和开发版“打开文件夹”两个入口。未改变默认开关，未发布。
- 在 950 × 680 窗口核对时间轴、待对齐列表和对读。替换 IPA 基字并保留组合圆圈，自动断言受影响范围显示虚线，确认范围保留实线及目标形式底色，两个对读单元均实际换行。截图可见时间轴窄段按原规则裁切。原生选区、搜索、实际／目标形式及徽标的完整人工共存仍待验。
- 定向 Vitest 4 个文件 51 项通过。整项目 JYT、单稿 JYT、交换 JYM 和备份 JYM 分别导入新目录并打开。原项目移到回收站后关闭，重开恢复，再关闭重开。各路径均通过层属性和语言查询核对默认语言、逐语言正字法、确认范围和待复核依据。当前桌面交换入口均可承载上述事实，没有需另报语言损失的有损出口。
- 真实系统输入法、完整人工共存和分支远端 CI 仍待验。D08／D09 保持未销账，保留本规格。

### 人工验收补记（2026-12-12）

- 用户在 macOS 真机通过了系统中文输入法选词、组合期间 Esc 和回车、组合结束后保存的对读场景。受控重开从真实项目读回 `one中文ceshi` 与仅覆盖「中文」的 River language 标记。
- 用户确认待对齐列表及对读中的 IPA 附标、换行、形式底色和语言线条显示。验收版 `02c9e9cc3` 覆盖未赋时段首的复核入口、已赋时段显式复核、未赋时段使用层默认、形式对照点击及搜索定位。两种复核结果均在进程退出重开后核对。
- 逐语言绑定首次试验曾把层默认保存为 River language。恢复初始配置后，仅选择 River IPA 并保存，层默认保持 Synthetic language；彻底退出并重开后逐语言绑定和默认值均读回正确，用户已确认。首次异常的触发条件未确定，保留待查。
- 本分支远端 CI 与完整退出清单继续待验。D08／D09 保持未销账。
- 后续手测确认时间轴原生选区和形式底色、语言下划线共存，Esc 回到原段并保留选区。标记弹窗在跨旧范围时只预览选区内的重叠部分，用户在 `7f52d2a2c` 验收包确认。
- 对读译文拖选曾未形成选区，右键也可能在等待草稿检查时丢失目标元素。`b68e501b9` 修复后，用户在同一 IPA 样例中通过复验。SQLite 分别读回原文「中文」及译文「河边」的 River language 确认范围。正式 Electron 回归还核对了保存译文不改原文及进程重开后的两层读回。

### D09 首次默认语言变更补查（2026-12-12）

- 用 `b68e501b9` 对应 macOS 验收包打开隔离项目副本，以 Tab 和键盘首字母选择正字法，用鼠标保存。只改 River IPA 或 Synthetic Latin 时，实际 `layers.metadata.update` 请求只含 `languages` 与 `bridgeId`，重开层属性仍显示 Synthetic language 为默认。主动在同一草稿修改层默认和 River IPA 时，请求另含 `languageId`、`dialect`、`vernacular`、`varietyRole`，重开后两项均保存。
- 读取首次变更的同一 SQLite 回执，重建变更后基准并验证与历史基准一致，再由变更前层状态重算请求摘要。包含 River IPA 及显式 `languageId: field-language-no-iso` 的组合请求与历史 SHA-256 摘要 `105f9c03bbb8e8fbd36f7bb203a76e48e86647b258bd2890578d87219f534d8a` 完全匹配，单改正字法的请求不匹配。现有证据确认首次提交包含两项改动，未能确定当时默认下拉框收到的具体手势。
- 本次未改产品代码或正在使用的样例项目。远端 CI 待验，D08／D09 继续保留。
