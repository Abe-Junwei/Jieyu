---
title: 桌面左轨子页项（方案 A）requirements
doc_type: execution-spec-requirements
status: active
owner: repo
last_reviewed: 2026-12-04
source_of_truth: desktop-rail-subpages-spec
---

# Requirements — desktop-rail-subpages

## 1. What & Why

- **要做什么**：给左轨一套通用的「子页项」：当前主页下方展开 2–3 个 32×32 图标子项，左侧一条 2px 引导线。转写页先接入「时间轴／对读」，替换现有的靛青外扩单按钮。其他主页以后用同一个组件接入自己的子页。
- **为什么现在做**：2026-12-04 `/impeccable critique` 给出 21/40。旧子按钮和当前页共用 `--brand` 实心，只显示目标视图，读不出当前处在哪个子页，焦点环落在靛青底上对比不足。用户否决了「移入播放条」（方案 D），因为其他页面也要在多个子页间切换；在 Pixso 1c-6 的 A 与 B+D 两版中选了 A。
- **不做什么**：不改对读视图内部；不新增快捷键；不改网页版 `TranscriptionLeftRailLayerActions`；本片不给词典等页面加真实子页，词典稿只是示意。

## 2. 用户场景

1. 转写人进入转写页，转写项下方出现「时间轴」「对读」两个子项，当前子项是浅紫底。点「对读」进入双列对照，当前标记随之移动。
2. 键盘用户 Tab 依次经过主项与两个子项；读屏读出「时间轴视图」组和「当前页」状态。有未保存正文时先走离开确认，取消后当前子项不变。
3. 离开转写页，子项收起，转写项恢复普通 44×44。

## 3. 验收标准

- [ ] 只有当前主页显示子项；其他主页没有子项占位。
- [ ] 当前主页仍是 44×44 `--brand` 实心块（ADR-0124），不再出现外扩背板。
- [ ] 子项是 `<button>`，带 `aria-label` 与提示；当前子项 `aria-current="page"`，外层 `role="group"` 带组名。
- [ ] 子项 32×32、圆角 `--radius-sm`、图标 16px；默认 `--text-muted`，悬停 `--overlay-hover-soft` 底加正文墨色，当前 `--brand-tint` 底加 `--mark-secondary`，焦点 1.5px `--focus-color` 外扩 2px。
- [ ] 点当前子项不触发切换；切换经由 `filter.leaveRef`，守卫拒绝时当前项不变。
- [ ] 文案走字典，中英文齐全。

## 4. 受影响代码地图

| 类别 | 文件 / 目录 | 改动性质 |
| --- | --- | --- |
| 组件 | `src/pages/DesktopRailSubnav.tsx` | 新增：插槽 context 与子项组 |
| 左轨 | `src/DesktopApp.tsx` | 修改：当前主页后挂插槽，提供 context |
| 页面装配 | `src/pages/DesktopTranscriptionWorkspacePage.tsx` | 修改：用 `DesktopRailSubnav` 替换旧 portal |
| 旧开关 | `src/pages/DesktopPairedReading.tsx` | 删除 `DesktopPairedReadingToggle` |
| 样式 | `src/styles/pages/app-shell-layout.css`、`desktop-paired-reading.css` | 新增子项样式；删除 `.desktop-paired-rail*` |
| i18n | `dictKeys.ts`、`zh-CN.ts`、`en-US.ts` | 新增组名与两个子项名 |
| 测试 | `src/pages/DesktopRailSubnav.test.tsx`、`tests/e2e-desktop/paired-reading.spec.ts` | 新增；E2E 改用角色定位 |

## 5. 已知风险与依赖

- 展开后左轨下方各项下移约 76px（4 + 2×32 + 间距）。底部语言／设置靠 `margin-top: auto`，位置不变；1000 高以下窗口左轨可能需要滚动，与现状相同。
- 每个子页都要一个能认出的图标；名称靠提示与读屏。
- 依赖 ADR-0119、0124、0146、0110；与 ADR-0124 的关系见 design §4。
