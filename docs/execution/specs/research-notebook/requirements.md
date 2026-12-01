---
title: 研究笔记与自由画布 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-11-30
source_of_truth: research-notebook-spec
---

# 研究笔记与自由画布 · requirements

范围见 [ADR-0150](../../../adr/0150-research-notebook-early-development.md)。

## 用户场景

1. 研究者在语段或词条旁记录发现，或转换已有备注。转换后正文只在研究笔记编辑，原位置可定位。
2. 研究者把笔记与证据加到专题，拖动整理假设。引文显示内容，可打开来源再返回原画布位置。
3. 研究者显式刷新证据、恢复误删笔记、交换完整项目，之后仍能找回引文及其历史。

## 首轮验收

- 首轮包含 ADR 的完整闭环。合成项目先覆盖两份候选合同的 C01–C11 和 E01–E11，并完成关闭重开读回。
- 合成验证通过后，独立真实项目副本复核备注转换、复杂词条引用和完整项目交换。
- 完整项目保留研究记录及历史。单稿件导出排除研究记录，同时保留原有普通备注规则。
