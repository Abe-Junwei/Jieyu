---
title: desktop-analysis-time tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-analysis-time-spec
---

# Tasks — 局部分析、历史与毫秒时间

- [x] 依据已确认行为整理design技术审阅稿及代码锚点。
- [x] 2026-11-01完成本轮接口/载荷与失败反例静态审查并修正发现的协议冲突；未替代运行验证。
- [ ] 完成设计中标出的选型/资源/平台实测；未验证不写成完成。
- [ ] 另出代码落位和定向测试Plan，未获实施确认不改代码。
- [ ] 按V03/V04/V06/V14实际执行行为验收与重开读回，附证据。
- [ ] 实现完成后清理此spec，持续门转发布清单。

本轮仅文档；检查用`npm run check:docs-governance`、`npm run typecheck`、`npm run check:agent-evals:smoke`、`npm run check:dev-agent-workflow-verify`及`git diff --check`。后续产品定向测试/桌面实测清单见design及总验收协议。

## 切片 2 的下游衔接

- [ ] 交付由领域代码拥有、无 UI 耦合的资格／字段与关系依赖判断接口；覆盖局部失效、仅 gloss 失效、歧义扩大、无关字段变化及改回同值的修订反例。验证：领域定向 Vitest；不要求尚未交付的切片 4 查询或切片 6 导出作为本片退出证据。
- [ ] 向切片 4／6 提供可复用的固定数据与资格预期，消费者在各自退出时核对一致性，不在此提前勾选消费者已通过。
