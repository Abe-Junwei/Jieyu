---
title: 1d-4 多语言文本标记 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-06
source_of_truth: desktop-multilingual-text-marking-spec
---

# Tasks — 1d-4

## 开工准入

- [x] 多语言层、必选默认、可选每语言正字法、限定层列表、语言移除阻断与范围编辑复核规则已定，见[ADR](../../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md)。
- 1d-1已按[ADR-0155](../../../adr/0155-dashboard-creation-format.md)交付`layer_languages`及默认成员复合外键；沿用现有集合形状，补完整编辑、移除保护及range／pending，不再重塑单语言字段或重做基础创建。
- [x] 将文本载体生命周期、跨删除的版本分配、打开／导入与写入的校验差异、`units.updateText` 坐标与基准、区间互斥和载体入口写入草案。
- [ ] 验证候选 schema、引用、版本分配与所有消费者，确认技术合同后冻结。
- [x] 比较现有编辑器、位置映射与平台字素边界，列边界和拆合反例；Electron 本机字素探针通过。参见 [技术 Plan](./design.md)。
- [ ] 1d-3 推送、PR 通过远端完整 desktop-flow 并合入后，从实际主线重核格式版本、哈希、历史和保存回执。
- [ ] 用户确认格式 40 的材料处置。按 ADR-0154 冻结新格式，核对旧库和旧包拒绝或经批准的恢复路径。
- [ ] 层设置／范围选择／局部复核精稿与准确技术Plan确认，不能以只加字段开工。

## 领域与UI交付

- [ ] 层语言集合／必选默认／可选绑定、目录身份与移除阻断，写后重开。
- [ ] 范围与正文版本化领域写入、无重叠／字素／同层语言校验及基本undo/redo／回执。
- [ ] 明确编辑映射、局部待复核和修复，未变范围保留。验证 IME、边界、重复词、跨语替换、无替换坐标和旧草稿。
- [ ] 验证重复清空与连续撤销重做、同 ID 历史恢复拒旧版本、四个附着对象入口及跨 ICU 打开／导入。
- [ ] 拆合、清空、删除恢复、fingerprint／快照／原译投影及现完整包备份同片接新载荷。
- [ ] 接已确认精稿与既有编辑器，语言依赖消费者按资格过滤，不把pending整段禁用。


## 每片退出门

- [ ] `npm run typecheck`及本片design指定的现有／新增定向Vitest，写入经真实业务入口重开读回。
- [ ] `npm run check:changed`、`check:architecture-guard`、`check:desktop-selectors`、`check:docs-governance`、`check:dev-agent-workflow-verify`、`check:agent-evals:smoke`。
- [ ] 本片中英、亮暗、窄窗、键盘、取消／失败／未知状态的隐藏Electron定向流程；CI完整desktop-flow与仍有效Chromium门。
- [ ] 新UI风险门默认false，开关两态验证；领域校验、数据保护和格式不随flag退回旧语义。
- [ ] 按[销账账本](../../governance/project-workspace-forwarded-scope.md)同次勾原路线图具名细项、台账和相关spec／issue，附实现提交及运行证据；部分完成保留剩余，不以规划销账。
- [ ] 提交附真实检查结果；自用及flag放量另核。全任务通过后按ADR-0051删除本目录，决策和证据留权威入口。
