---
title: 研究笔记画布与回源按钮的图标化研究
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-11-30
source_of_truth: execution-plan
---

# 研究笔记画布与回源按钮的图标化研究

调研范围是 Pixso [画布最新版](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A2167)、[返回专题](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A2615)、[转写定位](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A2449)及[义项定位](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A2758)。这是静态稿改版建议；实际识别率须走查。结论由后续已确认规格承接后删除。

## 建议

| 稿面控件 | 建议 | 判断 |
| --- | --- | --- |
| 选择 | 独立工具轨用指针图标，候选 `MousePointer2` | 属于常驻模式，图形成熟；保留按下状态和「选择」提示。 |
| 连线、分区 | 工具轨初稿先保留文字；并列画 `Spline` 与 `SquareDashed` 纯图标候选做辨识走查 | 曲线容易被理解成任意形状，虚线框也可能表示框选；不能从 Heptabase 有工具入口推断解语用户能识别同类图形。 |
| 工具轨「加卡」、顶栏「添加已有」「新建笔记」 | 保留文字。若「加卡」与顶栏动作完全相同，考虑合并入口 | 裸加号无法区分放入既有对象和新建正文。 |
| 缩小、放大 | 当前 Unicode 正负号换成 `Minus`／`Plus`，读数 `100%` 继续显示；「适应全部」先保留文字 | 加减在百分比两侧上下文明确；四角或展开箭头可能被理解为全屏，现有产品中 `Maximize2` 用于视频最大化。 |
| 查找笔记或材料 | 保留输入框占位文案；若采用紧凑搜索触发器，才用 `Search` 和完整名称 | 输入框可搜哪些字段需要文本；放大镜可表示触发搜索，不能替代字段说明。 |
| 证据卡「打开来源」、转写／词典「返回专题」 | 保留文字；去掉字面 ↗／← | 动作携带目的地和返回语义；↗ 容易暗示外部链接或新窗口，单左箭头也无法区分一般返回和恢复专题视图。 |
| 播放语段 | 在定位卡的单独动作中保留「播放语段」；放进有时间信息的播放条后可以用 `Play`／`Pause` | 明确播放区域可复用现有波形图标。保持播放与打开来源两个动作分开。 |
| 当前定位、引用、暂定、待核实、来源已失效、已返回 | 保留文字。已返回为状态文字 | 状态不是按钮，图标和颜色都不应成为唯一信息。省空间优先收起低优先级状态。 |

## 依据与验证

- 解语的规则是只有可独立识别的通用操作可用图标，带动词按钮、菜单、标签与状态保留文字。使用 Lucide 及产品 `JieyuIcon`，按钮图标 16px、线宽 1.75、命中优先 28×28、最低 24×24；字体字号和点击区域分别控制。上表新增图标名是候选，精稿落位前查 Pixso 组件同名项及用途。已复用的播放图标见[波形工具栏](../../../src/components/WaveformToolbar.tsx)，最大化用法见[视频播放](../../../src/components/VideoPlayer.tsx)。[DESIGN](../../../DESIGN.md) · [ADR-0111](../../adr/0111-icon-usage-and-tag-family.md) · [JieyuIcon](../../../src/components/ui/JieyuIcon.tsx)
- Heptabase 官方白板将选择、连线、笔记卡、分区和搜索集中在工具轨，这可支持布局参考。官方说明列举功能，未给出通用的图标识别结论。[白板基本操作](https://wiki.heptabase.com/fundamental-elements#whiteboard)
- 图标按钮需有可访问名称、Enter/Space、可见焦点；固定语义的开关按需使用 aria-pressed。命中按 CSS 像素验证，50% 画布缩放时工具仍保持原尺寸。提示遵循解语现有悬停与键盘焦点规则；提示不能替代可访问名称。[W3C Button Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/button/) · [WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- 下一轮精稿并列亮暗窄桌面，验证用户能在无提示首次点击中分清「选择／分区」、「添加已有／新建」、「打开来源／播放」、「适应全部／全屏」。键盘逐项核对名称、模式选中与回源返回焦点。若连线或分区发生混淆，保留文字。
