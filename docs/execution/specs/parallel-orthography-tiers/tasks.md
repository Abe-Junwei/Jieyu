---
title: parallel-orthography-tiers tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-15
source_of_truth: parallel-orthography-tiers-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — parallel-orthography-tiers

逐项记录与原始验证命令见提交 af0e6724d 中的本文件。

## Implementation tasks

- [x] 宿主校验：`insertHostLinks` / `setHosts` 拒绝非 `time-aligned` 转写宿主，并拒绝转写内容的符号关联层挂第二个宿主。拖放落点同步。不改触发器，不升 `user_version` → 验证：`npx vitest run src/db/desktop/layerHosts.test.ts src/pages/desktopTranscriptionLayerDrop.test.ts`
- [x] 创建参数放进 `desktopTranscriptionLayerCommands.ts`。当前层是锚点就用它，已挂在锚点上就用那条，否则拒绝。hook 只调用，行数保持 < 300 → 验证：`npx vitest run src/pages/desktopTranscriptionLayerCommands.test.ts` 与 `wc -l src/pages/useDesktopTranscriptionLayerController.ts`
- [x] 菜单加「添加正字法转写」。正字法层与锚点平级，锚点用文字标出时间主人，不缩进。文案进 `dictKeys` → 验证：`npx vitest run src/pages/DesktopTranscriptionLayerStyleMenu.test.tsx`
- [x] 合并：确认框分开正式正文和未保存草稿。未确认不写库。确认后才把草稿拼进该层正式正文并删除草稿 → 验证：`npx vitest run src/db/desktop/unitMerge.test.ts`（写、关库、重开，正式正文与草稿不同的那一层）
- [x] 拆分：切正式正文。其他层草稿整段留在左段且不提交。确认期间正文或草稿变了就拒绝 → 验证：`npx vitest run src/db/desktop/unitSplit.test.ts`（含重开、保存、撤销）
- [x] `unitEdges` 增加按层清空一格。正字法层和翻译层的删除走清空，不走 `removeUnit`。锚点层仍删整段。撤销分别恢复一格或整段 → 验证：`npx vitest run src/db/desktop/unitEdges.test.ts`
- [x] EAF：符号关联转写层对每个宿主语段导出一条标注，空正文也写出。该路径不再因空正文跳过 → 验证：`npx vitest run src/services/EafExportBehavior.test.ts`
- [x] 桌面流程覆盖添加层、合并取消、从正字法层清空 → 验证：`npm run test:e2e:desktop-project -- --grep "正字法转写"`

- [x] 锚点删层保护：`layerStructure.ts` 在所有模式写入前拒绝有效正字法依赖；空正文也拒绝。核对先删正字法再删锚点、恢复及清除 → 验证：`npx vitest run src/db/desktop/layerStructure.test.ts`，从 `layers.delete` 调用到关库重开，覆盖普通删除/purge/migrate 拒绝且库不变。
- [x] 清空接线：补 `operationContract.ts`、`desktopCall.ts`、`sessionEdit.ts` 及 edge actions/controller 的层身份、批量、预览、回执和撤销；正式正文/草稿清空，本层录音笔记保留。覆盖正字法与翻译、键盘及波形入口；在 `src/db/desktop/unitEdges.test.ts` 从桌面调用验证按层撤销 → 验证：`npx vitest run src/db/desktop/operationContract.test.ts src/db/desktop/unitEdges.test.ts src/pages/desktopTranscriptionEdgeActions.test.ts src/pages/DesktopTranscriptionWorkspacePage.selection.test.tsx src/pages/DesktopTranscriptionWorkspacePage.waveMenu.test.tsx`，断言重放、撤销冲突及跨层内容不变。
- [x] 草稿冲突闭环：按 design 操作合同展示基线冲突、阻断普通/自动保存及再次拆分，提供保留、舍弃和显式覆盖左段；不自动重设基线 → 验证：`npx vitest run src/db/desktop/unitSplit.test.ts src/db/desktop/textSave.test.ts src/pages/useDesktopTranscriptionSplitController.test.ts src/pages/DesktopProjectReadPage.test.tsx`，覆盖重开、未确认不写、覆盖仅左段、右段保留和撤销。
- [x] 合并确认快照覆盖所有参与层；预览后任一正文或草稿变化均拒绝提交 → 验证：`npx vitest run src/db/desktop/unitMerge.test.ts src/pages/useDesktopTranscriptionMergeController.test.tsx`。
- [x] EAF 显式引用分支及父标注映射：覆盖空宿主正文、全空正字法层、两个独立锚点，解析 XML 断言类型/父层/引用正确，不仅断言字符串包含 → 验证：`npx vitest run src/services/EafExportBehavior.test.ts`。
- [x] 不适用：桌面 EAF 入口。2026-11-24 用户确认本片只完善序列化，桌面入口另做，不以此片测试声称桌面可导出。
- [x] Pixso 局部状态稿：补两个独立组、平级正字法、翻译层归属、时间主人文字和草稿冲突状态，读取节点并更新 design 对照后再做 UI；现有外壳可复用。

## Pre-merge gates（与 AGENTS.md 单人合并门槛一致）

- [x] `npm run typecheck`
- [x] 触及域的 `vitest`（路径见上列任务）
- [x] 不适用：`npm run test:e2e:chromium`。本片只改桌面转写，验收用 `test:e2e:desktop-project`
- [x] 触及编排 / 复杂度：`npm run check:architecture-guard`
- [x] 不适用：`npm run check:agent-evals:full`。不改 `src/ai/**`
- [x] `npm run check:agent-evals:smoke`
- [x] `npm run check:dev-agent-workflow-verify`
- [x] 触及 docs：`npm run check:docs-governance`
- [x] 不适用：Feature flag。设计第 5 节不启用

## 本地验证记录（2026-11-24）
- 21 个相关 Vitest 文件 / 288 项通过；补充菜单阻断、批量清空及确认指纹变化后，对应定向测试再次通过。工作区原有未提交改动保留，没有提交。
- `npm run typecheck`、`npm run check:architecture-guard`、`npm run check:agent-evals:smoke`（4/4）、`npm run check:dev-agent-workflow-verify`、`npm run check:docs-governance`、`npm run check:css`、`npm run check:css-class-contract` 通过。文档治理仍报告其他文档的既存路径警告。
- `npm run test:e2e:desktop-project -- --grep "正字法转写"`：1 项通过，隐藏窗口。覆盖菜单添加、含草稿合并取消、按层清空、拆分草稿冲突默认焦点及显式覆盖保留右段。实运行截图在该次 `test-results` 输出目录，不进 git。

## Post-merge

- [x] 不适用：feature flag 自用周期。本片没有开关
- [ ] 全部任务勾完后删除 `docs/execution/specs/parallel-orthography-tiers/`
