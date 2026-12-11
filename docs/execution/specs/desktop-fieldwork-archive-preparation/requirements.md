---
title: 档案准备公共流程 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-archive-preparation-spec
---

# 档案准备公共流程

## 目标与边界

唯一归属：**后续第二程 #285 扩展导出之后：档案准备公共流程**。执行顺序仅由[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)维护；本规格不另排队列。

本片属于[整体交付规划](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)，承接[用户决策与来源研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)。仅拆规格，未授权产品实施；无旧项目迁移或历史兼容需求。

## 场景与验收

研究者在真实桌面项目完成本片操作，结果可重开读回或在输出目录独立验证。

- [ ] 按 ELAR／PARADISEC／AILLA 保存独立配置、馆号、分组、专用字段和公开描述；基础事实共用。
- [ ] 根据文稿与资料关系建议分组，用户调整确认，目录不直接等于 bundle／item／set，不从分组推断许可或派生。
- [ ] 缺必填项允许未就绪草稿及报告；只有必填齐全且检查通过才称本地校验通过，不冒充馆方接收。
- [ ] 资料／配置／规则改变使旧校验过期；用户显式敏感文档按目标要求单独受限目录输出。
- [ ] 仅本地材料准备，由用户投递；无登录上传／断点续传／回执自动跟踪。

## 代码与依赖

前置：[metadata-panels](../desktop-fieldwork-metadata-panels/requirements.md)、[export-common](../desktop-fieldwork-export-common/requirements.md)、[exchange-closure](../desktop-fieldwork-exchange-closure/requirements.md)。

- 既有 `src/db/desktop/projectAssetLifecycle.ts`。
- 既有 `src/db/desktop/projectExchangePayload.ts`。

## 开工条件

规格成熟度：**归属占位**。须先补 design.md 的本片阻断项与 ADR，不能用模板／文档门禁通过作为开工证据。

- 本片设计／字段／失败合同及适用 ADR 获批；draft 不是实施批准。
- 新持久字段同片接入交换、备份及完整性，不依赖后片补救。
- Pixso 精稿获批并补非 draft UI 对照后，才改桌面 UI。
