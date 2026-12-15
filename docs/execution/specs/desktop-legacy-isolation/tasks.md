---
title: desktop-legacy-isolation tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-15
source_of_truth: desktop-legacy-isolation-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — desktop-legacy-isolation

每片一个 PR。例外：S5 写进 S3b 的同一个 PR。顺序：S0 → S0b → S1 → S2 → S3 → S4。S5 不早于入口切换；S6 在 S3 之后可以与 S4、S5 并行。S7 在 S4、S6 之后持续进行。S8 最后。产品顺序仍是 1b 到切片 7，然后 #285。本轨不插队，也不把第二程功能提前。

## Implementation tasks

- [x] S0–S6 已完成。逐项提交范围与验证命令见本文件在提交 dacf703e0 的记录。
- [ ] S7 前移循环：首发切片已覆盖的页面不另进 ADR-0086 白名单，随对应产品切片关账（见下节「S7 台账关账对照」）；其余功能先进白名单，再按 ADR-0131 第 5 条实现并关账。E2E 按 #329 分组迁到 Electron，`playwright.session-sidecar.config.ts` 的用例算其中一组。每迁完一组，点名更新主路线图 #329 进度、单库计划 M7-C、试用地图顶部的「六组 keep」。未迁的组保持旧门槛。不删「Chromium 123 通过」这类已发生记录 → 验证：每片跑 `check:desktop-boundary`、`test:e2e:desktop-project`、`npm run check:docs-governance`
- [ ] S8 退场：前提是台账没有 `planned` 和 `in-progress` 条目、#329 已完成。#328 的浏览器专属清单已定：`src/services/backupFolderService.ts`（站点外备份，桌面只用每日 JYM 快照）和 `tests/e2e/ws8X2AcousticOversize.spec.ts`（由 `AcousticAnalysisService.test.ts` 覆盖）随本刀删除。先打 tag `legacy-web-final`，再删旧入口（含 `legacy/`）、旧页面、Dexie、`vite.legacy.config.ts`、Chromium 门禁。同一个 PR 把 `entries` 里的 `desktop-routes`、`merge-gates` 和 `browser-e2e` 从 `action: keep` 改成 `delete`，并按 delete 的规则核对旧页面、`e2e-pr.yml`、`playwright.config.ts`、`backupFolderService.ts` 和 `ws8X2AcousticOversize.spec.ts` 已删除。同一个 PR 把仍在描述现状的句子改成已删除，并写入第二程开工约束。不改带日期的变更记录、已落地切片里的 Dexie 证据、写明不再往下补的存储端口旧记录，也不改 ADR-0063 正文 → 验证：typecheck、全量 vitest、Ubuntu CI 与本机 macOS 的 `test:e2e:desktop-project`、`check:all`、`npm run check:docs-governance`

## S7 台账关账对照

2026-11-20 用户确认。下表的切片指主路线图唯一执行队列。下表原将完整语言／正字法页算入 1b 的口径，现按 ADR-0134 §5／§9 及实际代码纠正；不把尚未交付功能改成 ported。关账由所属切片的 PR 完成：把对应 `features` 条目改成 `ported`，填上桌面测试和决定，旧测试的业务断言要在桌面测试里有对应。各切片规格的 `tasks.md` 已有或建规格时补上这条任务。

| 台账条目 | 关账切片 | 切片规格 |
| --- | --- | --- |
| `home` 已交子项 | 1b／1d-1／1d-2 分片核销；项目删除仍归 7、云项目仍归 C4 | `desktop-4ws-slice1b-transcription-editing` 及对应 1d 规格 |
| `transcription` 已交子项 | 1b／1c 分片核销；历史面板／查询／恢复／#285 等按各自归属 | 同上及 [1c 已完成交付](https://github.com/Abe-Junwei/Jieyu/tree/4a6c0d25ed240e492c815a7d9d197aebeec3bda5/docs/execution/specs/desktop-4ws-slice1c-playback-views/tasks.md) |
| `language-metadata`、`orthography`、`orthography-bridge` | 3b 完整编辑；1b／1d 的最小名称与成员选择不能代替整页迁移 | ADR-0134 §5／§9，切片 3b |
| `annotation`、`structural-profile` | 2 | 尚无规格，建规格时补。`structural-profile` 即旧「标注模板」页（结构规则、缩略、词类），缩略对应 ADR-0100 E07 项目标签；E07 写「不自动拆语素」，结构规则是否自动切分并投到分析图由切片 2 规格定 |
| `lexicon` | 3 | `desktop-lexicon-complete-editor` |
| `analysis`、`corpus` | 4 | `desktop-professional-query` |

S3a 桌面壳取舍与 1b／1c 逐项调用链、CI 对照见本文件在提交 dacf703e0 的记录。

## Pre-merge gates

- [ ] `npm run typecheck`
- [ ] 触及域的 `vitest`；S1b 跑全量 `npm run test:vitest`
- [ ] 触及壳层或入口：`npm run test:e2e:chromium` + `npm run test:e2e:desktop-project`
- [ ] `npm run check:architecture-guard`
- [ ] 触及 docs：`npm run check:docs-governance`
- [x] 不适用：不启用 feature flag

## Post-merge

- [ ] S8 完成后删除 `docs/execution/specs/desktop-legacy-isolation/`

### 2026-12-11 前序台账核查
#584 已按用户指示关闭，人工最终确认及主线 CI 证据见其关账记录。transcription 从 planned 改为 in-progress，补入实际桌面场景及已交 1b／1c 共 20 个本轮核查子项的源码落点（既有 text-edit／audio-import 保持）；整页仍有明确后续归属，不能整体标 ported。home 已交基本能力但项目删除归 7，仍保持 in-progress。语言／正字法／桥整页仍 planned／3b，DesktopCatalogPage 的提示与最小选择不是完整编辑器。
