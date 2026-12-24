---
title: 手动完整性检查与逐项恢复 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-fieldwork-integrity-recovery-spec
---

# 手动完整性检查与逐项恢复

## 目标与边界

唯一归属：**后续第一程切片 6：文件保管与备份恢复；切片 7 仅复用诊断结果**。执行顺序仅由[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)维护；本规格不另排队列。

本片属于[整体交付规划](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)，承接[用户决策与来源研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)。仅拆规格，未授权产品实施；无旧项目迁移或历史兼容需求。

## 场景与验收

研究者在真实桌面项目完成本片操作，结果可重开读回或在输出目录独立验证。

- [ ] 本片交付可手动检查托管文件缺失、大小及 SHA-256，展示范围／进度／结果，可取消，取消不报全部通过。
- [ ] 异常保留原基线，不自动修复或重算覆盖；导入／导出／备份／恢复各自必要检查不取消。
- [ ] 逐项选择替代文件，仅原大小与 hash 匹配才恢复，保留对象 ID、名称及引用，完成后读回核验。
- [ ] 共享字节恢复需明确全部受影响资料，保持 leases、历史持有与状态保护；本片不增加定时巡检或云复制。

## 代码与依赖

前置：P0 技术核查与相应产品／数据合同确认。

- 既有 `src/db/desktop/projectAssetContent.ts`。
- 既有 `src/db/desktop/projectAssetFiles.ts`。
- 既有 `src/db/desktop/projectAssetReconnect.ts`。
- 既有 `src/db/desktop/projectAssetIntegrity.ts`。
- 既有 `src/db/desktop/projectAssetReferences.ts`。

## 开工条件

规格成熟度：**归属占位**。须先补 design.md 的本片阻断项与 ADR，不能用模板／文档门禁通过作为开工证据。

- 本片设计／字段／失败合同及适用 ADR 获批；draft 不是实施批准。
- 新持久字段同片接入交换、备份及完整性，不依赖后片补救。
- Pixso 精稿获批并补非 draft UI 对照后，才改桌面 UI。
