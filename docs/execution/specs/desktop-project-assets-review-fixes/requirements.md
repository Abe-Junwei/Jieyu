---
title: 1d-2 独立复审修正要求
doc_type: execution-spec-requirements
status: active
owner: repo
last_reviewed: 2026-12-05
source_of_truth: desktop-project-assets-review-fixes-spec
---

# 1d-2 独立复审修正

- 拆分只分配实际拆开的语段关联，关联和语段结构须一同撤销、重做并重开读回。
- 清除预检失败时可重连原件并继续完整备份。合并冲突须显式确认并重开读回，已保留目标的解除操作可撤销。
- 单稿资料回执随完整所选稿闭包往返。迟到的导入候选不能覆盖关联草稿。关闭语段选择器后，后退不重开选择器。窄窗长文件名可换行。
- 沿用 [ADR-0158](../../../adr/0158-project-assets-format-and-file-publication.md) 的格式和安全规则。资料库 UI 默认开启，允许通过环境变量显式关闭。

## 30 天回收站规则

资料软删除后保留 30 天。预留恢复入口并允许确认后提前清除。到期后在项目打开时安全清理。依据 [ADR-0163](../../../adr/0163-project-asset-trash-retention.md)。
