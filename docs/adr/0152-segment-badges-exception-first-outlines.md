---
title: ADR 0152 - 语段徽标改为例外优先线框，时间并入说话人胶囊
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-01
source_of_truth: decision-record
depends_on:
  - ./0148-transcriber-certainty-lucide-solid-badges.md
---

# ADR 0152：语段徽标改为例外优先线框，时间并入说话人胶囊

## 背景

ADR-0148 的 16px 实底徽标在每段都出现，确定段也是实心绿圆，抢正文。用户要求降噪，但不能失去辨识。Pixso 精稿页对比了六种徽标方案（`162:1091`，A–F）和五种时间标记方案（`162:1939`，T0–T4），亮暗两套。用户采用 C 和 T2＋悬停区间。

## 决定

1. **确定度例外优先**。徽标仍占 16px 槽位，位置不变：
   - 确定：Lucide `Check`，12px 居中于槽内，1.2px 线，`--border-control`。它是常态，退成浅灰勾。
   - 不确定：完整 Lucide `CircleDashedCheck` 线框，约 1.27px 线，`--state-warning-solid`。
   - 没听懂：完整 Lucide `CircleQuestionMark` 线框，约 1.27px 线，`--state-danger-text`。
   - 都不加底色、外圈或内描边。菜单与时间轴共用同一组件，菜单项的文字仍是图例。
2. **备注徽标**：语段卡里的文档形改为 `--border-control` 线框，悬停或键盘焦点转 `--secondary`；不加纸面底色或光晕。波形上的备注标记不在本次范围。
3. **时间标记（文字布局）**：有时间的语段在说话人胶囊尾部放 10px Lucide `ListClock`，用 `--meta`，不另占正文前缀。悬停或选中时，卡片左下角用 11px 等宽 `--meta` 显示完整区间「开始 – 结束」。没有说话人时，时钟按 12px `--border-control` 单独留在胶囊位置。时钟带 `aria-label`，读屏能读出完整区间。
4. 状态不只靠颜色：确定为勾、不确定为虚线圈、没听懂为问号；颜色只加强异常。浅灰勾在亮色约 3.0:1、暗色约 3.2:1，达到图形 3:1。
5. 本文替代 ADR-0148 的实底、金黄白线与外圈条款，以及 DESIGN.md 中备注徽标的纸面底色；状态数据、未标记不显示、菜单语义与可访问名称保持。

## 影响

`SelfCertaintyIcon` 改用 `Check` 表达确定；共用基础样式去掉底色，删除 `--certainty-uncertain-fill`／`--certainty-uncertain-edge`。语段卡备注图标改色。时间标记属于 1b-7 之后的文字布局（Pixso `161:1`），随该布局实现，规格记在 1b-7 design 的「UI 精稿对照」。
