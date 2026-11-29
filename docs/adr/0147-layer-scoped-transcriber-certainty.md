---
title: ADR 0147 - 人工确信度按正文层保存
doc_type: adr
status: superseded
owner: repo
last_reviewed: 2026-11-29
source_of_truth: decision-record
depends_on:
  - ./0086-desktop-release-scope-and-format-freeze.md
  - ./0132-layer-scoped-transcription-and-legacy-create-routing.md
  - ./0140-unit-text-audios.md
---

# ADR 0147：人工确信度按正文层保存

> 2026-11-29：由 [ADR-0149](./0149-text-edits-preserve-transcriber-certainty.md) 承接；旧正文保留为历史决定。

## 背景

用户确认同一句的转写和译文独立判断、空卡可主动标记，正文实际改变后清除本层判断。原格式 35 的共享 `units.self_certainty` 无法表达这些语义。本决定承接已确认的 1b-6 实施规划与按层确信存储提案。

## 决定

1. 开发格式升为 36，删除 `units.self_certainty`，在 `unit_texts` 保存可空 `self_certainty`，只接受 `not_understood`、`uncertain`、`certain`。不回退共享值，不影响机器 `confidence`。
2. 正文身份仍为 `(unit_id, layer_id, role)`，role 由目标层派生。空卡首次标记确信或添加层备注时在同一事务创建空正文载体。正文、备注、录音和非空确信共用稳定正文身份。
3. 正文实际变化清除本层确信，无变化保存保留。撤销同时恢复原正文和确信。清空正文仍保留备注、录音载体；撤销后续改动不能覆盖新的元数据。
4. 拆分仅非空侧继承原层确信；合并逐层计算，任何来源无行或未标记则为 NULL，否则取最不确定档。多段一次事务生成一个最终句段，逐个来源记录映射，一步撤销。
5. 依照 ADR-0140 的开发格式冻结规则，不迁移旧库。旧格式打开时拒绝且不改文件字节；旧 JYT 也不能作为迁移入口。合成验收项目重建，用户原材料不删除。格式、全部读写消费者、快照、撤销及交换同批切换。
6. 工作区空卡备注以 unitId/textLayerId 作为业务目标，在事务内解析为既有 unit_text 锚点；波形备注使用 unit 锚点。批量备注每段各建独立记录，整批同一回执和撤销帧。编辑与删除只作用于指定备注，保留多语言内容及分类。

## 未选方案

- 共享值兜底或双写：会重新引入跨层污染。
- 预建所有空正文：制造没有内容的身份与清理负担。
- 单独确信表：已有正文身份足以承载。
- 给格式 35 原地补列：违反当前开发格式冻结与不迁移边界。

## 验证与交付边界

使用注册业务入口写入、重查、关闭重开验证两层不同值、空载体、正文保存和撤销、拆合与交换。真实工作区入口和 E2E 另见转写规格验收记录；本 ADR 的 accepted 状态仅表示存储决定，不表示产品实机验收通过。
