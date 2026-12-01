---
title: ADR 0151 - 左轨功能面板按钮常驻
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-11-30
source_of_truth: decision-record
depends_on:
  - ./0146-left-rail-pane-toggle-matches-nav-grid.md
---

# ADR 0151 左轨功能面板按钮常驻

用户要求切换桌面页面时，折叠功能面板的按钮始终在左轨顶部。按钮的固定位置让页面导航在切换时保持同一个起点。

所有桌面路由保留这个按钮。在有功能面板的页面上，它切换共享的展开状态。工程夹首页及打开文件夹页没有功能面板，按钮显示为不可用。返回工作区时恢复原有展开偏好。

本决定替换 [ADR-0146](./0146-left-rail-pane-toggle-matches-nav-grid.md) 第一条的显示条件。其余位置、尺寸和颜色继续按该 ADR。
