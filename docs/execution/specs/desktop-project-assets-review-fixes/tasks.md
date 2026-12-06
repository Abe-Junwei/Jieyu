---
title: 1d-2 独立复审修正任务
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-05
source_of_truth: desktop-project-assets-review-fixes-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# 1d-2 独立复审修正

- [x] 八项修正与定向复现回归，持久化路径重开读回。
- [x] 中英桌面开启态核对冲突确认和长文件名（当时的试用配置）。
- [ ] 独立 PR 的质量和三平台验收通过，合入后退役本规格。

## 30 天回收站与资料库开放

- [x] 验证保留期内手动清除、第 29 天保留、第 30 天打开时清理、重开读回及真实使用与文件占用拦截。
- [x] 合成项目桌面手测通过，确认保留期内可永久清除，重开后资料未重新出现。
