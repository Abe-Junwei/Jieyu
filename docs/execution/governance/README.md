---
title: execution/governance 文档索引
doc_type: execution-governance-index
status: active
owner: repo
last_reviewed: 2026-12-15
source_of_truth: governance-index
---

# execution/governance 文档索引

这里只留仍被检查脚本或现行门禁引用的台账。

## 文档治理运行口径

1. 严格治理面：`npm run check:docs-governance`
2. 全仓链接报告：`npm run report:docs-link-debt`（只报告，不阻塞合并）

改索引、architecture、services、adr 或 release-gates 后跑第 1 条。大范围删改链接后再跑第 2 条。

## 当前台账

- [桌面持久化验收证据](./desktop-persistence-evidence.md)按提交抽查重开读回记录与独立审查结果。
- [项目工作区前移功能销账](./project-workspace-forwarded-scope.md)：五片退出时核对原路线图细项、剩余范围及实际验收证据。
- [i18n-hardcoded-remediation-ledger-2026-05-08.md](./i18n-hardcoded-remediation-ledger-2026-05-08.md)
- [knip-exception-ledger-2026-05-08.md](./knip-exception-ledger-2026-05-08.md)

产品事实写回 `../../architecture/` 或 `../../adr/`。不要在这里新增一次性审查报告。
