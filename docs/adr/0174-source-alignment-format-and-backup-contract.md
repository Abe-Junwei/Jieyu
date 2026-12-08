---
title: ADR 0172 - 工作区对齐 P0 格式与备份合同
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-07
source_of_truth: decision-record
depends_on:
  - ./0173-workspace-source-alignment-state.md
  - ./0172-source-range-backup-consent-and-retention.md
---

# ADR 0172：工作区对齐 P0 格式与备份合同

用户已确认精稿并授权推进 P0。本文冻结待对齐／范围复核的精确格式增量和备份工程合同，不启动 P1 业务入口。生产 schema／格式号／freeze record 仍保持原样；P1 必须在守卫、读回、文件持有及交换边界齐备时一起切换新格式，不预占编号、不迁移旧项目。选择独立 pending 行，而非反复修改正式时间或在 settings_json 藏状态，避免取消时反算时间并覆盖期间正文。

## 1. 格式增量冻结

基线 DDL SHA-256：`decde9cfae9a5b8f92a64c414f09e0e8b820684fc32b95fbda694c24bd8afc89`。增量 SHA-256：`23bcae0691595eb2b6603efd9bff3cc4aa173343528502df6f620a4c5e579954`，计算对象为下列唯一 SQL 块去除首尾空白后加一个 LF 的 UTF-8 字节。此 SQL 是测试库上的合同表达，不是用户项目迁移脚本；P1 将列直接纳入新建表 DDL，再生成完整 schema 摘要和新冻结记录。基线漂移时须重审，禁止自动更新摘要掩盖差异。

```sql
ALTER TABLE units ADD COLUMN source_range_review_required INTEGER NOT NULL DEFAULT 0
  CHECK (typeof(source_range_review_required) = 'integer' AND source_range_review_required IN (0, 1));

CREATE TABLE manuscript_source_alignments (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  manuscript_id TEXT NOT NULL UNIQUE REFERENCES manuscripts(id),
  original_asset_id TEXT REFERENCES project_assets(id),
  offset_ms INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(offset_ms) = 'integer' AND offset_ms BETWEEN -9007199254740991 AND 9007199254740991
  ),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (
    typeof(revision) = 'integer' AND revision BETWEEN 0 AND 9007199254740991
  ),
  created_at TEXT NOT NULL CHECK (
    length(created_at) = 24 AND created_at GLOB '????-??-??T??:??:??.???Z'
  ),
  updated_at TEXT NOT NULL CHECK (
    length(updated_at) = 24 AND updated_at GLOB '????-??-??T??:??:??.???Z'
    AND updated_at >= created_at
  )
);

CREATE INDEX manuscript_source_alignments_original_asset
ON manuscript_source_alignments(original_asset_id) WHERE original_asset_id IS NOT NULL;
```

- `id` 是 alignmentId；一稿至多一行，存在即 pending，无额外 status／target_asset_id／媒体摘要副本。目标只读 manuscripts.asset_id，原源可空，非空则 FK 保留资料身份；不使用 ON DELETE CASCADE／SET NULL 隐式丢失恢复依据。软删稿件／层保留 pending，永久删除稿件须同一显式事务清理该行；不顺带删除源资料。
- 正式 units／points 仍在原坐标，偏移只存一次，有符号毫秒整数。时间戳业务入口还须校验真实 ISO 日期；JS 入参还须 Number.isSafeInteger，所有 t+Δ／D−Δ 中间结果须安全，不以 SQLite 整数范围替代 JS 精度校验。revision 比较后递增，溢出拒绝；旧 revision、原源、目标或 lifecycle_generation 不符则整个操作拒绝。
- 跨表业务约束由 P1 写入口与打开／交换完整性检查共同承担：pending 的目标非空且是本稿绑定、可解析为媒体身份；开始必须有定时对象且不同内容、目标实际合格；原源不得等于目标，原文件字节允许失效。重开不因文件缺失删除状态，显示失效并保留取消路径。schema FK 不代表实际文件已验证。
- 复核列只接受 0／1，默认 0；跨界保留对象设 1，已有 1 不因再次完整落入范围自动清除；显式完成复核才归零且可撤销。删除树及组合历史保存旧值，查询／复制／交换须带该列，不写入 unit_texts.self_certainty。后续调整时长不自动归零。
- 目标不重复存储，因此普通 attach／detach、retime、定时／结构编辑及旧历史重放都必须经 pending 守卫。允许正文及未时创建；不能只在新 UI 隐藏旧入口。没有这些守卫，不发布生产新格式或接受含 pending 的交换包。

## 2. 生命周期、回执与引用

开始在一事务内记录原绑定、新绑定、pending(Δ=0, revision=0)、lifecycle 及回执；偏移保存使用 expectedRevision，改变值才递增 revision；相同值返回 no-op。开始／偏移／取消／完成分别使用不同 operationId，重用 ID 且意图不同须拒绝。沿 edit_receipts 保存项目、稿件、alignmentId、规范化请求摘要、结果、提交时间；完成额外保存备份结果，复用现有回执查询，不另建通用日志。

取消先完成正文离开保护；一事务恢复原绑定、删 pending、递增 lifecycle、写回执，正式时间不变；允许恢复到原文件不可用状态。完成同时映射／递归处理／写 review／删 pending／写回执。内存历史先构造、成功 SQL 提交后发布，失败不得出现只提交一半或幽灵 undo；进程崩溃靠回执确认持久结果，历史不承诺跨重启。P1 须证明穿插正文和跨作用域历史只整理本 alignmentId。

预览基线至少覆盖项目会话、稿件生命周期、pending id／revision／Δ／原目标、对象／层／点／正文及草稿状态、未时排除集合、候选摘要／文件 stamp／音轨端点。摘要使用字段固定的规范化编码，不用裸 JSON.stringify 对象顺序判断。稿末核对是该基线上的临时证明，不持久化勾选；拖动、相关编辑、文件变化、重开或失效后重新核对。事务前最后重查，备份等待后同样重查。

原资料 ID 与目标资料 ID 分别持久持有；相同字节的另一个资料 ID 不能替代。清除预检先查两个 ID，再查各自底层文件及其他引用；共享字节不能绕过原身份保护。使用位置标明待对齐原源／当前源，软删稿件也持有；完整交换和备份包含两端资料行、媒体行和文件。旧源缺字节可取消回失效状态，但完整备份失败，不能伪造闭包完整。

## 3. 打开、降级与兼容拒绝

不写旧项目、不迁移、不把新列塞进旧号。P1 切换时同步 schema、人工预期表／列、完整冻结摘要、包版本与打开检查；旧版、未来版、同版异构、缺表／缺列／FK 破坏均在写入或清扫前拒绝，原 sqlite 与媒体字节不变。P0 测试证明候选结构被当前生产打开器拒绝，不冒充新格式业务已可用。

支持新格式但 flag 关闭时，无 pending 走既有完成态；含 pending 禁止旧转写编辑／播放／模型／第三方成品导出，允许只读提示、完整备份／交换以及受守卫的取消恢复。flag 只控制新交互，不关闭格式检查、引用保护、回执和取消恢复能力。P1 切换须先证明该入口存在，不把用户困在 flag 关闭态。

## 4. 独立操作前备份工程合同

成熟依据：[SQLite Online Backup](https://www.sqlite.org/backup.html)支持一致数据库副本；已安装 better-sqlite3 的 [backup API](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md#backupdestination-options---promise)提供异步分批复制，现有每日备份仍是同步 JYM／按日覆盖。本次适配在线备份、已有项目路径键／文件清单／安全路径验证，不新增依赖，不硬链接或直接复制活动 sqlite。

1. **位置与身份**：沿 projectBackupDir 的路径键隔离，在 `source-alignment/format-N/<operationId>/` 内放 `manifest.json` 与 `project/`。project 是普通可独立打开的项目文件夹。operationId 为经过验证的安全文件名，拒绝路径分隔／穿越。原项目、其子目录和任何备份目录均不能作为恢复目标；解析真实路径，拒绝符号链接／路径逃逸／特殊文件。不同路径同项目 ID 不合并轮替池。
2. **一致性边界**：先保存全部正文并确认时间草稿已处理；获取项目级异步写屏障及会话／文件持有，覆盖全部窗口、后台写入、清除和相关历史。屏障期间仅读／播放可用，显示进度及取消，不能持 SQL 事务跨 await，也不能阻塞主线程复制／整文件哈希。不能获得一致屏障则本次备份失败，不能边写库边复制后宣称同一基线。
3. **快照与文件闭包**：await db.backup 到同一备份父目录下唯一 `.pending-<attemptId>/project/project.sqlite`。从快照库枚举全部受管理且按现行完整备份合同需保留的 media／attachment_files／project_source_files，包含软删对象、pending 原／新源和独立语段录音；不复制缓存、锁、临时文件或其他备份。按快照清单复制真实文件，前后核身份／大小／摘要，流式异步读写，不把大文件装入主进程内存；缺失、损坏、未决清理均失败。旧原件缺失不影响新源候选准入，但不能生成“完整”备份。
4. **校验与发布**：临时副本关闭所有连接后，read-only 重开，检查精确格式／业务／FK、quick_check、单一项目身份、pending 和最新正文；每个文件核对摘要／大小。manifest 精确字段为 contractVersion=1、operationId、attemptId、projectId、backupKey、alignmentId、previewDigest、userVersion、schemaSha256、createdAt、publishedAt、publishSequence 和 files[{relpath,byteSize,sha256}]，包含 project.sqlite；不写绝对语料路径和风险许可。写入文件及 manifest 后 flush，平台支持时同步目录；原子 rename 到最终目录，重新读回 manifest 与发布结果后才返回 verified。flush／rename 失败不得标成功；不承诺越过操作系统和硬件的断电保证。
5. **提交衔接**：成功发布后仍持屏障至最终基线重查和 SQL 提交结束，再释放；备份记录的内容必须恰为本次删除之前。成功备份但提交失败／用户取消仍可保留为成功副本，但不得显示对齐已完成。禁止在 await 中保留 SQLite 写事务。
6. **失败与单次豁免**：失败先释放屏障／文件租约，留在 pending；风险许可只在当前会话绑定 operationId、previewDigest、attemptId、失败原因摘要，不能在备份 manifest、项目偏好或其他操作间记住。再次失败、重开、基线改变均重新确认。无备份继续时重新获得屏障、重新核验硬条件再提交；许可不绕过文件资格、草稿、结构或边界。
7. **幂等与崩溃**：先查最终 edit_receipt；有则只返回并重新读当前状态，不再备份或删减。没有回执时，可复用同 operationId 且相同基线、完整重新验证的已发布备份；不相符则重新预览／新操作，不能覆盖已发布目录。发现临时目录不当成功；未知 rename 结果先查最终目录并验证，结果无法确定不得重复删减。失败残留只清理本次已验证归属的临时目录，不递归扫用户目录。
8. **三份轮替**：项目路径键＋格式池内按串行发布分配的安全整数 publishSequence 排序，时间仅展示。新副本成功发布、读回后才删最早一份；失败／取消半成品不计数，重复 operationId 复用同一份。复制恢复、打开或用户检查中的备份有独立读租约，轮替跳过并稍后再试；清理失败允许暂超 3 份，提示而不降格新副本。用户主动清除仍需遵守使用租约。
9. **独立恢复**：选中完整备份并持读租约；用户指定不存在或空的独立目标，按 manifest 复制到同父临时目录、校验数据库和全部文件后发布副本，通过既有打开流程打开。失败清理本次 staging，当前项目／源备份不改；恢复副本不参加轮替，不自动合回。复制后仍是备份当时的 pending，可继续或取消；未保存工作先走离开保护。

最终完成回执的 backup 结果只取 `{state:'verified', operationId, previewDigest, backupId}` 或 `{state:'waived', operationId, previewDigest, attemptId, failureDigest}`，无删减为 `{state:'not-required'}`；verified 不等于永远保留（仍按三份轮替），waived toast 明示没有有效备份。回执不依赖备份日后仍存在才能确认旧操作已提交。

## 5. P0 证据与后续门槛

`src/db/desktop/sourceAlignmentFormat.test.ts` 对本 SQL 块做摘要与基线固定、真实 SQLite 约束、写入／关闭连接／重读及在线数据库备份探针；不将探针当成业务入口、完整项目备份或全进程 UI 验收。P1 负责生产 DDL／版本切换、打开／交换完整性和持有／业务守卫；P3 负责完整备份发布／轮替／风险许可／恢复的故障注入。技术合同已冻结，运行验收未完成。
