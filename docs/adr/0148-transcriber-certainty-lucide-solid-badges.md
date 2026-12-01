---
title: ADR 0148 - 人工确信程度采用完整 Lucide 实底徽标
doc_type: adr
status: superseded
owner: repo
last_reviewed: 2026-12-01
source_of_truth: decision-record
depends_on:
  - ./0120-transcriber-certainty-as-status-badge.md
---

# ADR 0148：人工确信程度采用完整 Lucide 实底徽标

> 状态：superseded by [ADR-0152](./0152-segment-badges-exception-first-outlines.md)。实底、金黄白线与外圈条款已由例外优先线框替代；下面原文保留。

## 背景

用户认为原浅底及字体字符不够饱满、与产品图标不一致，经 Lucide 图标及配色对照后明确采用 Pixso `145:493`。研究过程见[调研](../execution/plans/certainty-badges-visual-research-2026-11-29.md)。

## 决定

1. 用仓库已有 Lucide `CircleCheck`、`CircleDashedCheck`、`CircleQuestionMark` 分别表达确定、不确定、没听懂。保留完整圆环几何，虚线勾表示暂定判断；不能裁掉圆环，否则两种勾形状相同。映射是产品约定，菜单、图例及读屏保留文字。
2. 共同圆底16×16px，SVG的24px源坐标采用2.25单位描边，最终约1.5px；沿用JieyuIcon入口，无新增图标依赖。
3. 确定/没听懂用现有成功/危险文字色作实底，前景随主题使用text-on-action。不确定亮暗统一金黄 `#FBBF24`、白色完整图标，增加0.5px内描边 `#D97706`；不改变占位。
4. 用户已看过并明确采用白线版。白色/金黄对比约1.67:1，低于图形3:1目标，属于明确保留的视觉选择，不声明本标识对比度达标。外沿细圈仅加强徽标边界，不能提高内部符号对比。
5. 本文替代ADR-0120的浅底、字体字形和配色条款；状态数据、未标记不显示、菜单语义与可访问名称保持。

## 影响

SelfCertaintyIcon统一渲染完整图形，共用基础样式连接时间轴和菜单。菜单中的徽标槽仅排版，不再叠加胶囊边框、底色或内边距，整行菜单保留交互。混合值提示保留原有中性样式。不改全局成功/警告/危险色，金黄和外沿使用组件语义token。设计采用、产品实现与运行验证分别记录。
