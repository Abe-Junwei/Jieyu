---
title: 1d-4 多语言文本标记 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-03
source_of_truth: desktop-multilingual-text-marking-spec
---

# Tasks — 1d-4

## 开工准入

- [x] 多语言层、必选默认、可选每语言正字法、限定层列表、语言移除阻断与范围编辑复核规则已定，见[ADR](../../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md)。
- 1d-1已按[ADR-0155](../../../adr/0155-dashboard-creation-format.md)交付`layer_languages`及默认成员复合外键；沿用现有集合形状，补完整编辑、移除保护及range／pending，不再重塑单语言字段或重做基础创建。
- [ ] 先锁层集合／默认／绑定／range及pending的版本化schema、主进程范围与引用校验、所有消费者清单。
- [ ] 比较复用既有跨度映射与平台字素边界能力，列全部编辑／拆合反例及可运行验证；正文和范围资格同源。
- [ ] 层设置／范围选择／局部复核精稿与准确技术Plan确认，不能以只加字段开工。

## 领域与UI交付

- [ ] 层语言集合／必选默认／可选绑定、目录身份与移除阻断，写后重开。
- [ ] 范围与正文版本化领域写入、无重叠／字素／同层语言校验及基本undo/redo／回执。
- [ ] 明确编辑映射＋局部pending及修复，不变项保留；IME／边界／重复词／跨语替换可运行断言。
- [ ] 拆合、清空、删除恢复、fingerprint／快照／原译投影及现完整包备份同片接新载荷。
- [ ] 接已确认精稿与既有编辑器，语言依赖消费者按资格过滤，不把pending整段禁用。


## 每片退出门

- [ ] `npm run typecheck`及本片design指定的现有／新增定向Vitest，写入经真实业务入口重开读回。
- [ ] `npm run check:changed`、`check:architecture-guard`、`check:desktop-selectors`、`check:docs-governance`、`check:dev-agent-workflow-verify`、`check:agent-evals:smoke`。
- [ ] 本片中英、亮暗、窄窗、键盘、取消／失败／未知状态的隐藏Electron定向流程；CI完整desktop-flow与仍有效Chromium门。
- [ ] 新UI风险门默认false，开关两态验证；领域校验、数据保护和格式不随flag退回旧语义。
- [ ] 按[销账账本](../../governance/project-workspace-forwarded-scope.md)同次勾原路线图具名细项、台账和相关spec／issue，附实现提交及运行证据；部分完成保留剩余，不以规划销账。
- [ ] 提交附真实检查结果；自用及flag放量另核。全任务通过后按ADR-0051删除本目录，决策和证据留权威入口。
