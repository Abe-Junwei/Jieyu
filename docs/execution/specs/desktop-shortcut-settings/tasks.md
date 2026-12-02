---
title: Desktop shortcut settings tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-02
source_of_truth: desktop-shortcut-settings-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks

- [x] 设置装配、单行列表、文本/按键查找与局部样式。
- [x] 录入确认、冲突/失败处理和单项恢复；保留旧存储格式。
- [x] 双语文案与真实键盘入口回归。
- [x] typecheck、53项定向vitest、架构/docs/工作流及触发检查。
- [x] Electron定向流程与亮暗截图核对。
- [ ] CI desktop-flow与用户运行验收后删除本规格目录。

## 本地验证证据

- Electron 4项通过；共享按键序列化修正后再跑保存/搜索2项通过。
- 53项领域与旧路径单测通过，smoke evals 4/4通过（含typecheck）。
- 已核对en-US/zh-CN亮暗实运行截图；仅有已接通的3个设置分类。
