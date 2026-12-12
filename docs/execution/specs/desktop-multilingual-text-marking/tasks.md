---
title: 1d-4 多语言文本标记 tasks
doc_type: execution-spec-tasks
status: proposed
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
- [x] 当前区间统一表＋关系化旧依据的候选DDL、引用、移除保护、安全整数与候选全schema摘要有可复跑探针。见[技术合同](../../plans/desktop-multilingual-text-contract-2026-12-12.md)，仅验证设计实验，未替代生产服务验收。
- [x] 用户确认按需显示语言详情；首版外观已按用户纠正撤回；以当前Electron实跑为依据修订18张静态精稿（含审查补入的拆分、只读详情、flag关闭）并导图检查，节点与失败／未知／键盘／窄窗规则见[design](./design.md#ui-精稿对照)。
- [ ] 用户确认本次技术合同、实施Plan与Pixso精稿；本轮授权仅技术／精稿，不以规划完成视为产品实施授权。
- [ ] 确认后从届时主线重核候选DDL与编号，接受正式格式ADR、完整表集和freeze摘要；不预占48，不提前改生产schema或flag。

## 领域与UI交付（未实施）

- [ ] A 格式：安全修订、草稿完整基准5列、两张语言表及同层复合外键／所有权级联；稳定打开／导入校验、完整载荷与坏包拒绝；注册业务入口验证，失败保源。
- [ ] B 身份：共用unitTextIdentity，正文／四附着对象及撤销首建保留存活空槽位；读回完成度不按行存在计算，清空→撤销→重做→再输入保持ID。
- [ ] B 草稿：units.prepareTextEdit显式准备空身份，不用全项目空基准；textSave put/read/carry/finish及IPC／client完整保存原基准，落盘A→B→A及同ID恢复拒旧，保rawInput；无关自动保存不误拒。
- [ ] C 层集合：多语言及无ISO语言、默认、逐语正字法、原子改默认／移除；显式及依据引用阻断，方言／土语／bridge重核，后改拒绝。
- [ ] C 范围：选区标记／清除、基准／replacement、正文／范围／依据同事务；无重叠、UTF-16和新写字素；语言独立修改、空操作及重复回执的版本行为。
- [ ] C 映射：可信位置、边界插入、纯删除、重复词／无坐标、组合附标／ZWJ、IME；只复核受影响部分，局部修复／明确随默认，保留其他pending。
- [ ] D 历史：多个步骤连续undo/redo、后改阻断、新增关联、恢复同一ID拒旧草稿、空槽位出现又消失；回执未知／重试不重复压栈。
- [ ] D 结构：拆合／跨层迁移、fingerprint、预览后改、取消零写；同时保1d-3记录、备注、录音；缺目标语言成员先处理。
- [ ] D 宿主：layerHosts.countRemoved、layerHistory.stranded及layerMetadata.used的关联文本共用真实载荷谓词；纯空行不挡，有正文／附着内容／草稿仍挡；移除关系清空槽，历史恢复宿主／身份并领新修订；结构迁移不把纯空目标槽误当真实内容冲突，唯一性和备份行数保持原语义。
- [ ] D 永久删稿：manuscriptPurge含confirmed／pending／依据；验证两级CASCADE在COMMIT成功、故障全回滚、保他稿并重开；所有可逆结构删除先捕获新表快照。
- [ ] D 形式对照：语言-only使unitFormEdits旧修订拒绝，保未提交文字重读确认；形式更新对旧语言基准反向同样验证。
- [ ] E 互通：完整包、单稿包及当前每日备份；新表子集与成员／正字法闭包、旧依据引用、多行原版本及项目原计数器恢复（可大于max，不得小于任何行）、草稿有效／失配状态；既有项目导入强制review，进程重开及坏包保源。
- [ ] E 入口：Enter／段落创建、模型采纳、录音目标、分析恢复、外来导入均接身份与统一写路径；新建沿默认，覆盖映射不漏。
- [ ] F UI：接当前层属性常规页内语言成员、正文／纯文本／对读右键选区和标准模态复核；state/routing下沉controller；只读、保留态、焦点返回及草稿保护。
- [ ] F 失败：加载／无选区／成员不足、保存失败、未知回执、会话／正文／层变动失效；用户可恢复，未确认结果不显示已保存。
- [ ] G 消费：统一confirmed／implicit／pending投影，纯正文查询仍可用；任何实际声明语种的文本消费不把pending当确定，不扩展自动语种识别。
- [ ] G 交付：注册默认false新UI风险flag并核两态；关闭仍保护已有范围、可达pending读回及修复；双语字典及使用说明同步。

## 实施退出门

- [ ] typecheck及design指定定向Vitest，新增identity／language领域与controller用例；注册业务入口写入、重查、关闭重开。SQL探针不能替代业务测试。
- [ ] check:changed、architecture-guard、desktop-selectors、docs-governance、dev-agent-workflow-verify和Agent smoke／触及AI配置则full。
- [ ] 中英、亮暗、窄窗、键盘、真实IME的隐藏Electron定向流程；开关两态、取消／失败／未知，主线完整desktop-flow及仍有效Chromium门。
- [ ] 不同分段规则替身验证既存端点打开／导入，新增端点仍验当次字素；长段／大稿批量范围读与历史性能。
- [ ] 按[销账账本](../../governance/project-workspace-forwarded-scope.md)核D08/D09及原路线图具名细项；不勾其他第二程或1d-5。
- [ ] 提交附真实检查结果；默认放量另核。全部任务通过后按ADR-0051删除本目录；提案转正式ADR后删技术计划，不保双份合同。

## 本轮准入验证（2026-12-12）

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
