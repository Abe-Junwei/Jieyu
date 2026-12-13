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

units.reorder 仅兼容旧回执，新写拒绝，单列兼容测试。上表仅作迁移示例，现有 clear 也须复查；逐项按处理器和真实结果归类。禁止默认将未审方法归为 read 或 preserve。测试目录独立于生产声明，以方法名为键，按类型约束策略与用例，CI 比对全集、执行对应场景。只读场景同样要有有效输入，防止把新写入改标 read 逃过检查。

## 3. 验证矩阵

- 测试复用现有 SQLite 项目、callDesktopSession、history.state 与业务读取。用例给出输入、预期种类和范围、业务前后值，公共断言负责实际调用、回读及撤销重做。预期范围来自夹具，避免用被测实现推导期望。事务提交后比较 frameId、scopeIds、revision、两栈和适用的 operationIds，核对摘要与无关范围。撤销、重做后重查业务字段，允许单调修订继续增长。
- 独立首写验证新帧；同组正文保持原帧且累积操作 ID。保存对齐可修订已有帧或缺帧时新建，完成对齐会替换临时帧。无变化、重复回执、失败与回滚分别验，避免把每次成功返回都算成新步骤。共享编辑后另验旧 redo 分支联动失效。
- externallyCoordinated 的 10 个方法仍经 desktop:call、runContract 和参数检查，外层事务由各自路径协调。对涉及异步的写入在真实提交点与等待结束后核对，覆盖等待中新增编辑、换会话、失败或结果未知。禁止直接给异步处理器套同步 clear 分支。独立 IPC、后台写者和渲染本地状态另盘点，仅把确实改变持久项目内容的旁路纳入写者验收。
- 复用 CI 的 typecheck 和 test:vitest。测试能约束已登记的输入分支，无法自动证明所有参数组合或契约外写者完整覆盖。新增操作评审需复核真实副作用及例外依据。

- 在同一隔离连接上包围实际调用取 total_changes() 差值。read 必须零写入且历史不变。成功独立 undoable 有行变化却无新帧时默认失败。合组、修订、纯回执写入等须由对应分支的独立断言证明。回滚也可能增加计数，其他连接和文件变更可能不计数，仍要独立回读、重开验证持久结果。不能用处理器自报的无变化跳过检查。
- 在代码里登记写者与入口映射，检查未登记的持久化旁路。CI 对比基线与[批准记录要求](../../../adr/0183-desktop-write-history-coverage.md)，拒绝缺场景、空测试或未获准的放宽。逐域迁移期间待迁项显式列出，禁止新增 keep。

## UI 精稿对照

本次仅改数据层与测试，无界面改动。涉及新增不可逆提示时，按现行桌面运行态和 design/jieyu-paper/DESIGN.md §10.1 的稿件流程先确认精稿，再实施并验收。
