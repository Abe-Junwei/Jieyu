---
title: 资料组织与存档代码核查及规格归属索引
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: execution-plan
---

# 资料组织与存档代码核查及规格归属索引

> 2026-12-23 更新：涉及材料短码、强制编号及其界面、交换和验证的内容仅供追溯。当前以 [ADR-0205](../../adr/0205-desktop-file-naming.md) 和 [1d-6b 规格](../specs/desktop-fieldwork-identifiers/requirements.md) 为准。

用户已确认按这些轮次的整套范围收敛规划，核对代码复用与缺口，拆交付规格和验证顺序。包括目录／批量整理／导入／生命周期、编号、元数据字段及面板重设计、成果导出四格式、三馆适配、资料检查恢复和交换备份衔接。本轮只做源码核查和规格拆分，没有授权产品实施或修改 Pixso。无旧项目、无历史兼容迁移需求；仍须验证新合同下项目之间的交换及本功能产生的备份恢复。

[目录研究与逐项决策](desktop-project-content-organization-research-2026-12-06.md)、[命名与保管综合研究及逐项决策](desktop-automatic-file-naming-research-2026-12-11.md)保留来源、选择及分歧；本页仅保留代码核查及规格归属；实际执行顺序只看[主路线图](解语-主路线图-master-roadmap-2026-06-01.md)。原 P0 规格继续承载未完成的 ADR／合成探针，不把静态源码核查标成已完成技术验证。

## 核查基线与证据边界

本轮主检出 HEAD 为 `6bf3834cf`；Dashboard TSX／CSS 与 CSS baseline 有用户原有未提交改动，本轮不修改或恢复。元数据专项核查曾以 origin/main `a80c6e0b` 为基线，本轮复核本地领域操作与关键链路。这里的“可复用”是源码判断，尚未运行产品功能验证；不据此声称运行中功能或新规格验收通过。

### 已沿代码核对的业务链

| 范围 | 入口→写入／副作用→读回 | 复用与缺口 |
| --- | --- | --- |
| 文稿／项目元数据 | DesktopProjectSidebar／DesktopDashboardPage → DesktopMetadataDialog → useDesktopMetadataController → client → projectMetadata.updateMetadata → editMetadataBatch → metadataSnapshot.writeMetadataSnapshot → readMetadata；revision／editReceipts／sessionHistory 保护 | 复用可靠保存。当前标题多语、语言独立关系、自定义值；未形成日期／地点／参与者等统一田野字段。现有内部 editMetadataBatch 不等于已开放批量编辑 API |
| 资料元数据 | DesktopProjectAssets → DesktopAssetForm → useDesktopAssetFormController → client.patchProjectAsset → projectAssetOperations.patchProjectAsset → revision／rememberAssetChange → getProjectAsset | 当前 displayName／description／sourceText／licenseText／accessText 五项，界面均单行；不等于结构化权限。资料名单语与文稿多语模型不同，需字段设计决定，不能仅统一视觉 |
| 创建与导入 | 文稿创建事务→createManuscript→读回；资料候选→importProjectAsset→staged bytes／registerProjectAsset→快照与回执；foreignImport 也可创建对象 | 复用资格和单文件登记；目录归属、类型编号、目录任务及来源编号映射均需新增并覆盖所有入口；媒体重资格中可能产生临时注册对象后删除，须避免把该临时 ID 当最终编号身份。当前默认 displayName 含扩展名，与新默认标题要求有差异 |
| 生命周期 | 预览→projectAssetUsage／文稿消费者→revision＋generation→changeAssetLifecycle／purge→状态与快照 | 单对象使用保护、回收与共享文件清除可复用；新增目录批次、后代闭包、外部使用边界、整批预检与历史作用域，不得逐个提交冒充原子批次 |
| 保管恢复 | 选文件候选→reconnectProjectAsset→原 digest 与 lease 检查→staged.reconnect→回执；managed path／hash helper 控制读取 | 已有重连基础，不重建另一恢复机制；缺全项目进度／取消、原大小比对、错误分类及共享影响预览。projectAssetIntegrity 检查结构／来源注册，不是逐字节巡检 |
| 交换备份 | client／exchangeCommands → snapshot／filterManuscripts → pack → assertCurrentProjectPayload／insertProjectPayload → 独立项目导入；dailyBackup 从 JYM 生成→临时读回→发布后轮换 | 新目录／编号／字段／馆方配置必须贯穿过滤与插入，不能仅加 schema。维持三份每日备份和现有完整性；不新增旧项目转换工程 |
| 成果导出 | 当前 client／exchangeCommands 仅 JYT／JYM／单稿包；DesktopExchangePanel 不在生产入口链。旧 useImportExport → EAF／TextGrid 转换器；corpusWorksetExport 为旧工作集格式 | 复用纯转换器与转义，新增 SQLite 读模型和桌面导出编排；四格式不是给现成菜单加批量按钮。纯文本／HTML 整稿规格独立补全 |
| 文件发布 | exchangePathGrant → assertExportTarget；projectAssetFiles 的受控路径与 staging／link publication | 单文件排他发布不能直接用于目录。输出新目录安全策略须先跨平台验证；普通 rename／exists 检查不提供不覆盖保证 |

可直接追读的核心证据：[元数据事务](../../../src/db/desktop/projectMetadata.ts)、[元数据读写](../../../src/db/desktop/metadataSnapshot.ts)、[资料导入](../../../src/db/desktop/projectAssetImport.ts)、[资料使用与回收](../../../src/db/desktop/projectAssetLifecycle.ts)、[物理清除](../../../src/db/desktop/projectAssetPurge.ts)、[按原哈希重连](../../../src/db/desktop/projectAssetReconnect.ts)、[交换过滤与打包](../../../src/db/desktop/projectExchange.ts)、[备份发布与恢复](../../../src/db/desktop/dailyBackup.ts)、[EAF 格式器](../../../src/services/eaf/eafExport.ts)、[TextGrid 格式器](../../../src/services/TextGridService.ts)。

对应生产证据文件均在 `src/db/desktop/`、`src/pages/` 和 `src/services/`；每片 design.md 给出可复用模块与候选新增落位。候选路径不存在不代表功能已实现，不新增依赖或通用模板框架。

### 确认的持久层缺口

- 当前 schema 未提供逻辑目录树／对象归属、可读编号与类型计数、档案准备 profile；需要业务合同、索引与完整性后落 schema，格式版本不预占。
- customFieldValidation 的目标含 project／manuscript／media／source 等，不含 asset／folder；不能把自定义字段支持当作资料统一字段已完成。元数据 1d-6a 先重设计，复用合适能力后补明确缺口。
- 当前哈希约束固定附件 `attachments/objects/<sha256>` 与来源 `sources/<sha256>.<extension>`。保持这些路径及去重，逻辑移动不重排、编号不成为物理托管名。
- 当前资料附件用途字段不能泛化成所有对象共有：manuscript attachment 的 purposeNote／additionalRestriction 被拒绝。字段归属以新设计获批合同为准。

## 当前与后续的唯一归属

原有 S／G／V 切片队列撤下。17 份 draft 规格保留为所属阶段的实现细化，不独立排期；当前批次退出不等待后续成果与存档。a／f 已进入联合设计中，其余 15 份为归属占位，技术设计均未完成；行数和治理检查不作为可开工证据，各 design.md 的具体阻断须先解除。顺序和任务链接统一维护在[主路线图的当前批次与后续归位表](解语-主路线图-master-roadmap-2026-06-01.md)。

| 归属 | 规格范围 | 当前处理 |
| --- | --- | --- |
| 当前规划批次 1d-6 | 基础字段、编号、逻辑目录、目录生命周期、目录导入、元数据面板、交换闭包，共 7 片 | 依主路线图依赖图推进；a／f 同轮设计、相邻交付，b／c 无产品依赖，c→d、b＋c→e，g 最后整合；a1／f1 已合入，a2a／f2a 与 a2b／f2b 收尾见主路线图 |
| 后续第一程切片 6 | 成果公共流程、EAF、TextGrid、手动检查／逐项恢复，共 4 片 | 并入原导入／成果／备份恢复任务，不再安排一轮相同格式或恢复功能 |
| 后续第二程 #285 扩展导出与档案准备 | 纯文本、HTML、档案准备公共流程及三馆适配，共 6 片 | 接既有扩展导出／媒体命名／传播规约，不新增首发阻断 |

第一程切片 3 继续完整词典与其余项目字段，接收 1d-6 已交字段能力，不重复基础元数据和面板；切片 7 存储诊断只接切片 6 的检查结果。原 EAF／TextGrid／gb4e／DMLex+LIFT 的“四类成果”与本轮 EAF／TextGrid／纯文本／HTML 的需求集合分别表达，不混为同一首发合同。

a／f 的准确字段／DDL／事务错误责任与隔离探针设计见[技术附件](desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md)。本轮只补方案，不执行探针、不批准产品实施。

## 格式边界与规格成熟度

旧格式按现有 openProject 的 user_version／schemaSignature 检查与包格式校验拒绝，不创建无编号过渡模式。“已有对象”限受支持格式内已分配编号的对象。开发期逐片登记并验收实际 DDL，f／g 无 DDL 不升。首发前统一冻结，详见主路线图的依赖与格式预算，不在此复制版本表。

## 各所属阶段的开工条件

这些条件只约束对应阶段，不作为当前批次统一准入。

| 适用阶段 | 待完成条件 |
| --- | --- |
| 当前 1d-6 | 审阅目录／编号／基础元数据持久合同 ADR 和隔离探针；a／f 字段与面板同轮联合评审，a 落数据合同后 f 紧接交付入口，不能隔 c／d／e 才验证字段。实施前取得 Pixso 精稿及非 draft UI 对照，本次仅定稿三批收尾，新增许可授权与发布分享限制归第一程切片 6。无旧项目转换任务 |
| 第一程切片 6 | 领域载荷稳定后验证目录安全输出、目标授权、排他创建与失败残留；macOS／Windows／Ubuntu 覆盖并发占用、大小写及路径边界。完整性检查恢复复用现有 hash／reconnect |
| 第二程扩展导出 | 复用切片 6 已交公共读模型／发布器，新增文本／HTML 表达与报告，不重建 ExportPlan／ExportReport |
| 第二程档案准备 | 各自审阅配置合同及规则模板；ELAR 当前正文受限、PARADISEC 命名口径、AILLA 当前模板分别解决，未解决仅阻断对应适配，不阻断 1d-6。三馆规则不能作为本批 P0 退出要求 |
| 各持久化片共同要求 | 新数据同片接入全项目备份及适用单稿闭包；交换整合只做回归。档案配置随第二程新增时才加入备份，不在当前片提前建空表 |

## 验证原则（不另排执行阶段）

当前 1d-6 只验证新项目创建／导入、固定编号、逻辑整理与生命周期、字段及面板、单稿交换／完整备份恢复和相应指南。成果发布与目标软件读取留切片 6／第二程；三馆模板与准备配置留第二程档案准备。每片验证及退出按主路线图和所属规格执行，不再保留 G0–G5 或跨全部功能的首批联合验收。

验证分层：先纯命名／字段／格式负例，再主进程真实业务入口、事务失败与回执重试，再连接／进程重开，再导出目录独立读取及目标工具抽验，最后真实桌面交互与三平台 CI。数据库完整、hash 相符、格式可打开与业务内容正确分别断言。

- 实施片必跑 `npm run typecheck`、触及域定向 Vitest；schema 改动额外 `npx vitest run src/db/desktop/schema.test.ts`，结构变化跑 `npm run check:architecture-guard`，路径触发按 `npm run check:changed`。
- 桌面验证优先 CI desktop-flow；本机只用 `npm run test:e2e:desktop-project -- --grep "实际新增用例名"`。新增用例正式命名后替换各 tasks 的占位命令，不宣称目前已有该测试。覆盖 en-US／zh-CN，CI macOS／Windows／Ubuntu 不等同 Linux 发行承诺。
- 旧 EAF／TextGrid 的 Vitest 通过只证明其旧输入转换能力，新增 SQLite adapter 必须另从桌面业务入口验证。必要旧网页回归才跑 Chromium，不拿旧网页替代桌面验收。
- 备份还原必须独立目录打开 DB、查询结构、读取／播放媒体及标注；成果导出和 JYT 不冒充完整备份。
- 本轮无新依赖、产品代码／测试改动，无新增自动化、上传、云复制或协作同步。未来联机协作不通过同步盘共同写 SQLite 实现。

## 当前状态与结束规则

本轮完成源码复用／缺口盘点及规格归属整理，顺序已并入主路线图。未运行隔离探针、未验证产品验收、未批准精稿、未取得馆方接收。文档检查结果在当次回复报告，不能将未执行的预期测试写成成功证据。

本计划与旧研究共同维护到长期决定进入 ADR、各片验收完成；任务全部收口后按 ADR-0051 删除计划及完成规格，不另建历史现状账本。主路线图仍是唯一排期来源，本计划不插队。
