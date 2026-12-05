---
title: ADR 0162 - 根设计文件作为索引
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-05
source_of_truth: decision-record
depends_on:
  - ./0106-design-system-package-lives-in-repo.md
  - ./0118-pixso-is-the-design-draft-workspace.md
---

# ADR 0162：根设计文件作为索引

Impeccable 从根目录读取设计上下文。根目录 `DESIGN.md` 存放简明索引及匹配完整规范的 YAML 元数据。`.impeccable/design-full.md` 链接到唯一权威正文 `design/jieyu-paper/DESIGN.md`，供按需查阅。文档门禁校验链接及两份元数据的一致性。

此决定替代 ADR 0106 第 2 条关于根文件软链接的规定。设计包、Pixso 精稿和从代码单向同步 token 的约定继续适用。
