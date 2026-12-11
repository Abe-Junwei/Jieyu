---
title: 通用备注撤销与正文载体保护适配方案
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: execution-plan
depends_on:
  - ../specs/desktop-operation-history/tasks.md
  - ../../adr/0129-edit-receipts-and-undo-guard.md
  - ../../adr/0154-workspace-foundation-format-and-coordination.md
---

# 通用备注撤销与正文载体保护适配方案

状态：待确认，未实施。通用备注创建的响应恢复单独修复；本方案不将 notes.create/update/delete 的清栈规则改成 keep，不搬回旧分支的 unitMetadata 模块，不整条合并 cursor/1b6-6p-unit-merge-split。范围归既有备注领域及 1d-5 历史能力，不调整主路线图顺序。

## 已验证的差异

- 基线主线 a80c6e0b1、旧分支 4e57aa4ba。旧分支 unitMetadata.bugbot.test.ts、unitMetadata.regression.test.ts 和 desktopTranscriptionMetadata.regression.test.tsx 共 28 项通过；这是旧实现的证据，不表示已适配主线。
- 主线通用 notes.create/update/delete 声明 clear，经过 runContract 清历史且没有对应可撤销步骤；直接换成 keep 会留下不可靠的旧栈，不能作为修复。
- notes.editUnits 已有回执和 UnitNotesUndo。首次备注创建了空 unit_texts 后，另一条备注使用相同记录，replayUnitNotes 的当前检查拒绝撤销首次备注。领域层直接添加第二条备注时表现为 stale；通过公共 notes.create 添加时先清历史。这是两种入口，不能混写成一个 UI 故障。
- 旧分支保留“撤销首次备注时保留其他备注依赖的空正文记录”，并覆盖预先存在的载体、批量 redo 遇替换载体整体回滚；主线已通过后两种适配检查，重点补前一种。

## 复用与适配选择

采用主线 edit_receipts、sessionEdit、sessionHistory 和 unitNotes 的现有事务及陈旧检查，适配旧用例的业务结果。拒绝整套搬入旧模块，也不引入第二个撤销栈、全库快照或新依赖。按当前项目／稿件历史范围落位；项目备注不能用伪造 manuscriptId 强塞稿件历史。

## 实施顺序与落位

1. **先补保护回归，再改载体回放。** 在 src/db/desktop/unitNotes.ts 中按备注自身的 before/after 快照核对目标；撤销时先处理本次备注及其字段，再判断本次创建的载体是否已无正文、确信度、录音、语段记录及其他备注依赖。仍被使用就保留，不因另一条备注的存在而拒绝整步。预先存在的载体永不删除。复用 unitTextLayers 的依赖判断，不再手写另一份依赖清单。
2. **重做保持原身份且不覆盖后来内容。** 已有相同 id、unit/layer/role 的载体只复用，缺失才恢复；同一 unit/layer/role 被其他 id 占用或坐标变化时拒绝。批量载体恢复、备注恢复及自定义字段写回必须在一个事务内；任一目标冲突时前面目标也零变化，栈顶仍保留。
3. **为通用备注建立真实历史步骤后才解除 clear。** 在 src/db/desktop/desktopCall.ts、operationContract.ts、sessionEdit.ts 与 unitNotes.ts 适配 create/update/delete 的前后状态；在 client.ts 及 editReceipts.ts 扩展更新／删除的独立回执种类。备注创建响应恢复已有的 noteCreate 不替换，重复请求不能再压历史。项目备注归项目范围，稿件／层／正文／词注等备注归其真实稿件；复用现有范围定位和 revision。若需扩展现有历史联合类型则在本次实现中完成，不能保留落不到 undo 的 keep 操作。
4. **最后回接所有生产入口。** 核对 DesktopScopeNote、DesktopAnchoredNoteField、desktopUnitNoteActions 和转写备注窗口；更新／删除失败保持输入，同一动作的 operationId 在未知结果后仍可继续核实。只接现有状态与错误呈现；若需要改 UI 形状，先补 Pixso 精稿并确认。

## 验证与退出条件

- 单条及批量：首次备注、预先存在的空记录、有其他备注／录音／确信度／语段记录依赖；撤销仅移除本次目标，依赖不丢，重做复用原 noteId 和 unitTextId。
- 第二个批量目标被替换：重做失败后第一个目标、备注字段、历史 revision、栈和回执均不变；失败不能自动丢步骤。
- 通用项目／稿件／层／正文／词注备注的创建、修改、删除实际进入正确历史；不抹除前一步正文或结构编辑。同 id 重试回原结果、异载荷冲突、提交后丢回复都只留一步。
- 生产 UI 发起保存／撤销／重做后关闭连接并重开，检查备注身份、内容及正文载体；独立进程验证随对应 Electron 用例完成。原先的外部正文修改陈旧保护仍通过。
- 具体测试落位：src/db/desktop/unitTextLayers.test.ts、editReceipts.test.ts、sessionHistory.test.ts 及 src/pages/DesktopScopeNote.test.tsx、useDesktopTranscriptionMetadataController.test.tsx。必要的 notes 用例留在 src/db/desktop/notes.test.ts，避免只断言 mock 调用次数。
- 运行 npm run typecheck、上述定向 Vitest、npm run check:changed、check:architecture-guard、check:docs-governance、check:agent-evals:smoke；相关 Electron 用例按桌面流程路由执行，CI 完整 desktop-flow 兜底。

确认实施前冻结项目历史范围与通用备注的回放联合类型；若跨三个 controller、新 service 或 schema 等命中 SDD，先补所属三件套。全部实施和验证完成后删除本方案，持久决定及验证证据回到所属规格／ADR。
