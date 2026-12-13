---
title: 桌面写入历史覆盖门禁 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-13
source_of_truth: desktop-history-coverage-spec
---

# Design — 桌面写入历史覆盖门禁

## 1. 成熟方案扫描 / Research

[调研与源码对照](../../plans/desktop-operation-history-coverage-research-2026-12-13.md)覆盖 Qt 命令栈、ProseMirror 的逆操作、Yjs 分组和 SQLite 变更跟踪。复用命令级回放和显式分组，保留手写 SessionEdit、领域事务和回执。SQL 行变化无法推断用户意图、共享范围或文件依赖，不据此生成逆操作，也不重建统一写入框架。沿用已有 fast-check。

## 2. 契约与执行边界

调研基线 95e2e235e 运行时枚举 257 个方法，keep 223、clear 33、replace-on-success 1。operationContract.test.ts 已核对方法全集和 clear 名单，新增方法必须登记，但未把每项登记与写后结果绑定。DesktopOperationHistoryPanel 根据 SessionEdit 的 kind 取 DictKey，类型检查能发现缺键，无法发现少记了一次已有类型的步骤。

沿用 operationContract.ts 的 spec 和 desktopCall.ts 的类型化处理器。分域拆开 keep，先用测试清单锁定现状，再迁移声明。策略只描述历史效果，异步协调和回执另按既有调用链验证。

| 声明 | 代表路径 | 要验证的结果 |
| --- | --- | --- |
| read | project.get、history.readSummary | 纯查询。在独立测试连接限制 SQL 写入后走真实查询，核对历史及业务状态。导出、临时授权等副作用另列。 |
| undoable | units.setSkipProcessing、project.metadata.update | 首次有效独立编辑产生正确步骤。共享、合组、修订和复合命令按下节验。 |
| replace-on-success | units.updateText | 保留专有返回形状和 remember 分支，纳入可撤销测试。 |
| clear | notes.update、analysis.apply | 成功且实际影响回放才按宿主截断。核对保留后缀、共享依赖和无关稿件。 |
| preserve | 仅限逐项批准的独立写入，当前未预批任何方法 | 登记理由及回放保护。先建含 redo 的历史，验证写入生效、旧历史仍可用。 |
| history | history.jump、assets.purge、取消换源对齐 | 逐项声明移动、丢弃或定向移除哪些帧。验证其他帧和共享栈的一致性。 |

units.reorder 仅兼容旧回执，新写拒绝，单列兼容测试。上表仅作迁移示例，现有 clear 也须复查；逐项按处理器和真实结果归类。禁止默认将未审方法归为 read 或 preserve。测试登记独立于生产声明，以方法名为键，按类型约束策略与用例，CI 比对全集、执行对应场景。只读场景同样要有有效输入，防止把新写入改标 read 逃过检查。

## 3. 验证矩阵

- 测试复用现有 SQLite 项目、callDesktopSession、history.state 与业务读取。用例给出输入、预期种类和范围、业务前后值，公共断言负责实际调用、回读及撤销重做。预期范围来自夹具，避免用被测实现推导期望。事务提交后比较 frameId、scopeIds、revision、两栈和适用的 operationIds，核对摘要与无关范围。撤销、重做后重查业务字段，允许单调修订继续增长。
- 独立首写验证新帧；同组正文保持原帧且累积操作 ID。保存对齐可修订已有帧或缺帧时新建，完成对齐会替换临时帧。无变化、重复回执、失败与回滚分别验，避免把每次成功返回都算成新步骤。共享编辑后另验旧 redo 分支联动失效。
- externallyCoordinated 的 10 个方法仍经 desktop:call、runContract 和参数检查，外层事务由各自路径协调。对涉及异步的写入在真实提交点与等待结束后核对，覆盖等待中新增编辑、换会话、失败或结果未知。禁止直接给异步处理器套同步 clear 分支。独立 IPC、后台写者和渲染本地状态另盘点，仅把确实改变持久项目内容的旁路纳入写者验收。
- 复用 CI 的 typecheck 和 test:vitest。测试能约束已登记的输入分支，无法自动证明所有参数组合或契约外写者完整覆盖。新增操作评审需复核真实副作用及例外依据。

- 在同一隔离连接上包围实际调用取 total_changes() 差值。read 必须零写入且历史不变。成功独立 undoable 有行变化却无新帧时默认失败。合组、修订、纯回执写入等须由对应分支的独立断言证明。回滚也可能增加计数，其他连接和文件变更可能不计数，仍要独立回读、重开验证持久结果。不能用处理器自报的无变化跳过检查。
- 在代码里登记写者与入口映射，检查未登记的持久化旁路。CI 对比基线与[批准记录要求](../../../adr/0183-desktop-write-history-coverage.md)，拒绝缺场景、空测试或未获准的放宽。逐域迁移期间待迁项显式列出，禁止新增 keep。

## 4. 实施接口与提交顺序

以下文件无目录时相对 src/db/desktop。沿用 ADR-0183。自动化覆盖已提交步骤的展示、登记遗漏检查和回放验证。每种业务修改仍由领域代码生成正逆数据。CI 发现漏记会阻止合并，不能声称生产运行时能自动识别所有漏记。

| 职责 | 落位和接口 | 必须保持的边界 |
| --- | --- | --- |
| routing | operationContract.ts 的 UndoPolicy、spec 和 desktopCall.ts 的 operationHandlers、EDIT_METHODS、runContract | 逐域替换 keep，保持输入、返回和已有回执种类兼容。externallyCoordinated 与历史策略正交。先校验身份、同号载荷及 viewScope，保留现有作用域内外查证路径 |
| actions | 各方法对应的 run 及其调用的领域写函数，exchange.* 在 exchangeCommands.ts。沿用 sessionEdit.ts、layerHistory.ts、manuscriptCreationHistory.ts、projectAssetHistory.ts | 每个有效意图只有一个记步点。复用已有 kind，缺失时同步补 SessionEdit 联合、前后态检查、正逆分派、文件持有、两种语言动作名和面板测试。组合修改在外层保留一次记步，内部子步骤不得重复登记 |
| state | sessionHistory.ts、editReceipts.ts、historyCommands.ts | 在 withHistoryTransaction 内先取真实前态和引用，再写业务、重查后态，登记候选及回执，提交后发布。抛错穿透外层，禁止提交后补帧。重试读取首次结果，不重新登记。撤销仅恢复本意图拥有的字段，后改冲突先拒绝 |
| derived | historyInvalidation.ts、sourceAlignmentOperations.ts、historyJump.ts | clear 迁出时同步调整 ClearMethod、独立清单和 sourceEditScopes，保留待对齐保护。用编辑前后引用并集确定参与范围，回放前逐栈核身份和版本。摘要只读已提交历史 |
| effect | projectAssetPurge.ts、projectCenterAccess.ts、projectSession.ts 及异步处理器 | 等待文件或模型期间不持同步事务。准备、外部效果、最终确认分别核对。重取会话、对象版本及文件身份。已发生的文件变化按真实意图状态查证，不靠回滚 SQL 宣称文件已恢复 |

**测试登记**放在拟新增的 historyCoverage.cases.ts，以 DesktopOperations 的键做穷尽类型约束，各域用同目录 historyCoverage.<域>.ts 提供非空场景组。沿用 operationContract.test.ts 原有名单作为独立对照。每个登记含 method、branch、entry、writer、expectedPolicy、status、decisionId（适用时）和场景。唯一键为 method＋branch＋entry。契约外用稳定入口名和动作代替 method。状态分待迁移、验证通过、批准例外，批准例外仍运行场景。按真实行为拆开同方法不同分支，生产仍只有一个声明。若同一方法存在两种实质写入效果，先在处理器内显式分派并穷举分支，逐支绑定预期，不能用宽松声明吞掉写入。

**公共执行器**放在 historyCoverage.test.ts。runCase 按以下接口调用，夹具复用 sessionHistory.test.ts 和 projectAssetPurge.test.ts 的合成项目创建及清理方式。

1. arrange 返回独立临时目录、写者会话、合法输入、预置数据与手写期望。先建项目、甲乙和无关丙的历史，按分支留 redo。readBusiness 通过领域读接口或独立 SQL 投影身份、值、顺序、引用和文件摘要。将版本、时间戳与业务值分开断言。
2. invoke 默认走 callDesktopSession，文件验证入口走 callDesktopSessionWithVerifiedFiles。入口用例必须实际到达目标写者。执行前后分别取业务投影、历史摘要和已提交双栈，写入计数只包围目标调用。异步交错单独跑，不能把另一操作的计数算给目标。
3. assertEffect 检查独立预期的业务差异、kind、frameId、参与集合、revision、redo、回执和无关数据。可撤销项经真实命令做 A→B→A→B，再以同夹具独立验双向 jump。分别在编辑、撤销、重做终点关闭重开新会话查库与文件，不要求跨重启恢复栈。保留项在旧 undo 与 redo 两侧都插入并回放，核其变化仍存在。中断或移除项逐个比较幸存帧 ID 和可回放性。
4. 每个方法必须有有效路径。按能力展开无变化、非法或陈旧、首次修改后异常、同号同载荷、同号异载荷、提交后丢回复、范围内外入口。无回执协议的入口验证实际重试语义。无变化可有单独回执，禁止借此改业务或栈。失败检查业务、回执、栈和持有，无需 total_changes 回零。缺少某分支须在登记中写明不适用依据。
5. 共享操作后在乙追加编辑，甲跳回必须完整拒绝，乙撤销后重试成功。改丙不阻断。撤销后在甲分叉，共享 redo 各处一致退出。跨宿主失效移除整步，保留无关步骤。以独立投影验证，禁止调用生产范围解析器生成预期。

## 5. 入口到写者的登记

| 入口与文件 | 真实提交点及必须拆开的路径 |
| --- | --- |
| electron/main.ts 的 desktop:call、client.ts、自动保存和关窗刷新 | 普通与 viewScope、已验证文件和回执重投分别走查。正文记步仅由专用 remember 负责。关窗取消、保存失败及显式丢弃核草稿和正文 |
| desktopCall.ts 的十个外部协调方法 | assets.inspect、assets.preview 验授权与迟到结果。assets.import、assets.reconnect、recordings.attach、recordings.detach 分别核文件发布和链接。recordings.transcribe 在识别后再核目标，写已有段与新建段分别验证。assets.purge、media.finishCleanup、attachments.finishCleanup 分别核已完成、失败和未知 |
| electron/projectCentersIpc.ts → src/desktop/projectCenterHost.ts → projectCenterAccess.ts | restore-item 和 purge-item 按资料、稿件及实际支持类型分开。已打开会话验证候选发布，独立连接验证重开结果且不触碰别的项目。relocate、恢复副本和打开副本核原项目不变 |
| projectSession.ts → sweepExpiredProjectAssets → purgeProjectAsset | 与桌面手动和项目中心共用清除用例，三条路由分别测。未到期自动跳过，已确认手动清除不套自动等待期。共享字节、独占文件、切会话和结果未知逐项查证 |
| electron/main.ts 的 source-alignment-complete-with-backup、取消及恢复 | completeSourceAlignmentWithBackup 验备份失败、豁免、等待中后改、完成替换帧。恢复副本不改源库，取消不得伪报已提交操作失败 |
| electron/main.ts 的 import-recording、transcribe-project、取消，electron/projectAssetIpc.ts | copyRecordingIntoProject 的复制与后续关联分测，取消和失败查残留。transcribeProject 的任务、候选和正式采纳分测，晚到结果不得覆盖新正文 |
| electron/projectCreationIpc.ts、main.ts 的 open-exchange-copy、备份恢复与会话打开关闭 | 新项目发布、恢复记录、已有项目启动清理、独立副本分开。核目标身份、原库、重试去重及旧会话退出，禁止为新库伪造原会话步骤 |
| electron/videoProxyIpc.ts、videoExchangeIpc.ts、workspaceViewIpc.ts、src/desktop/recentProjectsHost.ts | 区分项目文件、外部输出、缓存和 userData。逐动作验生成、定位、取消、移除或偏好落盘。以主进程实际注册和构建可达性区分产品与测试入口 |
| CLI、AI、后台任务和新增 IPC | 枚举打包入口、注册器与启动回调，追到已登记写者就复用业务用例并补路由测试。未接入的能力不计通过。独立连接、直接文件发布或新写者单列，不因缺少 desktop:call 而排除 |

## 6. CI 与迁移期间的保护

- 拟新增 scripts/check-desktop-history-coverage.mjs，由 package.json 的 check:desktop-history-coverage 和 .github/workflows/ci.yml 的 quality 调用。复用仓库 TypeScript AST 检查模式。扫描 electron、src/desktop 和 src/db/desktop 的 IPC 注册、命令表、项目连接、事务、SQL 执行和文件发布调用，记录相对路径、所属符号和动作。动态注册逐个展开，无法静态解析时列为待核并要求显式映射。测试、脚本、迁移与产品分列。新增根入口或写点缺映射时报文件、符号和缺项。静态扫描不保证发现所有间接调用。
- 拟用 scripts/desktop-history-coverage.json 保存版本化入口映射、待迁键及决定记录。以 PR 基点或 push 前 SHA 对比，首次引入按冻结提交重建旧契约集合，只允许既有方法待迁。缺基点时取完整历史后重试，仍缺则报错。新增 keep、待迁扩张、场景删除、跳过、策略放宽及保护断言删除须检出。决定绑定编号、旧新规则、入口和分支、理由、对话日期与验证证据，超范围拒绝。重命名提供旧新键及等价场景。语义削弱需人工看差异，脚本不能认证授权。
- 沿用 typecheck 和 test:vitest。由公共执行器生成每个键的测试，记录成功完成调用、业务回读及适用回放的键，与独立预期集合双向比对，重复、空组、未执行或只跑失败输入均失败。输出逐域验证、待迁、例外明细。新增方法当次交齐场景。迁移只缩减待迁名单，最终禁止 keep 及待迁项。对受保护用例按场景键比较断言和公共执行器调用，删除、改成 skip 或移除整文件时要求等价迁移证据或决定记录。quality 显式执行 historyCoverage.test.ts，禁止无测试成功，避免只依赖通配发现。保护脚本自身和 CI 接线改动纳入评审。

## UI 精稿对照

2026-12-13 首批落地：scripts/desktop-history-coverage.json 保存独立方法／场景登记，check:desktop-history-coverage 从冻结提交重建候选写点并检查新增差异，接入本地入口及 quality。公共执行器强制只读零写、独立编辑记步及场景完成集合；正文与共享场景另外验证回放。现有候选点和其余方法显式待迁，静态扫描不能证明间接调用与全部分支已覆盖，完整性仍按 tasks 分域收证。

首批仅改数据层、测试和检查脚本，沿用既有面板。涉及新增不可逆提示时，按现行桌面运行态和 design/jieyu-paper/DESIGN.md §10.1 的稿件流程先确认精稿，再实施并验收。
