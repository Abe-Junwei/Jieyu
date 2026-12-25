---
title: AI_QUICKSTART — 解语跨工具 AI 上手指引
doc_type: agent-quickstart
status: active
owner: repo
last_reviewed: 2026-12-25
applies_to: ["cursor", "github-copilot", "kimi-cli"]
---

# AI_QUICKSTART — 解语 (Jieyu) 跨工具 AI 上手指引

## 1. 按任务查阅

- 工程约束与落位查 [ENGINEERING.md](ENGINEERING.md) 对应章节。
- 结构拆分或热点治理查 [代码治理](docs/architecture/code-governance-plan-2026-05-06.md)，以当次架构守卫为准。
- 产品入口、存储与旧网页范围查 [仓库现状](docs/architecture/仓库现状与代码地图.md)。

> **首发合同**：[ADR-0099](docs/adr/0099-desktop-product-design-and-release-contract.md) 定产品范围，[ADR-0100](docs/adr/0100-desktop-engineering-contract.md) 定保存／草稿／复核／查询／文件及新增自定义字段、四类成果用途和性能阻断目标；[工程规格](docs/execution/specs/desktop-engineering-contract/requirements.md) 仍待技术定稿，[验收清单](docs/execution/release-gates/desktop-product-design-acceptance.md) 未通过。ADR-0098 模型交付仍后移。

> **当前冻结/有限开放按 [ADR-0086](docs/adr/0086-desktop-release-scope-and-format-freeze.md)**：M4 前推进单库主线；M4 合成项目闭环通过后仅开放指定白名单，其他新功能继续冻结。#275 为首发单库集成终验，不是白名单开工前置。下一刀与验收见[主路线图 §3](docs/execution/plans/解语-主路线图-master-roadmap-2026-06-01.md)，删除恢复见 ADR-0087；旧 ADR 正文保留。

涉及 ReadyWorkspace 装配或排期时查 §2 对应行。

## 2. task → doc 路由表（按任务类型挑读）

| 任务类型 | 先读 | 再读 |
| --- | --- | --- |
| 改时间轴 / 时间轴单元 / 时间轴布局 | [timeline-unit-governance.md](docs/architecture/timeline-unit-governance.md) | [ReadyWorkspace-数据域与壳层装配边界.md](docs/architecture/ReadyWorkspace-数据域与壳层装配边界.md) |
| 改 ReadyWorkspace / 侧栏 / 媒体生命周期 | [ReadyWorkspace-数据域与壳层装配边界.md](docs/architecture/ReadyWorkspace-数据域与壳层装配边界.md) | [仓库现状与代码地图.md](docs/architecture/仓库现状与代码地图.md) |
| 改页面 controller / orchestrator | [ENGINEERING.md](ENGINEERING.md) §一 / §三 / §五 | [code-governance-plan-2026-05-06.md](docs/architecture/code-governance-plan-2026-05-06.md) |
| 改 AI chat / tool / message formatter | `src/ai/messages/` 与 `src/ai/chat/`；UI 文案 vs formatter 分层见 [ENGINEERING.md](ENGINEERING.md) 权威范围段 | 聊天窗口是 `src/pages/TranscriptionPage.ChatWindow.tsx`。触及 `src/ai/**` 跑 `check:agent-evals:full` |
| 看当前阶段或排期 | [主路线图](docs/execution/plans/解语-主路线图-master-roadmap-2026-06-01.md) 文首唯一执行队列 | [试用地图](docs/wayfinder/trial-handoff/map.md)（只管交给试用者这一程）；项目工作区五片退出核[前移销账账本](docs/execution/governance/project-workspace-forwarded-scope.md) |
| 内置帮助 / 用户手册 / 文档截图 | [使用说明维护入口](user-guide/README.md) · [调研与落地方案](docs/execution/plans/desktop-user-guide-research-and-delivery-2026-11-26.md) | [draft spec](docs/execution/specs/desktop-user-guide/requirements.md)；仍待实施确认与 Pixso 精稿 |
| 发布前检查 | 本文 §4 | 桌面试用发布以 [GitHub #282](https://github.com/Abe-Junwei/Jieyu/issues/282) 为准 |
| Agent 运行时架构 / 写 gate / Runner / workflow | [主路线图 §2.2.0 统一路线](docs/execution/plans/解语-主路线图-master-roadmap-2026-06-01.md) · [ADR-0056](docs/adr/0056-single-agent-runtime-toolloopagent.md) | 动手前先对 §2.2.0 的三问。运行时只有 Vercel AI SDK 的 ToolLoopAgent（`src/ai/runtime/`，A15 [#314](https://github.com/Abe-Junwei/Jieyu/issues/314)，flag 关）；`agentLoopRunner` / `agentLoop` 冻结，architecture guard 锁行数。B16a [#315](https://github.com/Abe-Junwei/Jieyu/issues/315)、B16b [#317](https://github.com/Abe-Junwei/Jieyu/issues/317)、B17 [#316](https://github.com/Abe-Junwei/Jieyu/issues/316) 的工具要排进 R3 批次才算端到端。[ai-agent-runtime-security-local-first.md](docs/architecture/ai-agent-runtime-security-local-first.md) · `src/ai/runtime/commitToolEffects.ts` |
| 改 db schema / persistence | [ADR 当前有效条款](docs/adr/README.md#桌面存储当前有效条款)；写→reload→readback 见 [AGENTS.md](AGENTS.md) §4 | [ADR-0048](docs/adr/0048-storage-port.md) · 定向 `vitest` |
| 改本地上下文工具 | `src/ai/chat/localContextTools.ts` | 定向 `vitest` |
| 改 CSS / 面板视觉层级 | [ENGINEERING.md](ENGINEERING.md) §九 双层边框规则 | [CSS架构与模板复用规范.md](docs/architecture/CSS架构与模板复用规范.md) · [CSS浏览器兼容矩阵.md](docs/architecture/CSS浏览器兼容矩阵.md) |
| 画／改／评审桌面精稿、反向同步，或改桌面 UI | [ENGINEERING.md §5.2.2](ENGINEERING.md#522-精稿先核实--定差异--出稿--采用与清退) · [DESIGN.md](DESIGN.md) · [Pixso 工作区](docs/adr/0193-pixso-workspaces-and-node-identity.md) | [设计正文 §10.1](design/jieyu-paper/DESIGN.md#101-稿件生命周期与变更收尾) · [设计台账](design/jieyu-paper/design-registry.json) · [design/jieyu-paper/SKILL.md](design/jieyu-paper/SKILL.md) |
| 新用或敏感的 Web API | [ADR-0063](docs/adr/0063-desktop-only-after-electron-skeleton.md)（只交付桌面版；`browserslist` 为 Electron 44 的 Chromium 152） | 桌面页面、壳层、`src/db/desktop`：`npm run test:e2e:desktop-project`。仍走旧网页的组：`npm run test:e2e:chromium` |
| 改转写深链 / 语音 ActionId | `src/utils/transcriptionUrlDeepLink.ts` | [transcription-voice-action-id-registry-contract.md](docs/architecture/transcription-voice-action-id-registry-contract.md) |
| 改层名 / tier / track / unitId | [术语表.md](docs/architecture/术语表.md) | [ADR-006](docs/adr/adr-006-linguistic-subgraph-unitid-utterances-retirement.md) |
| 改词典 / 正字法互操作 | [dmlex/README.md](docs/architecture/dmlex/README.md) | [provider-neutral-orthography-interop-contract.md](docs/architecture/provider-neutral-orthography-interop-contract.md) |
| 改浏览器 Dexie 事务 / PWA | [dexie4-safari-transaction-psd-patterns.md](docs/architecture/dexie4-safari-transaction-psd-patterns.md) | [offline-pwa-first-visit-expectations.md](docs/architecture/offline-pwa-first-visit-expectations.md) |
| 改语言元数据国家列表 | [language-metadata-geodata-and-picker-strategy.md](docs/architecture/language-metadata-geodata-and-picker-strategy.md) | 定向 `vitest` |
| 改 Web 协作 | [ADR-0047](docs/adr/0047-desktop-build-strips-collab-keys-telemetry.md) · [ADR-0034](docs/adr/0034-collaboration-project-snapshot-by-project.md) | `supabase/sql/001_collaboration_baseline.sql` |
| 改 AI send-turn / 确认 / 回滚 / loop | `src/hooks/ai/` 下的 send-turn 模块 · [ai-chat-tool-confirm-idempotency.md](docs/architecture/ai-chat-tool-confirm-idempotency.md) | `getAiStructuralRollbackMaxSelectionIds` · [ai-durable-agent-loop-recovery-scope.md](docs/architecture/ai-durable-agent-loop-recovery-scope.md) |
| 改非听写语音路径 | [ADR-0027](docs/adr/0027-voice-unified-non-dictation-chat-path.md) | `src/services/voiceRuntimeLoaders.ts` |
| 改 i18n / 用户可见文案 | [DESIGN.md](DESIGN.md) | `src/i18n/dictKeys.ts` |
| 编排可治理性 / 深模块 / hotspot 行为测试（跨 Wave） | [code-governance-plan-2026-05-06.md](docs/architecture/code-governance-plan-2026-05-06.md) | [主路线图 A1](docs/execution/plans/解语-主路线图-master-roadmap-2026-06-01.md) |
| 跨模块新功能、架构、格式变化或复杂交互 | [工程约束 §5.2.1](ENGINEERING.md) | [规格模板](docs/execution/specs/_template/) |

跨项目参考：本地 ASR 集成读 `../Rushi/AGENTS.md`；词典引擎与格式处理读 `../Erya/AGENTS.md`；逐词标注旁路评测读 `../field-matters-igt-2027/README.md`。先遵循目标仓库入口，参考结论不覆盖解语合同。工作区完整导航在本机 `../dev-home/repos.md`，缺失时直接使用上述项目入口。

## 3. 恢复工作与协作

1. 核实仓库、工作树、分支与 HEAD。
2. 检查暂存、未暂存及未跟踪文件，区分本次任务与其他工作。
3. 查阅对应规格的未勾任务、需求与设计依据。
4. 对照近期提交、实际代码和验证证据，区分已实施、已验证与已验收。
5. 核实当前授权与未决事项，继续可独立推进的工作。

按复杂度委托检索、调查、实现或审查。持久化行为变更须按 [AGENTS.md](AGENTS.md) 独立审查。主代理负责范围、冲突处理、整合和验收。

## 4. 合并门槛与机器守卫

**单人合并门槛 — 完成前必跑**：

1. `npm run typecheck`
2. 触及域的 `vitest`（例如 `npx vitest run src/hooks/transcription`）
3. `npm run desktop:dev` 启动桌面应用：先编译主进程，再起 Vite 并等待端口，最后开 Electron。不要在该命令里写 `VITE_*`，默认值跟 `featureFlags.ts`。`npm run dev` 只起 Vite。`npm run build` 是桌面生产构建。`dev:legacy` / `build:legacy` / `preview:legacy` 只给尚未迁走的 Chromium 用例。桌面页面、壳层和 `src/db/desktop` 跑 `npm run test:e2e:desktop-project`（以 CI `desktop-flow` 为准；本机只用 `-- --grep` 跑相关用例，窗口默认隐藏）。`npm run test:e2e:chromium` 只覆盖仍走旧网页构建的组。
4. 触及编排 / 复杂度时还要：`npm run check:architecture-guard`

**路径→本地检查**（规则与例外见 [ENGINEERING.md §8.1](ENGINEERING.md#81-按改动触发本地检查)；先用 `npm run check:changed -- --dry-run` 看选择结果）：

| 改动 | 完成前必跑 |
| --- | --- |
| CSS / TSX / 样式工具、token 或 CSS 门禁配置 | `npm run check:changed` 触发 CSS architecture / a11y / CSS 哈希基线；面板另查控件复用、外观覆盖和[验收记录](design/jieyu-paper/panel-acceptance.json)（§5.2.2，`check:panel-controls`）；界面另跑相关 desktop-flow `--grep` |
| 桌面测试 / 字典文案 | `npm run check:desktop-selectors` + 相关 en-US desktop-flow；语言关键路径另有 zh-CN smoke |
| schema / 桌面领域或 UI / 测试 | `npm run check:changed` 触发独立 schema 合同及现存同名/改动测试；复核移除入口涉及的其他测试 |

**机器守卫**（分层见 [package.json](package.json) 头部注释，复杂度以当次架构守卫为准）：

- `npm run check:architecture-guard` — 编排层 / controller 边界 / 复杂度上限
- `npm run check:agent-evals:smoke`（pre-merge）/ `:full`（AI 改动） — 典型 AI 失误
- `npm run check:docs-governance` — 文档位置、规格任务篇幅与结束规则
- `npm run check:dev-agent-workflow-verify` — SDD 触发 vs spec 活动 + Research 填实（Cursor stop hook 也会跑）
- `npm run check:r1-r8` — 三页产品路径 PR 须勾选 R1–R8 或写 N/A（含于 `check:all`）
- `npm run check:plans-frontmatter` — plans frontmatter 完整性
- `npm run check:current-state-freshness` — 现状文档 staleness（90d WARN / 180d FAIL）

## 5. 完成标准

按 [工程约束 §五](ENGINEERING.md) 评估风险和复用方案。完成授权范围、验证实际结果、标出未验证项，提交附证据。Cursor 的 stop hook 仅在有待验证标记时执行路径检查及工作流守卫。

## 6. 文档治理

- 决定见 [ADR-0049](docs/adr/0049-decisions-not-current-state-inventories.md)。`docs/architecture/` 不新增第二份现状盘点。产品形状只写 [仓库现状](docs/architecture/仓库现状与代码地图.md) 这一页。按 §2 查阅相关依据。
- 已接受的 ADR 不改结论。决定变了就新写一篇，旧篇标 `superseded`。
- 文档和它点名的代码在同一次改动里更新。规格任务勾完就删目录，计划做完或放弃就删文件，试用单关闭就删本地文件；各类结束规则见 [ADR-0051](docs/adr/0051-every-doc-type-has-an-end.md)，`npm run check:docs-governance` 会拦。
- flag 默认值、schema 版本、行数写在代码和检查输出里，不写进散文。

## 7. 不要做（与外部模板的差异）

- 不引入 `src/features/...` / monorepo / nx / turbo。
- 不在 path-scoped `.cursor/rules/*.mdc` 里**分叉/内联规则正文**。允许 Cursor-only 的 path-scoped `globs:` 规则，但**仅作纯指针**（指向 AGENTS.md / ENGINEERING.md / docs 的 canonical 章节，≤ 10 行）；Kimi 遇到 `globs:` 是惰性忽略（非破坏），故不违反三工具一致。任何**权威规则正文**仍只写进 [AGENTS.md](AGENTS.md) 或 [ENGINEERING.md](ENGINEERING.md)。现有纯指针规则：`path-css-panels` / `path-pages-orchestration` / `path-ai-messages` / `path-db-persistence`。
- 不维护 **Claude Code 专属工作目录** `.claude/` 作为项目真相源。三工具基线以 **`AGENTS.md`** 为准；根目录 **`CLAUDE.md` 非必需**，若存在应仅为 `AGENTS.md` 镜像，**不得**作为与 `AI_QUICKSTART.md` / `ENGINEERING.md` 冲突的第三套权威正文。
- 产品不引入多 agent 编排。评估用本地 `run-agent-evals.mjs`，不引入 LangSmith / Braintrust SaaS。PR 默认跑 `:smoke`，按 §4 触发 `:full`。

**本文档维护规则**：行数硬上限 200；新增内容必须挤掉旧内容。`last_reviewed` 字段每次重大改动更新。
