---
title: 桌面写入历史覆盖门禁 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-13
source_of_truth: desktop-history-coverage-spec
---

# Tasks — 桌面写入历史覆盖门禁

## 执行顺序

1d-5 合并后独立启动。按[需求](./requirements.md)和[设计](./design.md)执行。

- [ ] 盘点所有写者、调用路径和分支，建立独立于生产契约的测试登记与 CI 检查。补测未登记旁路、漏用例、误标 read 和未批准放宽。
- [ ] 先跑通单稿跳过状态、正文合组、共享资料改名、资料清除。接入同连接写入计数、真实回读和回放，故意漏帧、错范围、漏共享参与者、误报无变化、错删步骤、重做漏字段，逐项证明能拦截。
- [ ] 分域拆除 keep，补缺失的撤销能力。逐项复核 clear、不可逆及 preserve，冻结独立名单、理由、范围、批准记录和回放用例。核对复合回滚、重试、旧回执、修订和异步竞态。
- [ ] 用 fast-check 组合编辑、撤销、重做、跳回、清理与跨稿操作，保留失败种子。核对持久结果、摘要和各栈。确认无待迁项，运行 typecheck、定向 Vitest、文档及工作流检查，核对 CI 全量执行证据。

## 历史探针（修复前）

核查基线 95e2e235e。运行 operationContract、sessionHistory、historyJump、projectMetadata、projectAssetPurge 共 85 项通过。另用两项临时 SQLite 探针，完成后移除。

- 模拟 units.setSkipProcessing 漏记一次 rememberHistoryFrame，units.get 读回 true，历史与写前相同，同号重试仍未补帧。此为故障注入。直接调用中断策略解析器，虚构的 analysis.future、lexicon.future 配空参数返回空范围，其他未知方法抛错。虚构方法未注册到 IPC。
- 使用独立合成附件项目，assets.purge 返回 purged，重查资料已不存在，项目 undo 从 2 帧降为 0，revision 从 2 升为 3。该方法声明 keep，实际按资料 ID 移除步骤。
