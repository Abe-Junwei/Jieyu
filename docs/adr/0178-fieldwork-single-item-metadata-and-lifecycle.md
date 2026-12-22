---
title: ADR 0178 - 田野基础元数据单项合同与生命周期防护
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-11
source_of_truth: decision-record
depends_on:
  - ./0154-workspace-foundation-format-and-coordination.md
  - ./0158-project-assets-format-and-file-publication.md
---

# ADR 0178：田野基础元数据单项合同与生命周期防护

用户接受 a1／f1 先交单项标量、a2／f2 后交集合／批量的方向，并要求补文稿回收态守卫、真实 schema 负例和升级代价后接受技术合同。本次满足该条件，记录技术决定；**不批准产品实施、精稿制作或发布**。不改变原物理去重／哈希存储合同，不把逻辑资料组织变成磁盘重排。

## 决定及边界

1. a1 仅新增项目／文稿说明列和 fieldwork_metadata：文稿／资料各自采集日期精度、可选钟表时刻／时区、估计标记、地点文本和成对 WGS84 坐标。宿主用明确互斥 FK，不设共享采集实体；来源录音只读投影，不复制到稿件自有值。集合、词项、参与者、敏感类别与 fieldworkBatch 均属 a2。
2. 标题／说明按用户原文显示，不设默认显示语言，不 trim／NFC 改正文。项目／文稿内部标题严格单个 und 键，资料沿 display_name；语言／正字法／层名称仍保持原合同。程序层补 SQL 无法表达的 Unicode 空白等校验。
3. 辅助表 INSERT／实际 UPDATE／DELETE 触发器递增宿主 metadata_revision，作为并发兜底。一次保存程序和触发器可能使修订 +2 或更多；修订仅作不透明令牌，前端／测试不得断言总是 +1。上限失败外抛并回滚整事务，不引第二套计数表。
4. 文稿回收态遵守既有每内容表防护：manuscripts_reject_update_when_deleted 的 UPDATE OF 增加 description；fieldwork_metadata 新增 reject_deleted_manuscript_insert／update，以宿主 deleted_at 判定。**不拦 DELETE**，保留永久清除先删采集行、再删宿主的路径；包构建先装采集行、后补删除态。
5. 沿既有单项 metadata／资产回执和历史扩展全部新字段的快照、fingerprint、replay、retarget；不在 a1 引入批量历史。形状检查后先查同号回执，再检查时变修订／生命周期／FK／IANA 能力。无变化不造采集空行／不增历史，可留一个 no-op 回执。
6. 接受 P11：数据和回执提交后，进程中断可能导致该步撤销历史丢失；保留提交结果，重试不重复写，也不补造历史。不引入持久撤销日志。
7. 同片维护 a1 单表及说明列的交换／备份／完整性。新目录构建先验证原 payload，再暂存宿主 revision=0、装辅助行、恢复原修订及 updated_at、补回删除态、完整性检查后发布。该顺序由共享 insertProjectPayload 同时服务导出前预检与实际安装；不在活动项目关闭触发器或开放修订重置 RPC。现有 reminder_shown_at 恢复规则保持。

## 后果与代价

**旧项目和旧备份将不能用新格式版本打开／恢复。** 用户已明确没有需要保留的旧项目和历史兼容需求，因此不提供迁移器、不读旧键后静默收敛、不改旧文件头绕过拒绝。已有桌面库升级后会因格式不符被拒绝，旧 JYT／JYM 包也会被拒绝；保留原文件／原包字节。需要恢复历史数据时必须另行决策迁移，不能宣称本片支持。

| 版本项（本次基线） | a1 实施时必须同步更新 | 影响 |
| --- | --- | --- |
| DESKTOP_PROJECT_USER_VERSION | 45→46 | 真实库 DDL 改变；openProject 仍按版本／application_id／schema 摘要拒绝不兼容库 |
| formatFreeze.record.json | userVersion、完整新 CREATE DDL 的 schemaSha256 及 tables 同步核定 | 本次隔离 ALTER／补丁摘要不是正式完整 schema 摘要，当前生产记录不改 |
| DESKTOP_JYT_FORMAT_VERSION | 2→3 | projectExchange.pack 与读取校验共用常量；**JYT 和 JYM 的 manifest.formatVersion 都升到 3**，没有独立 JYM 常量 |
| 包内版本 | manifest.userVersion 与 payload.userVersion 均为 46 | JYT／JYM、每日备份及导出前预检同片适配，旧版本包明确拒绝 |

这些是基于当前 45／2 的实施目标，不是当前代码已升级。若集成前其他已批准 DDL 占用 46，必须重核版本并留下协调记录，不复用已占版本号。f1 无 DDL 不再升版本，a2 的实际 DDL 按修订后的 ADR-0154 逐片验收。

标题适配必须贯通桌面创建（项目／文稿及导入）、查询／列表、metadataSnapshot／资产读回、历史重放／摘要及交换输入输出，均只读 und 原文，不按 locale 回退。既有 configuredName 仍服务语言／正字法／层名，标题单独校验。旧网页 pickTextTitle（homeTranscriptionRecordProgress，经 projectOverview／projectRoster）和 pickProjectTitle（useImportExport.archiveHandlers，优先 default）不全局修改；桌面不能依赖这些旧回退函数。client／controller 在 UI flag 关闭时也必须适配新合同。

资料回收态继续由程序层保障：当前 project_assets.description 的直接 SQL 更新没有回收态触发器，a1 不扩大为资料全域 DB 保护工程；业务入口仍须查活动态、revision 和 lifecycle_generation。文稿新增内容则沿既有内容表原则受 DB 防护，两者边界明确，不能声称资料也有同等数据库保证。

feature flag 只控制新界面是否开放，不关闭数据库约束、格式检查或主进程校验，也不能允许旧表单写回多键标题。新界面按仓库规则默认关闭并经自用开放；flag 不规避上述格式升级后果。

## 证据与未验证范围

[技术附件 §9／§10／§12](../execution/plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md)记录真实 schema 隔离 SQL、回执／候选历史及 P11 SIGKILL 证据；本次回收态 17 项通过，先前首轮 33 项／补充 25 项／既有回归 57 项分别记录，不重复累计或当作新增生产集成通过。用户自行运行的实验与 agent 证据分开。

三平台 P04、f1 Pixso 精稿获批及另行实施批准仍是**开工条件**，不是本 ADR 接受的前提。时区依赖运行环境时区库，未知但语法合法的已存标识只标不可解析，不猜 UTC 或毁数据。

真实 insertProjectPayload／JYM／JYT 新字段装入链、新字段撤销／重做及 a2 关系触发器尚未验证。实施后必须从真实入口验修订 0／普通值／上限、已回收宿主、每阶段故障回滚、单稿过滤、关闭重开及原包不变；SQL 模型不能代替这些验收。

## 不采纳的方案

仅依赖程序递增会漏冲突；整组替换采集值会丢未选字段；先交全部五表／批量历史扩大首片风险；持久撤销日志扩大恢复架构。保留当前更小的单项边界，集合及跨对象能力随 a2 单独审阅。
