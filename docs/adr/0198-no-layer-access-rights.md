---
title: ADR 0198 - 层不设访问限制
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-21
source_of_truth: decision-record
depends_on:
  - ./0195-defer-fieldwork-permissions-to-export.md
  - ./0197-orthography-shared-units.md
---

# ADR 0198 · 层不设访问限制

2026-12-21 用户决定取消层级访问限制。所有层均无独立访问等级，包括语段来源层、手工添加和转换生成的正字法转写层。层的归属与文字来源只表达数据关系，不决定访问权限。

- 层的创建、编辑、转换、预览、撤销重做和交换恢复不提供或计算层访问等级。取消输入层继承、宿主与输入层比较、冲突阻断及相关提示。切片 6 也不安排恢复此功能。
- 去掉层级标记不表示内容公开。人物、资料、词条和文献等对象的既有保护及 [ADR-0195](./0195-defer-fieldwork-permissions-to-export.md) 的发布分享范围不变。共用语段、删除和引用保护继续按 [ADR-0197](./0197-orthography-shared-units.md) 执行。
- 候选 52 及以前仍有 layers.access_rights。按[模型 §27.1](../execution/specs/desktop-fieldwork-metadata-model/design.md#271-规则与对象)核对并清退旧列和旧入口，遵守既有格式审阅及旧格式拒绝合同。[候选 53](0199-orthography-conversion-format.md) 清退层及其旧 Tier 映射，保留语段正文自身的独立字段，不改写既有项目或包。
