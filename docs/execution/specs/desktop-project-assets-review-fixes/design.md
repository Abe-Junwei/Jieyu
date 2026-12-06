---
title: 1d-2 独立复审修正设计
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-05
source_of_truth: desktop-project-assets-review-fixes-spec
depends_on:
  - ./requirements.md
---

# 1d-2 独立复审修正

## 1. 成熟方案扫描 / Research

本次修复既有行为。沿用共享 SQLite 事务、编辑回执、系统垃圾箱、现有 Modal 和原生复选框。结构预览与写入复用同一关联查询。文件预检完成后才落清除意图，真正的垃圾箱未知仍保留。

## UI 精稿对照

Pixso `va44BZLBUSYRQ7KoiO3PJw` 的「1d-2 · 项目资料库」画板中，实读拆分 `194:722`、合并 `194:754`、固定对象选择器 `194:970` 和公共 Modal `11:29920`。沿用 [DESIGN.md 的浮层合同](../../../../design/jieyu-paper/DESIGN.md#浮层与贴边抽屉)。拆分只显示实际拆开的关联，合并在原有用途与限制字段后添加冲突确认。选择器沿用按钮禁用态，长名称在正文视口内换行。

## 30 天回收站规则

参考 Apple 照片和 Google Drive 的回收站保留与提前手动清除。复用项目打开时清理和现有确认框。到期后的自动清理走同一清除实现，保留引用检查、共享文件保护及未知结果核验。手动成功清除时收回该资料专属历史。

沿用已验收的资料生命周期确认框，保留日期显示一次，提示说明 30 天到期清理与手动清除的区别。

回收站确认框沿用上述公共 Modal 与页脚按钮合同。中英文 Electron 生命周期与原生清除回归分别生成截图。合成项目手测核对了保留日期、确认按钮和清除后重开读回。
