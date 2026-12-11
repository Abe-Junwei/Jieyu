---
title: 稳定可读编号 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-identifiers-spec
---

# 稳定可读编号

## 目标与边界

唯一归属：**当前规划批次 1d-6b：稳定可读编号**。执行顺序仅由[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)维护；本规格不另排队列。

本片属于[整体交付规划](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)，承接[用户决策与来源研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)。仅拆规格，未授权产品实施；无旧项目迁移或历史兼容需求。

## 场景与验收

研究者在真实桌面项目完成本片操作，结果可重开读回或在输出目录独立验证。

- [ ] 创建／导入分配持久编号，项目短码由系统建议用户确认，首个编号后锁定。
- [ ] 格式为项目短码_类型码_至少四位流水号，doc／aud／vid／img／res 独立计数；超过四位自然扩展。
- [ ] 编号固定、不回收，允许失败取消空缺，重试不重复分配；目录、标题、语言修改不改编号。
- [ ] 独立派生对象取新编号并记来源；跨项目导入分配当前项目编号并另存来源映射，无旧项目迁移。

不兼容旧格式项目／JYM／JYT 在打开或导入前拒绝并保留原字节，不补编号、不允许无编号旧对象混入。这里“已有对象”仅指当前受支持格式中已成功创建并编号的对象。新格式中编号缺失是完整性错误，不静默以标题兜底为合法状态。

## 代码与依赖

前置：P0 技术核查与相应产品／数据合同确认。

- 既有 `src/db/desktop/manuscripts.ts`。
- 既有 `src/db/desktop/projectAssets.ts`。
- 既有 `src/db/desktop/projectAssetImport.ts`。
- 既有 `src/db/desktop/foreignImport.ts`。
- 既有 `src/db/desktop/editReceipts.ts`。

## 开工条件

规格成熟度：**归属占位**。须先补 design.md 的本片阻断项与 ADR，不能用模板／文档门禁通过作为开工证据。

- 本片设计／字段／失败合同及适用 ADR 获批；draft 不是实施批准。
- 新持久字段同片接入交换、备份及完整性，不依赖后片补救。
- Pixso 精稿获批并补非 draft UI 对照后，才改桌面 UI。
