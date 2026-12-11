---
title: 1d-4 多语言文本标记 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-multilingual-text-marking-spec
---

# Tasks — 1d-4

## 开工准入

- [x] 多语言层、必选默认、可选每语言正字法、限定层列表、语言移除阻断与范围编辑复核规则已定，见[ADR](../../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md)。
- 1d-1已按[ADR-0155](../../../adr/0155-dashboard-creation-format.md)交付`layer_languages`及默认成员复合外键；沿用现有集合形状，补完整编辑、移除保护及range／pending，不再重塑单语言字段或重做基础创建。
- [x] 将文本载体生命周期、跨删除的版本分配、打开／导入与写入的校验差异、`units.updateText` 坐标与基准、区间互斥和载体入口写入草案。
- [ ] 验证候选 schema、引用、版本分配与所有消费者，确认技术合同后冻结。
- [x] 比较现有编辑器、位置映射与平台字素边界，列边界和拆合反例；Electron 本机字素探针通过。参见 [技术 Plan](./design.md)。
- [x] 1d-3 的 PR #735 已合入且当前主线完整 desktop-flow 与中英 layer-records 实际通过；后续按当前格式 45 的真实主线重核候选 DDL／历史／回执，不使用旧格式 40 基线。
- [x] 沿用户已明确的无旧项目／历史兼容要求，不重复询问格式 40 材料；冻结基线改为实际 45，旧库／包拒绝并保原字节。新真实材料若需保留再另定恢复。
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


## 2026-12-11 实际主线复用核查（仅设计）

- 已验证 origin/main=a80c6e0b，格式 45／freeze 摘要与 design §2 一致；#735 已合入及主线 layer-records 中英通过，旧“40→41／待推送”前置撤销。
- 实际 unit_texts 已有 form_revision／form_ranges_json，project.form_revision 及 INSERT／body/ranges/归属 UPDATE 触发器分配新版本；unitTextLayers 已读回，units.updateText 已映射既有形式区间。语言范围不得忽略这条现成写路径或盲加第二份计数器。
- segmentFormRanges 提供稳定 UTF-16 读取、字素边界写入验证、编辑／拆合映射；当前 mapFormRanges 用未变前后缀并标 needsReview，服务实际／目标形式，不能直接冒充语言替换序列、非重叠范围和多来源复核。
- 下一步先明确共用版本分配／独立语言修订的取舍，再逐入口核备注／确信／录音／记录的载体创建、历史恢复、语言移除和包插入；候选 DDL／技术 ADR 与精稿仍未获开工批准。本轮未改产品代码，不推进 1d-6。
