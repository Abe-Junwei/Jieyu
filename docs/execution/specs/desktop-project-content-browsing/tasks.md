---
title: 项目内容浏览验收
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-06
source_of_truth: desktop-project-content-browsing-spec
---

# 项目内容浏览验收

- [x] typecheck、68 项定向 Vitest、桌面选择器检查、改动路径检查、文档治理、架构守卫及 agent evals smoke。
- [x] Electron 验证排序、类型筛选、返回／重启后的排序与视图偏好、无匹配状态和取消后的焦点。运行 `VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED=1 npm run test:e2e:desktop-project -- --grep '1d-1 Dashboard browse'`；验收截图写入 `/tmp/jieyu-dashboard-runtime-cards.png` 与 `/tmp/jieyu-dashboard-runtime-empty-search.png`。
- [x] 使用实际导入、删除、恢复路径校验资料在两种范围中的可见性，并按 ID 重查询核对修改日期。
- [ ] 独立发布阶段检查现有资料开关的自用、默认开启和正式发布条件。

附加 retest-refinement 仍在创建项目语言选择中要求「加载更多」为主按钮。在隔离目录运行实施前的源代码，复现相同断言失败；本切片的文稿浏览、资料及创建表单定向路径通过。
