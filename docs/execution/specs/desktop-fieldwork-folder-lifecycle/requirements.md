---
title: 目录批次回收恢复与清除 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-folder-lifecycle-spec
---

# 目录批次回收恢复与清除

## 目标与边界

唯一归属：**当前规划批次 1d-6d：目录批次生命周期**。执行顺序仅由[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)维护；本规格不另排队列。

本片属于[整体交付规划](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)，承接[用户决策与来源研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)。仅拆规格，未授权产品实施；无旧项目迁移或历史兼容需求。

## 场景与验收

研究者在真实桌面项目完成本片操作，结果可重开读回或在输出目录独立验证。

- [ ] 非空目录及后代按同次删除批次回收，外部有效使用阻断整批；不能循环调用单对象删除而留下部分变更。
- [ ] 整批恢复只恢复该批次，较早独立删除保持；可先单项恢复，后续整批跳过且不改其新位置。
- [ ] 原父不可用时选位置默认根，重名先改名或选位置再整批恢复，取消零恢复，不合并覆盖。
- [ ] 永久清除仅该批次仍回收成员，排除已恢复及更早删除；保持现有使用／共享字节／历史持有与 failed／unknown 文件状态。

## 代码与依赖

前置：[folders](../desktop-fieldwork-folders/requirements.md)。

- 既有 `src/db/desktop/manuscripts.ts`。
- 既有 `src/db/desktop/manuscriptPurge.ts`。
- 既有 `src/db/desktop/projectAssetLifecycle.ts`。
- 既有 `src/db/desktop/projectAssetPurge.ts`。
- 既有 `src/db/desktop/projectAssetReferences.ts`。

## 开工条件

规格成熟度：**归属占位**。须先补 design.md 的本片阻断项与 ADR，不能用模板／文档门禁通过作为开工证据。

- 本片设计／字段／失败合同及适用 ADR 获批；draft 不是实施批准。
- 新持久字段同片接入交换、备份及完整性，不依赖后片补救。
- Pixso 精稿获批并补非 draft UI 对照后，才改桌面 UI。
