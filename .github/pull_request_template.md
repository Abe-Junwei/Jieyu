## 变更摘要 | Summary

- 本 PR 做了什么？

## 落位说明 | Placement

- 新增逻辑主要落在哪一层：`page / controller / hook / service / helper / component`
- 为什么不留在页面或 Orchestrator 层？
- 若本次改动涉及页面级复杂逻辑，是否优先落在 dedicated controller 或 service？

## 浏览器与 Web API | Browser / Web API

- [ ] 若本次引入或强依赖 **较新 / 非普遍的 Web API**（媒体、存储、权限、Worker、剪贴板等），已查 [Can I use](https://caniuse.com/) 或 MDN，优先 **特性检测**；对照 Electron 44 随附的 Chromium 152（`package.json` 的 `browserslist`）。本地已跑 **`npm run test:e2e:chromium`** 或注明 **N/A**（#329 完成前 Chromium E2E 仍是合并门槛）

## Architecture Guard

- [ ] 已运行 `npm run typecheck`
- [ ] 已运行 `npm test`（只跑 Vitest）。结构守卫另跑 `npm run check:architecture-guard`（含 `audit:ready-workspace-timeline-host`）。整仓守卫是 `npm run check:all`
- [ ] 已查看 `npm run report:architecture-hotspots`
- [ ] 若影响转写页时间轴，已运行 `npm run gate:timeline-phase1`
- [ ] 未新增 `check:architecture-guard` hard failure

## ReadyWorkspace 装配链 | ReadyWorkspace assembly

- [ ] 若本次改动 **ReadyWorkspace 编排或时间轴同步**：已在 PR 描述中写明 **改动的阶段 hook / `buildReadyWorkspace*PhaseParams` / `useReadyWorkspaceTimelineSyncSetup` 的 `domainWrite`·`hostWrite` 哪一侧**（或勾选 **N/A**）
- [ ] 已对照 [ReadyWorkspace-数据域与壳层装配边界.md](docs/architecture/ReadyWorkspace-数据域与壳层装配边界.md) 一页式导航，**未**把波形 / UI state / segment scope API 从 `data.` 误接（`npm run audit:ready-workspace-timeline-host`）

## Timeline 验收 | Timeline Validation

- [ ] 若影响转写页时间轴，已跑触及域的 vitest；交互改动另跑 `npm run test:e2e:chromium`
- [ ] 已附验收证据（截图或录屏链接）

### Hotspot 检查 | Hotspot Check

- 本 PR 是否命中或继续修改 hotspot 文件：`是 / 否`
- 若为 `是`，本 PR 是否已顺手拆分或降复杂度：`是 / 否`
- 若为 `否`，必须填写回收计划与截止迭代：

## 转写轨读作用域 | Transcription lane read scope（ADR 0020）

- [ ] 若本次在 **读 / 展示 / 按轨分组** 路径上按 `unit.layerId` 过滤 **canonical unit**（读模型常无 `layerId`），已使用 `resolveCanonicalUnitForTranscriptionLaneRow` / `buildTimelineUnitViewIndex` 的 `transcriptionLaneReadScope`，或已在 PR 中注明 **N/A**（例如仅处理 `segment` 行、或数据源已保证带轨）
- [ ] 未将「展示用 stamp 的 `layerId`」误用于 **写库 / 协作 / AI 采纳** 路由

## 结构检查 | Structural Checklist

- [ ] 未把数据库写入、异步编排、跨状态协调继续留在页面 / Orchestrator
- [ ] 未新增成簇业务回调堆积在页面层
- [ ] 若有结构性拆分，已补 focused tests
- [ ] 若有结构性拆分，已补结构守卫 / 文档更新

## 风险与回滚 | Risk & Rollback

- 主要风险：
- 回滚方式：

## UI 精稿对照 | UI draft

触及 `src/pages/Desktop*.tsx`、`src/styles/**/desktop*.css` 或新建 `src/components/**` 时必须逐项勾选 `[x]`，或在该行写明 `N/A` 与理由。未触及桌面界面时本段可全部 `N/A`。实运行验收 PNG 不进 git；正式教学图仅按 [ADR-0145](../docs/adr/0145-formal-user-guide-synthetic-images-in-git.md)。门禁：`npm run check:ui-design-draft`。

- [ ] **UI1** Pixso 节点 ID、画板名与适用状态（局部控件写 N/A：理由，并对照组件／设计系统页；出稿依据与清退记录按 copilot-instructions.md §5.2.2）
- [ ] **UI2** DESIGN.md 章节
- [ ] **UI3** 实运行截图命令（Electron 或 Chromium；验收截图由 CI artifact 或对话留存，不进 git。若本 PR 提升正式教学图：写明 imageId、干净 revision、清单已更新）

## R1–R8 三页联评 | Cross-page checklist

命中标注 `/annotation`、词典 `/lexicon`、语料 `/corpus` 产品路径时必须逐项勾选 `[x]`，或在该行写明 `N/A` 与理由。未触及三页产品代码时本段可全部 `N/A`。清单即本节。门禁：`npm run check:r1-r8`。

- [ ] **R1** 词汇标签分轨（项目词典 vs 术语备忘）
- [ ] **R2** 写库边界未被语料库越界
- [ ] **R3** 语料库词条展示仅走只读路径
- [ ] **R4** AI 工具分区未串线
- [ ] **R5** 导出入口与文案分轨
- [ ] **R6** 深链语义一致（`unitId/layer/lexemeId`）
- [ ] **R7** 跨页刷新按约定粒度增量
- [ ] **R8** 三页往返上下文可预测可验收

## 使用说明 | User guide

- 用户可见变化：查看 `npm run check:user-guide-impact` 的受影响文章与场景；需要时在同一 PR 更新 [user-guide](../user-guide/README.md)，无需更新时简述理由。
- 提醒不要求凑文档 diff，也不代表文档已经正确；坏链接、无效场景和离线资源缺失仍由结构校验阻断。

## 验证 | Validation

- 手工验证：
- 自动验证：
