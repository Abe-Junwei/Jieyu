---
title: 桌面 EAF 成果 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-fieldwork-export-eaf-spec
---

# 桌面 EAF 成果

## 目标与边界

唯一归属：**后续第一程切片 6：既有 EAF 交付任务的桌面适配细化**。执行顺序仅由[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)维护；本规格不另排队列。

本片属于[整体交付规划](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)，承接[用户决策与来源研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)。仅拆规格，未授权产品实施；无旧项目迁移或历史兼容需求。

## 场景与验收

研究者在真实桌面项目完成本片操作，结果可重开读回或在输出目录独立验证。

- [ ] 同一稿四格式共用当前稿名作为基名，不推进预设。
- [ ] 从 SQLite 统一读模型适配 EAF，保留可表达的时间、层、参与者和引用；不可表达内容预览说明。
- [ ] 媒体引用使用本次导出映射，不引用开发机绝对路径；多稿共享同一媒体输出。

## 代码与依赖

前置：[export-common](../desktop-fieldwork-export-common/requirements.md)。

- 既有格式模块与候选落位见 design.md。

## 开工条件

规格成熟度：**归属占位**。须先补 design.md 的本片阻断项与 ADR，不能用模板／文档门禁通过作为开工证据。

- 本片设计／字段／失败合同及适用 ADR 获批；draft 不是实施批准。
- 新持久字段同片接入交换、备份及完整性，不依赖后片补救。
- 本片不批准新的面板布局；上游 UI 另经精稿确认。
