---
title: ADR 0207 - 开发完成并入 main 后默认开放
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-25
source_of_truth: decision-record
---

# ADR 0207：开发完成并入 main 后默认开放

## 状态

accepted。取代仓库原先「高风险或 UI 觉察大改默认套 flag、`false` 合并、自用一周后再切默认 `true`」的放量规则。旧 ADR 正文不改。

## 背景

原先把「代码合进 main」和「默认安装里能看见」拆开：新界面先默认关闭，开发者再用构建期 `VITE_*` 打开后自用一周。这些开关没有对应的应用内运行时入口。默认启动看不到已完成功能，自用和验收都要额外开环境变量。2026-12-25 用户决定改掉这条规则。

## 决策

1. 开发完成并入 `main` 的功能默认开放。默认构建直接可用。
2. 除非用户明确要求，不新增 feature flag。
3. 已有 flag 的默认值仍以 [`src/ai/config/featureFlags.ts`](../../src/ai/config/featureFlags.ts) 为准。改默认值或清理开关须用户明确要求。
4. 现行工程约束写在 [ENGINEERING.md](../../ENGINEERING.md) §5.5。flag 默认值不写进本篇。

## 影响

- 新功能不再靠默认关闭来换取自用观察期。
- 未完成、未授权或用户明确要求先藏起来的能力，仍按当次授权处理。
- 手册只写当前默认构建里实际可用的步骤。

## 被放弃的备选方案

1. 继续默认关闭，再靠自用一周后切默认。
2. 给每个已有开关补应用内运行时入口。
