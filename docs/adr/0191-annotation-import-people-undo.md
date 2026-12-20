---
title: ADR 0191 - 候选 51 标注导入的人物撤销范围
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-18
source_of_truth: decision-record
depends_on:
  - ./0183-desktop-write-history-coverage.md
  - ./0188-project-people-and-interlocutors.md
---

# 候选 51 标注导入的人物撤销范围

## 背景

现有[桌面历史登记](../../scripts/desktop-history-coverage.json)的 D-exchange.importFile 在撤销标注导入时保留关联资料和人物。候选 51 要求用户在预览时明确来源身份与项目档案的对应。一次导入可能既复用已有档案，也为多个同名人士分别建档。

## 决定

2026-12-18 用户选择 B。仅适用于候选 51 外部标注导入。

- 人物对应、建档、语段和文稿归入同一事务、同一历史步骤。以稳定 ID 区分本次新建和复用的档案，不按姓名、显示编号或当前引用数量推断归属。
- 撤销一并撤回本次创建的档案和本次导入的关系。保留原有档案、共享资料和已用编号记录。任一新建人物有其他引用，拒绝整步，不移动历史，不留下部分结果或成功回执。
- 解除阻断后重新核对当前状态。重做按原 ID、原编号及原对应恢复。发生占号、失权或引用冲突时不得另建替代者。撤销后重投原导入请求只交付原回执，不能当成重做。
- 不改变转写区「新建并指派」撤销后保留档案的决定，也不涉及 JYT／JYM 独立安装、旧格式迁移或跨项目合并。

## 实施边界

格式 50 保持现有行为。联合切换至 51 时，按 [ADR-0183](./0183-desktop-write-history-coverage.md) 同步更新标注导入分支的决定、写点和场景。源文件单独入库与 LIFT 分支各自沿用已有合同。文稿回收、恢复、历史清除和文件保留须与人物撤回一起验收。决定及[隔离验证](../execution/specs/desktop-fieldwork-metadata-model/design.md#45-候选-51-生产联合切换准备)均不授权生产切换或格式冻结。
