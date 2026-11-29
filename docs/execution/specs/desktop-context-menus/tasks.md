---
title: 桌面右键上下文整改 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-11-29
source_of_truth: desktop-context-menus-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 桌面右键上下文整改

## 方案与设计

- [x] 用户确认六项产品规则及据此更新方案（完整方案 §1.1）；后续用户已明确授权开始实施。
- [x] 已重查当前代码、实读并导出 Pixso，补 `144:208` 局部，已填写 active spec 对照。

## A：目标正确性

- [x] 菜单上下文纯函数和精确集合校验 → 右键选区内保留多选、选区外同次切为单选；混合不支持时整批禁用且零写入。
- [x] metadata 显式 unit/正文范围，波形/音频不误出确信 → 入口测试及 DB 重查。
- [x] 人物/元数据共同值、混合与有效清除 → 多选业务结果测试。
- [x] edge/metadata/speaker 冻结目标，变化关闭 → 选择及项目变化入口测试。
- [x] 区分删除句段/子段/清空正文/附件 → preview 确认、重查与撤销。

## B：层与结构

- [x] 层头创建与 createPair 绑定右键层合法宿主 → 纯函数验证无首选不回退，Electron 验证多宿主首选和 createPair 目标。
- [x] 顶层删除保留 disabledReason；无关项隐藏、相关暂不可用保留置灰并解释 → 首末排序、空正文清空、无值清除及缺宿主新建测试。
- [x] 音频/关联正文/细分卡分流，折叠层入口核查 → LayerRows/selection 测试。
- [x] splitOpen/mergeTargetIds 与 preview 条件复用，子段无路径隐藏 → split/merge 测试。
- [x] 筛选隐藏影响、未定时、无媒体和忙碌状态 → 对应定向行为测试。

## C：交互

- [x] ContextMenu 聚焦、箭头、子菜单、Esc/还焦、原因可读 → 组件键盘测试。
- [x] 点菜单复用及层头复杂面板导航 → point/layer 定向测试。
- [x] 编辑区只提供标准文字菜单，音频内嵌控件隔离 → 编辑态不出卡片菜单、非编辑区正常开卡片菜单及 clip 入口测试。
- [x] 验证 Electron 文本编辑菜单；缺失时按 editFlags 补原生 roles → 桌面真实输入用例。
- [x] 过滤后父菜单/分隔、边缘定位，中英暗浅 → 组件加桌面截图核对。

## D：交付门禁

- [x] `npm run typecheck` + 完整方案 §8 定向 Vitest。
- [x] 增补 context menu 英文名桌面用例；本机 `npm run test:e2e:desktop-project -- --grep "context menu"`。
- [x] DB 写→重查→关闭重开与相关撤销；保留录音宿主/两层/空卡/子段证据。
- [ ] `check:changed` 回归 389 项通过；仅剩其他工作区两处 CSS 哈希差异。selectors、architecture 已通过；不接受无关基线。
- [x] `npm run check:agent-evals:smoke`、`check:docs-governance`、`check:plans-frontmatter`。
- [ ] CI desktop-flow 和剩余路径门禁通过；提交消息附实际命令与结果。
- [ ] 完成后删除本规格与完成的临时方案，持久决定/帮助按需要更新。

用户后续调整（2026-11-29）：联动共用边界、拆分句段、清空文本仅在可执行时出现；拆分所有正文和草稿为空时直接提交，有正文或草稿时显示预览；合并所有正文、草稿、录音和备注为空时直接提交，否则预览。复用原提交校验与撤销。UI 精稿复读 `144:208`，其中多选拆分置灰由本次明确要求改为隐藏。

无说话人合并后续确认：仅可合并时间顺序上紧邻的无说话人句段，遇到有说话人句段即停止；多选不得跨越，服务端同样拒绝。明确同一说话人的跨其他说话人合并规则保留。

- [x] 录音层说话人标签与控件隔离：100/160/260px 几何和正文标签 2 项桌面回归、播放/列表/删除 1 项桌面回归、录音控件 18 项测试通过；实读 Pixso `112:3571`。本次 typecheck/docs 通过；全工作区另有 ViewHost 并行改动的 4 项失败及 page→db 守卫失败，smoke 3/4，另两处无关 CSS 基线差异。
