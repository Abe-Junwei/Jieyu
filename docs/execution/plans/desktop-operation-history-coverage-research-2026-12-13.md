---
title: 桌面操作历史的自动登记与回放验证调研
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-12-13
source_of_truth: execution-plan
---

# 桌面操作历史的自动登记与回放验证调研

解语希望新增编辑能自动出现在操作历史中，并能正确撤销、重做和跨稿跳回。以下对照 Qt、ProseMirror、Yjs、VS Code、IntelliJ 和 SQLite，供 [1d-5 后续门禁设计](../specs/desktop-operation-history/design.md#5-新增写入的历史覆盖门禁拟议基线-95e2e235e) 取舍。

**自动化能覆盖多少，取决于编辑经过哪里，以及这一层知道什么。** 命令栈可以统一展示已提交的命令，结构化编辑步骤可以生成逆操作，共享对象模型可以捕获指定范围的变化。跨资源服务还要知道一次编辑涉及哪些资源。下面分别列出这些前提和可验证的失效条件。

## 1. Qt 让命令栈驱动历史面板

应用把操作封装成 QUndoCommand。向 QUndoStack 推入命令会执行其 redo，并在条件满足时尝试合并。QUndoView 直接展示栈上的命令，选择其他位置时通过 setIndex 连续撤销或重做。[QUndoStack](https://doc.qt.io/qt-6/qundostack.html#push) · [QUndoView](https://doc.qt.io/qt-6/qundoview.html#details) · [setIndex](https://doc.qt.io/qt-6/qundostack.html#setIndex)

命令作者负责实现正反操作。Qt 给出合并的等价条件，重做合并结果应等于依次执行两条命令，撤销应等于按相反顺序撤销两条命令。[QUndoCommand](https://doc.qt.io/qt-6/qundocommand.html#details) · [mergeWith](https://doc.qt.io/qt-6/qundocommand.html#mergeWith)

解语可直接从已提交的会话历史生成面板行。输入两次后，分别用合组和分组两种方式回放，比较初态与终态。避免把 Qt 的 push 执行语义套在已完成的数据库写入上，导致重复执行。多步跳回的原子性仍由解语的写者事务负责。[解语历史摘要](../../../src/db/desktop/historyJump.ts) · [写者事务](../../../src/db/desktop/desktopCall.ts)

## 2. ProseMirror 从编辑步骤推导逆操作

启用历史插件后，ProseMirror 的历史分支按步骤取得变更前的文档，调用该步骤的 invert 生成逆操作。分组考虑相邻性、时间和输入合成状态，closeHistory 可以显式结束分组。其自动化依赖每种编辑都能表达为有逆操作的步骤。[prosemirror-history 1.4.1，生成逆步骤](https://github.com/ProseMirror/prosemirror-history/blob/1.4.1/src/history.ts#L75-L100) · [分组与事务分派](https://github.com/ProseMirror/prosemirror-history/blob/1.4.1/src/history.ts#L239-L275) · [显式切组](https://github.com/ProseMirror/prosemirror-history/blob/1.4.1/src/history.ts#L331-L339)

将普通文档变更标记为 addToHistory=false 时，插件仍会把位置映射传给撤销与重做分支，使已保存的步骤可以适应后续位置变化。[排除与位置映射](https://github.com/ProseMirror/prosemirror-history/blob/1.4.1/src/history.ts#L255-L275)

解语可以先编辑甲段并撤销，再执行声明为保留历史的写入，最后重做甲段。验证恢复的仍是原段、范围仍有效、后写内容没有丢失。遇到会使旧引用失效的写入，必须定义引用更新、阻断或局部中断规则。[解语中断策略](../../../src/db/desktop/historyInvalidation.ts)

## 3. Yjs 按对象范围和变更来源自动捕获

Y.UndoManager 监听指定共享类型及其子对象。trackedOrigins 可选择要跟踪的来源，连续变化可在捕获时间窗内合并，stopCapturing 可立即切组。由此可把用户编辑和程序同步分开处理。捕获能力受共享对象范围与来源设置约束。[Yjs UndoManager 官方文档](https://docs.yjs.dev/api/undo-manager)

解语可以让键盘、菜单和批量操作走相同的领域写入，按业务结果比较各入口的历史。用相同来源分别修改两份稿件，再从两个来源修改同一份稿件，验证来源和所属稿件各自正确。对于外部文件清理，还要依据实际完成状态判定历史效果。[解语资料清除](../../../src/db/desktop/projectAssetPurge.ts)

## 4. VS Code 对跨资源步骤逐栈复核

VS Code 1.100.0 把多资源操作包装成同一个工作区步骤，推入每个参与资源的栈。撤销和重做分别检查相关栈当前可回放的步骤、资源状态、锁和快照。异步准备完成后再次检查，防止等待期间的新编辑改变前提。[步骤登记](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/platform/undoRedo/common/undoRedoService.ts#L469-L512) · [撤销检查](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/platform/undoRedo/common/undoRedoService.ts#L752-L845) · [等待后复核](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/platform/undoRedo/common/undoRedoService.ts#L909-L933) · [重做检查](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/platform/undoRedo/common/undoRedoService.ts#L1084-L1199)

部分工作区命令能提供拆分逻辑，此时 VS Code 可以尝试按资源处理。解语共享资料改名应遵循已有的整体回放约定。若甲、乙共用的资料改名后，乙又有独立编辑，应先验证共享操作是否可整体回放。等待文件探测时插入乙稿新编辑，应阻断旧请求，保持各参与范围一致。另测只改无关丙稿时仍可回放。[VS Code 可拆分分支](https://github.com/microsoft/vscode/blob/1.100.0/src/vs/platform/undoRedo/common/undoRedoService.ts#L870-L908) · [解语跳回路径](../../../src/db/desktop/historyJump.ts) · [既定验收标准](../specs/desktop-operation-history/requirements.md)

## 5. 写入如何进入历史，数据库能替代多少工作

**IntelliJ 平台将可修改的对象和命令边界一起约束。** 修改 Document 必须进入命令，嵌套时以最外层为撤销单位。一次命令涉及多份文档时，默认在撤销前确认。修改 PSI 还要满足写动作和线程约束。对解语的启发是由最外层业务命令定义一次用户编辑，内部修改多个对象也只生成一个共享步骤。[Document 约束](https://plugins.jetbrains.com/docs/intellij/documents.html) · [PSI 修改约束](https://plugins.jetbrains.com/docs/intellij/modifying-psi.html)

**SQLite 能自动捕获部分数据变化。** 官方触发器示例在指定表上记录逆向 SQL，仍由应用划定步骤边界。Session 扩展能反转 changeset，但跳过虚表、未声明主键的表和主键含 NULL 的行。连接的 total_changes 也有边界，例如它看不到其他连接的修改。解语还需要动作名称、参与稿件、文件持有和异步回执，行变化不足以推断这些信息。建议将行变化检查用于测试中发现误标只读的操作，保留业务层的撤销数据。[触发器与步骤边界](https://www.sqlite.org/undoredo.html) · [Session 限制](https://www.sqlite.org/sessionintro.html) · [连接变更计数](https://www.sqlite.org/c3ref/total_changes.html) · [解语资料回放](../../../src/db/desktop/projectAssetHistory.ts)

## 6. 行为准确性怎样验证

- **检验撤销后该留下什么。** ProseMirror 的测试先输入 hello，再插入两个排除于历史之外的片段，撤销后直接断言文档保留 oops!。解语也应在编辑甲稿后穿插消息写入、乙稿编辑，再撤销甲稿，同时核对消息、乙稿和共享引用。单独检查栈长会漏掉误覆盖。[ProseMirror 历史测试](https://github.com/ProseMirror/prosemirror-history/blob/master/test/test-history.ts#L85-L92)
- **用独立模型生成操作序列。** fast-check 建议让模型比实现简单，可缩减失败序列并复现。解语已有拆分、合并、撤销、重做、跳回的随机测试，逐步核对正文、时间、身份、外键和栈长。优先扩展到项目与两稿的共享步骤、撤销后分叉、跨范围阻断。预期范围由夹具独立给出，避免测试和生产代码共用同一个错误的范围解析器。[fast-check 模型测试](https://fast-check.dev/docs/advanced/model-based-testing/) · [现有随机测试](../../../src/db/desktop/sessionHistory.fuzz.test.ts)
- **主动制造失败。** SQLite 的 I/O 测试在指定操作次数后注入故障，并区分单次与持续失败。解语可复用已有回执失败测试，另在首次写入、共享范围登记、提交响应丢失、异步文件处理完成处分别注入故障。提交前失败要同时回滚业务与历史，提交后丢回复要通过原操作 ID 查证，避免重复写入。[SQLite 测试 §3.2](https://www.sqlite.org/testing.html) · [会话测试](../../../src/db/desktop/sessionHistory.test.ts) · [回执](../../../src/db/desktop/editReceipts.ts)

## 7. 对解语 1d-5 的建议

以下是基于分支 e21b37b5 的方案判断，实施与验收进度见[门禁任务](../specs/desktop-operation-history/tasks.md)。

1. **沿用现有面板。** 写者已从提交后的历史生成摘要，面板按步骤种类取字典文案。已支持的种类只需正确进入历史即可显示。新种类还需提供逆操作、正向回放、后改保护、范围和文案。[摘要](../../../src/db/desktop/historyJump.ts) · [面板](../../../src/pages/DesktopOperationHistoryPanel.tsx) · [领域回放](../../../src/db/desktop/sessionEdit.ts)
2. **先锁定业务结果，再逐域迁移记帧。** 沿用既有契约分级，对每个可撤销命令先绑定真实场景。选单稿跳过状态与跨稿资料改名试点，由业务层交出实际结果、撤销数据和参与范围，公共写者在最外层同步事务提交前核验并登记，提交后发布。每条路径只有一个记帧责任方，避免迁移时重复记步。分组、修订原帧、重试及无变化各有独立判据。若处理器错误地报告“无变化”，只验证返回类型仍会漏记，测试必须独立回读。[现有契约规划](../specs/desktop-operation-history/design.md) · [事务与合组](../../../src/db/desktop/sessionHistory.ts) · [资料共享范围](../../../src/db/desktop/projectAssetHistory.ts)
3. **在共同的业务提交点封住旁路。** 资料永久清除有桌面契约、项目中心和到期清理三个入口，都调用 purgeProjectAsset。项目中心还区分已打开会话和独立连接。建议保留它们共用的定向移除逻辑，分别验证无关帧、换会话、文件结果未知和重复请求。仅在 desktop:call 加统一后处理会遗漏其他入口，且事务结束后才发现漏帧已无法回滚该次写入。[桌面入口](../../../src/db/desktop/desktopCall.ts) · [项目中心](../../../src/db/desktop/projectCenterAccess.ts) · [会话清理](../../../src/db/desktop/projectSession.ts) · [共同实现](../../../src/db/desktop/projectAssetPurge.ts)
4. **先验证门禁能否抓到错误。** 故意漏记一次、漏掉共享稿件、误报无变化、重做时漏恢复一个字段，要求每次都有对应测试失败。再以真实回放和序列测试验收。首批通过后再扩大迁移，继续沿用通用备注按宿主局部中断的决定。[需求与边界](../specs/desktop-operation-history/requirements.md) · [已复现的漏记场景](../specs/desktop-operation-history/tasks.md)
