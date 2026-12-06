---
title: ADR 0165 - 资料媒体资格与格式 40
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-06
source_of_truth: decision-record
depends_on:
  - ./0164-project-material-use-from-workflows.md
  - ./0154-workspace-foundation-format-and-coordination.md
---

# ADR 0165：资料媒体资格与格式 40

用户明确调整原有格式队列，本批先冻结媒体资格。以本地 main 的格式 39 为基准，格式 40 增加 `project_assets.media_qualification_status`，可空或为 `ready`、`no-audio`、`unsupported-or-damaged`、`unknown-duration`、`unavailable`。空值表示该资料未进行本次音视频资格检查；失败状态代码同时是可本地化的原因，原始解码日志不进入库。`ready` 必须引用 `media`，媒体有效时长来自同一事务创建或复用的媒体记录。

音视频候选只在受控且校验哈希的临时副本上探测。可用媒体先复用同哈希、未软删且原件核验通过的媒体身份；否则按既有受保护发布原语保存到 `media/<sha256>.<extension>`。新资料可独立命名并共享该媒体身份。检查未通过的文件仍可作为附件保管；资格结果、资料、文件登记、回执及资料历史同事务写入。非音视频候选不调用解码器。候选取消、会话失效和迟到结果不登记领域数据。

既有完整项目包、文稿相关资料闭包、日备份和资料历史均携带新增列，恢复使用完整表列与业务校验。对旧格式 39、未来版本、同版本不同结构均拒绝且保持字节，不新增迁移器；合成夹具重建。冻结摘要及完整表清单见 `src/db/desktop/formatFreeze.record.json`，人工 DDL 约束与列合同见 `src/db/desktop/schema.test.ts`。

原规格中「1d-3／1d-4 格式先行」被本次明确决定取代。并行 1d-3 分支已有候选格式 40，不能直接作为本次格式使用；后续合入必须基于本批冻结主线重新排号、重建冻结记录及回归载荷，不改动其他工作树。1d-4 继续相对届时主线排号。本批不冻结转写源 `asset_id`、图片顺序或退役关系字段，它们仍随后续切片交付。
