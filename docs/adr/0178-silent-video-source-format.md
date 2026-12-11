---
title: ADR 0178 - 无音轨视频转写源格式
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-10
source_of_truth: decision-record
depends_on:
  - ./0086-desktop-release-scope-and-format-freeze.md
  - ./0174-source-alignment-format-and-backup-contract.md
---

# ADR 0178 · 无音轨视频转写源格式

采用新建项目格式 46。资料经设备实际呈现验证且有完整正时长时，以 `ready-video-only` 持久表达可用于视频标注，关联原件的媒体记录。`ready` 继续代表带可用音轨的既有资格；`no-audio` 保留给无音轨但未验证可用于标注的资料。文稿来源接受两个已就绪状态，播放通过来源关系读回轨道能力。

格式沿用完整 DDL 和用户版本冻结检查，无迁移器。既有播放控件以同一个视频元素作为 WaveSurfer 的媒体源，无音轨时跳过音频解码和取峰。标注保留整数毫秒，媒体边界取已验证的视频时间轴终点。逐帧索引和兼容副本的工具、许可与分发另行核定。
