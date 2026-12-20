---
title: ADR 0185 - 项目语言与正字法目录并入田野元信息
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-14
source_of_truth: decision-record
depends_on:
  - ./0134-legacy-feature-gaps-assigned-to-slices.md
  - ./0181-multilingual-text-ranges-format.md
---

# ADR 0185 · 项目语言与正字法目录并入田野元信息

项目定义可供选择的语言、正字法和人物，材料记录实际使用情况。分两次设计目录和引用会让材料先录自由文本，再重新绑定。2026-12-13 用户确认合并规划，并按田野工作需要和桌面端实际可控范围缩减功能。

局部替代 ADR-0134 §5、§9 中涉及 3b 的归属及其独立排期。1d-6 通过同一套字段与面板承接项目目录及材料引用，取消切片 3 后单列的 3b。既有项目语言选择、层绑定和正文语言范围继续有效。原决定将地图、输入、转换等独立工具移出元信息验收。2026-12-14 用户追加语言分布基础地图至 a2a／f2a，基础转换另见 [ADR-0186](0186-basic-orthography-conversion.md)，原白名单内尚未交付的能力按需另评，不因并片视为已交付。其余切片的依赖检查仍由各自消费者承担。

解语只约束自己执行的操作。允许记录外部约定，不承担发表追踪、外部数据追回或机构审批。具体字段与分期见[范围审查](../execution/specs/desktop-fieldwork-metadata-model/requirements.md#范围审查)。本决定只变更范围归属，不批准新格式、产品实现或精稿。
