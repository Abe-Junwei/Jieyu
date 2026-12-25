---
title: 语言角色与展示名称 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-25
source_of_truth: desktop-language-role-display-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 语言角色与展示名称

第 3A、3B 片成稿已确认。第 3B 片界面按 `450:12692` 实施。

## Implementation tasks

- [x] 写出第 3A 片候选精稿并取得成稿确认 → 验证：画板 `434:169637` 已读回；用户确认「按落地精稿执行」
- [x] 角色独立、对象语言只取最细节点、祖先可无角色 → 验证：创建与目录 vitest
- [x] 已有资料、文稿、层保留原语言引用 → 验证：引用与重开 vitest
- [x] 同步田野规格中的旧继承与角色必填条款 → 验证：`npm run check:docs-governance`
- [x] 独立持久化审查，写入后关库重开读回 → 验证：2026-12-24 独立审查追完创建、项目信息保存、撤销重做、打开时完整性、交换、导入、田野批量与层路径，未发现角色写入缺陷；`projectMetadata` / `projectCreation` 用例写入后关库重开读回。审查指出的全目录正字法编辑（`orthographies.create`）随后由 `39498872e` 收紧为只接受目录内语言，见 ADR-0205 第 4 条
- [x] 第 3B 片展示设置入库、合并、撤销重做与名称计算 → 验证：`languageDisplay.test.ts` 两份，写入 → 关库重开 → 读回
- [x] 开发格式 53 → 54，同步格式记录、历史登记、版本探针和交换裁剪 → 验证：格式矩阵 49–54、`check:desktop-history-coverage` 0 违规
- [x] 第 3B 片数据层独立持久化审查 → 验证：2026-12-24 首轮发现带展示设置时标注导入失败、创建请求在建目录后才拒绝目录外设置，另有名称计算、排序和不可用字符三项；修复并补回归用例后复验通过。写入 → 关闭会话与数据库 → 从磁盘重开 → 读回，同一 Node 进程，未跑真实 Electron
- [x] 第 3B 片精稿 `450:12692` 取得成稿确认，2026-12-24 用户要求按此版落地并清退未采用稿。
- [x] 第 3B 片界面与开关 `VITE_DESKTOP_LANGUAGE_DISPLAY_ENABLED`。现行默认开，见 `featureFlags.ts`；显式 `0`/`false` 仍关闭 → 验证：创建与目录 vitest、`language-display.spec.ts`（写入 → 重开读回）、面板验收记录含 `DesktopLanguageDirectory.tsx`、`SchemeCatalog.tsx`。目录左侧语言树按成稿显示登记名称，目录详情用展示名称；界面部分未做独立审查

## Pre-merge gates

- [x] `npm run typecheck`
- [x] 触及域的 vitest
- [ ] 桌面页面按 AI_QUICKSTART 走 `test:e2e:desktop-project -- --grep` 创建与目录用例。2026-12-24 本机（`VITE_DESKTOP_DASHBOARD_V1_ENABLED=1`，窗口隐藏）：varieties 两语种通过；role bindings 在「Project details」页签栏定位超时，HEAD `0b9cd2624` 上同样失败，非本片引入；1d-1 表单两语种超时，未核基线。同日修正 3A/3B 数据提交遗留的过期断言后，本机按 `electron-smoke.yml` 各开关组合复验通过；仍以 CI `desktop-flow` 为准
- [x] `npm run check:architecture-guard`
- [x] 不适用：未触及 `src/ai/**`
- [x] `npm run check:docs-governance`
- [x] 不适用：角色规则不设开关

## Post-merge

- [ ] 展示名称使用手册与跨片联合验收
- [ ] 删除 `docs/execution/specs/desktop-language-role-display/`
