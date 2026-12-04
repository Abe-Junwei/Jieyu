---
title: 桌面左轨子页项（方案 A）design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-04
source_of_truth: desktop-rail-subpages-spec
depends_on:
  - ./requirements.md
  - ../../plans/1c-transcription-rail-hierarchy-research-2026-12-02.md
---

# Design — desktop-rail-subpages

## 1. 成熟方案扫描 / Research

- **同类产品**：
  - Windows NavigationView（紧凑模式）与 Ant Design 收起菜单：父项下挂子项，只展开当前分支。
  - VS Code 活动栏、Figma 左侧工具组：图标轨上按分组显示次级入口。
  - 对照方案：Material 3 / Linear 的页内标签栏、Windows 飞出菜单，见 Pixso 1c-6 的 B+D，用户未选。
- **规范**：WAI-ARIA `aria-current="page"` 标识当前项；WCAG 1.4.11 非文本对比 ≥ 3:1；WCAG 2.5.8 目标 ≥ 24×24，本稿 32×32。
- **反模式**：只显示「目标视图」的单按钮（旧实现）；当前子页与当前主页同用 `--brand` 实心；子项在非当前主页常驻导致左轨过长。
- **坑**：子页切换可能是页内状态而非路由，所以用按钮加 `aria-current`，不用链接；切换要过页面的离开守卫；左轨高度随展开变化。
- **决定**：**适配**。沿用 NavigationView 的「只展开当前分支」，配色沿用 DESIGN.md 切换态（ADR-0119），不引入依赖。

## 2. 架构选择

- **落位**：`DesktopRailSubnav.tsx` 一个文件内放三件东西：
  - `DesktopRailSubnavSlotContext`：壳层提供插槽元素。
  - `DesktopRailSubnav`：纯展示，入参 `label`、`items[{ id, label, icon }]`、`current`、`onSelect(id)`，通过 portal 渲染到插槽；插槽不存在时不渲染。
  - 壳层只负责「当前主页后放一个空插槽」，不知道子页内容。
- **页面装配**：转写页传 `onSelect = id => filter.leaveRef.current(() => setPaired(id === 'paired'))`；`paired` 状态留在原位。
- **trade-off**：
  - context + portal 对比壳层集中登记子页：选前者，子页状态属于页面，壳层不必知道每页的切换逻辑。
  - 按钮加 `aria-current` 对比 `radiogroup`：子项在视觉与语义上是导航项，与主项同组 Tab 顺序，不用方向键漫游。

## UI 精稿对照

- **DESIGN.md 章节**：导航轨（44×44 当前项）、切换态配色（ADR-0119）、焦点（ADR-0110）、图标两档（16px）。
- **Pixso 文件** `va44BZLBUSYRQ7KoiO3PJw`，页「精稿」19:6184，分区 **184:7516「1c-6 · 次级页面导航体系」**。2026-12-04 经 Pixso desktop MCP 新建，基于 184:3951 复制修改：
  - 184:7520 A-1：转写·对读子页，左轨子项堆叠。
  - 184:8360 A-2：词典示意，验证同一组件在别的主页上成立。
  - 184:11285／184:11427：子项默认／悬停／当前／焦点，亮色与暗色 2× 特写。
  - 184:9234、184:10077（B+D）为未选对照，保留不实现。
- **对齐区域**：
  - 堆叠：宽 44，上内边 4，项间距 4，子项居中（左右各 6）。
  - 引导线：2px `--border-soft`，距左 3，自上 4 起，到堆叠底部前 4 止。
  - 子项：32×32，圆角 4，图标 16、线宽 1.75。
- **有意留白**：无展开动画；提示气泡沿用 Tooltip 规则；1c-5（184:3254）方案 D 作废但保留帧。

## 3. 落位清单

| 文件 | 职责 | 复杂度估计 |
| --- | --- | --- |
| `src/pages/DesktopRailSubnav.tsx` | context、子项组、portal | < 70 行 / 1 hook |
| `src/DesktopApp.tsx` | 当前主页后挂插槽并提供 context | 净增 < 10 行 |
| `src/pages/DesktopTranscriptionWorkspacePage.tsx` | 替换 portal 一行 | 净行数 ≤ 0 |
| `src/styles/pages/app-shell-layout.css` | `.desktop-rail-subnav*` | < 50 行 |

约束自查：hook 与复杂度在上限内；编排层只透传；不引入 `src/features/`；不涉及面板双层边框。

## 4. ADR 引用

- ADR-0124：当前主页 44×44 `--brand` 实心不变；子项是其下的附属层，不新增主项样式。
- ADR-0119：当前子项用 `--brand-tint` + `--mark-secondary`。ADR-0146：左轨网格。ADR-0110：焦点。
- 不新建 ADR；在 DESIGN.md「导航轨」补一句子页项规则。

## 5. Feature flag

- 不新增 flag。子项只在 `desktopPairedReadingV1Enabled` 开启时出现（该 flag 已默认 `true`），视觉替换的是同一个开关；回滚只需回退本提交，没有数据迁移。

## 6. 失败模式 / 兼容性

- `paired` 仍是会话内状态，不持久化。插槽缺失（例如帮助视图）时组件不渲染，页面功能不受影响。

## 7. 验证矩阵

| 验证类型 | 命令 | 期望结果 |
| --- | --- | --- |
| typecheck | `npm run typecheck` | 0 errors |
| 单元 | `npx vitest run src/pages/DesktopRailSubnav.test.tsx` | aria、点击、当前项不重复触发 |
| 结构 | `npm run check:architecture-guard` | OK |
| 桌面 E2E | CI `desktop-flow`；本机 `npm run test:e2e:desktop-project -- --grep "paired"` | green |
| 视觉 | Electron 亮色、暗色截图与 184:7520、184:11285 对照 | 一致，截图不入 git |
