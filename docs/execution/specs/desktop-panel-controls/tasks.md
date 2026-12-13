---
title: desktop-panel-controls tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-12
source_of_truth: desktop-panel-controls-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# 公共面板验收任务

- [x] 按已确认的设计统一公共控件，逐入口复查错误位置、亮暗和焦点，记录分支覆盖范围。
- [x] 将增量控件、样式、专用例外和验收记录检查接入本地、推送前和 CI 配置。
- [x] 使用 `npm run test:local-gates` 验证违规与通过样例，定向运行资料库与建稿两条 Electron 流程。
- [x] 在视觉复验后更新 CSS 基线并检查一致性。门禁不自动写入基线。
- [ ] 首次推送后核实远端 CI quality 的比较基点和面板门禁结果，再按 ADR-0051 清退本规格。
