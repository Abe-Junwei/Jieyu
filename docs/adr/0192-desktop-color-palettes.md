---
title: ADR 0192 - 桌面墨色与青绿双外观
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-20
source_of_truth: decision-record
depends_on:
  - ./0103-paper-field-notes-is-the-only-appearance.md
  - ./0118-pixso-is-the-design-draft-workspace.md
---

# 桌面墨色与青绿双外观

## 背景

用户确认保留墨色，增加青绿，并要求直接开放。长时间转写中切换配色应保留当前工作、明暗习惯和字号。

## 决策

- 桌面直接开放，无试用开关。取代 ADR-0103 中桌面仅支持单一外观的限制。旧网页继续墨色。独立帮助窗口首期只跟随亮暗。
- Electron 初始化前确认配置目录为空才在本机偏好中写入 jieyu-desktop-appearance-default-v1，默认青绿并跟随系统。已有配置、无法确认或读取异常回退墨色。明暗与字号保留原键。
- 设置中选择立即生效，显式写入 jieyu-desktop-appearance-v1，取值 ink 或 qing。失败保留会话并允许重试。关闭设置不回滚。切换不写项目数据。
- 现有 JYB 整库恢复只有勾选偏好时才应用合法显式值，旧包缺键不改变本机。快照撤销保留原值或缺键。本机默认标记不迁移。桌面项目日备份范围不变。
- 青绿使用自己的语义色与实线焦点色，作为 ADR-0109、0110 的色值例外，继续区分状态与焦点。墨色不变。遵循 ADR-0118，颜色来自 src/styles/tokens.css，设计工具不参与运行。

## 后果

两套配色共用组件和交互，需分别检查亮暗、系统变化和重启。按[接入任务](../execution/specs/desktop-qing-appearance/tasks.md)追踪验收。开放桌面入口不包含发行或覆盖远程设计稿。
