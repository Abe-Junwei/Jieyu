---
title: ADR 0199 - 共用语段的转换格式边界
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-22
source_of_truth: decision-record
depends_on:
  - ./0197-orthography-shared-units.md
  - ./0198-no-layer-access-rights.md
---

# ADR 0199 · 共用语段的转换格式边界

本记录只承接 [ADR-0197](0197-orthography-shared-units.md) 和 [ADR-0198](0198-no-layer-access-rights.md) 已确认的决定。下述核查以候选 51 为基线。**前置阶段未分配版本。** [模型 §27.4](../execution/specs/desktop-fieldwork-metadata-model/design.md#274-前置验证记录) 已验证撤销反例和持久化影响，按 [ADR-0154](0154-workspace-foundation-format-and-coordination.md) 以已验收的 51 为增量基线，转换 DDL 随实际变更单独审阅与验证，不等待正式冻结。

## 第二批开发增量 53

用户采用另名及仅层必填稿并授权第二批。第一批已单独交付桥结构，第二批不能改写 52 的签名。复核主路线图后，a2c 按实际 DDL 从一次调整为两次，其他片不预占版本。以 52 为上一版，清退 layers.access_rights，新增可空的 layers.conversion_source_json。其他对象的权限不变。打开、恢复拒绝异版、伪造同版的结构漂移和旧层列，不就地改库，不冻结。

[来源 v1](../../src/types/conversionSource.ts) 只保留输入层 ID、输入摘要、UTC 生成时间和逐语言单步方向。每项记录语言、两端方案和桥的 ID、两端及桥修订、规则及配置摘要。摘要为 SHA-256 十六进制小写。历史 ID 不设外键，不拉回已删除的输入层或桥。生成层持续依赖唯一宿主。转换回执 layerConversion 记录 layerId，复用现有操作号和意图摘要，撤销重做沿用会话内层快照。第三批另验交换及恢复全链。

[格式矩阵](../../scripts/check-fieldwork-formats.sh) 固定 52 于 99ebd88f0，53 保持 69 表、643 列、61 索引、72 触发器。结构摘要 af43968bbd67a81db4e183af1eb676f75cb3cbbb1c5dfcfbfc08bda56751294e。已验 53 同版、拒绝 52 及伪造版本、拒绝包内多出的旧层列和缺失的来源列。前置核查所列 storagePortServiceLayerSegmentationText 转存的是语段正文自身字段，不是层元数据，保留原行为。

## 第一批开发增量 52

用户采用第三稿并授权第一批。只增加 orthography_bridges.revision（默认 0，非负安全整数）、按来源和目标限定 active 的唯一索引，以及已预选活动桥不能退回 NULL 的触发器保护。新表格桥仅写 draft 或 active，旧引擎及空状态仅保留原预选语义，不升级为活动规则。沿用目录回执和项目历史，保存与重放复核目标规范化。旧库与异版包继续拒绝，不迁移、不冻结。层列清退及来源随层结构变更单独验收。

[格式矩阵](../../scripts/check-fieldwork-formats.sh) 用历史提交及本批源码验证 49、50a、50、51a、51、52。52 保留 69 张表，共 643 列、61 个索引、72 个触发器，结构摘要为 a9094be1f2c9291500f44f60231ce3c4a72577cafdd2e6cc20a78a741c08b407。矩阵中的 52 同版读回、异版拒绝及坏包检查通过。规则写入、撤重和跨稿引用另见[模型 §27.5](../execution/specs/desktop-fieldwork-metadata-model/design.md#275-第一批本地验收)。

## 基线和拒绝边界

| 候选 | 核查提交 | 表数 | formatFreeze.record.json 中的 schemaSha256 |
| --- | --- | ---: | --- |
| 50 | 979913ba8 | 55 | dfc9015c4111106db1bf9bb2e8ee3b10798ef09022e4011a7ed3aceceaa1a21a |
| 51 | 7d57346f2 | 69 | f5fa9ffeb08fe6529ad0595a9709794e1ddbb9f35d5549feb3554c63e601cd9f |

两份记录均要求 application_id 1247367242、delete 日志、无迁移器。[格式检查](../../src/db/desktop/formatFreeze.ts) 比对 DDL 文本摘要、版本和表集。[打开检查](../../src/db/desktop/openProject.ts) 先核文件头及版本，再比对日志模式与 sqlite_master 中按类型和名称排序、统一空白后的结构签名。只改 user_version 仍不兼容。公开打开和包恢复还需业务校验，不能只看签名。上述对照没有打开或改写任何用户库。

50 到 51 的 orthographies、orthography_bridges、layers、layer_links、unit_texts 建表定义未变。51 在 units 和 unit_recipients 表达会话人，生成只增加一种写法，不另建语段和会话人关系。

## 前置实证与候选增量

在 Node 24 运行 `npx vitest run tests/orthography-preflight/catalog.probe.test.ts`。探针用独立合成项目，经桌面接口建层、写文字、建桥和预选。异常状态用 SQL 注入，再查外键、[业务完整性](../../src/db/desktop/projectIntegrity.ts) 和重开读回。以下是 51 的历史观测。52 已将涉桥约束反例改为拒绝断言，宿主与生成来源仍待后续阶段。

- **桥。** [catalog.ts](../../src/db/desktop/catalog.ts) 的创建接受 table-map、manual 和 icu-rule，未写 status，允许单独样例列和对象形状的规则。更新只写规则与时间。实测 NULL 状态的 manual 可预选，改为 deprecated 时 [bridge_protect_layers](../../src/db/desktop/schema.ts) 拒绝，但 SQL 从 active 改回 NULL 未被拦截。两个同方向 table-map 同时置 active 却可重开。当前触发器、layerLanguages、layerHistory 和项目完整性都将 NULL 视为可保留预选。该兼容语义不可用作执行授权。禁止自动激活、推导逆向或改写旧引擎。保留预选引用的停用及换源保护，包括回收层，防止用回写 NULL 绕过停用保护。
- **方向。** 方案已有 revision，桥尚无。按模型 §22.2 复核桥 revision（默认 0、非负安全整数）、桥及两端方案基线和同向唯一启用约束。可审阅以来源、目标方案 ID 为键且仅覆盖 active 的唯一索引。只执行显式启用、同语言不同方案且规则与样例校验通过的单步 table-map。新写入仅用 rules_json.mappings 与 sample_cases_json，排查 sample_input、sample_output、is_reversible 和方案 conversion_rules_json 等旁路。统一创建、更新、回放、打开、包恢复和并发启用校验。
- **宿主。** [layerHosts.ts](../../src/db/desktop/layerHosts.ts) 限制正字法转写最多一个宿主，实测空链接可建空层，跨稿改挂会被拒绝。唯一首选索引不能限制总数，写入正文时的触发器不会在链接变化时复查。实测已有正文后删除链接、挂到附属写法、增加第二宿主、换到不拥有该语段的时间层或回收原宿主，均可通过外键、业务检查和重开。转换必须核验同稿唯一有效的时间对齐转写 A，以及每条文字对应的 unit_id 确属 A。不得用首选项或首行消歧，也不将此约束扩大到允许多宿主的其他层。
- **来源。** 按 §27 沿用 layer_links 直接连接 C 和 A，正文按共享 unit_id 和新 layer_id 区分。C 的 bridge_id 为空。候选 layers.conversion_source_json 可空，v1 只记录输入文字层 B、内容摘要、生成时间和各方向的标识、修订及规则和配置摘要。无活动外键，删除 B 或规则不得导致 C 丢失或在交换时复活历史对象。
- **层访问限制。** 候选 layers.access_rights 仍可存值。清退时同时核对旧 LayerActionPopover、useTranscriptionLayerMetadataController、types/layerMetadata、storagePortServiceLayerSegmentationText 的读写。桌面层元数据未单列该字段，但 [layerHistory](../../src/db/desktop/layerHistory.ts) 整行取快照，[projectExchange](../../src/db/desktop/projectExchange.ts) 整表取行，仍会携带旧列。新格式同时清退列、类型、入口、快照及包字段。保留 speakers、lexemes、bibliography 和资料自身的保护。

[会话历史](../../src/db/desktop/sessionHistory.ts) 在内存持有差异。修改回放算法本身无需新增库表。持久边界包括实际表行、edit_receipts 的操作标识、摘要和 result_json，以及包内保留的记录。language_catalog_history 是目录操作记录，不承载层撤销栈。普通交换按 exchangeReceipts 筛选回执，不能假设恢复后有原会话历史。若生成需要新持久载荷，须先审其版本、重试和包范围，再审格式。不得把本次观测当作冻结通过。

## 开发增量 52、53 的验证与剩余发布验收

[52 规则与桥](../execution/specs/desktop-fieldwork-metadata-model/design.md#275-第一批本地验收)、[53 生成与重开](../execution/specs/desktop-fieldwork-metadata-model/design.md#276-第二批本地验收)及[53 交换与恢复](../execution/specs/desktop-fieldwork-metadata-model/design.md#277-第三批本地验收)分别保留当批证据。下表记录开发验证。首发格式、全版本兼容矩阵、候选安装包的驱动和平台文件行为待发布阶段验收。

| 场景 | 开发证据与剩余条件 |
| --- | --- |
| 同版新建、保存、重开及备份恢复 | [桥](../../src/db/desktop/bridgeStore.test.ts)及[生成](../../src/db/desktop/conversion.test.ts)已核对桥、修订、来源、字段、共享语段和独立正文，重试不重复建层。[恢复](../../src/db/desktop/conversionExchange.test.ts)核对文件与业务值，备份回执全集留首发矩阵 |
| 同版 JYM 整库、JYT 单稿独立恢复 | [独立恢复](../../src/db/desktop/conversionExchange.test.ts)已验保留和清理输入层两种情况。[单稿范围](../../src/db/desktop/projectExchangeCatalog.ts) 跟随活动引用。C 连带 A、时间、会话人、语言成员、方案、正文范围及必填字段。已删除的 B 和桥不靠摘要带回，不带其他稿 |
| 同版坏包与异常库 | [桥](../../src/db/desktop/bridgeStore.test.ts)与[共享层](../../src/db/desktop/conversionExchange.test.ts)已验坏包原子拒绝。[载荷校验](../../src/db/desktop/projectExchangePayload.ts) 核对精确列集和插入顺序。缺列、多旧列、重复正文、无效来源结构或修订、冲突活动方向、非法绑定、错挂或缺宿主、缺必要引用均拒绝，不留下半成品。旧引擎和空状态不得执行 |
| 异版、伪造同版或结构漂移 | [打开](../../src/db/desktop/openProject.test.ts)与[格式签名](../../src/db/desktop/formatFreeze.test.ts)已验异版及结构漂移拒绝、原库字节不变。53 恢复反例覆盖旧版 52。候选 50、51 保持原签名，首发前再核全部组合 |
