---
title: desktop-file-formats tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-file-formats-spec
---

# Tasks — 文件恢复与五种成果格式

- [x] 依据已确认行为整理design技术审阅稿及代码锚点。
- [x] 2026-11-01完成本轮接口/载荷与失败反例静态审查并修正发现的协议冲突；未替代运行验证。
- [ ] 完成设计中标出的选型/资源/平台实测；未验证不写成完成。
- [ ] 另出代码落位和定向测试Plan，未获实施确认不改代码。
- [ ] 按V13–V17实际执行行为验收与重开读回，附证据。
- [ ] 实现完成后清理此spec，持续门转发布清单。

本轮仅文档；检查用`npm run check:docs-governance`、`npm run typecheck`、`npm run check:agent-evals:smoke`、`npm run check:dev-agent-workflow-verify`及`git diff --check`。后续产品定向测试/桌面实测清单见design及总验收协议。

## 切片 6 消费资格合同

- [ ] 复用切片 2–3b 的领域资格／依赖接口，用同一固定数据核对导出、已交付查询及正式数据的资格处理；区分普通成果排除草稿／失效依赖与完整交换备份保留恢复资料。验证：结果／损失报告及往返读回，不要求上游在导出未交付时完成跨消费者比对。
