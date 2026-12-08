---
title: ADR 0167 - 项目与句段通用资料关系退役及格式 42
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-06
source_of_truth: decision-record
depends_on:
  - ./0166-project-material-use-from-workflows.md
  - ./0168-manuscript-transcription-asset-format.md
---

# ADR 0167：项目与句段通用资料关系退役及格式 42

用户授权收口项目和句段通用关联、用途备注与追加限制，移除拆分／合并资料分配，保留真实语段录音；词条专用工作流和兼容清理继续留到词典阶段。

格式 42 移除 `project_asset_links.project_id`、`unit_id` 及对应索引，只允许稿件附件与既有词条兼容关系。稿件附件的用途备注／追加限制必须为空，写入口与 DDL 同时拒绝；词条兼容关系暂保留这两个字段及原编辑路径，后续词典阶段再移除，不为本批新增词条能力。直接删除共享字段会提前改变词典行为，故分阶段收口。

项目标题及句段旧入口、拆合分配 UI、输入、预览、回执和历史负载一并退役。真实 `unit_text_audios` 继续走原有句段文本身份、拆合确认、撤销／重做及文件持有机制；不将其改成附件或通用分配。稿件转写源和附件的回执、历史及文件保护保留。

沿用当前分支无迁移的冻结合同，旧版／未来版／同版本异构拒绝打开且保持原文件字节，不原地清洗格式 41。格式记录、人工 DDL、交换和备份一起核定；并行 1d-3／1d-4 仍须按合入主线重新协调。
