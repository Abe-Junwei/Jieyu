---
title: ADR 0186 - 基础正字法转换纳入 1d-6
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-14
source_of_truth: decision-record
depends_on:
  - ./0185-project-and-fieldwork-metadata.md
---

> 后续决定见 [ADR-0197](./0197-orthography-shared-units.md)。下文「独立新层」指独立保存文字，语段由各层共用。

# ADR 0186 · 基础正字法转换纳入 1d-6

用户在范围复核第 3 题选择 B，局部替代 ADR-0185 中转换整体后移的决定。首期交付正字法管理、字符变体、字体、规范化与排序配置，以及自定义基础规则、样例测试、预览和生成独立新层。研究者可以对照两种写法，保留原始记录。

生成结果保留当次来源与方案版本，之后独立编辑。输入辅助、多步骤转换、例外词典和方案版本管理不纳入本批。其余范围及实施审批条件不变。详见[字段与转换验收](../execution/specs/desktop-fieldwork-metadata-model/requirements.md#基础正字法转换)。
