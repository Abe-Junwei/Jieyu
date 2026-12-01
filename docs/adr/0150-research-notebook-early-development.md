---
title: ADR 0150 - 研究笔记与自由画布有限开放
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-11-30
source_of_truth: decision-record
depends_on:
  - ./0086-desktop-release-scope-and-format-freeze.md
  - ./0099-desktop-product-design-and-release-contract.md
---

# ADR 0150：研究笔记与自由画布有限开放

2026-11-30 用户确认，将研究笔记和自由画布加入 ADR-0086 的 M4 后提前开发白名单。首发继续按现有条件放行。

首轮产品试用覆盖材料旁记录发现、嵌入语段及词条／义项引文、备注转换、加入专题与自由拖动、回源返回、共享证据刷新、删除恢复及完整项目交换。开发和验证可分片，首轮试用验收范围包含上述完整闭环。

先用可重建的合成项目验证正常路径、事务失败、重开读回和交换。通过后用独立真实项目副本复核已有备注、复杂词条与完整项目交换。原项目仅用于生成副本。副本格式不兼容时，另行解决受支持的验证路径，继续遵守现有格式准入规则。

本决定补充 ADR-0086 的白名单。具体技术合同和产品精稿由 SDD 承接，格式冻结条件继续适用。
