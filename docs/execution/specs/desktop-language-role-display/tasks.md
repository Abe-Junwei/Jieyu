---
title: 语言角色与展示名称 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-language-role-display-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 语言角色与展示名称

规格仍为 draft。第 3A 片成稿已确认，按画板实施。展示名称留第 3B 片。

## Implementation tasks

- [x] 写出第 3A 片候选精稿并取得成稿确认 → 验证：画板 `434:169637` 已读回；用户确认「按落地精稿执行」
- [x] 角色独立、最具体节点、祖先可无角色 → 验证：创建与目录 vitest
- [x] 已有资料、文稿、层保留原语言引用 → 验证：引用与重开 vitest
- [x] 同步田野规格中的旧继承与角色必填条款 → 验证：`npm run check:docs-governance`
- [x] 独立持久化审查，写入后关库重开读回 → 验证：2026-12-24 独立审查追完创建、项目信息保存、撤销重做、打开时完整性、交换、导入、田野批量与层路径，未发现角色写入缺陷；`projectMetadata` / `projectCreation` 用例写入后关库重开读回。审查指出的全目录正字法编辑（`orthographies.create`）不在本片范围，ADR-0204 已写明另行决定

## Pre-merge gates

- [x] `npm run typecheck`
- [x] 触及域的 vitest
- [ ] 桌面页面按 AI_QUICKSTART 走 `test:e2e:desktop-project -- --grep` 创建与目录用例。2026-12-24 本机（`VITE_DESKTOP_DASHBOARD_V1_ENABLED=1`，窗口隐藏）：varieties 两语种通过；role bindings 在「Project details」页签栏定位超时，HEAD `0b9cd2624` 上同样失败，非本片引入；1d-1 表单两语种超时，未核基线。待 CI `desktop-flow`
- [x] `npm run check:architecture-guard`
- [x] 不适用：未触及 `src/ai/**`
- [x] `npm run check:docs-governance`
- [x] 不适用：角色规则不设开关

## Post-merge

- [ ] 第 3B 片展示名称与格式升级
- [ ] 删除 `docs/execution/specs/desktop-language-role-display/`
