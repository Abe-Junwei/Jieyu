---
title: ADR 0146 - 左轨展开钮与导航同栅格
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-11-29
source_of_truth: decision-record
depends_on:
  - ./0124-left-rail-current-item-matches-pixso-shell.md
  - ./0142-context-pane-reopens-from-the-left-rail.md
---

# ADR 0146：左轨展开钮与导航同栅格

## 背景

[ADR-0142](./0142-context-pane-reopens-from-the-left-rail.md) 把上下文栏的收起／重开放在左轨顶部，尺寸 28×28，上边距对齐转写播放栏里的 28px 按钮，并且只在桌面转写出现。

词典、语料等页也有功能面板。28px 开关和 44px 导航不在同一栅格，对齐播放栏的上边距在非转写页没有参照。用户确认精稿 `140:338` / `140:468`（方案 A）：与导航同尺寸、间距 8px、无分隔线。

## 决定

1. **凡显示功能面板的路由，左轨顶部都有展开／折叠。** 首页与打开文件夹页（`/`、`/desktop-project`）没有功能面板，不显示此钮。这替换 ADR-0142 第 2 条「只在桌面转写出现」。
2. **热区与导航同栅格。** 44×44、圆角 `--radius-md`、图标 20px，与下一项间距 8px。左轨顶留白仍是 4px。不画分隔线，不对齐播放栏。这替换 ADR-0142 第 3 条的 28×28／16px 与第 4 条的中线对齐。
3. **它仍不是目的地。** 不用当前项的 `--brand-solid` 实心底；默认 `--text-tertiary`，悬停浅底。收起后功能面板宽度仍为零（ADR-0142 第 1、5 条不变）。

## 未选方案

- **继续 28×28 并对齐播放栏。** 只在转写顶栏成立。
- **在开关与导航之间加分隔线。** 精稿明确不要。
- **下沉到底栏与帮助、设置一组。** 发现性差，未采用。

## 影响

- `.app-left-rail-pane-toggle` 为 44×44，图标用左轨档。
- `DESIGN.md` 布局句改为同栅格，不再写 28×28 对齐播放栏。
