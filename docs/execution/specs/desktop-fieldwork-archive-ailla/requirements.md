---
title: AILLA 专用输出 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-archive-ailla-spec
---

# AILLA 专用输出

## 目标与边界

唯一归属：**后续第二程 #285 档案准备：AILLA 专用适配**。执行顺序仅由[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)维护；本规格不另排队列。

本片属于[整体交付规划](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)，承接[用户决策与来源研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)。仅拆规格，未授权产品实施；无旧项目迁移或历史兼容需求。

## 场景与验收

研究者在真实桌面项目完成本片操作，结果可重开读回或在输出目录独立验证。

- [ ] 本片交付 collection／folder／set／file 映射、全投递唯一文件名及元数据表。
- [ ] 按目标规则处理公开条件不同的 set；同意／协议材料单独受限交付，不进入普通公开成果。
- [ ] 馆方未知日期占位只在目标输出按核定规则转换，基础事实仍未知。

## 代码与依赖

前置：[archive-preparation](../desktop-fieldwork-archive-preparation/requirements.md)、[export-eaf](../desktop-fieldwork-export-eaf/requirements.md)、[export-textgrid](../desktop-fieldwork-export-textgrid/requirements.md)、[export-text](../desktop-fieldwork-export-text/requirements.md)、[export-html](../desktop-fieldwork-export-html/requirements.md)。

- 既有格式模块与候选落位见 design.md。

## 开工条件

规格成熟度：**归属占位**。须先补 design.md 的本片阻断项与 ADR，不能用模板／文档门禁通过作为开工证据。

- 本片设计／字段／失败合同及适用 ADR 获批；draft 不是实施批准。
- 新持久字段同片接入交换、备份及完整性，不依赖后片补救。
- 本片不批准新的面板布局；上游 UI 另经精稿确认。
