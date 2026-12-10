---
title: ADR 0176 - 回收站允许提前手动永久清除已删除文稿
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-09
source_of_truth: decision-record
depends_on:
  - ./0087-project-deletion-retention-and-media-cleanup.md
  - ./0163-project-asset-trash-retention.md
---

# ADR 0176：回收站允许提前手动永久清除已删除文稿

本决定局部修订 [ADR-0087](./0087-project-deletion-retention-and-media-cleanup.md) 与 [ADR-0163](./0163-project-asset-trash-retention.md) 中关于已删除文稿手动永久清除的边界。用户在 2026-12-09 明确要求移除回收站内文稿手动永久清除的保留期强制阻塞，允许在确认后提前永久清除。

## 决定

1. **手动提前永久清除**：用户在项目中心回收站中，可对处于已删除状态且无运行中任务的文稿发起「永久清除」；经确认对话框确认后，允许跳过保留期与提醒后 7 天等待窗口，立即执行文稿永久清除事务。
2. **自动清除与备份恢复保护不变**：默认自动清除路径（`purgeManuscript` 未显式开启提前清除）以及导入完整包／恢复每日备份后的重新提醒与至少 7 天等待规则继续按 ADR-0087 执行，不因本决定放宽。
3. **清除范围与外键收口**：永久清除文稿时，同事务清理文稿及其所属层、层泳道锁（`layer_lane_locks`）、语段、点标记、跨度映射、项目资料关联（`project_asset_links`）等从属记录；不删除关联的录音登记、音频原文件、项目共享资料或已有备份／导出包。
4. **其余对象不变**：录音与整个项目的删除／清除合同继续按各自既有 ADR 执行。
