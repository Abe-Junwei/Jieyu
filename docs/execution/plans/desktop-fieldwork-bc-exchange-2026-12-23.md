---
title: 1d-6b／c 编号与目录的交换、备份和恢复设计
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: execution-plan
---

# 1d-6b／c 编号与目录的交换、备份和恢复设计

> 2026-12-23 更新：涉及材料短码、强制编号及其界面、交换和验证的内容仅供追溯。当前以 [ADR-0205](../../adr/0205-desktop-file-naming.md) 和 [1d-6b 规格](../specs/desktop-fieldwork-identifiers/requirements.md) 为准。

[编号](../specs/desktop-fieldwork-identifiers/design.md)和[目录](../specs/desktop-fieldwork-folders/design.md)的分阶段验证记录。基线 `07ce58681`，开发格式 53，包外层版本 3。按[路线图](解语-主路线图-master-roadmap-2026-06-01.md)分别落实对应增量，本文不要求合片，不预占版本。第 1–6 节记录开工前设计和早期探针。编号接入见第 7 节，目录仍限隔离验证。以下路径默认相对 [src/db/desktop](../../../src/db/desktop)。

**首要风险**　把新表加入 schema 后，普通单稿会默认放行未识别的目录和资料来源，视频单稿则会清掉必要的计数器和目录行。两条路径均已在合成库复现。编号片和目录片各自需要同时处理两种投影，再进行本片技术验收。

## 1. 基线调用链及落点

| 路径               | 已核对的行为                                                                                                                                                                                                                                                                           | 拟变更                                                                                                                                                |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 打开旧库、崩溃恢复 | [openProject.ts](../../../src/db/desktop/openProject.ts#L86) 的 readExistingProjectIdentity 走完整业务检查。assertExistingProject 与 assertRecoverableSchema 还存在非 business 分支，热日志先在副本重放检查                                                                            | 在已成库的普通、热日志副本及公开打开路径共用编号、目录断言。保留空库初始化边界，已成库缺号、缺归属依赖或旧格式在原地写入前拒绝                        |
| 整库导出           | [exchangeCommands.ts](../../../src/db/desktop/exchangeCommands.ts#L69) 授权路径后调用 exportDesktopJyt／Jym。 [snapshot](../../../src/db/desktop/projectExchange.ts#L563) 枚举全部非系统表，分 exchange、backup、video，普通交换裁减历史和许可。JYM 读取媒体、附件与来源，JYT 不带字节 | 同一受保护读快照中先校验新约束，再取所有行。沿用目的差异与原件保护，JYT 不作为字节备份                                                                |
| 单稿及视频         | [manuscriptExchangeTables](../../../src/db/desktop/projectExchange.ts#L188) 检查选稿与受限原件。视频先按白名单置空，随后共用 filterManuscripts／keepRow。普通分支再裁人物和语言，视频另做匿名化。 [视频 IPC](../../../electron/videoExchangeIpc.ts#L35) 在保存对话框前后复查           | 选稿投影复用最终对象集合。视频显式保留必须表，复核键纳入最终对外可见的编号信息，保持字节授权分支                                                      |
| 包安装             | [electron/main.ts](../../../electron/main.ts#L649) → openDesktopManuscriptPackage → [installPackage](../../../src/db/desktop/projectExchange.ts#L465) → readPackage → 空目录检查 → 文件写入 → openProject → insertProjectPayload。当前只在特定正字法绑定存在时提前预演                 | 所有新格式包在文件发布前用 assertCurrentProjectPayload 验证，实际落库仍做同等检查。保留空目录、路径、字节和大小边界，失败区分数据库回滚与文件清理失败 |
| 每日备份           | [projectSession.ts](../../../src/db/desktop/projectSession.ts#L157) → [saveDailyProjectBackup](../../../src/db/desktop/dailyBackup.ts#L28) → backup JYM → 临时文件读回、isCurrentDesktopBackup → 更名，按版本分组保留三日。恢复核对身份和时间后 importDesktopJym                       | 复用内存预演和业务检查，损坏旧包不覆盖、不参与轮换。核对同日目标与新包的项目身份。保留身份、回执及高水位，不生成新号                                  |
| 换源备份           | [sourceAlignmentBackup.ts](../../../src/db/desktop/sourceAlignmentBackup.ts#L276) 通过 db.backup 拷贝 SQLite，按快照取文件，校验版本、外键、quick_check、项目 ID 等；恢复到临时目录核验后 rename                                                                                       | 不能依赖 JYM 校验。verifyProjectDatabase 增加同一套编号、目录只读检查，覆盖暂存、已发布、恢复前的副本。保持文件摘要、租约、操作身份校验               |
| 跨项目备份浏览     | [projectCenterBackups.ts](../../../src/desktop/projectCenterBackups.ts#L85) 分发两类恢复，[projectCenterHost.ts](../../../src/desktop/projectCenterHost.ts#L243) 确认恢复目标                                                                                                          | 列表可见不等于可恢复，提交前复核候选身份。恢复副本与向已有库合并保持独立                                                                              |

## 2. 包范围与数据投影

拟以 `pack` 的 manuscriptIds 是否为空值区分整库与选稿，不能只按后缀判断。读取端目前校验 MIME、格式、manifest 和 payload 版本，但没有把 manifest.manuscripts 作为选稿范围合同传给插入端。建议解析并验证此字段。整库为 null，选稿为非空去重 ID 数组，须与载荷中的文稿集合完全一致且均未删除。视频原件及代理可为选稿 JYM，每日备份只接受整库 JYM。

| 数据                                                   | 整库 JYM、整库 JYT                                       | 普通选稿 JYT                                                                                   | 视频选稿 JYT／JYM（人物匿名）                  |
| ------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| project.short_code、identifier_counters                | 短码与五类完整高水位，允许已删除或空缺                   | 保留原值，不携其他对象明细                                                                             | 同左，显式将计数表加入 VIDEO_MANUSCRIPT_TABLES |
| manuscripts.serial、project_assets.number_kind／serial | 保存全部，包括回收和撤回态                               | 已有裁切后留在包内的每一行保留原号                                                                     | 同左                                           |
| identifier_origins                                     | 备份完整。交换遵守既有敏感信息规则                       | 仅保留入包宿主的可外发直接来源。不可判定来源是否受限时省略该来源，不扩展对象集合                       | 置空，不借来源重建匿名对象关系                 |
| project_folders                                        | 保留所有层级、空目录、名称及 revision                    | 保留空表，禁止携带任何来源目录及祖先                                                                   | 同左                                           |
| 两类对象的 folder_id／location_revision                | 保留实际值，回收对象仍保留位置                           | 显式投影为 NULL／1，在独立副本根目录打开                                                               | 同左                                           |
| 回执                                                   | 日备份沿用原始回执。普通整库继续按 exchangeReceipts 收敛 | 不透传旧位置、移动预览或未选对象。若资料回执携带原位置或不再等于投影，丢弃该回执，保留现有文本起源处理 | 不把回执加进视频白名单                         |

**投影顺序**　先检查源库，读取短码、计数器和受限状态。以原始记录完成受限原件和同字节检查。用现有文稿、关联资料、换源原件、词项等范围计算收敛宿主，最后按实际输出的稿件和资料 ID 集合裁剪新表。来源记录以本地非空的 manuscript_id 或 asset_id 判定宿主，不能用 source_object_id 反查扩展，也不能直接沿用 keepRow 末尾的 true。校验目录为空、位置归根、来源无越界及回执不泄露，再编码。整库恢复不做单稿投影。

**D4 已确认 A（含视频）**　保留五类高水位可防止单稿副本复用未入包号码，同时收件人能推知各类历史发号上界，短码本身也可能含项目线索。外发预览必须明确说明这些元数据，视频不附额外来源。若需隐藏上界，须另行定义副本的新编号空间和来源映射，不能直接将计数改为可见最大号。独立副本离线分叉后仍可能各自分配相同号码。未来 [g 合并](../specs/desktop-fieldwork-exchange-closure/design.md) 以目标的当前目录或根、目标计数和新对象 ID 重建，另存来源，不覆盖目标短码、计数器或目录，不靠同号、同 ID 自动判定复用。

## 3. 恢复顺序、约束与失败

1. **输入边界**　沿 [readPackage](../../../src/db/desktop/projectExchange.ts#L767) 核对两处 userVersion，外层格式按实际包合同复核。旧版拒绝，原字节保持。沿 [insertProjectPayload](../../../src/db/desktop/projectExchangePayload.ts#L37) 校验完整表集及每行精确列集，即使无来源或目录也要传空数组。序号、高水位、目录修订和位置修订在 SQLite 类型转换前按 JS 安全整数及各自下界检查，拒绝字符串数字、越界值和 NUL。
2. **依赖**　沿 insertOrder 按外键及触发器依赖构图。项目插入即写短码，计数器按包直接写五行，不先插零再发号。目录排在文稿与资料前，来源排在宿主之后。当前算法忽略表内自引用，需验证 parent_id 存在并无环。建议在内存按父先子后排列目录，未处理完全部行即拒绝，不能假定导出行序。必须登记 manuscripts、project_assets 对 identifier_counters 的触发器依赖，identifier_origins 还依赖 project，两个宿主按外键排序。不可依赖输入表的枚举顺序。禁止扩大 layers 的延迟特例。
3. **写入**　保持一笔事务和延迟外键，按包显式写入编号、位置及修订，禁用业务发号、移动和历史追加入口。现有稿件／资料的回收态仍延迟恢复，清空旧提醒授权。不得重置整库的位置修订，或把 d 尚未引入的目录回收列预先加入 c。
4. **提交前**　[assertProjectBusinessIntegrity](../../../src/db/desktop/projectIntegrity.ts#L13) 与快照、换源副本共用新断言。验证项目唯一、短码合法、五类各一行、各计数不小于所有同类对象最大序号（含回收态）、编号唯一且不可缺失、来源宿主和来源快照合法。目录必须全部从根可达，同父名称唯一，父与对象位置必须存在，修订合法。再做 foreign_key_check。只靠外键无法发现环、降号或缺少整个计数槽。独立包无法证明高水位曾否被人为改小到仍高于现存最大值，需在生成和恢复对照时核验原值。
5. **验收**　关闭并重新打开实体库，查对象、回收态、来源、空目录、完整路径和高水位。恢复后再创建同类对象，确认使用高水位＋1，移动不改变编号或文件。任一故障不得修改源包、已有项目或可信备份。记录目标残留和实际清理状态，不能将物理错误视作已回滚。

## 4. 本轮证据与实施后补验

2026-12-23 在独立工作树使用单独 TMPDIR、Node 26.10.0、Vitest 4.1.12、better-sqlite3 13.2.0。以下是现有开发格式 53 的测试，11 文件、89 项通过（11.98 秒），不含待实施功能。

```sh
TMPDIR="$(mktemp -d -t jieyu-bc-ex)" ./node_modules/.bin/vitest run --maxWorkers=3 \
  src/db/desktop/{schema,exchange,projectExchange,projectExchangePayload,conversionExchange,participantExchange,projectIntegrity,dailyBackup,dailyBackupRetention,sourceAlignmentBackup}.test.ts \
  src/desktop/backupIpcSurface.test.ts
```

**另做两轮临时探针**　基于 projectExchangePayload.test.ts 的 seeded 双稿合成库。用 jiti 调用主线三个实际导出函数，解压读取 data/project.json，再以主线 insertProjectPayload 写入带候选表的独立 SQLite。普通导出只选 m，视频调用 annotations 分支验证投影，不经过真实视频审批界面。

| 数据和操作                                                                 | 未改投影的观测                                                                                   | 仅在临时载荷中应用候选投影后的观测                                                                                                           |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| c。父目录和两个子目录，两稿分属不同子目录，位置修订 2。整库反转目录行序    | 普通选稿仅一稿却包含全部三个目录；视频清空所有目录却保留非空位置，插入因外键失败，project 行数 0 | 整库、普通选稿、视频注释各写入不同文件，关库重开。整库保留三目录及原位置，后两者根位置、修订 1，外键检查均为空                               |
| b＋c。再加入文稿序号 1、2，doc 高水位 12，未选图片和选中稿件各一条直接来源 | 普通选稿不含该资料却带入两条来源，写入失败。视频注释计数器为零行。单独检查目录不足以解决编号问题 | 载荷保留五类高水位，整库／普通选稿／视频注释各有 2／1／0 条来源。三个文件分别重开，doc 均读回 12，来源行数及目录位置符合预期，外键检查均为空 |

**可复验脚本**　运行 `node scripts/probe-1d6bc-exchange.cjs`。在上述第二轮基础上读取两份设计中的候选 SQL，使用锁文件中的 jiti 和 Node ABI 对应的 better-sqlite3。用独立合成双稿、可披露虚构来源和五字节附件替代测试夹具，所有产物只在临时目录中写入。当前要求主线格式 53，生产投影改变后需改用正式回归。

实跑复现普通和视频选稿两种拒绝并确认事务回滚。整库 JYT、普通选稿 JYT、视频注释 JYT、交换 JYM、backup 目的 JYM 五条路径均完成载荷写入、关闭、只读重开和外键检查。JYM 两包同时断言压缩包内附件字节一致，三个 JYT 都未带附件字节。JYM 是调用 exportDesktopJym 的两种目的，未经过实际轮换或文件夹安装。候选投影只在内存调整选稿结果，未修改正式导出器、格式常量、安装器或校验器。未实测新版本安装、还原后连续发号、真实视频文件、进程重开或系统故障。

**逐片仍需的生产验证**　b 注入缺号、缺计数槽、低于回收态最大值、重复号、超大数及越界来源。c 注入同级重名、断链、环、带位置的选稿和逆序目录。分别跑整库 JYM／JYT、单稿 JYT、视频三分支、每日备份替换与轮换、换源备份展现与恢复。通过正式空目录入口恢复，核实文件与引用可读、跨项目中心恢复后再编辑、损坏包不覆盖、旧库热日志拒绝不改字节。验证包体接近现行 32 MiB 边界的成功或明确拒绝。b 和 c 集成后再测已编号对象的移动、删除与恢复。合并到已有项目留 g。

## 5. 决策后增量

按 [ADR-0201](../../adr/0201-desktop-readable-numbers.md) 在每种用途逐表登记保留、裁剪、投影、排除规则，列和操作回执新增类型同样登记。未分类的变更须令合同测试失败，不能以现行普通单稿默认保留行为兜底。按最终输出预览短码与五类上限，在落盘前重验预览，发生变化则重新展示。既有未显示号码的历史包不能自动进入新格式。

合成项目 Field notes 使用 FN，五类上限改为 doc 12、aud 128、vid 4、img 18、res 0。三条 JYT 和两条 JYM 载荷逐值重开复验通过。无录音行也保留 128。匿名处理范围限人物及来源，仍有项目线索。详见[调研和改进](desktop-bc-practices-2026-12-23.md)。

## 6. 开工前复验

新增对象上限守卫后，视频原始载荷缺槽会先被拒绝。补回槽后，仍因悬空目录而失败。普通选稿仍有多余来源。额外四组坏包分别少 doc 或 img 槽、下调 doc 或 img 至 0，失败后项目、计数、对象和来源均为空。五条有效载荷逆序传表后重开通过。同项目派生稿 m 的直接来源为 other，选稿中不含 other 实体，已授权合成来源快照 FN_doc_0002 仍可独立读回。视频不带此来源。

### b 首批接入

projectExchangePayload.ts 在候选编号库中先校验原始载荷值，避免 SQLite 类型转换掩盖非法输入。恢复依赖保证计数器先于对象，projectIntegrity.ts 再核对落库数据与来源链。部分非法输入会在外键检查前被拒绝。首批的五种投影由探针构造。

## 7. 编号交换与备份接入

现用实际导出、安装和重开路径复核，详见[编号设计第 9 节](../specs/desktop-fieldwork-identifiers/design.md)。第 6 节的独立来源快照只模拟已授权情形。当前没有单独披露授权，选稿缺少 other 时省略该来源，不补带 other。目录裁切仍由探针模拟。

视频原件选稿与整库备份都使用 JYM。备份列表、同日替换、轮转与恢复都要核对范围，指定项目时还要匹配项目身份。源对齐使用独立的 SQLite 备份，生成、复用、恢复都核对编号，列表身份检查不能替代恢复检查。
