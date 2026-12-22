---
title: 1d-5 操作历史面板与跳回 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-21
source_of_truth: desktop-operation-history-spec
---

# Design — 1d-5 操作历史面板与跳回

## 1. 成熟方案扫描 / Research

- [Audacity 历史窗口](https://manual.audacityteam.org/man/undo_redo_and_history.html)按会话展示可往返的动作，关闭项目释放撤销历史。借用顺序列表及会话边界，文件释放仍服从解语保留规则。
- [Qt QUndoView](https://doc.qt.io/qt-6/qundoview.html)展示初始项、已执行命令与当前栈，选择操作可双向移动。借用“回到操作后”的交互，解语用稳定 ID 指向目标，键盘浏览和执行分开。
- [SQLite 保存点](https://www.sqlite.org/lang_savepoint.html)允许外层回滚已释放的内层保存点。[better-sqlite3 事务](https://github.com/wiselibs/better-sqlite3/blob/v13.2.0/docs/api.md#transactionfunction---function)中嵌套事务使用保存点，异步探测必须在同步事务外完成，异常传出最外层。
- **选择复用并扩展**现有会话历史。多次 IPC 会让前几步先提交，单纯按数组下标容易误选重做分支，全项目快照无法保留其他稿件的独立修改。复用已有关联、代际和文件持有规则，无新增库或持久表，依 [ADR-0154](../../../adr/0154-workspace-foundation-format-and-coordination.md)沿用格式。

### 1.1 主线事实（2026-12-12，87858265f）

- `src/db/desktop/sessionHistory.ts` 已有稳定 frameId、每范围 revision、跨栈同一帧、合组、重做分支同步失效及首次写时复制候选。外层提交成功后才同步发布，历史首次写会复制整个会话。
- `historyCommands.ts` 的 `history.state/undo/redo` 可读一个范围、校验各参与栈顶、移动一步并重定向基准。单步结果包含历史列表，若逐步复用完整命令，回执和列表开销随路径增长。
- 首页 `useDesktopDashboardController.ts` 按焦点选择范围，分别读取参与历史。转写 `DesktopTranscriptionLane.tsx` 先离开编辑、清当前编辑槽，再由 `desktopTranscriptionEdgeActions.ts` 经 `units.undo/redo` 操作。待对齐栏与视频快捷撤销也消费既有接口，保持返回形状。
- `desktopCall.ts` 对同步命令已包 `withHistoryTransaction`。主进程 `callDesktopSessionWithVerifiedFiles` 目前按单步取换源目标。附件清扫读取已提交历史。待对齐的 `sourceAlignment` 只能取消，已完成的组合步骤可以撤销。

### 1.2 P0 清栈操作逐项策略

主线 `desktopOperations` 运行时共 69 项 clear。56 项固定返回 null，另有 `manuscripts.retime` 用 manuscriptId 但失效函数读 id，正常入参也落到全会话。exchange.importFile 按有无 configuration 返回空范围或 null。其余 11 项返回空范围或按关联稿件定位。下表是拟实施策略，逐项处理及事务验收见[任务 P0](./tasks.md#p0-进入条件与既有缺口)。
同步路径在 `withHistoryTransaction` 内修改候选，保留提交后发布。外部清理路径的 `finish` 会把 Promise 正常返回当作成功，即使结果是 failed、unknown 或 cleanup_unknown。应按实际结果及依赖处理，避免无条件清栈。
**保留**表示对当前项目与稿件历史无直接改动，仍验领域后改及引用保护。**局部中断**仅截断实际受影响的范围，显示原因。**记步**复用已有回放或由所属域补齐前后态、回执和后改保护，补齐前按指定范围中断。单独的词条、分析版本及 AI 批量撤销沿原排期。

| 操作 | P0 处理及范围 |
| --- | --- |
| `media.create`、`manuscripts.create`、`exchange.importFile` | 保留已有范围。新建／导入只增加对象，导入缺配置失败也须保留历史。 |
| `media.showReminder`、`manuscripts.showReminder` | 保留。只记录提醒，验证后续回放不覆盖保留期限。 |
| `media.delete`、`media.restoreRegistered`、`media.reregister` | 局部中断。按媒体身份及变更前后引用定位受影响稿件和资料，重登记兼查路径。 |
| `media.finishCleanup`、`attachments.finishCleanup` | 保留。历史持有时拦截清理，确认清除的文件应已无可回放依赖。异步返回状态逐项验。 |
| `manuscripts.delete`、`manuscripts.restore` | 目标稿局部中断，保留已删除中心恢复路径。与资料软删、撤销配置创建分别验。 |
| `manuscripts.retime` | 记步。沿用已有 retime 帧，按 manuscriptId 核前后时间基准；连续回放未通过前只中断目标稿。 |
| `manuscripts.purge` | 局部中断。移除被清稿件及其依赖，保留其他稿件独立操作。 |
| `catalog.ensureProjectDefinition`、`orthographies.create`、`bridges.create` | 保留。新增定义与重复确保不改旧绑定。 |
| `catalog.updateLanguage`、`orthographies.update`、`bridges.update` | 局部中断。只处理引用变更定义且旧帧已无法安全回放的项目／稿件。 |
| `lexicon.saveEntry`、`lexicon.removeSense`、`notes.saveLexeme` | 词条域处理。独立词条修改保留项目／稿件栈，实改稿件引用时仅中断引用所属稿。 |
| `lexicon.linkSense`、`lexicon.replaceTokenLink`、`lexicon.clearTokenLink`、`lexicon.createLinkedEntry` | 局部中断。按关联目标定位稿件，纯词条内关联保留稿件栈。新增词条并绑定须核两端。 |
| `notes.create`、`notes.update`、`notes.delete` | 按[备注方案](../../plans/desktop-note-history-adaptation-2026-12-11.md)定位真实宿主，修改／删除前读取目标。先落项目或所属稿件局部中断。 |
| `modelRuns.start`、`modelRuns.finish`、`modelRuns.preview`、`modelRuns.abandon`、`modelRuns.interrupt`、`modelRuns.stopManuscript`、`modelRuns.stopRecording` | 保留。任务及候选变动单独检查生命周期和候选引用。 |
| `modelRuns.accept` | 局部中断。由 runId 解析实际写入层及稿件，核实采纳写入后生效。 |
| `customFields.createDefinition`、`customFields.addOption`、`customFields.updateOptionLabel`、`customFields.importDefinition` | 保留。新增或展示变更须验旧值仍合法，导入涉及已有值迁移时按迁移处理。 |
| `customFields.updateDefinition`、`customFields.migrateDefinition`、`customFields.purgeDefinition` | 局部中断。取变更前后受影响的宿主及历史引用，验证约束与旧值。 |
| `customFields.setUnitValue`、`customFields.removeUnitValue`、`customFields.setValue`、`customFields.removeValue` | 局部中断。按 unitId 或 targetType／targetId 定位实际宿主，词条等独立宿主保留稿件栈。项目、稿件字段校验后重复写入相同值不递增元数据修订，避免保留的历史失效。 |
| `sources.create`、`sources.patch`、`bibliography.patch`、`conversations.create`、`conversations.patch`、`messages.append`、`messages.update`、`messages.clear` | 保留。只改变来源、文献、对话或消息自身。重点回归发送消息和清空对话。 |
| `sources.redeliver`、`bibliography.redeliver`、`conversations.redeliver` | 保留。恢复投递不能再次截断历史。 |
| `analysis.submit` | 保留。仅存候选，验证后续回放的引用保护。 |
| `analysis.apply`、`analysis.segmentWords`、`analysis.segmentMorphemes`、`analysis.import`、`analysis.split`、`analysis.merge` | 局部中断。由 unitId 定位稿件，仅正式分析图或投影实际改变时生效，保留其他稿件。 |
| `analysis.accept`、`analysis.restore` | 局部中断。由 candidateId 反查语段和稿件，核实正式分析落库。 |

## 2. 写者摘要与目标

1. **读取**。新增 `history.readSummary(scopeId)`，一次同步读取同一会话的已提交历史。返回项目 ID、会话 ID、会话代次、范围、相关栈修订表、当前步骤及轻量行。范围选择覆盖项目、可用稿件及仍有可恢复步骤的软删稿件。只投影动作类型、对象标识／简名、共享范围、历史中断原因及可判定的阻断原因，正文快照、文件路径与操作载荷留在主进程。
2. **版本**。项目栈与稿件栈各有独立修订，摘要携带本范围及行所涉及的所有范围修订。概览的 revision 是内容摘要，仅作展示比对。写入只传本范围和实际路径涉及的范围修订，主进程重算集合并严格比对，拒绝缺项、多项、旧会话与旧修订。读取时不创建空栈。
3. **目标**。顺序为起点、undo 正序、redo 倒序。当前位置是 undo 栈顶或起点。目标用 `initial` 或 `after(frameId)`。只在主进程按稳定身份找位置，向后撤销到目标上方为止，向前重做到包含目标。当前行无操作，找不到的目标要求刷新，绝不自动改选同一行号。
4. **路径**。新增 `history.jump`，沿用会话参数，提交代次、scopeId、目标、revisions 与 operationId。客户端只从行推导影响范围、步数和确认文案。主进程从选中范围单向取路径，每步在所有参与范围须为同方向栈顶。若乙稿另有后改，指出共享帧和乙稿，不追加乙稿的独立步骤。

## 3. 一次跳回的执行顺序

1. 复用 `desktop:call` 写屏障、契约校验及 [ADR-0129](../../../adr/0129-edit-receipts-and-undo-guard.md) 回执查重。已提交的同号同载荷优先返回原结果，即使旧目标已移走。异载荷拒绝，禁止借转写 viewScope 缩小历史范围。
2. 事务前只读解析路径。按方向收集每次 attachMedia、detachMedia、sourceAlignmentComplete 会恢复的源，包含中间源。复用持有、文件校验、时长探测、文件戳与 finally 释放。探测期间切会话、同会话重连、历史或来源改变则终止。无媒体路径跳过探测。
3. 在 `callDesktopSession → withHistoryTransaction → runContract → withEditReceipt` 内重新核对请求和已核验路径。首次写取得候选后，按 ID 在候选中逐步取帧，禁止把事务前的可变帧引用交给回放。入口修订只比一次，后续按候选当前修订与各栈顶校验。
4. 从 `replaySessionHistory` 提取单步执行部分，单步和跳回复用。每步核范围及当前领域前后态，调用 `applyUndo/applyRedo`，再 `moveHistoryFrame` 和重定向元数据、资料、稿件代际。重做可换 edit，保留 frameId。每步只执行一次，所有受影响栈同步移动。待对齐守卫逐步生效，遵循 [ADR-0173](../../../adr/0173-workspace-source-alignment-state.md)。
5. 任一拒绝抛出到外层，候选、代际与待清扫标志一并丢弃。事务回滚后在 IPC 边界把已知业务阻断转换为可传输的原因、frameId 和 scopeId，保留未知异常的查证路径。禁止在事务内捕获后返回成功或靠解析本地化报错定位。
6. 成功只写一条 historyJump 回执，保存目标、移动数与结果修订。外层提交后发布候选，再按现有顺序清扫。若提交后进程崩溃，重开读数据库结果，会话栈可丢失。禁止从回执重建会话历史。
7. 显式放弃走独立 `history.drop`，带方向、帧 ID、代次和精确修订，所有相关栈顶一致才移除共享帧，重算持有。只改变会话历史，丢回复重读核实。旧转写放弃入口同步校验所提示的那一帧，防止陈旧提示误删新栈顶。
8. 业务阻断时主进程返回首个阻断帧和可走步数。撤销受阻时安全目标为该帧执行后，重做受阻时为其前一个状态。以上均按原请求范围计算。原请求完全回滚，用户点击「跳到阻断前」后才以新 operationId 和原修订子集发起独立 jump，重验整条短路径。零步只提供查看相关历史，过期先刷新，技术故障及结果未知只走原请求恢复。

## 4. 界面、写后刷新与落位

| 类别 | 文件（相对仓库根） | 职责 |
| --- | --- | --- |
| derived | `src/db/desktop/historyCommands.ts`、同目录 `historyJump.ts` | 摘要、路径与作用域校验、逐步执行。复用 sessionHistory 和 sessionEdit |
| actions | `src/db/desktop/{operationContract,desktopCall,editReceipts,client}.ts` | 严格入参、检查种类双向映射、校验全路径文件、一次回执及查证 |
| routing | `electron/{main,preload}.ts`、`src/desktop/projectReadHost.ts`、`src/pages/DesktopHistoryEntry.tsx` | 原生编辑菜单发送打开意图到当前窗口，限定有效项目和页面，保留原生编辑动作，卸载清监听 |
| routing | `src/pages/{DesktopDashboardPage,DesktopTranscriptionFeedback,DesktopTranscriptionWorkspacePage,DesktopTranscriptionLane}.tsx` | 页面入口与当前范围、已有离开流程、编辑槽释放和重读回调。页面只接线 |
| state / derived / effect | `src/hooks/desktop/useDesktopHistorySummary.ts` | 范围、版本、取数、丢弃迟到响应、刷新与失败保留。预计 ≤150 行、≤6 个计数 hooks |
| actions / routing | `src/hooks/desktop/useDesktopHistoryJump.ts` | 确认、写锁、请求身份、jump／drop 和查证。提交后通知失效并调用摘要刷新。预计 ≤200 行、≤8 个计数 hooks |
| UI | 在 `src/pages/` 新增 `DesktopOperationHistoryPanel.tsx`，同步 `src/i18n/dictKeys.ts`、`src/i18n/dictionaries/{zh-CN,en-US}.ts` | 共用面板、键盘与焦点、领域动作标签，按 SessionEdit.kind 穷举 |

- 先走转写已有 oral.leave、draft.leave 和编辑槽释放，等待时间草稿及排队保存完成。取消留在原位。面板取数后才允许选目标，跳回在途禁用重入及重复快捷键。确认前可取消，已提交的请求不能靠关闭面板撤回。
- 成功发一次 `history.moved`，复用 `desktopQueryKeys.ts` 的会话失效，并重读当前稿件、媒体、选区、层及摘要。从首页进入的当前稿被撤销创建时，仅当该稿已删除且首项是可重做的创建时，显示首个可用稿或空视图。保留原查询键和面板范围，重做时重读原稿。带层定位的失效链接仍报错。检查旧播放器、缓存和未完成编辑回调。刷新失败保留带版本的旧视图，只重读。
- 传输失败复用 client.receipted，已提交采用原结果，确认未提交才同号重试一次。仍未知时保留原请求供继续查证，阻止重复写入。切范围或会话后忽略迟到显示结果，原会话已提交的更新仍需使相关缓存失效。
- 入口使用 `src/ai/config/featureFlags.ts` 中的 `desktopOperationHistoryV1Enabled`，默认开启。设置 `VITE_DESKTOP_OPERATION_HISTORY_V1_ENABLED=false` 或 `0` 可关闭。关闭时隐藏新增入口，原快捷键、共享历史和数据保护继续生效。无新增格式决策，若需持久撤销另立 ADR。

## UI 精稿对照

- 设计状态：现行
- 设计依据：[设计正文](../../../../design/jieyu-paper/DESIGN.md) §5 桌面外壳、§6 键盘、§7 转写主工作区、§10.1 稿件生命周期。采用首页与转写共用 ModalPanel，项目与转写页顶部工具栏和编辑菜单共用历史面板。
- 运行证据：基线 f60e61584，入口走查见[任务记录](./tasks.md)。已有项目详情取消、保存、撤销、重做和转写工作区均用合成项目走查。本轮 Electron 已验证双入口、原生菜单回调、跨范围取消与阻断、单稿两向跳回和焦点返回。macOS 系统拼音、窗口原生组合键与故障恢复的验证边界见任务记录。
- 变更与授权：2026-12-20 用户确认采用[操作历史专项 04](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19:6184&item-id=404:2653)，对应手测 29、52、60。当时保留的右下角入口已由 2026-12-21 顶部方案取代，沿用编辑菜单和快捷键。当前位置、键盘焦点和可重做分别表达，方向键、Home 和 End 只移动焦点，按 Enter 或空格回到所选操作后。当前位置无写入。确认先聚焦取消，关闭归还入口。
- 组件与变量：沿用 ModalPanel、FormField、PanelButton、JieyuIcon、4:3 明暗色和正文、工具、时码字号。普通宽 536 px，窗宽不超过 960 px 用 416 px，视口两侧至少留 16 px，高度最多 85vh。标题至范围 16 px，范围与下拉框相隔 8 px。全栈从新到旧，预留全部状态标签和提示空间，超长列表与反馈文字内部滚动。读回时保留同范围行的布局高度，不复用旧身份文字。首次读到人物档案缺失时预留一行摘要高度。恢复权限后更长的内容在列表内滚动。切换范围重新测量。
- 清退与引用：294:475、294:487 的位置已被顶部方案取代，保留回转时钟。原 294:1 的面板示例由 404:2653 的六组状态接管，规格与设计台账只指向一套现行面板。
- 结案：第 5 批按已采用稿接入。合成项目实测和验收边界见[任务记录](./tasks.md)。沿用原开关、会话内存栈、请求回执和文件保留规则，未新增存储字段或操作。

### 第 5 批的摘要与权限

- 主进程在同一次 history.readSummary 中按当前档案读取显示字段。人物档案、会话人操作只传动作枚举、允许展示的化名和编号、变化区域及段号。缺少可用化名或受限时只列获准编号，无法确认身份时只列通用操作。变更授权后，撤销和重做两侧同时重新投影。对姓名和联系字段等规范化比较，拒绝与敏感值重合的显示名和编号。同会话收到外部变更时撤下旧摘要再读取，结果未知时保留原查证请求。禁止使用历史快照的实名、联系方式、授权说明、备注或证明文件名构造文案。
- 一次保存只对应一行。按基本信息、语言经历、项目角色、授权记录、自定义字段的顺序汇总变化，再补充原件导入或证明关联动作。按当前根语段次序列出最多六个段号，更多或段号不全时只列总数，继承行不重复计数。资料沿用当前普通简名，路径、敏感资料、仍由证明历史持有的内容和相同字节副本不显示名称。
- 结果待核实或已提交待刷新时标注上次位置，暂时隐藏姓名、编号与资料简名。前者持原请求查回执，后者只刷新读取。跨范围确认、受阻后的安全前缀和失效栈顶二次确认沿用原合同。原件被引用时解释整次保存受保护，不能放弃此步。

## 5. 中断策略穷尽检查

从 desktopOperations 推导 clear 方法联合。prepareHistoryInterruption 使用穷尽分支，显式列出 8 个 analysis 和 5 个 lexicon 方法，按 unitId、candidateId、词条链接等复用解析。保留未知方法拒绝和原有 clear 独立清单。区分合法无宿主与缺少必需目标。sourceEditScopes 负责换源保护，单独验证。

链接按业务层的词或语素目标定位稿件。无链接保存词条没有稿件宿主。实际变化仍按写前、写后结果判断。此片保持 SessionEdit 与事务边界不变。拆分 keep、全量写者审计及回放门禁见[独立规格](../desktop-history-coverage/design.md)，不阻塞本片。

## 2026-12-21　共享历史 1A 的回放边界

基于 be1d70221。DesktopHomePage 进入项目信息会卸载列表与旧键盘监听。首页路由内的 ProjectHistorySession 提供上下文并渲染工具栏与弹窗。useProjectHistoryController 处理项目页的 edgeKeyAction、作用范围校验、撤销与重做、回执查证和编辑器读回，转写工作区保留原有正文和编辑槽流程。新监听沿用已有键位映射和写入契约，不变更格式、默认开关和原生编辑菜单。

- 读栈后和提交前核对会话、页面、编辑状态及所有涉及范围的修订，复用 history.undo / history.redo。写结果未知保留原操作号和请求，inspectHistoryStep 只走 units.inspectEdit。确认后发布 history.moved，重读元数据并更新目录的加载代次。读回失败禁止编辑旧值，原页重试只读。
- historyJump 在写者进程比较已有快照。每帧只回传一个主要变更类别，优先语言档案、移除、登记，再看名称、说明、自定义字段及语言配置。该类别是导航摘要，不替代整帧影响范围。沿用已采用面板 404:2653 的行序与定位，悬停和键盘焦点复用下方提示区显示步数。
- [Apple 撤销指南](https://developer.apple.com/design/human-interface-guidelines/undo-and-redo)建议工具栏使用标准符号并反馈回放结果。[ArcGIS Pro](https://doc.esri.com/en/arcgis-pro/latest/get-started/quick-access-toolbar.html)的相邻下拉和 [Logic Pro](https://support.apple.com/guide/logicpro/undo-and-redo-edits-lgcp1dbd67ab/mac)的独立历史窗口供入口比较。解语需要保留范围切换、共享确认和查证。原混排候选 412:149477 不采用。用户在本机外观对照中选定 A。Pixso 有未同步提示，未把候选标为已采用。
- DesktopHistoryEntry 使用 IconTipButton 和 Undo2、Redo2、RotateCcwClock，三个独立按钮。首页与项目信息放在 DesktopPageHeader 内，转写放在播放和文稿操作栏末端。面板按会话挂载，撤销创建稿件时保留打开时的范围供重做。按钮可用性按两侧栈顶及相关范围同帧检查，写者再次校验。
- 转写的按钮和快捷键共用 useTranscriptionHistory，沿用时间草稿、正文和点标离开流程，明确传当前稿件 ID。写入进行中不重复提交，确认后读回期间至多保留一次新按键，只在同一会话、同一稿件且刷新成功后执行。丢回包只核实原操作，读回失败只重试刷新。放弃过期步骤也刷新栈状态。
