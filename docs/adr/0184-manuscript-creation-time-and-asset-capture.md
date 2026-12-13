---
title: ADR 0184 - 转写稿只读创建时间，采集时间与地点归资料
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-13
source_of_truth: decision-record
depends_on:
  - ./0178-fieldwork-single-item-metadata-and-lifecycle.md
---

# ADR 0184 · 转写稿创建时间与资料采集事实

2026-12-13 用户决定移除转写稿的时间与地点填写，在信息中只读显示创建日期和时间。局部替代 [ADR-0178 田野篇](./0178-fieldwork-single-item-metadata-and-lifecycle.md) 中转写稿独立采集值及来源采集事实展示的规定。其余决定保留。实施进度见 [a1 任务](../execution/specs/desktop-fieldwork-metadata-model/tasks.md)。

- 转写稿复用 manuscripts.created_at。信息页的时间行仅展示建稿时刻；不以修改、导入、媒体采集或文件时间替代。来源只读名称和查看资料入口保留，查看时遵守未保存离开保护。
- 采集日期、范围、时刻、地点及坐标只在资料维护。资料面板去掉时区和估计标记，保存时不提交这两项，保留已有值。转写稿创建、单项更新、包含文稿的混合批量均不接受这些字段。创建时间不属于编辑动作，也不随撤销和重做改写。
- 作出决定时 a1 尚未实施，无文稿采集数据需要迁移。原双宿主隔离实验保留为历史证据，资料采集表及后续集合关系的具体 DDL 需要重新审阅。文稿说明、语言、生命周期、回收态保护不变。
