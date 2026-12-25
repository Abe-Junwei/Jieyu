---
title: 导入项目资料字段 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-25
source_of_truth: desktop-asset-import-fields-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 导入项目资料字段

规格仍为 draft。成稿已确认，按画板实施。

## Implementation tasks

- [x] 写出候选精稿并取得成稿确认 → 验证：候选画板 `434:26157` 已按设计系统对齐并读回；用户确认「按这版落地」
- [x] 更新 `checkAssetImport` 与 `assets.import` 合同，新建可带采集，复用拒绝覆盖字段 → 验证：`npx vitest run src/db/desktop/projectAssetImport.test.ts`
- [x] 导入事务写入采集，并按提交时唯一对象语言自动关联 → 验证：同上，含撤销重做与重开
- [x] 抽出 `desktopAssetImportDraft.ts`，controller 低于 280 行 → 验证：`npm run check:architecture-guard`
- [x] 成稿后改导入表单：重复优先、三组折叠、采集可填、复用隐藏新建字段 → 验证：桌面 `--grep "1d2 asset library UI import"`
- [x] 注册 `VITE_DESKTOP_ASSET_IMPORT_FIELDS_ENABLED`。现行默认开，见 `featureFlags.ts`；显式 `0`/`false` 仍走关闭路径 → 验证：开关关闭仍走新合同
- [x] 同步 `desktop-fieldwork-metadata-panels` 中「采集不进导入向导」条款 → 验证：`npm run check:docs-governance`
- [x] 更新 `user-guide/src/project-assets.md`：手册按当前默认构建写导入步骤；复用句补上采集和语言 → 验证：手册构建
- [x] 独立持久化审查，写入后关库重开读回 → 验证：审查结论与读回记录

## Pre-merge gates

- [x] `npm run typecheck`
- [x] 触及域的 `vitest`：`src/db/desktop/projectAssetImport.test.ts`、`src/pages/DesktopAssetForm.test.tsx`、`src/pages/DesktopAssetImportFields.test.tsx`
- [x] 不适用：桌面页面按 AI_QUICKSTART 走 `test:e2e:desktop-project`
- [x] `npm run check:architecture-guard`
- [x] 不适用：未触及 `src/ai/**`
- [x] `npm run check:docs-governance`
- [x] Feature flag 已注册；现行默认开，见 `featureFlags.ts`

## Post-merge

- [x] 开发完成并入 `main` 后默认开放（ADR-0207）
- [ ] 稳定 1 cycle 后清理 flag
- [ ] 删除 `docs/execution/specs/desktop-asset-import-fields/`
