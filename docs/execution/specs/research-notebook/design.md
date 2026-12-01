---
title: 研究笔记与自由画布 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-11-30
source_of_truth: research-notebook-spec
---

# 研究笔记与自由画布 · design

范围见 [ADR-0150](../../../adr/0150-research-notebook-early-development.md)。

## 1. 成熟方案扫描 / Research

既有 [调研](../../plans/integrated-research-notebook-research-2026-11-30.md) 比较独立笔记与画布布局分离的做法。采用独立笔记、独立放置和类型化证据引用。共享证据显式刷新，历史引文固定版本。复用仓库现有短事务和回执模式，项目级操作使用项目级回执。画布与编辑器依赖评估涵盖中文输入、IPA、双向排版、键盘操作、撤销、许可和包体积。

## 数据与验证

[对象合同](../../plans/research-notebook-object-adr-draft-2026-11-30.md) 与 [证据合同](../../plans/research-notebook-evidence-adr-draft-2026-11-30.md) 提供候选约束。领域写操作经 StoragePort，事务负责唯一正文、版本和回执；界面负责草稿协调与画布视图。生产格式与迁移、业务接口和依赖选型待技术定稿。

## UI 精稿对照

Pixso 当前保留专题画布亮暗精稿。下方精稿覆盖三组关键状态，完整试用链路仍须走查。完成精稿对照前本规格保持 draft。

### Heptabase 组件参考

| 参考组件 | 解语精稿中的处理 |
| --- | --- |
| [卡片与画布分区](https://wiki.heptabase.com/fundamental-elements) | 笔记卡突出发现正文，证据卡固定来源类型、材料内容和回源动作。沿用解语纸色、墨色和语义边框，以来源标签和排版区分卡片。 |
| [分区与低缩放概览](https://wiki.heptabase.com/organize-knowledge-and-projects) | 用浅底、细边和清晰的区名组织假设。缩小时优先读到区名与卡片首行，放大后再读正文。 |
| [卡片库与右侧参考栏](https://wiki.heptabase.com/user-interface-logic) | 在专题内搜索并加入已有笔记，选中卡片后侧栏查看完整内容。拖入和键盘加入共用同一操作；回源返回恢复画布视口、选择和焦点。 |
| [白板工具与快捷操作](https://wiki.heptabase.com/keyboard-shortcuts) | 工具条优先放选择、加卡、分区、连线和缩放。画出选中、拖动、键盘移动和中文输入时的状态。 |

精稿优先制作同一专题的三种状态：低缩放全板、选中笔记并展开侧栏、选中证据并返回来源。失效证据仍显示保存的引文，刷新确认展示版本差异及影响范围。视觉组件沿用解语设计令牌。

专题画布配色已进入 Pixso 精稿候选。[亮色](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A2167)与[暗色](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A2308)使用同一布局。两块分区分别采用灰绿和暖沙色，区名承担识别，靛青描边保留给当前定位的证据。分区色与暗色证据描边是精稿试色，后续实现时再确认令牌落位。

当前定位的引文以靛青箭头和「引用」标签标示。暂定关系及待核实笔记使用琥珀色与文字标签。旧版专题画板已从 Pixso 移除。

### 回源与返回

| Pixso 精稿 | 验收行为 |
| --- | --- |
| [转写定位 U04](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A2449) | 打开稿件二并选中 U04，播放由用户另行触发。顶栏提供返回专题。 |
| [返回专题原位置](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A2615) | 恢复打开来源前的缩放、视口和选中卡片，键盘焦点返回起始动作。稿面示例为 U04 的打开来源按钮。 |
| [词典定位 S01](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A2758) | 打开词条 ta 并定位具体义项 S01，返回使用同一规则。 |
| [来源失效](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A2918) | 保留引文内容、出处信息和版本，显示失效原因类别，移除已不可用的回源动作。 |

本组为亮色静态精稿。实际转写／词典壳层对照、缩放与焦点恢复由后续交互验收确认。

### 记录与整理

- 材料旁记录保留当前材料上下文，保存后留在原工作区。 [语段捕捉](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A3109) · [义项捕捉](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A4318) · [保存后](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A4143)
- 收集箱展示新发现和引文。加入专题创建同一笔记的放置，可在专题中定位并拖动。 [收集箱](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A3284) · [选择专题](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A3455) · [刚加入的卡片](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A3633)
- 转换确认说明单一可编辑正文的归属。完成后原位置展示摘要和入口。 [转换确认](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A3790) · [原处入口](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A3971)

本组为同一批合成材料的亮色静态流程，录入、拖动与转换事务仍需交互验收。


### 证据、恢复与交换

| Pixso 精稿 | 验收行为 |
| --- | --- |
| [共享证据刷新](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A4487) | 并列当前引文与候选内容，列明受影响使用处。确认后统一切换当前版本，保留刷新前的检查点。 |
| [拆分后重新关联](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A4656) | 用户显式选择后继。稿面显示已选状态，初始无默认后继。只改变本次指定的引用，原引文仍可读。 |
| [删除预览](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A4825) · [恢复预览](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A4993) | 删除前显示受影响的放置与连线。恢复前对照删除时与当前引文版本，只恢复仍有效且未主动移除的关系。 |
| [完整项目导出](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A5162) · [单稿件导出](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A5330) | 确认前说明研究记录、关联和版本历史是否随包导出。 |

本组为亮色静态预览。真实影响集合、旧预览失效、保存和导出结果由交互及持久化验收确认。

### 静态走查修正

保存后的语段保留当前位置并提供收集箱入口。刚加入专题的发现提供直接回源入口，返回画面恢复该卡和触发动作。 [新发现回源](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A5524) · [返回新发现](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A5690)

转换后的原位置通往独立笔记编辑页。拆分预览从未选状态起步，选择前确认不可用。共享刷新示例按主路径累计影响两篇笔记和一张直接证据卡。 [转换后编辑](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A5849) · [后继尚未选择](https://pixso.cn/app/editor/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&node-id=155%3A6026)

### 可点击原型复测

独立原型位于本次设计工作区的 `notebook-flow-review.html`。用 Node 驱动同一份页面脚本的输入与点击事件，主线能保留新增笔记并调用回源按钮的焦点恢复。两个独立样例均通过：N02 仍引用 U04 时，回收期间 U04 刷到 v2，恢复采用 v2；N02 已改引 U04b 时，原 U04 刷到 v2，恢复仍采用 U04b 的 v1。用同一套合成材料复现。

事件测试以模拟 DOM 运行。交互验收仍需在实际界面验证焦点、画布视口、拖动及可访问名称。Pixso 保存静态状态，点击链路由独立原型承载。产品验收仍以 C01–C11、E01–E11 为准。
