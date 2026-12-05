---
title: 1d-2 项目资料库实施方案
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-12-05
source_of_truth: desktop-project-assets-spec
depends_on:
  - ../specs/desktop-project-assets/requirements.md
  - ../specs/desktop-project-assets/design.md
  - ../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md
  - ../../adr/0154-workspace-foundation-format-and-coordination.md
---

# 1d-2 实施方案（方向已确认，P0技术合同已定／精稿待审）

本方案细化[三件套](../specs/desktop-project-assets/tasks.md)，不改变已接受产品范围、不代表DDL冻结或UI验收；本轮不改产品代码。用户已确认P0→E顺序、三层领域形状及复用历史底座；2026-12-05审查的三个阻断项按下文收口，技术合同与设计探针已收口，完整精稿及A实施准入仍待用户确认。排期与销账仍以主路线图及D03–D05账本为准。

## 1. 已读事实与前置

- 本轮修订基于本地main `6e7753cf`（已合入#718的1d-1收尾）；`formatFreeze.record.json`仍为正式37、无migrator。1d-1已退出，D01／D02及历史底座证据见前移销账账本；本片复用，不重做文稿浏览。用户审查基线为main `5f3bf0a6`，本轮重新核过以下录音导入代码。
- `attachments.ts`已提供hash发布、ready／cleanup_pending／cleanup_unknown、词条链接及口译文件读取；引用查询仅覆盖`attachment_links`与`unit_text_audios`，尚无项目资料独立持有。
- `DesktopLexiconAttachments.tsx`解除链接后会调用finishCleanup；`projectSession.ts`关闭会等待附件清理。必须一起切换，不能只保护新UI。
- `mediaCleanup.ts`核文稿引用和媒体保留期；新资料引用media后也须保护它。审查基线的`importRecordingFile.ts`使用目标共用`.partial`：另一复制可在首次校验后截断临时文件，使rename发布半文件；本次A文件发布子步已切唯一独占临时文件与link发布，验证见下文。现复制后hash校验已能拒绝复制结果与先前hash不符的源变化，C批补测试，不将其描述为全无检测。
- `projectExchange.ts`完整JYM读取media／attachment字节及来源；`dailyBackup.ts`复用它、读回后发布再轮换。新表可能进入全表快照，但不等于筛选导出、保留状态和字节已经兼容。
- `sessionHistory.ts`已有稳定frameId、scope索引、候选事务提交后发布；复用它，不建第二套资料历史栈。
- 桌面词条入口是`DesktopLexiconAttachments.tsx`；`useLexiconAttachmentController.ts`走另一条LinguisticService旧路径，不能因名字相似替代桌面验证。

### 格式升级与数据准入（阻断项1）

2026-12-05用户明确确认：目前没有需保留并继续使用的1d-1自用／试用项目，只有可重建的合成测试项目。因此本次沿ADR-0154无migrator策略：旧格式目录及备份保留原字节并明确拒绝，在新目录重建新格式合成项目；不得覆盖旧目录或把备份当转换器。P0将这项事实写入本片格式ADR。
UI flag只控制新资料界面，不能控制格式版本；A升级后，开关关闭时新格式、词条写路径和全部文件保护照常生效，旧格式也照常被拒绝。自用一周从新格式合成项目上的可用UI开始计，不依赖打开旧格式项目。
若P0定稿或实施前发现需保留的数据，必须先另立迁移／转换及备份恢复ADR、验证完成后再开放相应真实数据写入；本Plan不授权自动迁移。

## 2. 成熟方案结论

复用现有hash布局与SQLite业务操作，适配“资料身份—物理内容—对象关联”三层；不加依赖、不统一搬动media／sources／attachments目录。
[OCFL 1.1](https://ocfl.io/1.1/spec/)的逻辑路径与内容映射适合借鉴身份分离；[BagIt RFC 8493](https://www.rfc-editor.org/rfc/rfc8493.html)的清单和校验适合完整包核验，均不完整引入其归档格式。当前包路线继续复用现模块，不为本片改造通用归档系统。
[SQLite Online Backup](https://sqlite.org/backup.html)提供在线库快照；当前JYM为表和字节打包，须证明一致读取及文件持有窗口。只有确需异步复制活库才采用原生backup，不把它与当前实现混称。禁止普通复制运行中的SQLite文件、hash兼任来源身份、零词条链接直接删共享内容。

## 3. 建议冻结的领域合同

以下是格式ADR的输入，精确表／约束及探针已见[ADR-0158](../../adr/0158-project-assets-format-and-file-publication.md)，固定候选38；生产仍37，其他片改基线须重定版本与hash。

| 层 | 建议形状与不变量 |
| --- | --- |
| 资料 | `project_assets`候选：稳定ID、显示名／说明、来源／许可／访问标记、metadata_revision、创建／信息修改时间、删除／保留／实际提醒时间；引用既有media／attachment_files或新登记project_source_files，三选一且必填（第三类覆盖sources导入原件，不复制字节）。多条资料可指同字节，不合并元数据 |
| 关联 | `project_asset_links`候选：资料ID、封闭四类目标、用途备注、局部限制、revision；项目／文稿／语段／词条须同项目且允许使用。优先可校验FK／CHECK的显式目标列，避免任意owner字符串；同资料同目标唯一 |
| 旧链接 | 选择A批同步切换：新格式启用时，词条publish／list／read／remove及其回执／历史同批改为资料关联投影，名称以资料为唯一真源；不留继续写attachment_links.display_name的过渡期。A须前移B中支撑旧入口所需的最小事务／历史能力；U只补资料选择等新界面。旧格式原件拒绝且不变，不做真实用户库自动转换；测试夹具在新目录重建 |
| 文件保护 | 按实际物理身份枚举活跃／保留资料、全部现有消费者、undo／redo及在途快照持有；同hash跨现有目录不强制合并。使用位置与清理阻断分开：undo／备份pin是保护原因，不伪装成业务关联 |
| 限制 | 未声明显式存储；任意许可文本不做大小比较。局部限制只能追加约束，有效展示保留资料基础标记与局部标记；若需可排序的访问等级，须先确认枚举及比较规则再冻结，不猜“更开放” |
| 时间与可用性 | 信息修改时间来自领域提交，时长复用已知媒体值，尺寸来自受控解码结果；未知为null，禁止文件mtime／文件名推断。不支持预览、缺失、hash损坏分别显示 |

“录音”不等于文稿：资料可引用现media，选择其创建稿件须复用原media身份。导入来源sources表不等于物理原件，新原件按project_source_files登记并建资料；普通口译录制不自动增加资料关联，但始终纳入文件保护。缺失重连只接受同hash，异内容走新资料，不能静默替换所有使用位置。

## 4. 按依赖实施与验证

每批尽量一个可审阅PR；格式及保护消费者无法分离时合成同一PR，不为凑小提交留下危险中间态。各批可测，不各自冒充1d-2整片退出。

| 批次 | 实施与具体落位 | 验证／退出证据 |
| --- | --- | --- |
| P0 开工准备 | 盘全部调用方、写／删／恢复／关项目及包消费者；定精确DDL、FK／索引及查询计划、kind=other、回执载荷、旧链接处理和版本拒绝矩阵；写本片格式ADR候选、补全Pixso流程。核1d-1及并行1d-3格式修改，串行分配版本；按已确认无保留数据的分支制定合成项目重建／拒绝规则 | SQL探针验证共享字节、多身份、四类目标、非法跨项目、生命周期约束与关闭重开；提交代表性数据量下按fileId／mediaId／四类目标反查的EXPLAIN QUERY PLAN及索引证据，避免逐资料全表扫描；三个阻断项的格式／事务／发布方案及流程精稿确认后进入产品实施 |
| A 文件保护与格式 | 在`src/db/desktop/`新增`projectAssetReferences.ts`负责统一引用／持有查询；适配`attachments.ts`、`mediaCleanup.ts`、`projectSession.ts`、`sessionEdit.ts`／`sessionHistory.ts`。同批更新`schema.ts`、`projectIntegrity.ts`、冻结记录及所有读写消费者；词条旧入口及其回执／历史同批切新真源，前移B必要部分；修`importRecordingFile.ts`唯一临时文件及安全发布，尚不开放新UI | 关态词条导入→列表／读取→解除→撤销→重开同名同资料ID，旧名称写入路径不可达；并发同hash复制在校验／发布间交错仍发布完整hash；最后词条关联解除不误删资料；口译、保留资料、undo／redo、共享媒体、在途备份逐项阻断；trash await期间新引用／恢复拒绝或等待，不能返回成功再失去字节；失败／unknown保身份 |
| B 领域操作与历史 | 新增`src/db/desktop/projectAssets.ts`负责资料及关联事务，`projectAssetHistory.ts`负责本域历史载荷与后改守卫；沿`desktopCall.ts`、`operationContract.ts`、`client.ts`注册封闭业务API。接回执、expectedRevision和跨稿件共享frame | 真实公开操作写→查→关闭重开；重复操作同号同载荷返回原结果、异载荷拒绝；取消零写入、提交失败栈不动、后改拒撤、redo同frameId；A已交的词条关联事务／历史继续回归，不留到B才切名称真源，不清空既有历史 |
| C 托管导入与交换 | 复用`attachments.ts`与`importRecordingFile.ts`，共用A已交projectAssetFiles发布逻辑；宿主选择授权与sessionEpoch绑定。先复制校验获得候选，再提示复用／新记录，确认时事务重查。适配`projectExchange.ts`、`projectExchangePayload.ts`、`dailyBackup.ts`与筛选导出闭包 | 同hash两种选择、同名异内容、并发／双击（A修复回归）、源变化（已有hash检测补测试）、磁盘满、取消／迟到、路径穿越及软硬链接；原件hash不变。完整包与备份恢复后关联、来源许可、保留状态及字节一致，坏hash不发布／不轮换 |
| D 生命周期 | `projectAssets.ts`提供删除预览／软删／恢复／实际提醒登记；物理清理仍由既有文件模块执行，引用查询统一。所有期限和生命周期版本在执行端重查，永久清除不产生可撤销步骤 | 活引用先解除／替换，零关联仍留库；90天和实际提醒后7天均到期才可清；首次提醒、重复展示、重开及包恢复提醒策略明确；共享／undo／pin存在不得删物理文件 |
| U 桌面接线 | 新增`src/pages/useDesktopProjectAssetsController.ts`协调state／derived／routing；`DesktopProjectAssets.tsx`呈现资料集合；复用Dashboard壳、ContextMenu及既有对话框。`DesktopDashboardPage.tsx`／`useDesktopDashboardController.ts`只接集合导航与概览；`DesktopLexiconAttachments.tsx`补资料选择交互（旧写路径A已切换），文稿／语段真实入口接同一API，字典／样式沿现结构 | 卡片／列表同ID同结果、搜索仅当前集合、导入按钮语义固定、信息／使用位置／关联／预览／删除恢复全路径；切项目迟到不污染、离开草稿守卫、键盘／焦点、中英明暗窄窗运行证据 |
| E 整片验收 | 新增`tests/e2e-desktop/project-assets.spec.ts`贯穿四类入口、重复导入、撤销保护、生命周期、备份恢复、关项目搬目录重开；同步使用说明及D03–D05证据 | 本地定向检查＋CI完整desktop-flow＋适用Chromium门；仅按实际覆盖销账，不勾词典完整媒体／发布权限／项目垃圾箱终验 |

格式变化与交换／备份适配在A阶段即须兼容新表；C补全新导入业务与故障矩阵，不能等C才修A制造的坏包。若B/C/D需要新增DDL，回到P0一次冻结完整合同，不能连续临时加列。

### A批文件发布子步进展（2026-12-05）

用户已通过技术合同与自适应精稿，spec转active。先交付不依赖DDL的共享文件发布修复：录音、来源及附件归并projectAssetFiles；正式内容发布后不在业务回滚中删除，失败只清理本次临时文件。强制交错与真实入口并发、原件保留、目标冲突、路径链接及SQL失败重试见spec design §7。本提交保持现格式，尚未交付统一引用、旧词条新投影、历史及包消费者；这些仍与格式切换成组完成，不能据此勾A或整片退出。

### A批格式与旧入口进展（2026-12-05）

本批按ADR-0158切换冻结格式与人工schema清单，词条四条路径同批退役旧表，接回执／项目历史与版本保护；录音、来源登记及全部清理／备份载荷消费者同时接新身份。旧37目录与包原字节保留并拒绝，备份新组独立，不把UI门当格式回退。语段关联分配尚未开放，结构写入先阻断未处理关联，不能静默丢失或选边。实际回归与Electron双态证据见spec design §8；A技术基础完成，B–E及整片退出未完成。

### B批领域操作进展（2026-12-05）

已按既有技术合同注册资料get/list/patch与四目标link/linkPatch/unlink，事务、回执、跨稿共享历史沿A，不改格式或UI门。资料信息、关系用途与追加限制分别存储，空白声明归NULL；目标生命周期、父／子版本及恢复新关联重查生效，取消／no-op不产生内容或历史变更。真实IPC、中英文重开、备份闭包及失回执／失败回滚等验证见spec design §9。C接导入候选与重复选择，D接完整删除保留交互，U接精稿及结构分配；不以B接口交付勾整个产品路径。

### A批录音发布合同（阻断项3）

临时文件带操作级唯一后缀且独占创建／复制；各请求只能清理自己的临时文件。对自己复制完成的临时文件计算hash，校验通过才可发布。发布时确认目标不存在；单独exists检查后rename仍有TOCTOU，不作为安全保证，P0已选同卷私有临时文件＋link不覆盖发布，覆盖全部发布调用方。目标已被另一请求发布时先校验目标hash，符合则复用并仅清理本请求临时文件，不覆盖它；不符即拒绝。
A批定向测试强制编排“A校验结束→B开始复制→A发布”的交错，验证正式文件hash完整、两路读回一致、无覆盖及临时残留；覆盖复制／发布失败，原件不变。C仅接新资料流程及补源变化回归。具体发布原语按ADR-0158使用link，不支持则明确失败，不能把唯一文件名本身当完整并发证明。

P0新增来源原件索引和完整合同，A同批接foreignImport与包载荷；文件发布共用模块落在src/db/desktop/projectAssetFiles.ts，供attachments、importRecordingFile和foreignImport调用，不新增单用途转发service。

### 操作边界

- `state`：controller只存当前集合／视图／选中资料／表单草稿／请求状态；本机偏好复用现机制。
- `derived`：资料卡片与列表共用服务端读模型，概览未知不填0；使用位置由统一查询产生，UI不自行数引用。
- `actions`：领域模块完成目标校验、事务、revision、回执和历史；不从renderer传表名或任意项目内绝对路径。
- `effect`：宿主负责授权文件选择、复制发布、垃圾箱及预览资源；操作结果未知先查原operationId，不生成新号盲重试；预览URL离开释放。
- `routing`：资料ID与目标ID导航，四类使用位置能回到真实对象；词条修改纳入原历史合同，稿件共享步骤同步相关栈。
- 不向页面累加文件／DB编排；新hook <300行且effect／memo／callback≤12，触热点先拆职责。无须新建`src/services/`转发壳。

## 5. UI精稿对照与准入

2026-12-05 Pixso MCP读取并补完整流程：独立页193:1「1d-2 · 项目资料库 · P0待审」，86帧节点与交互合同见[ui-flow](./desktop-1d2-project-assets-ui-flow-2026-12-05.md)。现有资料集合181系列继续沿用。普通70个正文视口无越界；中英明暗及窄／短窗代表帧截图检查，真实交互与用户完整视觉确认未代替。精稿确认前不进UI产品编码。
新资料UI风险门固定desktopProjectAssetsV1Enabled／VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED，默认false（A批注册）。它只控制UI可见性：格式变化、A批词条新写路径和文件保护在关闭态仍生效，不退回零链接删字节。两态均测旧词条、口译和新格式准入；新格式合成项目自用至少一周后另验UI放量，不能以flag作为旧库兼容方案。

## 6. 检查矩阵

规划文档本轮只跑docs治理、plans frontmatter与Research填实检查；以下是实施门，未执行即不记通过。

```sh
npm run typecheck
npx vitest run src/db/desktop/schema.test.ts src/db/desktop/formatFreeze.test.ts src/db/desktop/projectIntegrity.test.ts
npx vitest run src/db/desktop/attachments.test.ts src/db/desktop/attachmentHold.test.ts src/db/desktop/mediaCleanup.test.ts src/db/desktop/importRecordingFile.test.ts
npx vitest run src/db/desktop/projectExchange.test.ts src/db/desktop/projectExchangePayload.test.ts src/db/desktop/dailyBackup.test.ts src/db/desktop/sessionHistory.test.ts
# 新增领域／controller测试随落位创建并纳入命令，不以mock调用次数代替读回。
npm run check:changed
npm run check:architecture-guard
npm run check:desktop-selectors
npm run check:docs-governance
npm run check:dev-agent-workflow-verify
npm run check:agent-evals:smoke
npm run test:e2e:desktop-project -- --grep "project assets"
```

本机Electron仅跑相关用例、默认隐藏；CI跑完整desktop-flow。新测试describe固定包含`project assets`以便上述命令能选中。发布与跨平台／打包证据另列，源码检查和合成SQL不代替运行验收。

## 7. 确认范围

用户已确认P0→A→B→C→D→U→E顺序、三层领域形状及复用历史底座；已接受的四类关联、零关联保留、90天＋实际提醒7天不重新讨论。P0精确格式ADR与完整流程精稿已获确认，A实施证据如上；本方案不授权自动迁移真实库，不以技术基础代替B–E产品验收。

## 8. P0交付状态（2026-12-05）

技术合同已固定在ADR-0158：精确DDL、48表／完整hash、13条索引查询、来源原件／全部消费者、旧词条A同批切换、回执／历史、删除恢复／包与备份拒绝矩阵及link不覆盖发布。设计探针12组通过；正式37基线4文件23项Vitest及typecheck通过。不是产品代码验收，生产冻结未改。
流程精稿及实施批次已可审阅；尚待用户确认精稿与A实施准入，不勾D03–D05，不启动A，不宣称全片完成。
