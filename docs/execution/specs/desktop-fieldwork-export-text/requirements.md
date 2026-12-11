---
title: 桌面纯文本成果 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-export-text-spec
---

# 桌面纯文本成果

## 目标与边界

唯一归属：**后续第二程 #285 扩展导出：新增纯文本成果，不增加第一程阻断**。执行顺序仅由[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)维护；本规格不另排队列。

本片属于[整体交付规划](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)，承接[用户决策与来源研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)。仅拆规格，未授权产品实施；无旧项目迁移或历史兼容需求。

## 场景与验收

研究者在真实桌面项目完成本片操作，结果可重开读回或在输出目录独立验证。

- [ ] 输出同稿基名的 UTF-8 文本，明确正文／译文／层／时间及参与者的可表达排版。
- [ ] 纯文本不声称保存内部完整状态或可点击链接，资料定位与声明放清单。
- [ ] 不得静默选择一种正字法或丢弃选中范围内容，结构损失预先说明。

## 代码与依赖

前置：[export-common](../desktop-fieldwork-export-common/requirements.md)。

- 既有格式模块与候选落位见 design.md。

## 开工条件

规格成熟度：**归属占位**。须先补 design.md 的本片阻断项与 ADR，不能用模板／文档门禁通过作为开工证据。

- 本片设计／字段／失败合同及适用 ADR 获批；draft 不是实施批准。
- 新持久字段同片接入交换、备份及完整性，不依赖后片补救。
- 本片不批准新的面板布局；上游 UI 另经精稿确认。
