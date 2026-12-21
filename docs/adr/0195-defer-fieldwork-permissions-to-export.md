---
title: ADR 0195 - 许可授权与发布分享后移至导入导出阶段
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-21
source_of_truth: decision-record
depends_on:
  - ./0194-fieldwork-rosters-and-permissions.md
  - ./0190-desktop-exchange-people.md
---

# ADR 0195 · 许可授权与发布分享后移至导入导出阶段

2026-12-21，用户决定在第一程切片 6 做导入导出时再设计许可、授权、发布分享及其限制。此次只改变范围和顺序，不批准实施。

## 对现有决定的影响

- 局部替代 [ADR-0194](0194-fieldwork-rosters-and-permissions.md) 中的授权检查范围、角色同意要求、分用途许可、失效与格式前置。保留语言身份、材料独立登记名单、角色、快速建人、词项和撤销决定。时间轴与登记名单各自维护。将来哪些人物参与授权判断，留待切片 6 决定。
- 1d-6 本轮不新增视频分享临时拦截，不扩展敏感标记、证明管理、云端处理或发布限制。原拟的关联同意字段、许可依据指纹及其回放方案不再是已选实现，不预建字段，不作为候选 51 的冻结前提。已有格式审阅及单独确认要求保留。
- 现有同意记录、证明和原件保护、分享与访问控制、匿名化、交换和备份行为不变。名单编辑不得顺带改写这些数据。保留新增数据在现有读写、撤销、交换和恢复中的完整性要求。

## 后续归属

[主路线图](../execution/plans/解语-主路线图-master-roadmap-2026-06-01.md#1d-6-依赖与设计成熟度)保留三批收尾。由[切片 6 导入导出任务](../execution/specs/desktop-fieldwork-export-common/tasks.md#许可授权与发布分享)承接后续设计，届时按实际入口重新审阅。1d-6e 的目录导入和 1d-6g 的交换恢复整合不接手新规则。
