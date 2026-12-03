---
title: 1d-5 操作历史面板与跳回 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-03
source_of_truth: desktop-operation-history-spec
---

# Design — 1d-5（技术草案）

## 1. Research与当前事实

[Qt QUndoStack](https://doc.qt.io/qt-6.12/qundostack.html)参考命令历史／索引、组和状态展示；适配解语单写者及后改保护，不引Qt或新撤销库。[SQLite事务](https://www.sqlite.org/lang_transaction.html)只保证DB变化，不保证JS内存栈；需明确commit后发布。
现sessionEdit.ts Frame={edit}没有步骤ID，rememberSessionEdit每次push，redo新建frame；注释明确内存栈与sqlite提交非原子。[src/desktop/useDesktopDraftTimers.ts](../../../../src/desktop/useDesktopDraftTimers.ts)只负责500ms/5s保存，不能当E04分组已实现。
跨片新增基础按ADR-0153随实际领域先交，本片验收真实实现而非假定这些仍缺或都完成。反模式：数组位置当身份、UI循环多次IPC、stale自动弹栈、栈先变后外事务失败、只读拿持久回执拼会话历史。

## 2. 操作与历史归属候选

领域操作记录保持独立operationId及载荷digest；会话frame稳定frameId，不同重做的edit载荷可更新但不改身份；stack revision对新增／分组／drop／undo-redo／跳回均单调改变，收到旧快照拒绝执行。
项目、稿件和涉及词条的历史是同一操作的索引，不各复制反向命令；跨对象先核全部目标后改和权限。连续正文分组需编辑边界事件与会话group身份；保存回执各自保留，组保首次前态／最终后态，不能只按保存时间或同unit合组。
历史摘要由主进程给出项目身份／会话ID／项目修订、稳定frameId、操作类型／对象、当前位置和可执行原因，UI本地化标签不作为身份。初始状态作为明确目标，点击操作回该操作之后；无范围筛选语义侵入历史。

## 3. 多步事务与内存发布

先核目标frame／stack revision及所有相关历史，制作隔离候选栈／frame／代际重定向与持有文件集合；在一个外层事务依当前逐步状态执行纯DB反向／重做与最终回执，不直接循环调用会pop/push的现undoSessionEdit。
任一步触发[0129-edit-receipts-and-undo-guard.md](../../../adr/0129-edit-receipts-and-undo-guard.md) edit-stale，或DB／回执注错，外事务回滚，所有共享历史／清理标志未变。若候选算法需读先前修改，必须在同一事务内演算，不能预检后无条件执行。
commit后在同步无await段发布已准备的内存候选，再通知刷新／清理；响应丢失按原operationId查询，已提交重放不再移栈。若commit到内存发布间进程崩溃，会话栈丢失但提交结果保留；不声称跨DB／内存持久原子。
放弃栈顶独立显式动作、更新revision与文件持有；不自动删阻断步骤、不提供任意删中间步骤。永久清除先处理受保护历史，不能让下一次undo找不到字节。

## 4. D11移交查询协调

按[ADR-0154](../../../adr/0154-workspace-foundation-format-and-coordination.md)，writer/observer会话、项目提交通知、只读写拒绝和一致历史摘要归desktop-query-execution，独立退出，不阻本片。未有真实会话仍锁占用busy；本片只输出写者会话摘要，后续协调复用此接口，不重建历史基础。不从edit_receipts伪造观察者历史。

## 5. 落位、UI准入与证据

候选sessionHistory处理摘要／路由、sessionEdit保持或按职责拆反向执行，现editReceipts／operationContract及projectSession接跳回；前四片领域模块提供前后态与后改校验。UI controller仅state/routing，不在页面循环操作。
Pixso需项目与稿件切换、初始／当前／undo-redo侧、回到操作后、空／stale／丢回执状态，中英明暗窄窗与键盘回焦点；尚无本片新精稿，MCP读＋截图审阅后实施。
定向：`npx vitest run src/db/desktop/unitTextUndo.test.ts src/db/desktop/editReceipts.test.ts src/db/desktop/projectSession.test.ts src/db/desktop/layerStructure.test.ts src/db/desktop/projectRead.test.ts`；新增跨历史／分组／跳回纯DB注册入口测试同片补。
必须运行第N步stale、回执写失败、同号同载荷重放／换目标冲突、redo身份稳定、跨对象后改拒绝、IME/粘贴/500ms多保存不切组；写者会话摘要修订一致。
Electron 1d-5：项目资料＋两稿交叉编辑→历史回到操作后→跨对象同步→stale原栈保留→写者摘要同版本→关会话重开核结果；明确不测跨重启栈恢复。顺序／D10销账（D11移查询协调）见[队列](../../plans/解语-主路线图-master-roadmap-2026-06-01.md#项目工作区五片执行与销账)／[账本](../../governance/project-workspace-forwarded-scope.md)。
