---
title: ADR 0161 - 项目方言与土语的格式 39
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-05
source_of_truth: decision-record
depends_on:
  - ./0154-workspace-foundation-format-and-coordination.md
  - ./0158-project-assets-format-and-file-publication.md
---

# ADR 0161 项目方言与土语

对象语言和工作语言的成员分别保存方言和土语。用户确认无历史数据和向后兼容需求。

在格式 38 的 `project_languages` 中，于 `sort_order` 前增加两列：

```sql
dialects_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(dialects_json) AND json_type(dialects_json) = 'array'),
vernaculars_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(vernaculars_json) AND json_type(vernaculars_json) = 'array'),
```

新库采用 `user_version=39`，application ID、表清单和 journal 模式沿用 38。格式 SHA-256 为 `97b63d1eb1e662341f0bbbb6db8f3ff22b39850bdb71e9068331401c1572c0b4`。应用层归一化输入名称、去空格并去重。项目语言的修改和撤销写入同一份元信息快照，语言目录只提供已有名称作为候选。

完整项目包和每日备份按格式 39 的表列合同保存、恢复两列。文稿包沿用既有文稿闭包。格式 38 及更旧、未来版本或经篡改的结构走既有拒绝路径，原项目库和归档文件保留原字节。
