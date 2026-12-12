---
title: 1d-5 操作历史面板与跳回 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-12
source_of_truth: desktop-operation-history-spec
---

# Design — 1d-5 操作历史面板与跳回（待确认）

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
- `operationContract.ts` 中 `notes.editUnits` 有历史，通用 `notes.create/update/delete` 为 clear，`historyInvalidation.ts` 对这三项返回 null，普通路径会清本会话所有栈。沿[备注方案](../../plans/desktop-note-history-adaptation-2026-12-11.md)单独决策，改成 keep 前须有完整可逆步骤。
- 路线图仍列 D08/D09 验证收口中。1d-4 已合入，开工以实际退出证据为准。D11 的观察者、跨窗口通知与写权限由[查询协调](../desktop-query-execution/requirements.md)承接。

## 2. 写者摘要与目标

1. **读取**。新增 `history.readSummary(scopeId)`，一次同步读取同一会话的已提交历史。返回项目 ID、会话 ID、会话代次、范围、相关栈修订表、当前步骤及轻量行。范围选择覆盖项目、可用稿件及仍有可恢复步骤的软删稿件。只投影动作类型、对象标识／简名、共享范围及可判定的阻断原因，正文快照、文件路径与操作载荷留在主进程。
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
7. 放弃使用独立 `history.drop`，带方向、帧 ID、代次和精确修订，所有相关栈顶一致才移除共享帧，重算持有。只改变会话历史，丢回复重读核实。中间步受阻只能先处理后改或分段跳到阻断前。旧转写放弃入口同步校验所提示的那一帧，防止陈旧提示误删新栈顶。

## 4. 界面、写后刷新与落位

| 类别 | 文件（相对仓库根） | 职责 |
| --- | --- | --- |
| derived | `src/db/desktop/historyCommands.ts`、拟新增同目录 `historyJump.ts` | 摘要、路径与作用域校验、逐步执行。复用 sessionHistory 和 sessionEdit |
| actions | `src/db/desktop/{operationContract,desktopCall,editReceipts,client}.ts` | 严格入参、检查种类双向映射、校验全路径文件、一次回执及查证 |
| routing | `electron/{main,preload}.ts`、`src/desktop/projectReadHost.ts`、`src/DesktopApp.tsx` | 原生编辑菜单发送打开意图到当前窗口，限定有效项目和页面，保留原生编辑动作，卸载清监听 |
| routing | `src/pages/{DesktopDashboardPage,DesktopTranscriptionWorkspaceControls,DesktopTranscriptionWorkspacePage,DesktopTranscriptionLane}.tsx` | 页面入口与当前范围、已有离开流程、编辑槽释放和重读回调。页面只接线 |
| state / effect | 在 `src/pages/` 新增 `useDesktopOperationHistoryController.ts` | 读写互斥、确认、请求身份、拒绝迟到结果、查证与刷新。控制在 300 行和 12 个计数 hooks 内 |
| UI | 在 `src/pages/` 新增 `DesktopOperationHistoryPanel.tsx`，同步 `src/i18n/dictKeys.ts`、`src/i18n/dictionaries/{zh-CN,en-US}.ts` | 共用面板、键盘与焦点、领域动作标签，按 SessionEdit.kind 穷举 |

- 先走转写已有 oral.leave、draft.leave 和编辑槽释放，等待时间草稿及排队保存完成。取消留在原位。面板取数后才允许选目标，跳回在途禁用重入及重复快捷键。确认前可取消，已提交的请求不能靠关闭面板撤回。
- 成功发一次 `history.moved`，复用 `desktopQueryKeys.ts` 的会话失效，并重读当前稿件、媒体、选区、层及摘要。当前稿被撤销创建时返回可用项目视图，面板仍可重做。检查旧播放器、缓存和未完成编辑回调。刷新失败保留带版本的旧视图，只重读。
- 传输失败复用 client.receipted，已提交采用原结果，确认未提交才同号重试一次。仍未知时保留原请求供继续查证，阻止重复写入。切范围或会话后忽略迟到显示结果，原会话已提交的更新仍需使相关缓存失效。
- 入口拟用 `src/ai/config/featureFlags.ts` 中的 `desktopOperationHistoryV1Enabled`，默认关闭。关闭时隐藏新增入口，原快捷键、共享历史和数据保护继续生效。无新增格式决策，若需持久撤销另立 ADR。

## UI 精稿对照

- 设计状态：延期，当前仅有[交互提案](./requirements.md)，待用户确认。
- 设计依据：[设计正文](../../../../design/jieyu-paper/DESIGN.md) §5 桌面外壳、§6 键盘、§7 转写主工作区、§10.1 稿件生命周期。候选为首页与转写共用 ModalPanel，工具栏前段与编辑菜单同入口。
- 运行证据：主线 87858265f 已核现有转写单步路径，见[基线记录](./tasks.md)。首页、取消、草稿失败和菜单仍需实际走查，新增面板尚待实现。
- 变更与授权：入口、容器、共享跳回确认策略待定。确认后核实运行态及 Pixso 现行画板，补初始、双向、共享阻断、未知、刷新失败和窄窗稿，用户确认成稿后接 UI。
- 组件与变量：出稿时记录主组件 ID 和实际 token，复用公共按钮与焦点样式，可见边框至多两层。
- 清退与引用：本轮无新画板。采用时核对旧入口与入链，按 §10.1 处理。
- 结案：用户确认交互后恢复精稿工作。实现后单独验收中英、亮暗、焦点、错误与恢复。

## 5. 验证

按[任务清单](./tasks.md)逐批执行。大历史记录摘要体积、首开延迟、跳回耗时、主进程阻塞和回执大小，比较单步与长路径。重点检查候选整会话复制及逐步重定向反复扫描。出现瓶颈后再按测量结果缩小复制或遍历范围，保留单次提交语义。
