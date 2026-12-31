---
title: ADR 目录说明
doc_type: adr-index
status: accepted
owner: repo
last_reviewed: 2026-12-27
source_of_truth: decision-index
---

# ADR 目录说明

媒体资格导入的格式合同及用户确认的先行顺序见 [ADR-0167](./0167-project-asset-media-qualification-format.md)；并行 1d-3／1d-4 冻结值须重新协调。

本目录只记为什么。规则见 [ADR-0049](./0049-decisions-not-current-state-inventories.md)，各类文档何时结束见 [ADR-0051](./0051-every-doc-type-has-an-end.md)。索引不复述决策。

[ADR-0178](./0178-fieldwork-single-item-metadata-and-lifecycle.md)记录 a1 单项元数据、文稿回收态守卫及格式升级代价；技术决定接受不等于批准产品实施。

## 编号

[ADR-0179（CLI 写入授权）](./0179-cli-write-preview-and-explicit-authorization.md)（accepted）；[ADR-0180](./0180-external-mcp-access-and-authorization.md)（accepted）。

[ADR-0181](./0181-multilingual-text-ranges-format.md) 接受多语言正文范围、草稿基准及物理格式合同。

[ADR-0182](./0182-design-evidence-and-current-only-workspace.md) 记录精稿证据前置、采用权限及旧稿清退决定。[ADR-0183](./0183-desktop-write-history-coverage.md) 记录桌面持久写入的历史覆盖与例外审批。[ADR-0184](./0184-manuscript-creation-time-and-asset-capture.md) 将采集时间地点限定到资料，转写稿只读创建时间。[ADR-0185](./0185-project-and-fieldwork-metadata.md) 记录原 3b 并入田野元信息。[ADR-0186](./0186-basic-orthography-conversion.md) 确认基础正字法转换。[ADR-0187](./0187-project-language-directory-format.md) 记录项目语言目录本地存储决策。[ADR-0188](./0188-project-people-and-interlocutors.md) 记录项目人物、角色归属和语段会话人语义。[ADR-0189](./0189-segment-interlocutor-exclusion.md) 记录语段会话人身份互斥与批量改派。[ADR-0190](./0190-desktop-exchange-people.md) 区分普通导出、匿名视频分享和完整备份的人物信息。[ADR-0191](./0191-annotation-import-people-undo.md) 记录候选 51 标注导入的人物撤销范围。[ADR-0192](./0192-desktop-color-palettes.md) 记录桌面墨色与青绿双外观。[ADR-0193](./0193-pixso-workspaces-and-node-identity.md) 规定 Pixso 分文件和节点身份。[ADR-0194](./0194-fieldwork-rosters-and-permissions.md) 确认语言层级、材料名单、用途许可与撤销边界。[ADR-0195](./0195-defer-fieldwork-permissions-to-export.md) 将许可授权与发布分享后移至切片 6。[ADR-0196](./0196-language-identity-and-batch-add.md) 确认同级可重名、资料语言只批量追加。[ADR-0197](./0197-orthography-shared-units.md) 明确正字法转换共用语段、文字独立。[ADR-0198](./0198-no-layer-access-rights.md) 取消层级访问限制。[ADR-0199](./0199-orthography-conversion-format.md) 记录正字法转换的格式边界。[ADR-0200](./0200-desktop-fieldwork-review.md) 记录正字法管理、语段拆分与项目操作的手测决定。[ADR-0201](./0201-desktop-readable-numbers.md) 已由 [ADR-0205](./0205-desktop-file-naming.md) 取代，材料只保留内部身份与可编辑名称。[ADR-0202](./0202-desktop-logical-folders.md) 确认目录名称、单父归属和整批移动。[ADR-0203](./0203-tooltip-toast-duration.md) 记录提示等待与提示条时长。[ADR-0204](./0204-project-language-roles-and-display-names.md) 记录项目语言角色、语料归属与展示名称，已由 [ADR-0205](./0205-object-language-leaves-and-display-names.md) 取代其中的角色层级与展示名称默认条款。[ADR-0205](./0205-object-language-leaves-and-display-names.md) 记录对象语言只取最细节点、打开时拒绝非最细对象语言，以及展示名称默认用节点名称。[ADR-0205](./0205-desktop-file-naming.md) 记录材料身份与文件命名分离。[ADR-0206](./0206-desktop-naming-presets.md) 记录开发格式 55 的项目命名预设、历史前缀与备份边界。[ADR-0207](./0207-completed-work-ships-enabled.md) 规定开发完成并入 main 后默认开放，除非用户明确要求否则不新增开关。

[ADR-0208](./0208-agent-native-desktop-parity.md) 记录桌面业务能力对等、独立确认与分层验收。[ADR-0209](./0209-participant-date-precision.md) 记录人物日期精度与开发格式 56。下一号是 **0210**。0007、0010–0017 空着，不补。编号不复用。撞号的文件不改名，引用时写文件名。

0179 同号的[视频原件授权与兼容副本](./0179-video-proxy-backup-and-sharing.md)与 CLI 写入授权分别保留原文件名，引用时带标题区分。

[ADR-0158](./0158-project-assets-format-and-file-publication.md)固定1d-2资料身份／关联、来源原件登记、清理保护与不覆盖发布技术合同。

`adr-*` 那一组自称 ADR-001–007，序列已关闭。

0058 有两份，文件名不同，不改名：`0058-card-sqlite-file.md` 记卡片语义，`0058-indexeddb-two-layer-placement.md` 记 IndexedDB 归层。引用时写文件名。

[ADR-0157](./0157-creation-failure-abandonment-and-record-retention.md)修正真实link失败点、未知放弃出口／本机记录清理、摘要编码及创建执行进程；不支持硬链接的位置本轮拒绝创建。

[ADR-0156](./0156-project-creation-publication-recovery.md)记录1d-1创建发布／中断恢复／未知结果协议和故障实验，产品入口尚未接入。

[ADR-0155](./0155-dashboard-creation-format.md)固定1d-1候选DDL／格式37、项目回执和交换导入约束；产品尚未切换格式。

[ADR-0168](./0168-manuscript-transcription-asset-format.md) 承接 ADR-0167 的媒体资格格式，固定稿件唯一转写源资料身份；媒体 ID 从资料推导，格式与冻结记录同步核验。

[ADR-0154](./0154-workspace-foundation-format-and-coordination.md)明确历史底座归1d-1、逐片格式准入与D11归查询协调。

[ADR-0153](./0153-project-workspace-five-slices-and-multilingual-assets.md)记录项目工作区五片、资料生命周期与句内多语言的局部新决定；原ADR-0134／0095未被替代的条款继续有效。

[ADR-0166](./0166-project-material-use-from-workflows.md)局部修订 ADR-0153 §3 的手动关联、资料访问说明及回收门槛，确定转写源、稿件附件、词条图片和附件的使用关系。

[ADR-0169](./0169-project-unit-asset-link-retirement.md) 收口项目／句段通用资料关系和拆合分配，词典兼容路径后移；稿件附件与真实语段录音继续独立受保护。

## 桌面存储：当前有效条款

当前开发库冻结见 [ADR-0179（格式 47）](./0179-video-proxy-backup-and-sharing.md)。

完整工程行为与容量／性能目标以 [ADR-0100](./0100-desktop-engineering-contract.md) 为增补权威；它明确局部替代的旧条款，新增自定义字段及四类成果用途的首发门槛。技术定稿见[工程规格](../execution/specs/desktop-engineering-contract/requirements.md)，不是已经通过发布验收。

首发产品设计与新增阻断能力见 [ADR-0099](./0099-desktop-product-design-and-release-contract.md)：完整专业词典、专业查询、自动保存与复核、查询写入互斥和建议保留。仅局部替换其中明确点名的旧条款；ADR-0098 模型交付后移继续有效。验收见[活动清单](../execution/release-gates/desktop-product-design-acceptance.md)。

下表只回答「现在以哪一条为准」。被点名的 ADR 正文都不改，整篇也不改成 `superseded`。基础单库布局以 [ADR-0085](./0085-desktop-project-one-sqlite.md) 为准；范围/冻结与开发格式见 [ADR-0086](./0086-desktop-release-scope-and-format-freeze.md)，删除/恢复见 [ADR-0087](./0087-project-deletion-retention-and-media-cleanup.md)，M1 未覆盖的领域落点见 [ADR-0088](./0088-desktop-sqlite-domain-landings.md)。分析过期、曾经接受与恢复见 [ADR-0089](./0089-analysis-generation-accept-and-restore.md)。完整载荷、全项目字段和失效引用见 [ADR-0090](./0090-analysis-payload-custom-fields-and-dangling-refs.md)。字段修订、诊断补交、备注锚点、转写接受回执、删除准入、备份快照和恢复执行隔离见 [ADR-0091](./0091-field-revisions-diagnostic-delivery-and-later-milestones.md)。写入口、项目与来源初始化及复制时的自定义引用身份见 [ADR-0097](./0097-desktop-write-entry-initialization-and-reference-identity.md)。模型交付余项的第二程归属与非阻塞边界见 [ADR-0098](./0098-model-delivery-followups-in-second-stage.md)。冲突条款按对应新篇执行。

| 事项                                                | 唯一权威                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 不要再当成权威                                                                                                                                      |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 正字法转换的「独立新层」 | [ADR-0186](./0186-basic-orthography-conversion.md) 保留基础转换范围，[ADR-0197](./0197-orthography-shared-units.md) 明确只新增独立文字，共用语段。 |
| 范围换源的草稿／子项／复核／历史与恢复              | [ADR-0173](./0173-workspace-source-alignment-state.md) 承接 ADR-0171／0172：先关联并持久待对齐、工作区整稿拖动、取消保留文字；时间草稿阻断、独立定时后代递归裁剪、专用复核字段、来源坐标分段历史、删除前尝试独立备份、失败单次确认可继续、最近 3 次成功副本轮替；[ADR-0174](./0174-source-alignment-format-and-backup-contract.md) 定 P0 格式／备份合同，[ADR-0175](./0175-source-alignment-cancel-original-identity.md) 定 P1 取消恢复原失效身份的窄 SQL 例外；P1 范围内完成已接生产，裁剪／完整备份仍须按 P3 完成                                                                                                                                                                                                                                                                                   | 把句段物理删除写成回收站软删、跨来源聚合全部历史时间、用 self_certainty 代替系统复核、用每日覆盖备份充当操作前副本                                  |
| 模型交付阶段                                        | [ADR-0098](./0098-model-delivery-followups-in-second-stage.md)：下载、持久管理、转码与随包分发归第二程，不挡第一程                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | ADR-0086 及旧试用决定中把这些未完成余项列为首发前置                                                                                                 |
| 桌面用 SQLite、浏览器用 Dexie、新代码走存储接口     | ADR-0085：新存储只写 SQLite，一次操作一次事务。操作仍是业务方法，不接受表名（ADR-0048 第 3 条的这一句）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Dexie 与 SQLite 各写一套；按浏览器保存路径先实现新规则                                                                                              |
| 交换包与每日备份                                    | ADR-0046 第 2、6 条中不冲突要求；ADR-0086 取消旧 JYB 迁入，ADR-0087 定已删除对象的包保留与恢复                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 只备数据库替代含音频备份、把 #326 当首发阻塞、恢复旧包立即清除                                                                                      |
| 文件夹里放什么                                      | ADR-0085：音频是原文件，结构化数据只有 `project.sqlite`，文稿是表里的一行                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 一份文稿一个 `.jyd`（ADR-0061 第 1–4、6 条）；ADR-0046 第 1、5 条的 `project.sqlite` + `media/`                                                     |
| 删除、恢复、提醒与录音清除                          | [ADR-0087](./0087-project-deletion-retention-and-media-cleanup.md)；回收站已删除文稿手动提前永久清除见 [ADR-0176](./0176-manuscript-manual-early-purge.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 文稿 .jyd 立即送垃圾箱、独立隐藏、按缺失路径猜成功、永久清除后恢复原 id                                                                             |
| 共用定义、定义副本、清单缓存、操作 id、同名合并时机 | ADR-0060 第 2、3、4、7 条。词条、标签定义、自定义字段定义、缩写不进定义副本，见 ADR-0070                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | ADR-0060 第 5、6 条（分块、`VACUUM INTO`）；把这四类目录复制进每份 `.jyd`                                                                           |
| 隐藏、系统垃圾箱、协作删除只动本机                  | ADR-0087：首发不做独立隐藏。录音满足清除条件后才送系统垃圾箱，文稿不是被送走的文件。协作删除仍只动本机                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 按 ADR-0058-card 第 5、6 条做独立隐藏，或把文稿立即送垃圾箱                                                                                         |
| IndexedDB 归哪一层                                  | ADR-0058-indexeddb 管浏览器库归层。项目文件夹以 ADR-0085 为准                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 该篇里「项目内容全进 `project.sqlite` + `media/`」                                                                                                  |
| D14 冻结                                            | 开发格式现为 user_version 35（[ADR-0140](./0140-unit-text-audios.md) 把一句的录音改成最多五条；34 见 [ADR-0138](./0138-layer-display-style.md) 记下层的字号、粗体和斜体；33 见 [ADR-0137](./0137-oral-draft-provenance.md) 给口译草稿记下模型；32 见 [ADR-0132](./0132-layer-scoped-transcription-and-legacy-create-routing.md)；31 见 [ADR-0129](./0129-edit-receipts-and-undo-guard.md) 加编辑回执表；30 见 [ADR-0128](./0128-time-drafts-and-edge-undo.md)，接在 [ADR-0122](./0122-integer-milliseconds-and-optional-media.md)、[ADR-0126](./0126-v29-lane-locks-oral-audio-and-layer-retention.md) 的 29 之后）：整数毫秒、文稿可以不挂录音，时间码草稿单独成表。父链接不跨文稿。不兼容文件拒绝打开且不改字节，不做迁移器（ADR-0086）。受控合成项目删文件夹后重开。不再等 #281、#326。不关闭 #259 | 把 user_version 29、30 的文件补表后打开；为开发库写迁移器。ADR-0046 第 8 条和试用地图里的「冻结对象 = SQLite + `media/`」；把 #281、#326 当冻结前置 |
| 录音层和转出的文字                                  | [ADR-0141](./0141-recording-text-is-not-a-child.md)：录音层没有文字子层。转写时选择目标层。打开项目时清掉录音层上的 parent_id，不升 user_version                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 把转写或口译文字挂成录音层的 parent_id 子层                                                                                                         |
| `unit_relations`、`user_notes` 放哪                 | ADR-0085：备注在 `notes`，关系不跨文稿。标记删除保留备注；最终清除时同一事务删掉所属备注（ADR-0087）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 按 ADR-0062 第 3、4 条把备注拆进 `.jyd`；用户一删除就清掉备注                                                                                       |
| 存储接口的边界                                      | ADR-0085：一次业务操作一次事务，调用方不传表名。弹窗和订阅仍分开（ADR-0062 第 7 条这一句）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 把新库装回旧 StoragePort；把弹窗、订阅、业务操作收进同一个可选 `files` 对象                                                                         |
| 会话记忆载荷                                        | 能力保留。ADR-0085 未列此表。接替前另写 ADR，不塞进 `settings_json`（ADR-0086）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 沿 ADR-0066 直接建 `ai_session_memories`，或放进 `.jyd`                                                                                             |
| 语言记录上的数组、行政区划、多语备注、自定义字段值  | ADR-0067 的具名 JSON 列留在单库 `languages` 行。内置模板先复制成项目行后再被层引用（ADR-0088）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 沿 ADR-0067 写进 `.jyd`，或因未列出就撤掉语言记录                                                                                                   |
| `model_runs`                                        | [ADR-0094](./0094-transcription-run-acceptance-facts.md)：桌面列、中断、放弃数、生命周期凭据和接受事实。运行表与来源、任务仍分开（ADR-0088）。ADR-0057 第 8、9 条的其余规则继续有效                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 把运行记录塞进 `source_records`、`provenance_json` 或 `ai_tasks`；用 `manuscripts.generation` 充当生命周期凭据                                      |
| 词条附件文件                                        | [ADR-0095](./0095-attachment-file-publish-and-cleanup.md)：项目文件夹里按哈希放文件，链接数由行数得出。最后一条链接先提交 `cleanup_pending`，再送垃圾箱。结果未知则留下文件行                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 沿用 Dexie 的 `ref_count` 和行内 Blob；在数据库事务里删文件；给附件套 90 天                                                                         |
| 删除周期列                                          | [ADR-0096](./0096-deletion-cycle-columns.md)：文稿与录音各用 `deleted_at`、`retain_until`、`reminder_shown_at`。可清除时刻由这三列算出                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 只存一个 `purge_after`；把 90 天和 7 天写进每一行                                                                                                   |
| 词条 DMLex 正文                                     | ADR-0068 的 `entry_json` / `resource_json`，加 ADR-0088 的 `jieyu_json`。义项删除按 ADR-0099/0100 先迁移或明确解除；例句快照与来源变化按 ADR-0100 E05，其他不冲突失效身份按 ADR-0090                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 因 ADR-0085 未列出就撤掉词条，或把义项拆成子表。用 ADR-0088 第 9 条挡住已允许失效的核心词义链接                                                     |
| 结构规则正文、正字法转换规则与样例、车道锁定表      | 正字法转换沿用 ADR-0069 第 2 条，落在单库 `orthography_bridges`（ADR-0088）。结构规则正文仍是 ADR-0069 第 1 条。车道锁定另写决定                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 沿 ADR-0069 把车道锁定写进 `.jyd`                                                                                                                   |
| 说话人分配                                          | ADR-0085：`speakers` 属于整个项目，一次事务写入                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | ADR-0071 的项目库和每份 `.jyd` 各提交一次                                                                                                           |
| 正则拆分                                            | ADR-0100 E06：整数毫秒；默认改单边，显式操作才联动。语段和正文同事务，不另建锚点表                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | ADR-0072 的 `.jyd` 锚点行                                                                                                                           |
| 轨道行                                              | ADR-0085 未列轨道表。能力若仍要，接替前另写 ADR，不塞进 `settings_json`（ADR-0086）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 沿 ADR-0073 把 `track_entities` 写进 `.jyd`                                                                                                         |
| 来源记录                                            | ADR-0085：`sources` 在 `project.sqlite`，不存原件字节。最终移除录音登记时同事务解除关联，不删来源（ADR-0087）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | ADR-0074 的跨库登记                                                                                                                                 |
| 录音行                                              | ADR-0085：`media` 只登记相对路径，字节是项目里的文件。一份文稿一条录音                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | ADR-0075 的 `media_items` 加 `.jyd`；把音频字节写进库                                                                                               |
| 去掉一条空录音                                      | 新库不沿 ADR-0076 的两次提交。录音清除以 ADR-0087 为准，未满足条件不删音频文件                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 先改 `.jyd` 再改项目库                                                                                                                              |
| 文稿改挂录音                                        | ADR-0085：`manuscripts.media_id` 只有一条，替换是同库一次事务                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | ADR-0077 替换 `.jyd` 的 `meta.audio_id`                                                                                                             |
| 跨文稿关系                                          | ADR-0085：父层、父语段不空时必须在同一文稿。不要求父语段落在父层上                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | ADR-0078 只在同一份 `.jyd` 里写                                                                                                                     |
| 桌面壳安装 SQLite 存储接口                          | 新路径一次函数一次 IPC，不把新库装进旧 StoragePort 代理。旧代理留到屏幕改接（ADR-0086）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 按 ADR-0079 默认安装旧端口                                                                                                                          |
| 会话和消息                                          | ADR-0085：`conversations` 和 `messages` 在 `project.sqlite`。不存引用和推理正文                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 把会话放进 userData，或为引用另加列                                                                                                                 |
| 产物创建时间                                        | ADR-0085 要求产物与必要记录同成败；userData 审计的位置与失败语义尚有冲突，见[边界草案](../execution/specs/desktop-domain-write-boundaries/design.md)。密钥仍留 userData；草案不放宽回滚承诺                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | ADR-0081 的先提交产物、审计失败时产物留下                                                                                                           |
| 另一项目的层                                        | ADR-0085：`layers.manuscript_id`。不靠可空 `text_id` 判断归属                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | ADR-0082 的 `.jyd` `layers.text_id` 和缺列拒绝                                                                                                      |
| 项目行的标题和时间                                  | ADR-0085：`title_json` 至少一条非空字符串。`created_at`、`updated_at` 必填                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | ADR-0083 的可空列和空标题拒绝读取；把 `name` 当成标题                                                                                               |
| 后加列的空值                                        | ADR-0085：必填是 `NOT NULL`。`NULL` 只表示可以没有的关系，不是未补全                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | ADR-0084 把后加列的空值当成未补全并计数                                                                                                             |
| 语段时间与播放器时间                                | [ADR-0122](./0122-integer-milliseconds-and-optional-media.md)：有录音的句段直接存录音上的整数毫秒，不保留文献轴／媒体轴映射；播放器秒数仍只在边界换算。E06 里被点名的两句和 ADR-0088 第 12 条的映射句子不再执行                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 继续执行「文献轴／媒体映射不取消」，或按映射把媒体秒换成文稿秒                                                                                      |
| 分析图与词项投影                                    | ADR-0088：已接受图是真值。`tokens` / `morphemes` 是同事务同步的线性投影。曾经接受仍按 [ADR-0089](./0089-analysis-generation-accept-and-restore.md)，局部复核、历史恢复以 ADR-0100 E03–E04 为准。完整载荷、字段管理和失效引用以 [ADR-0090](./0090-analysis-payload-custom-fields-and-dangling-refs.md) 为准                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 用词项父子表代替分析图，或接受时整表删除再插入。用图内容相等判断当前正在使用，或把旧图直接放到新正文上。把实验键当成协议                            |
| 外部标注重导入                                      | ADR-0100 E11：首发重复外部文件仅取消或新建独立稿，不自动更新／合并；内部显式分析修改仍按身份校验                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 只按标注 id 字符串更新任意层                                                                                                                        |

研究「音频放进卡片文件」的那份计划已经从工作区删除，记录在 Git 历史。ADR-0061 没有采用那个方案。

详细结构与业务操作的待实施载体见[领域接替规格](../execution/specs/desktop-sqlite-domain-landings/requirements.md)及其[设计、关系图与验收矩阵](../execution/specs/desktop-sqlite-domain-landings/design.md)。ADR-0088 与 ADR-0089 保留决定正文。R1 的取舍已由 ADR-0090 接受，字段编码仍在[该规格](../execution/specs/annotation-graph-rebuild/design.md)直到实施完成。附件的 R5 与列空值已由 ADR-0095 接受，表还没建。删除周期列已由 ADR-0096 接受，并已写入 `schema.ts`。可执行 DDL 仍只在 `src/db/desktop/schema.ts`。

## 本轮范围与生命周期

- [0136：机器转写置信度用正文颜色，不再用下划线](./0136-transcription-confidence-is-text-color.md)
- [0135：仍在用的计划可把历史段剥到 docs/history/ 只读快照](./0135-history-snapshots-split-from-live-plans.md)
- [0134：旧网页功能缺口逐项归属，首发白名单补入 AI 助手、1c、3b](./0134-legacy-feature-gaps-assigned-to-slices.md)
- [0131：桌面渲染层单独入口与构建，旧网页靠门禁隔离](./0131-desktop-renderer-build-isolated-from-legacy-web.md)
- [0129：编辑回执、撤销阻断与时间码草稿冲突](./0129-edit-receipts-and-undo-guard.md)
- [0128：时间码草稿进项目库，边界编辑按稿件撤销](./0128-time-drafts-and-edge-undo.md)
- [0127：共享波形上的选区按钮和速度滑杆改用主题色实底](./0127-shared-waveform-region-controls-use-theme-paint.md)
- [0126：v29 一次写入层外观、分轨锁定、口译附件与层软删](./0126-v29-lane-locks-oral-audio-and-layer-retention.md)
- [0125：全稿概览是时间尺底部的视窗条](./0125-overview-is-the-time-ruler-strip.md)
- [0124：左轨当前项以转写精稿标准帧为准](./0124-left-rail-current-item-matches-pixso-shell.md)
- [0123：开发服务器默认显示桌面外壳](./0123-dev-server-shows-the-desktop-shell.md)
- [0122：整数毫秒、文稿可以不挂录音](./0122-integer-milliseconds-and-optional-media.md)
- [0121：正文保存回执与未生效草稿进项目库](./0121-text-save-receipt-and-draft.md)
- [0120：转写人确定度改用状态色圆形徽标](./0120-transcriber-certainty-as-status-badge.md)
- [0119：向导步骤、标签页、路径与轻提示接入主题色](./0119-theme-accent-for-steps-tabs-paths-and-quiet-indicators.md)
- [0118：页面精稿改在 Pixso，变量从代码单向同步](./0118-pixso-is-the-design-draft-workspace.md)
- [0115：波形选区、概览视窗与当前激活语段接入主题色高亮](./0115-timeline-waveform-and-segment-highlights.md)
- [0116：页面级通知只用提示条，动作必须有常驻入口](./0116-page-notices-as-toasts-with-durable-carriers.md)
- [0117：当前激活语段用输入焦点的圆角灰边，保留主题浅底](./0117-active-segment-uses-input-focus-chrome.md)
- [0132：多层正文共享时间语段并恢复旧版拖建路由](./0132-layer-scoped-transcription-and-legacy-create-routing.md)
- [0146：左轨展开钮与导航同栅格](./0146-left-rail-pane-toggle-matches-nav-grid.md)
- [0151：左轨功能面板按钮常驻](./0151-left-rail-pane-toggle-stays-visible.md)
- [0152：语段徽标改为例外优先线框，时间并入说话人胶囊](./0152-segment-badges-exception-first-outlines.md)
- [0147-toast-design-follows-current-implementation.md：公共 Toast 设计以当前实现反向同步](./0147-toast-design-follows-current-implementation.md)
- [0145：审过的合成教学图可窄范围进入 user-guide Git](./0145-formal-user-guide-synthetic-images-in-git.md)
- [0143：命令行只是操作合同的另一个入口](./0143-cli-is-another-door-to-the-operation-contract.md)
- [0142：上下文栏收到零宽，重开在左轨顶部](./0142-context-pane-reopens-from-the-left-rail.md)
- [0141：录音层不挂文字子层](./0141-recording-text-is-not-a-child.md)
- [0133：桌面转写区分已有语段、拖建预览与文本卡焦点](./0133-desktop-transcription-range-and-create-preview.md)
- [0114：克制主题色按 Radix 三档拆分为实心填充、浅底承托与可读文字](./0114-restrained-theme-accent-three-tier-scale.md)
- [0113：上下文栏灰阶改浅，分界靠边线](./0113-context-sidebar-shallower-step.md)
- [0112：上下文栏深于主工作区纸面](./0112-context-sidebar-deeper-than-paper.md)
- [0111：设计系统图标用法与标签家族](./0111-icon-usage-and-tag-family.md)
- [0110：设计系统焦点态改为铅笔石墨细外环与输入淡墨晕](./0110-focus-graphite-ring-and-soft-ink-halo.md)
- [0109：设计系统收口：去除信息蓝、IPA 统一 Noto、完整菜单终态与嵌入媒体规则](./0109-design-system-no-info-blue-noto-ipa-and-menu-target.md)
- [0103：纸本田野笔记是唯一默认外观](./0103-paper-field-notes-is-the-only-appearance.md)
- [0105：遮罩、暗色状态色点与系列墨色第 4 档](./0105-scrim-dark-status-dots-and-series-ink.md)
- [0106：设计系统包放在仓库，Open Design 软链接读取](./0106-design-system-package-lives-in-repo.md)
- [0162：根设计文件作为索引](./0162-compact-design-index.md)
- [0163：项目资料回收站保留与清除](./0163-project-asset-trash-retention.md)
- [0177：显式移除最近项目同时取消项目登记](./0177-explicit-recent-removal-unregisters-project.md)
- [0178：无音轨视频转写源格式](./0178-silent-video-source-format.md)
- [0179：视频原件授权与兼容副本](./0179-video-proxy-backup-and-sharing.md)
- [0164：层元数据与语段记录的格式 40](./0164-layer-metadata-and-segment-records-format.md)
- [0165：转写选区形式对照的格式 41](./0165-transcription-form-ranges-format.md)
- [0107：动效时长、紧凑高度、时间轴选中底与 ⌘M](./0107-motion-compact-height-selection-and-shortcuts.md)
- [0108：控件边界统一走 border-control 并守住 3:1 对比度](./0108-control-border-contrast-3-to-1.md)
- [0104：字号、间距、阴影收敛，系列区分只用墨色](./0104-type-space-shadow-and-ink-only-series.md)
- [0102：桌面设计稿改用 Open Design](./0102-desktop-design-drafts-move-to-open-design.md)
- [0101：桌面视觉方向重新探索，设计稿改用 Superdesign](./0101-desktop-visual-direction-reexplore-superdesign.md)
- [0100：桌面首发完整工程行为与验收合同](./0100-desktop-engineering-contract.md)
- [0086：首发单库集成、有限开放与开发格式](./0086-desktop-release-scope-and-format-freeze.md)
- [0087：项目内可恢复删除与录音清除](./0087-project-deletion-retention-and-media-cleanup.md)
- [0088：单库承接现有领域落点](./0088-desktop-sqlite-domain-landings.md)
- [0089：分析代际、曾经接受与恢复写入](./0089-analysis-generation-accept-and-restore.md)
- [0090：完整分析载荷、全项目字段与失效引用](./0090-analysis-payload-custom-fields-and-dangling-refs.md)
- [0094：转写运行与接受事实](./0094-transcription-run-acceptance-facts.md)
- [0095：附件文件发布与最后引用收尾](./0095-attachment-file-publish-and-cleanup.md)
- [0096：删除周期列](./0096-deletion-cycle-columns.md)
- [0097：桌面写入口、创建初始化与引用身份](./0097-desktop-write-entry-initialization-and-reference-identity.md)

R1 的字段编码留在[执行规格](../execution/specs/annotation-graph-rebuild/design.md)，取舍已接受为 ADR-0090，代码未改。附件 R5 已接受为 ADR-0095，表未建。删除周期列已接受为 ADR-0096，并已写入 schema。

## superseded

- [0201](./0201-desktop-readable-numbers.md) → [0205](./0205-desktop-file-naming.md)

- [0001-当前事实统一收口到-architecture.md](./0001-当前事实统一收口到-architecture.md) → [0049](./0049-decisions-not-current-state-inventories.md)
- [0043-superseded-by-project-owned-catalogs.md](./0043-superseded-by-project-owned-catalogs.md) → [0044](./0044-project-owned-catalogs.md)

## 主序列

- [0002-开放工作台范围.md](./0002-开放工作台范围.md)
- [0003-execution-文档按角色分层.md](./0003-execution-文档按角色分层.md)
- [0004-logical-timeline-acoustic-media-lifecycle.md](./0004-logical-timeline-acoustic-media-lifecycle.md)
- [0005-unified-timeline-workspace-host.md](./0005-unified-timeline-workspace-host.md)（与下一份都叫 0005）
- [转写层录音模态（SayMore careful speech 向）架构方案.md](./转写层录音模态（SayMore careful speech 向）架构方案.md)（也叫 0005）
- [0006-dexie-transaction-scope-layer-graph.md](./0006-dexie-transaction-scope-layer-graph.md)
- [0008-greenfield-indexeddb-export-collab-surface.md](./0008-greenfield-indexeddb-export-collab-surface.md)
- [0009-greenfield-timeline-single-source-freeze.md](./0009-greenfield-timeline-single-source-freeze.md)
- [0018-transcription-segment-scope-media-ssot.md](./0018-transcription-segment-scope-media-ssot.md)
- [0019-first-acoustic-import-time-remap.md](./0019-first-acoustic-import-time-remap.md)
- [0020-unscoped-canonical-unit-transcription-lane-read-scope.md](./0020-unscoped-canonical-unit-transcription-lane-read-scope.md)
- [0021-zod-jitless-strict-csp.md](./0021-zod-jitless-strict-csp.md)
- [0022-annotation-analysis-graph-typed-relations.md](./0022-annotation-analysis-graph-typed-relations.md)（与评测 Judge 那份都叫 0022）
- [0022-ai-evaluation-judge-provider-contract.md](./0022-ai-evaluation-judge-provider-contract.md)
- [0023-全局布局与样式token壳层策略.md](./0023-全局布局与样式token壳层策略.md)
- [0024-release-evidence-core-governance-dual-gate.md](./0024-release-evidence-core-governance-dual-gate.md)
- [0025-ai-propose-changes-b2-rollback-boundary.md](./0025-ai-propose-changes-b2-rollback-boundary.md)
- [0026-ai-propose-changes-canonical-cluster-rollback.md](./0026-ai-propose-changes-canonical-cluster-rollback.md)
- [0027-voice-unified-non-dictation-chat-path.md](./0027-voice-unified-non-dictation-chat-path.md)
- [0028-assistant-multimodal-orchestration-local-first.md](./0028-assistant-multimodal-orchestration-local-first.md)
- [0029-assistant-tts-web-speech-policy.md](./0029-assistant-tts-web-speech-policy.md)
- [0030-vertical-workflow-template-contract.md](./0030-vertical-workflow-template-contract.md)
- [0031-ai-chat-keyvault-and-csp-connect-src.md](./0031-ai-chat-keyvault-and-csp-connect-src.md)
- [0032-transcription-ai-chat-floating-window-only.md](./0032-transcription-ai-chat-floating-window-only.md)
- [0033-analysis-restricted-workspace-no-transcription-dock.md](./0033-analysis-restricted-workspace-no-transcription-dock.md)
- [0034-collaboration-project-snapshot-by-project.md](./0034-collaboration-project-snapshot-by-project.md)
- [0035-lexicon-edit-baseline-dmlex.md](./0035-lexicon-edit-baseline-dmlex.md)
- [0036-eaf-import-is-interchange.md](./0036-eaf-import-is-interchange.md)
- [0037-interchange-loss-report.md](./0037-interchange-loss-report.md)
- [0038-eaf-tier-pick-by-content.md](./0038-eaf-tier-pick-by-content.md)
- [0039-flex-elan-import-field-map.md](./0039-flex-elan-import-field-map.md)
- [0040-eaf-ph-phonetic-transcription.md](./0040-eaf-ph-phonetic-transcription.md)
- [0041-eaf-nt-note-fn-translation.md](./0041-eaf-nt-note-fn-translation.md)
- [0042-eaf-unnamed-date-tier.md](./0042-eaf-unnamed-date-tier.md)
- [0044-project-owned-catalogs.md](./0044-project-owned-catalogs.md)
- [0045-lift-copy-id-hash-freeze.md](./0045-lift-copy-id-hash-freeze.md)
- [0046-desktop-sqlite-project-folder.md](./0046-desktop-sqlite-project-folder.md)
- [0047-desktop-build-strips-collab-keys-telemetry.md](./0047-desktop-build-strips-collab-keys-telemetry.md)
- [0048-storage-port.md](./0048-storage-port.md)
- [0049-decisions-not-current-state-inventories.md](./0049-decisions-not-current-state-inventories.md)
- [0050-timeline-dispatcher-routes-only.md](./0050-timeline-dispatcher-routes-only.md)
- [0051-every-doc-type-has-an-end.md](./0051-every-doc-type-has-an-end.md)
- [0052-tool-outcome-steps-stay-separate.md](./0052-tool-outcome-steps-stay-separate.md)
- [0053-approval-not-one-handle.md](./0053-approval-not-one-handle.md)
- [0054-outbound-collab-later-web-leg.md](./0054-outbound-collab-later-web-leg.md)
- [0055-corpus-analysis-cloud-forms.md](./0055-corpus-analysis-cloud-forms.md)
- [0056-single-agent-runtime-toolloopagent.md](./0056-single-agent-runtime-toolloopagent.md)
- [0057-model-interface-transcribe.md](./0057-model-interface-transcribe.md)
- [0058-card-sqlite-file.md](./0058-card-sqlite-file.md)
- [0058-indexeddb-two-layer-placement.md](./0058-indexeddb-two-layer-placement.md)
- [0059-electron-shell-skeleton.md](./0059-electron-shell-skeleton.md)
- [0060-card-file-ownership-and-operations.md](./0060-card-file-ownership-and-operations.md)
- [0061-jyd-manuscript-file-audio-stays-plain.md](./0061-jyd-manuscript-file-audio-stays-plain.md)
- [0062-desktop-storage-decisions-2026-10-16.md](./0062-desktop-storage-decisions-2026-10-16.md)
- [0063-desktop-only-after-electron-skeleton.md](./0063-desktop-only-after-electron-skeleton.md)
- [0064-storage-freeze-until-desktop-opens-real-projects.md](./0064-storage-freeze-until-desktop-opens-real-projects.md)
- [0065-toolloopagent-eager-tool-limit.md](./0065-toolloopagent-eager-tool-limit.md)
- [0066-session-memory-payload-json.md](./0066-session-memory-payload-json.md)
- [0067-language-document-json-columns.md](./0067-language-document-json-columns.md)
- [0068-lexeme-dmlex-json.md](./0068-lexeme-dmlex-json.md)
- [0069-document-bodies-as-json.md](./0069-document-bodies-as-json.md)
- [0070-definition-copy-stays-language-orthography-speaker.md](./0070-definition-copy-stays-language-orthography-speaker.md)
- [0071-speaker-assignment-columns.md](./0071-speaker-assignment-columns.md)
- [0072-regex-split-manuscript-columns.md](./0072-regex-split-manuscript-columns.md)
- [0073-track-entity-manuscript-columns.md](./0073-track-entity-manuscript-columns.md)
- [0074-source-record-project-columns.md](./0074-source-record-project-columns.md)
- [0075-recording-row-project-library.md](./0075-recording-row-project-library.md)
- [0076-remove-empty-recording.md](./0076-remove-empty-recording.md)
- [0077-manuscript-audio-replace.md](./0077-manuscript-audio-replace.md)
- [0078-cross-manuscript-links-refused.md](./0078-cross-manuscript-links-refused.md)
- [0079-desktop-shell-installs-sqlite-storage-port.md](./0079-desktop-shell-installs-sqlite-storage-port.md)
- [0080-conversations-stay-in-project-library.md](./0080-conversations-stay-in-project-library.md)
- [0081-agent-artifact-created-at.md](./0081-agent-artifact-created-at.md)
- [0082-foreign-layer-text-id.md](./0082-foreign-layer-text-id.md)
- [0083-project-row-title-and-times.md](./0083-project-row-title-and-times.md)
- [0084-unbackfilled-column-is-not-a-bad-row.md](./0084-unbackfilled-column-is-not-a-bad-row.md)
- [0085-desktop-project-one-sqlite.md](./0085-desktop-project-one-sqlite.md)
- [0086-desktop-release-scope-and-format-freeze.md](./0086-desktop-release-scope-and-format-freeze.md)
- [0087-project-deletion-retention-and-media-cleanup.md](./0087-project-deletion-retention-and-media-cleanup.md)
- [0088-desktop-sqlite-domain-landings.md](./0088-desktop-sqlite-domain-landings.md)
- [0089-analysis-generation-accept-and-restore.md](./0089-analysis-generation-accept-and-restore.md)
- [0090-analysis-payload-custom-fields-and-dangling-refs.md](./0090-analysis-payload-custom-fields-and-dangling-refs.md)
- [0094-transcription-run-acceptance-facts.md](./0094-transcription-run-acceptance-facts.md)
- [0095-attachment-file-publish-and-cleanup.md](./0095-attachment-file-publish-and-cleanup.md)
- [0096-deletion-cycle-columns.md](./0096-deletion-cycle-columns.md)
- [0097-desktop-write-entry-initialization-and-reference-identity.md](./0097-desktop-write-entry-initialization-and-reference-identity.md)

## 已关闭的另一套编号

- [adr-timeline-unit-view-read-model.md](./adr-timeline-unit-view-read-model.md)（自称 ADR-001）
- [adr-ai-grounding-mcp-shaped.md](./adr-ai-grounding-mcp-shaped.md)（自称 ADR-002）
- [adr-db-unification-timeline-units.md](./adr-db-unification-timeline-units.md)（自称 ADR-003）
- [adr-timeline-unit-view-single-caliber.md](./adr-timeline-unit-view-single-caliber.md)（自称 ADR-004）
- [adr-db-unification-strangler.md](./adr-db-unification-strangler.md)（自称 ADR-005）
- [adr-006-linguistic-subgraph-unitid-utterances-retirement.md](./adr-006-linguistic-subgraph-unitid-utterances-retirement.md)（自称 ADR-006）
- [adr-ai-list-units-snapshot-handle.md](./adr-ai-list-units-snapshot-handle.md)（自称 ADR-007）

- [0147-layer-scoped-transcriber-certainty.md：人工确信度按正文层保存](./0147-layer-scoped-transcriber-certainty.md)

- [ADR-0148：人工确信程度采用完整 Lucide 实底徽标](./0148-transcriber-certainty-lucide-solid-badges.md)（已被 ADR-0152 替代）

- [ADR-0149：正文编辑保留人工确信判断](./0149-text-edits-preserve-transcriber-certainty.md)（承接 `0147-layer-scoped-transcriber-certainty.md`）

[ADR-0170](./0170-source-version-audio-bounds.md) 局部替代 ADR-0166 的版本时长容差：按实际音轨边界保护可恢复时间，旧源比较使用持久事实。
