---
title: desktop-panel-controls requirements
doc_type: execution-spec-requirements
status: active
owner: repo
last_reviewed: 2026-12-12
source_of_truth: desktop-panel-controls-spec
---

# 桌面公共表单与控件验收

- 面板复用公共字段、选择器、按钮和反馈样式。专用交互保留键盘语义和行为，逐处说明样式例外。
- 在 Electron 实际入口核对亮暗、可见焦点、Tab 和 Shift+Tab 顺序、关闭后焦点及可触发的错误。区分字段校验、面板保存失败和页面故障，避免同一错误重复弹 Toast。
- 新增或修改控件时，检查公共组件、局部样式和验收记录。缺少证据或沿用失效记录时检查失败。只在复验后更新 CSS 哈希。
