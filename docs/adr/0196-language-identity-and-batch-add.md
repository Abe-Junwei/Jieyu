---
title: ADR 0196 - 同名语言节点与资料语言批量追加
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-21
source_of_truth: decision-record
depends_on:
  - ./0187-project-language-directory-format.md
  - ./0194-fieldwork-rosters-and-permissions.md
  - ./0195-defer-fieldwork-permissions-to-export.md
---

# ADR 0196 · 同名语言节点与资料语言批量追加

2026-12-21 确认 1d-6 收尾的两项选择。沿用项目内稳定身份和资料语言与正字法的现有绑定。仅确定施工范围，不批准实施、格式冻结或默认开放。

## D1 选 B · 同级允许完全同名

同一父节点下也可登记同名、同 ISO 或均无编码的不同节点。名称、ISO 和路径用于查找和辨认，重复时提示，允许明确新建或复用。若仍有多个相同候选，提供可区分的辅助信息。新建取得独立身份，复用按指定 ID，不按名称、路径或 ISO 合并、覆盖或拒绝。保留同一 ID 的引用去重、层级、防环及独立的 Glottocode 唯一约束。

## D2 选 B · 资料语言只批量追加

不同资料的同一语言可能绑定不同正字法。批量编辑只允许保持或追加项目中已有的语言，逐份按语言 ID 去重。保持每份资料原有的全部语言和方案，包括未指定方案的状态。新增关联不指定方案，不套用项目默认值。移除、更正和选择方案留给单项编辑。文稿语言不开放批量编辑。

同类批量的其他字段仍按[模型 §47](../execution/specs/desktop-fieldwork-metadata-model/design.md#47-三批收尾合同)执行。许可授权与发布分享继续按 [ADR-0195](0195-defer-fieldwork-permissions-to-export.md) 后移。

## D1 范围澄清（2026-12-21）

“同码可重复”仅指 ISO 639-3。项目内非空 Glottocode 仍唯一。两个参考库条目共用同一 Glottocode 时，显示占用该码的节点及路径，说明可选择已有节点，或更正、明确移除本次新建条目的 Glottocode 后再建。取消保留原记录，不自动合并或清码。详见[第一批 1.1](../execution/specs/desktop-fieldwork-metadata-model/design.md#47-三批收尾合同)和[面板提示](../execution/specs/desktop-fieldwork-metadata-panels/design.md#三批收尾的面板范围)。
