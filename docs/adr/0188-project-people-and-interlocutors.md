---
title: ADR 0188 - 项目人物与语段会话人
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-21
source_of_truth: decision-record
depends_on:
  - ./0164-layer-metadata-and-segment-records-format.md
  - ./0185-project-and-fieldwork-metadata.md
---

# 项目人物与语段会话人

2026-12-16 用户确认以下产品语义。2026-12-17 精稿已采用，兼容策略按 [ADR-0086](0086-desktop-release-scope-and-format-freeze.md) 严格拒开不兼容项目，含仅配置项目，不迁移。已切换候选结构。开发期按 ADR-0154 逐片技术验收。

## 统一身份

保留项目人物 ID，参与者页承接档案管理。语段、材料、文稿、层中已经存在的人物引用继续使用同一身份。姓名、化名和可修改的项目编号均不作关系键。保留共享层，禁止按人复制层。受限身份在目录、候选、检索、时间轴、导出和诊断中按相同权限处理。

项目角色和材料角色由各自的关联维护，不自动相互修改。角色分组取二者并集。说话人和受话人只描述一次语段内的关系。当前文稿名单由手动登记和语段实际引用去重汇总，解除最后一个语段引用只移除自动贡献，不波及其他文稿、来源媒体和人物档案。

## 语段记录

沿用 [ADR-0164](0164-layer-metadata-and-segment-records-format.md) 的整段归属。目标为零或一位说话人，受话范围在未标注、指定一个或多个人物、全体在场人员、不明确之间互斥。没有任何特殊范围会生成假人物。匿名个体保留稳定 ID，确认身份时原地补充资料。全体在场人员不随名单变化，不计入任何个人受话次数。当前自由文本实现不因此自动改变。

发言时长按人物与来源媒体对有效时间区间求并集，再跨媒体相加。语段数按业务语段去重，排除层派生重复。无时间的有效语段可以计数。文稿独立统计，不以各稿时长相加替代项目汇总。

2026-12-17 补充决定。编号保留输入外观，按去首尾空白、Unicode NFKC 和不区分大小写的比较键判重，Ｐ００１、P001 与 p001 同号。共用语段的各层共享受话人，独立时间子段始终继承父段受话人，只有根段可编辑。仅有项目成员关系和项目角色不阻止删档。

2026-12-18 补充决定。完整 a2b 在一个候选内设计，名单、会话人和证明授权按功能分批接入。自动编号不回收，删除或改号后允许手工复用已释放编号。旧号已被占用时阻止恢复冲突的整帧。正式结构清退已被关系取代的旧列。见[结构设计与隔离验证](../execution/specs/desktop-fieldwork-metadata-model/design.md#35-候选-51-正式结构设计)。此决定未批准冻结或变更生产格式。

## 保护与后果

每份人物档案保存对应一次原子提交和一次撤销。项目成员移出、角色移除与删除档案分开。仍被语段、层、材料、文稿或证明引用时阻止删除。知情同意不代替具体材料用途许可，私人联系方式默认排除普通分享、外发和 AI 请求。

落实时按[模型规格](../execution/specs/desktop-fieldwork-metadata-model/design.md#31-项目人物与语段会话人实施提案)同步检查跨层继承、拆合、查询、操作回执、历史重放、恢复与交换入口。不引入历史姓名自动匹配或用户整理界面。遇到非空旧数据不得静默丢弃。

## 候选 51 放行边界（2026-12-21）

沿 [ADR-0187](0187-project-language-directory-format.md) 的 D1 A、D2 A，50 的历史合同与 51 的现行业务均已验收。按 [ADR-0154](0154-workspace-foundation-format-and-coordination.md) 将 51 作为开发基线，首发前统一冻结。基线 `08cee60b9676e95e958b7cbba6dfb33bd8fd432c`，user_version 51、application_id 1247367242、DELETE 日志、无迁移器。69 表、642 列（含生成列）、60 个显式索引、72 个触发器。[候选记录](../../src/db/desktop/formatFreeze.record.json) 对应 schemaSha256 `f5fa9ffeb08fe6529ad0595a9709794e1ddbb9f35d5549feb3554c63e601cd9f`。

- 在 50 上改 project、speakers、units、project_assets、manuscripts。按[模型 §35.1](../execution/specs/desktop-fieldwork-metadata-model/design.md#351-物理增量与宿主)新增 13 张关系表和 person_serials。年限与习得年龄支持非负小数。units.speaker_key 由库生成，不向其回写。manuscripts.import_retracted 仅可在已删除稿中置 1。[导入历史](../../src/db/desktop/annotationImportHistory.ts)与[恢复](../../src/db/desktop/projectExchangePayload.ts)在恢复删除状态时核对该标记，防止单独恢复已撤回的导入。
- 新增索引 person_languages_reverse、project_roles_term、asset_people_reverse、asset_roles_term、manuscript_people_reverse、manuscript_roles_term、recipients_person、evidence_original、evidence_reverse、asset_terms_reverse、manuscript_terms_reverse。
- 新增触发器 check_person_revisions_0／1、term_identity、reject_recipient_INSERT／UPDATE、reject_scope_INSERT／UPDATE、keep_consent_binding、keep_consent_category、protect_evidence、protect_proof_attachment_files、protect_proof_cleanup_INSERT／UPDATE、protect_proof_media、protect_proof_project_source_files。
- [ADR-0190](0190-desktop-exchange-people.md) 约束普通 JYT 单稿的身份及名单闭包。按所带人物保留编号，重建占号，裁剪原件与回执，受限原件无法安全带出时拒绝。JYM 整库交换保留发号和证明，按允许范围筛选回执。完整和每日备份保留原件、发号记录及回执。日备份按 format-51 隔离。会话历史不落库。新许可与发布分享按 [ADR-0195](0195-defer-fieldwork-permissions-to-export.md) 后移。
- 拒绝真实 50 库及包。初版 51 的整数库结构不同，拒开并保留字节。同号旧包须按当前列、值和引用验证，兼容的整数可读入小数列。不从相同版本号推定库或包兼容。参见[放行矩阵](../execution/specs/desktop-fieldwork-metadata-model/design.md#294-候选-50-与-51-冻结前验收)。
