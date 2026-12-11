---
title: 逻辑目录与浏览移动 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-folders-spec
---

# 逻辑目录与浏览移动

## 目标与边界

唯一归属：**当前规划批次 1d-6c：逻辑目录与浏览移动**。执行顺序仅由[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)维护；本规格不另排队列。

本片属于[整体交付规划](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)，承接[用户决策与来源研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)。仅拆规格，未授权产品实施；无旧项目迁移或历史兼容需求。

## 场景与验收

研究者在真实桌面项目完成本片操作，结果可重开读回或在输出目录独立验证。

- [ ] 共用单父目录树，文稿和资料各有一个位置，使用关系独立；目录不对应磁盘重排。
- [ ] 同级子目录名唯一，文稿与资料可同名；创建／导入默认当前目录，无上下文落根，复用不移动原对象。
- [ ] 目录条目与顶部路径栏导航，切文稿／资料标签保持目录；默认全项目搜索显示路径，可切当前目录及后代。
- [ ] 多选移动与单项／多选拖放共用整批预览和提交，任一保护／循环／跨项目／修订冲突使整批零变更；保留菜单与键盘替代。

## 代码与依赖

前置：P0 技术核查与相应产品／数据合同确认。

- 既有 `src/db/desktop/schema.ts`。
- 既有 `src/db/desktop/projectOverview.ts`。
- 既有 `src/db/desktop/projectAssets.ts`。
- 既有 `src/db/desktop/editReceipts.ts`。
- 既有 `src/db/desktop/sessionHistory.ts`。

## 开工条件

规格成熟度：**归属占位**。须先补 design.md 的本片阻断项与 ADR，不能用模板／文档门禁通过作为开工证据。

- 本片设计／字段／失败合同及适用 ADR 获批；draft 不是实施批准。
- 新持久字段同片接入交换、备份及完整性，不依赖后片补救。
- Pixso 精稿获批并补非 draft UI 对照后，才改桌面 UI。
