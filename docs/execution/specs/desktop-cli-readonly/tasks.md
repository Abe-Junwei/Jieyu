---
title: desktop-cli-readonly tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-27
source_of_truth: desktop-cli-readonly-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — desktop-cli-readonly

> 排期：完整实施（含 spike）排在 1c 之后，不插进 1b／1c。

## Implementation tasks

- [x] macOS 最小包与 fork 调用核查，见 [设计 §2.1](design.md#21-启动实验2026-12-27)。
- [ ] Spike：关闭 `runAsNode` 后主进程无窗口模式在 macOS／Windows 打包版的终端输出、退出码、Dock 图标和启动耗时；确认仓库无 `child_process.fork` 依赖；结论写回 design §2 → 验证：两平台记录
- [x] `electron/techLog.ts`：electron-log 文件通道、5MB×3 轮转、结构化字段白名单；`runContract` 外层打点 → 验证：`npx vitest run electron/techLog.test.ts`（哨兵断言）
- [x] `readOnlyProject.ts`：取锁、库头与版本核对、`readonly` 连接、释放 → 验证：`npx vitest run src/db/desktop/readOnlyProject.test.ts`（当前版本、旧版 34、未来版、缺库、越界链接、锁占用，字节哈希不变）
- [x] `projectDoctor.ts`：版本、库头、`integrity_check`、`foreign_key_check`、孤儿备注 → 验证：`npx vitest run src/db/desktop/projectDoctor.test.ts`
- [x] 语言偏好同步：渲染进程把 `jieyu.locale` 经 IPC 写到用户数据目录；CLI 读取与回退 → 验证：`npx vitest run src/desktop/cli`
- [x] `runCli.ts`、`output.ts`：`util.parseArgs`、退出码、`--json` 带 `schemaVersion`、字典文案 → 验证：同上
- [x] `commands.ts`：`inspect`、`doctor`、`export`、`diagnose`（单 JSON、预览后 `--out`） → 验证：同上，哨兵夹具
- [x] `entry.ts` CLI 分支；占用时退出码 3 → 验证：`npx vitest run src/desktop/cli/cli.process.test.ts`
- [x] 打包关闭 `runAsNode`，接入 NSIS PATH 勾选、控制台启动器和双平台专项 CI，Windows 运行验收仍待通过。
- [x] macOS 菜单装卸命令，临时 HOME 下打包版自动化通过；人工观察另验。

分批验证见[设计记录](design.md#2026-12-27-分批验证)。停跳占锁、目录别名、交换包回导及清理日志见[复审回归](design.md#2026-12-27-复审回归)。

## Pre-merge gates

- [x] `npm run typecheck`
- [x] 上述 vitest 路径
- [x] 不适用：不触及交互页面、ReadyWorkspace、侧栏、时间轴，不跑 `test:e2e:chromium`
- [x] `npm run check:architecture-guard`
- [x] `npm run check:i18n-hardcoded`
- [x] 不适用：不触及 `src/ai/**`
- [x] `npm run check:docs-governance`
- [ ] 两平台打包验收通过后才合入产品入口（ADR-0207）

## Commit 阶段证据模板

```
<title imperative ≤ 72 chars>

<body>

Verified:
- <command 1> → <result>
- spec: docs/execution/specs/desktop-cli-readonly/
```

## Post-merge

- [ ] 核实默认构建无需环境变量即可使用 CLI
- [x] 后续共同合同已记录于 [CLI／MCP 接入规格](../desktop-cli-contract-access/requirements.md)，含写命令、转交与 MCP 候选通道；各阶段实施／验收仍全部未完成，不扩大本只读首程
- [ ] 删除 `docs/execution/specs/desktop-cli-readonly/`
