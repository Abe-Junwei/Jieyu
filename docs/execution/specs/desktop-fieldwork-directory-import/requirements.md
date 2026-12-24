---
title: 整目录导入与失败重试 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-fieldwork-directory-import-spec
---

# 整目录导入与失败重试

## 目标与边界

唯一归属：**当前规划批次 1d-6e：整目录导入**。执行顺序仅由[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)维护；本规格不另排队列。

本片属于[整体交付规划](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)，承接[用户决策与来源研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)。仅拆规格，未授权产品实施；无旧项目迁移或历史兼容需求。

## 场景与验收

研究者在真实桌面项目完成本片操作，结果可重开读回或在输出目录独立验证。

- [ ] 预览层级、数量、资格问题与冲突，复制导入并保留源目录，拒绝越界链接，不建立磁盘同步。
- [ ] 根目录重名建议新名称并确认，保留两者不合并；同字节创建独立资料与独立元数据、底层字节复用。
- [ ] 允许部分成功；预检问题先确认，执行新失败保留成功项，报告成功／失败／未执行，取消不伪称全成功。
- [ ] 重试使用原任务及逐项身份，只处理未成功项，不能重复登记、消耗命名预设序号或复制已完成文件。

## 代码与依赖

前置：[folders](../desktop-fieldwork-folders/requirements.md)、[identifiers](../desktop-fieldwork-identifiers/requirements.md)。

- 既有 `src/db/desktop/projectAssetCandidates.ts`。
- 既有 `src/db/desktop/projectAssetImport.ts`。
- 既有 `src/db/desktop/projectAssetFiles.ts`。

## 开工条件

规格成熟度：**归属占位**。须先补 design.md 的本片阻断项与 ADR，不能用模板／文档门禁通过作为开工证据。

- 本片设计／字段／失败合同及适用 ADR 获批；draft 不是实施批准。
- 新持久字段同片接入交换、备份及完整性，不依赖后片补救。
- Pixso 精稿获批并补非 draft UI 对照后，才改桌面 UI。
