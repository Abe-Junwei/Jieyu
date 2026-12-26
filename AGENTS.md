---
title: AGENTS.md — Jieyu cross-tool agent baseline
status: active
owner: repo
last_reviewed: 2026-12-25
applies_to: ["cursor", "github-copilot", "kimi-cli"]
---

# Agent instructions (Jieyu)

在安全与权限边界内，当前用户指令优先于技能。按任务查阅 [路由表](AI_QUICKSTART.md) 和 [工程约束](ENGINEERING.md) 相关章节。

## Jieyu 项目约束

- **编排层 vs controller 边界、目录落位、复杂度阈值（300 行 / 12 hooks）、面板 CSS 双层边框**：见 [ENGINEERING.md](ENGINEERING.md) §0 / §一 / §二 / §三 / §九。
- 风险评估、调研与 SDD 触发条件见 [工程约束 §五](ENGINEERING.md)。

- **ReadyWorkspace 装配**：波形 / UI state / segment scope 的 API **不得**从 `useTranscriptionData` 的 `data` 上取；见 [docs/architecture/ReadyWorkspace-数据域与壳层装配边界.md](docs/architecture/ReadyWorkspace-数据域与壳层装配边界.md)；门禁含于 `npm run check:architecture-guard`（`audit:ready-workspace-timeline-host`）。
- **docs 落位与治理**：[.cursor/rules/jieyu-docs-governance.mdc](.cursor/rules/jieyu-docs-governance.mdc) 与 `npm run check:docs-governance`。
- **文档打架时**：能核对的以代码和当次检查为准。产品形状只看 [仓库现状](docs/architecture/仓库现状与代码地图.md)。其余 architecture 文档只在 [AI_QUICKSTART](AI_QUICKSTART.md) 路由命中时读。为什么见 [ADR-0049](docs/adr/0049-decisions-not-current-state-inventories.md)。历史规划只作上下文。


- **桌面交付**：产品只做桌面版（[ADR-0063](docs/adr/0063-desktop-only-after-electron-skeleton.md)）。新或敏感的 Web API 用特性检测；#329 完成前合并门槛仍是 `npm run test:e2e:chromium`；桌面冒烟与桌面流程（`desktop-flow`，`npm run test:e2e:desktop-project`）见 `.github/workflows/electron-smoke.yml`。智能体默认靠 CI `desktop-flow`，不在本机跑整套；确需本机验证时只跑相关用例：`npm run test:e2e:desktop-project -- --grep "<用例名>"`。本机脚本默认设 `JIEYU_DESKTOP_HIDE_WINDOW=1`，测试窗口不显示、不抢焦点；CI 保持显示。
- **精稿／视觉／handoff**：先按 [ENGINEERING.md §5.2.2](ENGINEERING.md#522-精稿先核实--定差异--出稿--采用与清退) 核实现状、设计依据和授权，再出稿。评审退回时必须在原画板上局部修改，保留节点 ID，禁止另画一套或清空重建。采用与旧稿退出按 [设计正文 §10.1](design/jieyu-paper/DESIGN.md#101-稿件生命周期与变更收尾)。用户可见文案走 `dictKeys`／字典。
- **AI formatter 文案 vs UI 文案分层**：模型/工具输出固定句式放 `src/ai/messages/`，与界面字典不混命名空间。
- **单人合并门槛**：完成前必跑 `npm run typecheck` + 触及域的 `vitest`；路径触发的本地检查、桌面语言和基线规则见 [ENGINEERING.md §8.1](ENGINEERING.md#81-按改动触发本地检查)。桌面相关 E2E 按 AI_QUICKSTART 路由，旧网页仍跑 `npm run test:e2e:chromium`。E2E 修稳，不长期 skip。依赖手动升，顺序见 [DEPENDENCY_UPGRADE_PLAYBOOK.md](docs/development/DEPENDENCY_UPGRADE_PLAYBOOK.md)。
- **数据访问（P2-3）**：新的存储操作走 [ADR-0048](docs/adr/0048-storage-port.md) 的业务操作接口（`src/db/storagePort.ts`）。一次操作一次事务，调用方不传表名、不拿事务回调。浏览器实现是 Dexie Table API；SQLite 实现是 #275。既有直连 db 的模块由 #280 分批迁。不再新增 `db.collections.*`；`findOne` / `removeBySelector` 遇到没有索引的选择器在开发和测试里会抛 `DexieNonIndexedQueryError`。整表读必须显式（`toArray()` 或 `find().exec()` 加 `shortcut:` 注释说明为什么可以）。
- **智能体运行时**：只有 Vercel AI SDK `ToolLoopAgent`（`src/ai/runtime/`）。多步循环、工具结果回到模型、审批都只接这里；`src/ai/chat/agentLoopRunner.ts` / `agentLoop.ts` 冻结，只修 bug。领域代码不读某个运行时的私有字段。见 [ADR-0056](docs/adr/0056-single-agent-runtime-toolloopagent.md) 与主路线图 §2.2.0。
- **Feature flag**：开发完成并入 `main` 后默认开放。除非用户明确要求，不新增开关。已有 flag 的默认值以 [src/ai/config/featureFlags.ts](src/ai/config/featureFlags.ts) 为准；见 [ADR-0207](docs/adr/0207-completed-work-ships-enabled.md) 与 [ENGINEERING.md](ENGINEERING.md) §五。桌面自用启动用 `npm run desktop:dev`，不要写 `VITE_*`。核对默认构建时报告提交号、`git status` 是否干净、以及 `env | grep VITE_` 是否为空。

## 执行边界

- 范围明确且获授权时，按现有范式完成最小充分改动并验证。清理本次改动产生的冗余，保护其他工作。
- 自行核实技术问题。仅重要产品、架构、数据兼容性取舍或缺少授权时询问。继续不受阻的部分。
- 完成验证后按功能本地提交本次改动并附证据。推送、创建 PR、合并、删除、外发和不可逆操作须有明确授权。保护凭证与私人语料。

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:

- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"
- Code reviews trace function call chains and end-to-end data flow (input → transform → persistence → readback). File-level / existence-only checks are not sufficient.
- 持久化行为变更在提交前必须由未参与实施的审查者独立审查。仅交接原始需求、已确认合同、改动范围与验收条件，不传实施推理。审查者独立追踪完整数据流、检查反例，主代理处理发现并复验。
- 提交时附独立审查结论和实际写入 → 重开 → 读回的业务结果与证据，注明重开层级。涉及迁移、撤销或恢复时覆盖相应路径。抽查口径见[持久化验收证据基线](docs/execution/governance/desktop-persistence-evidence.md)。

未经实际验证，不得宣称"已完成"或"已修复"。

#### Code Review Hard Rules

When asked for a code review, always perform a behavior + data-flow audit, not a file-level scan:

- Trace reachable entry points: UI actions, routes, commands, workers, event emitters, scheduled jobs, scripts, service APIs.
- Follow the full chain: entry → state transition → side effect → persistence → cache/audit/log → readback.
- "Still referenced" ≠ useful. Code can be dead even when called, if its result no longer affects state, persistence, UI, downstream behavior, logs, or tests.
- Separate production / test-only / dev-only / fixture / story-demo / migration / script usage before declaring dead code.
- Check hidden risks: stale callbacks, un-awaited async, swallowed errors, feature flags making branches unreachable, orphaned listeners, duplicate subscriptions, stale cache writes, missing cleanup, migration gaps, old enum/value compatibility, permission/fallback paths, build vs runtime environment differences.
- For persistence: write → reload/requery → readback verification required.
- For tests: assert business outcomes via real entry points, not mock call counts or snapshots.
- Report findings with: broken path, why existing checks missed it, concrete verification needed for the fix.

适用检查与合并门槛见 [AI_QUICKSTART §4](AI_QUICKSTART.md)。按任务复杂度决定是否委派，主代理负责整合和最终验证。
