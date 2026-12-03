---
title: desktop-query-execution requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-03
source_of_truth: desktop-query-execution-spec
---

# Requirements — 查询执行与资源

落实ADR-0100 E08–E10/E14：全项目跨窗锁、确认取消、稳定完整结果、可控正则和容量目标。正式语义源为[查询文法](../desktop-professional-query/design.md)，不在本目录平行定义算子。

- [x] 正则候选/许可/集成代价及执行协议已比较。
- [ ] 包装器版本、打包大小、内存/正确性实测完成后锁定依赖。
- [ ] 复杂度保护初值经8GB基线校准，准确报错且不改产品上限。
- [ ] 单写者/只读/worker取消迟到路径与固定答案集通过真实验收。

实现锚点：projectSession.ts、corpusQuery.ts、DesktopCorpusQueryPanel.tsx；拟projectCoordinator.ts、corpusQueryWorker.ts。具体落位在实施Plan确认，任务全完成删除目录。

- [ ] 按[ADR-0154](../../../adr/0154-workspace-foundation-format-and-coordination.md)接替D11：真实writer/observer会话、提交项目修订通知、全部写入口服务端拒绝、历史摘要／概览按同版本整体刷新及writer退出；复用1d历史摘要，不从回执重建会话栈。独立验收不阻1d-5，证据回填[销账账本](../../governance/project-workspace-forwarded-scope.md)。
