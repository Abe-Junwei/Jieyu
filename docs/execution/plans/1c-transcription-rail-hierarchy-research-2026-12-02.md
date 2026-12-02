---
title: 1c 转写左轨主入口与视图切换调研
doc_type: execution-plan
status: proposed
owner: repo
last_reviewed: 2026-12-02
source_of_truth: execution-plan
depends_on:
  - ../specs/desktop-4ws-slice1c-playback-views/design.md
---

# 1c 转写左轨主入口与视图切换调研

转写入口负责打开工作区，下方单按钮负责在多轨时间轴和两列对读之间切换。进转写页才显示次级按钮，切换视图不改变转写入口的选中状态。当前约束是 52 px 窄轨、44 px 主按钮、28 px 次级热区、无连接线。历史候选已清理。用户选择 A 的 18 px 可见间距，现行 Pixso 为 172:4481，已同步整页稿 172:86。

## 一方证据

| 来源 | 方案实际做法 | 解语可取的设计判断 |
| --- | --- | --- |
| [Microsoft Fluent 2 Nav](https://fluent2.microsoft.design/components/web/react/core/nav/usage/) | 区分当前页的选中标记与节点附属动作。两级导航可通过不同图标权重或缩进区分类别和子项；附属动作需在键盘和辅助技术下可达。Fluent Nav 本身不支持纯图标布局。 | 次级切换是转写页内动作，不获得另一处主导航选中标记；用面积、间距和图标大小补足窄轨没有标签的限制。 |
| [IBM Carbon UI shell 左面板规格](https://www.carbondesignsystem.com/building-blocks/core/components/ui-shell-left-panel/specifications) | 子项比父项多一级左内边距；悬停、焦点、选中分别定义。规格例为 256 px 文本侧栏。 | 用形状或缩进编码层级；焦点反馈独立于颜色和选中。不能把 Carbon 的具体间距直接搬到 52 px 图标轨。 |
| [Adobe Spectrum Side navigation](https://spectrum.adobe.com/web/rsp/components/side-navigation) | 多级导航允许混合带图标和纯文字的样式，嵌套层可展开或折叠。 | 相邻层级不必使用同样的视觉重量。解语仍保持单按钮翻转，不引入展开菜单或第二套导航。 |
| [Atlassian Navigation System](https://atlassian.design/components/navigation-system/migration-guide) | 导航迁移采用可展开菜单项表达嵌套，并记录了中性选中态的功能开关。 | 浅色或中性承托是一种可用备选；与深紫主选中相比，次级动作可以少用品牌色。 |

「同一深紫、子按钮右侧留白」是对以上原则的解语适配，由用户提出；这些参考不构成其它产品使用相同造型的证据。

## 候选与取舍

| 探索方向 | 主次线索 | 需要观察的风险 |
| --- | --- | --- |
| A．同紫左齐、二级右留白 | 主入口填满 44 px，二级色块沿同一左缘向下延伸，右端提前收口。两个白色图标大小不同，主入口靠面积取得权重。 | 同紫容易让动作也像选中页。候选二级色块宽 33 px，与主入口同左缘，右端留 11 px。右侧留白是视觉边界，热区仍至少 28 × 28 px。 |
| B．同紫居中 | 次级用同紫 28 px 小圆角底，居中与主块相接。 | 两个并列紫块容易读成两个选中项；缝隙过大也会弱化同组关系。 |
| C．浅紫承托 | 深紫只落在主入口，浅紫组底延伸至次级区域，次级为深色小图标。 | 选中语义清楚，但很浅时可能在窄轨环境看不出从属。 |
| D．浅色独立小块 | 次级使用独立浅色底和强调色图标，依赖间距和尺寸区分。 | 最克制，也最容易失去同组感。适用于过多品牌色干扰时的备选。 |

优先对照同紫右留白与浅紫承托，前者同组感最强，后者最能区分选中状态与动作。在两种转写视图、离开转写页、悬停与键盘焦点下都看一遍。保留指向目标视图的提示和可访问名称；焦点环不裁切且不与父按钮重叠。缩小的是色块和图标，点击目标不随视觉底形收缩。W3C 对指针目标的一般最低要求为 24 × 24 CSS px，28 × 28 px 是本稿设计值，不能代替实际验收。 [WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum)
