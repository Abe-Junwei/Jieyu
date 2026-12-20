---
target: Pixso 青绿主题设计体系
total_score: 20
max_score: 40
na_heuristics:
p0_count: 2
p1_count: 3
timestamp: 2026-12-16T05-06-12Z
slug: pixso-cn-app-design-va44bzlbusyrq7koio3pjw
---
Method: dual-agent (A: critique-A 9f5a70b7 · B: critique-B 434fae26)
Target: Pixso「解语」va44BZLBUSYRQ7KoiO3PJw — 青绿主题：颜色变量集两个青绿模式；设计系统 07/08/09（336:72352 / 336:73691 / 336:93879）；页「青绿 · 六类工作区与明暗精稿」12 帧；组件页「青绿 /」分叉组件集。

## Design Health Score: 20/40
1 系统状态 2｜2 真实世界 3｜3 用户控制 3｜4 一致性 1｜5 错误预防 2｜6 识别 3｜7 灵活效率 1｜8 美学极简 2｜9 错误恢复 2｜10 帮助文档 1

## Specificity
做工精细，但实质是通用的「深青侧栏 + 青绿主色」SaaS 皮肤；脱离纸本田野笔记。左轨亮暗同值（违 ADR-0124），brand==accent==#147885（三档靛青体系消失），12 色彩虹分类与蓝色处理中（违 DESIGN.md / ADR-0109）。检测器：7 警告（flat-type-hierarchy ×5、single-font ×2），无色彩能力。

## Priority issues
- P0 焦点环被降成 3px·30% 光晕（I336:93959;…11:29251），亮 1.61:1 / 暗 2.26:1 <3:1；焦点色对按钮底 1.31:1，暗色对悬停 1.03:1。
- P0 治理：2 模式、6 变量、7 文字样式、48 颜色样式、12+ 组件集只在 Pixso；repo pixso-variables.json 无青绿；09「新用户默认青绿」冲突 ADR-0103/0118。
- P1 两套组件库：36 个「青绿 /」分叉组件集；336:80914 同屏混用；主资产修复不传递。
- P1 提示条状态只靠颜色：四类同壳 #083d44，复核/失败同图标，描边写死 #f9d085/#ffaaa4；toast-danger-dot 亮写死、暗别名不一致。
- P1 青绿职责过载：#083d44 承担 7 个角色；accent 对 selection 4.19、对 brand-tint 4.37 不达标；暗色 accent/secondary 与 success-text ΔE≈25。
- P2 选中族不可分：selection/text-selection/brand-tint 近同；context-pane-selected 仍墨色 #e2e2e2；series-ink-1 对 ink-0 1.30:1。
- P2 暗色左轨最抢眼，对底 1.44:1 但饱和度最高。

## Strengths
12 工作区帧颜色 100% 绑定、模式切换；状态文字色重调 ≥5.9:1；07/08 对照评审法正确。

## Minor
08 有 113 处、09 有 22 处原始色（3 色无对应变量）；07/08 文字未用文字样式；阴影残留靛紫 #4338ca/#6d5bd0；07 副标题称复用主资产，与 09 矛盾。
