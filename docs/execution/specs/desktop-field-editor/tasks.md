---
title: desktop-field-editor tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-field-editor-spec
---

# Tasks — 完整词典与项目字段编辑

- [x] 依据已确认行为整理design技术审阅稿及代码锚点。
- [x] 2026-11-01完成本轮接口/载荷与失败反例静态审查并修正发现的协议冲突；未替代运行验证。
- [ ] 完成设计中标出的选型/资源/平台实测；未验证不写成完成。
- [ ] 另出代码落位和定向测试Plan，未获实施确认不改代码。
- [ ] 按V05/V07实际执行行为验收与重开读回，附证据。
- [ ] 实现完成后清理此spec，持续门转发布清单。

本轮仅文档；检查用`npm run check:docs-governance`、`npm run typecheck`、`npm run check:agent-evals:smoke`、`npm run check:dev-agent-workflow-verify`及`git diff --check`。后续产品定向测试/桌面实测清单见design及总验收协议。

## 切片 3／3b 的下游衔接

- [ ] 在所属领域交付类型化字段、词典及语言／正字法关系的资格与依赖判断接口，覆盖正式值／持久草稿隔离、定义修订、引用变化与无关修改；3b 按其开工规格接替对应项。验证：领域定向 Vitest，不把尚未交付的查询／导出列为 2–3b 退出前置。
- [ ] 将接口和固定资格预期交给切片 4／6；查询、统计及导出的消费者一致性在实际交付该消费者的切片验证。
