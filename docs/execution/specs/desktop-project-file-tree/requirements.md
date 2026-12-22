---
title: 逻辑文件夹 P0 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-project-file-tree-spec
---

# 当前批次 P0 决策与验证准备

唯一归属：**当前规划批次 1d-6 准备阶段 P0**。执行顺序仅由[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)维护；本规格不另排队列，不在 17 份生产交付规格之内。

## 目标与边界

只完成本批次合同、技术方案及隔离探针的准备与审阅，不实施产品。单库、逻辑目录与原哈希存储不变。目录模型、计数器、批次回收记录和字段方案必须在对应片写实，不以模板充当技术设计。

生产需求分别由目录、编号、元数据、导入与生命周期规格承载，入口见[规格归属索引](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)。逐项用户决策保留在研究中，不在 P0 复制一份功能验收。

成果范围／命名／依赖文件／损失／敏感文档／安全发布只见后续 [export-common](../desktop-fieldwork-export-common/requirements.md)，格式及三馆归属以主路线图为准，不是本 P0 的开工或退出前置。

## P0 场景

审阅者能追到已确认需求、真实调用链、待定技术方案和验证证据；实现者不能从归属占位直接进入编码。

## 退出标准

- [ ] 核对 schema、overview／assets、创建／导入、历史／回执、回收及新增数据的交换备份闭包。
- [ ] a／f 联合评审安排、a–g 真实依赖及逐片验收与首发前统一冻结策略明确；各片设计阻断列明。
- [ ] 对应片在实施前写实目录归属、编号事务、回收批次等技术方案，并审阅相关 ADR。
- [ ] 审阅隔离 schema／事务探针计划，覆盖循环／跨项目／重名／修订冲突、失败回滚及连接重开。
- [ ] 获准运行探针后留下可运行证据；未运行不标通过，P0 本身不批准产品实施。
- [ ] 沿 ADR-0154：不兼容旧格式项目与包拒绝且原字节不变；无 migrator、无无编号旧对象过渡模式。

## 代码与验证边界

主进程领域模块、operationContract、editReceipts、sessionHistory、schema、projectExchange／Payload、dailyBackup。每个实际 DDL 变更同次更新版本／签名／表清单、包及备份合同；纯 UI 片不空升版本。

文档检查与探针／产品验证分别报告。macOS／Windows／Ubuntu CI 不扩大正式发行承诺。无真实项目迁移与清除操作。
