---
title: 桌面左轨子页项（方案 A）tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-04
source_of_truth: desktop-rail-subpages-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — desktop-rail-subpages

## Implementation tasks

- [ ] 新增 i18n 键 `transcription.subnav.group`、`transcription.subnav.timeline`、`transcription.subnav.paired`（zh-CN：转写视图、时间轴、对读；en-US：Transcription views、Timeline、Side by side） → 验证：字典检查
- [ ] 新增 `DesktopRailSubnav.tsx` 与测试：`aria-current`、组名、点当前项不触发、无插槽不渲染 → 验证：`npx vitest run src/pages/DesktopRailSubnav.test.tsx`
- [ ] `DesktopApp` 在当前主页后挂插槽并提供 context；转写页改用 `DesktopRailSubnav`；删除 `DesktopPairedReadingToggle` → 验证：`npm run typecheck`、`npm run check:architecture-guard`
- [ ] 按 Pixso 184:7516 写样式，删除 `.desktop-paired-rail*` 与 `app-shell-layout.css` 中的 `:has()` 规则 → 验证：Electron 亮色、暗色对照 184:7520、184:11285
- [ ] E2E 改用 `getByRole('button', { name: /^(对读|Side by side)$/ })` → 验证：CI `desktop-flow`
- [ ] 在 DESIGN.md「导航轨」补子页项规则 → 验证：`npm run check:docs-governance`

## Pre-merge gates

- [ ] `npm run typecheck`
- [ ] 触及域的 `vitest`：`src/pages/DesktopRailSubnav.test.tsx`
- [ ] 桌面 E2E：CI `desktop-flow`；必要时本机 `npm run test:e2e:desktop-project -- --grep "paired"`
- [ ] `npm run check:architecture-guard`
- [x] 不适用：没有触及 `src/ai/**`
- [ ] `npm run check:docs-governance`
- [x] 不适用：不新增 flag（见 design §5）

## Commit 阶段证据模板

```
feat(desktop): rail sub-page items for transcription views

Verified:
- npm run typecheck → 0 errors
- npx vitest run <paths> → pass
- spec: docs/execution/specs/desktop-rail-subpages/
```

## Post-merge

- [ ] 第二个主页接入子页时复用 `DesktopRailSubnav`，不另做样式
- [ ] 稳定 1 个 cycle 后删除本 spec 目录
