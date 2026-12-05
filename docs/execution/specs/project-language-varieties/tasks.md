---
title: 项目方言与土语 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-05
source_of_truth: project-language-varieties-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# 验收任务

- [x] 冻结格式 39，接入创建、更新与重开，运行 schema、格式及领域定向测试。
- [x] 接入新建表单与项目信息，验证展开、名称后预览、两角色独立。
- [x] Electron 中英定向流程与外观核对。验证入口、方言和土语输入相对添加语言控件缩进 16 px，创建后重开及项目信息删除读回。
- [ ] 合入主线后销账本规格。

## 运行态核验

在中英文 Electron 中运行以下两组用例，核对空表单、确认前语言标签、保存位置右对齐，以及重开后的方言与土语读回。截图由测试写入 `test-results/`。

```sh
VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 npm run test:e2e:desktop-project -- --grep 'project language varieties stay aligned|1d-1 project creation form'
```
