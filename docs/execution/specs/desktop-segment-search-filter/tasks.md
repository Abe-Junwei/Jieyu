---
title: 转写片段搜索与筛选 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-01
source_of_truth: desktop-segment-search-filter-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 转写片段搜索与筛选

## Implementation tasks

- [x] Pixso 补层多选下拉帧 H（`161:3085`、菜单 `161:3235`）
- [x] 用户确认 Pixso 画板 `161:1722` 各帧与弹层 `161:3015` → 验证：确认记录写入 design「UI 精稿对照」
- [x] `operationContract.ts` / `unitViewScope.ts`：新增 `kind:'units'`（去重排序的 `unitIds`），移除 `'speakers'`；结构操作仍拒绝 → 验证：`npx vitest run src/db/desktop/unitViewScope.test.ts src/db/desktop/speakerInheritance.test.ts`
- [x] `desktopSegmentFilter.ts`：条件类型、NFKC 子串匹配（返回原文范围）、说话人 / 确定度 / 备注判定、整段投影、独立层投影、「所有层」跨切分分组与计数、命中摘要、已不符合判定 → 验证：`npx vitest run src/pages/desktopSegmentFilter.test.ts`，含：只在独立层命中、主层与独立层同时命中、`ﬃ老人` 搜「老人」、`e` + U+0301 与 `é` 互搜、全角「ＫＡ」搜「ka」、命中前有长度变化的字符
- [x] `useDesktopSegmentFilterController.ts`：条件 state、冻结快照、刷新、清除、结构前清除、文稿切换清空；共享 `notes.list` 缓存，备注 `loading / error / ready` 三态与重试；删除旧说话人筛选控制器 → 验证：`npx vitest run src/pages/useDesktopSegmentFilterController.test.ts`，含：备注延迟返回时不冻结、首次失败后重试成功再冻结、「无备注」条件在加载中不得命中有备注的段
- [x] 片段列表点击独立层组内的行，定位到该层轨道上的该段 → 验证：`npx vitest run src/pages/DesktopTranscriptionContextColumn.test.tsx`
- [x] `desktopTranscriptionViewHost.ts`：快照 scope 下可见段可写、连带隐藏段拒绝、「已不符合」段可写 → 验证：`npx vitest run src/pages/desktopTranscriptionViewHost.test.ts`
- [x] `DesktopTranscriptionSegmentFilter.tsx`：搜索行、层选择、弹层、条件签、命中/总数、刷新、空状态；⌘F / Esc → 验证：同名 `.test.tsx`
- [x] 片段行高亮与「层名 · 摘要」第二行、「已不符合」标签、悬停预览卡；移除说话人区与 `DesktopTranscriptionSpeakerDirectory` → 验证：`npx vitest run src/pages/DesktopTranscriptionContextColumn.test.tsx`
- [x] 筛选期间禁用新建语段 / 时间点；拆分、合并前调用结构前清除 → 验证：轨道相关 vitest
- [x] `useDesktopTranscriptionSpeakerController.tsx`：去掉 `speakerFilterAssigned` 立即隐藏提示 → 验证：对应 vitest
- [x] 工作区页改为装配新控制器，去掉批量编辑 flag 对筛选的限制 → 验证：`npm run check:architecture-guard`
- [x] i18n：新增键（中英），删除废弃 `speakerFilter*` 键 → 验证：`npm run typecheck`
- [x] 桌面 E2E：搜索、筛选、已不符合与刷新、结构操作清除条件 → 验证：`npm run test:e2e:desktop-project -- --grep "片段搜索"`
- [x] 1b-6 design §6b 注明说话人目录由本 spec 取代 → 验证：`npm run check:docs-governance`

## Pre-merge gates

- [x] `npm run typecheck`
- [x] 上述 vitest 路径
- [x] `npm run check:architecture-guard`
- [x] `npm run check:docs-governance`
- [x] 桌面 E2E 定向用例：`npm run test:e2e:desktop-project -- --grep "片段搜索"`
- [ ] CI `desktop-flow` 绿（推送后由 CI 跑）
- [x] 不适用：Feature flag（用户决定不加）
- [x] 不适用：`src/ai/**` 未触及

## Commit 阶段证据模板

```
<title imperative ≤ 72 chars>

<body>

Verified:
- <command> → <result>
- spec: docs/execution/specs/desktop-segment-search-filter/
```

## Post-merge

- [ ] 删除 `docs/execution/specs/desktop-segment-search-filter/`
