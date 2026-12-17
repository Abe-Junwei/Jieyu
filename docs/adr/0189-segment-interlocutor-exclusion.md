---
title: ADR 0189 - 语段会话人身份互斥与批量改派
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-17
source_of_truth: decision-record
depends_on:
  - ./0188-project-people-and-interlocutors.md
---

# 语段会话人身份互斥与批量改派

2026-12-17 用户确认，补充 [ADR-0188](./0188-project-people-and-interlocutors.md)。本决定限定产品语义，精稿采用、格式与实施另行确认。

说话人和受话人统称「会话人」。同一人物可以在不同语段承担不同身份，但同一语段的说话人不得同时是该段的受话人。按项目人物 ID 判断，匿名人物同样适用。「全体在场人员」指说话人以外的在场人员，仍按范围记录，不展开为个人名单。

- **单段**。从共用名单选择已有另一身份的人时，先展示变更后果。取消保持原值。确认后一次移除其原身份并完成改派，保留其他受话人，整次操作可一次撤销。不能默认把原说话人变成受话人。
- **批量**。各段的受话人可能不同。逐人增减可保留各自的其他受话人。部分选中时点击只补齐缺少此人的语段，全部选中时点击从各段移除此人。
- **批量冲突**。只要有一段会造成身份重合，整批不改，提示冲突语段数并允许定位。避免用户误以为整批已生效，或未看过各段就被批量换掉身份。

交互与验收见[会话人指派](../execution/specs/desktop-fieldwork-metadata-panels/design.md#会话人指派)，数据约束见[模型 §31](../execution/specs/desktop-fieldwork-metadata-model/design.md#31-项目人物与语段会话人实施提案)。
