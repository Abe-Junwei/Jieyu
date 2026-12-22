---
title: 成果范围映射与安全发布 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-21
source_of_truth: desktop-fieldwork-export-common-spec
---

# 成果范围映射与安全发布

## 目标与边界

唯一归属：**后续第一程切片 6：既有 ExportPlan／ExportReport 公共流程的细化**。执行顺序仅由[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)维护；本规格不另排队列。

本片属于[整体交付规划](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)，承接[用户决策与来源研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)。仅拆规格，未授权产品实施；无旧项目迁移或历史兼容需求。

## 场景与验收

按 [ADR-0195](../../../adr/0195-defer-fieldwork-permissions-to-export.md)，本片承接许可授权、发布分享及相关限制的设计。[该任务](tasks.md#许可授权与发布分享)留到导入导出阶段处理，暂不确定新增字段或判断规则。

研究者在真实桌面项目完成本片操作，结果可重开读回或在输出目录独立验证。

- [ ] 选目录及后代全部文稿／资料，不受筛选影响；补目录外依赖，目录内用原位置，目录外放关联资料。
- [ ] 同对象一次输出，多稿共用；同字节不同资料保留独立身份名称与声明。
- [ ] 普通名为编号＋标题，保留中文，自动替换非法字符／截短标题，保留编号与扩展；预览全量名称及原名映射。
- [ ] 按本阶段确认的发布范围排除证明、身份对应信息及禁止或未确认共享项，列出原因，不能安全排除则阻止输出；缺文件默认阻止，显式确认才输出不完整成果及报告。
- [ ] 每次新目录，冲突建议名由用户确认，不覆盖已有成果；README／资料声明／身份路径映射与校验清单，不成为完整备份。

## 代码与依赖

前置：[folders](../desktop-fieldwork-folders/requirements.md)、[identifiers](../desktop-fieldwork-identifiers/requirements.md)、[metadata-model](../desktop-fieldwork-metadata-model/requirements.md)、[exchange-closure](../desktop-fieldwork-exchange-closure/requirements.md)。

- 既有 `src/db/desktop/projectExchange.ts`。
- 既有 `src/db/desktop/projectAssetFiles.ts`。
- 既有 `src/db/desktop/projectAssetReferences.ts`。

## 开工条件

规格成熟度：**归属占位**。须先补 design.md 的本片阻断项与 ADR，不能用模板／文档门禁通过作为开工证据。

- 本片设计／字段／失败合同及适用 ADR 获批；draft 不是实施批准。
- 新持久字段同片接入交换、备份及完整性，不依赖后片补救。
- Pixso 精稿获批并补非 draft UI 对照后，才改桌面 UI。
