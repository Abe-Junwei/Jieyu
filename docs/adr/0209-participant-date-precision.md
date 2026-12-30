---
title: ADR 0209 - 人物日期精度与开发格式 56
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-30
source_of_truth: decision-record
depends_on:
  - ./0154-workspace-foundation-format-and-coordination.md
  - ./0188-project-people-and-interlocutors.md
---

# ADR 0209 · 人物日期精度与开发格式 56

手测中，已知出生年月或同意年份的记录无法按实际精度保存。要求填完日会迫使记录者编造信息。用户确认两种日期都接受年、年月和完整日期，项目无需兼容旧格式。

## 决定

开发格式从 55 升至 56。移除 speakers.birth_year 和相应的修订键。出生日期使用 birth_date，知情同意确认日期使用 consent_date。两列允许 NULL 或有效的 YYYY、YYYY-MM、YYYY-MM-DD。规范文本自身可以区分精度，避免多列值或独立精度标记互相矛盾。年龄只作展示，未知日时显示约龄。

新填或修改的生日按本地日历拒绝未来值。既有日期的备份、恢复和历史回放只验证存储值的合法性。跨时区时，本地日历可能尚未到达录入时的日期。重新以本地今天校验会使合法的备份无法恢复。

沿用[格式边界](./0154-workspace-foundation-format-and-coordination.md)，旧库、旧包和结构不匹配的库均拒绝，保留原件，不迁移。此决定不冻结首发格式。验收范围见[人物日期规格](../execution/specs/desktop-fieldwork-metadata-model/design.md#人物日期与开发格式-56)。
