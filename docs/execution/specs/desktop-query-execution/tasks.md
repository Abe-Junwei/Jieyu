---
title: desktop-query-execution tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-03
source_of_truth: desktop-query-execution-spec
---

# Tasks — 查询执行

- [x] 整理准入/取消/结果封闭、正则子集与候选方案；静态审查补drainToken和准入反例。
- [ ] 对RE2包装器做Unicode/取消/打包/峰值内存验证并锁版本。
- [ ] 校准复杂度保护，保留所有拒绝原因与源位置测试。
- [ ] 拆准入协调、执行器、结果和UI代码任务并确认Plan。
- [ ] 按V08–V11及E14验证答案、跨窗口锁、5s取消与完整范围。
- [ ] 按[ADR-0154](../../../adr/0154-workspace-foundation-format-and-coordination.md)接替D11：真实writer/observer会话、提交项目修订通知、全部写入口服务端拒绝、历史摘要／概览按同版本整体刷新及writer退出；复用1d历史摘要，不从回执重建会话栈。独立验收不阻1d-5，证据回填[销账账本](../../governance/project-workspace-forwarded-scope.md)。
- [ ] 所有产品任务完成后删除本目录。

本轮无实现；文档检查及后续代码门见[总验收协议](../desktop-engineering-verification/design.md)。
