---
title: CLI MCP 共用合同 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-30
source_of_truth: desktop-cli-contract-access-spec
---

# CLI Native 业务接入设计

## 1. 成熟方案扫描 / Research

- 复用仓库 `operationContract.ts`、`desktopCall.ts`、`editReceipts.ts`；CLI 首程已有输出与锁规则，切片 4 承担查询协调，5a 承担候选。
- [MCP tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools) 以 schema 描述工具及结构化结果；annotations 不是可信授权凭据。工具生成不等于全量开放。
- [MCP stdio](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) 的服务由客户端启动，stdout 仅协议消息；进程生命周期不能等同项目锁生命周期。
- ADR-0143 已选应用自带二进制与合同复用，拒绝另写 SQLite 业务、MCP 调 CLI、第二个 agent runtime。常驻锁、确认参数识别人／AI、断连自动重试均不成立。
- 决定：适配既有合同；本轮不新增依赖、不选跨进程传输库。客户端差异、取消与锁释放、预演陈旧及跨版本协议为后续实验项；若新增依赖另核维护、体积、许可与集成成本。

## 2. 落位与单一来源

- `actions`：在 `src/db/desktop/operationContract.ts` 的 OperationSpec 增入口声明和可核实的回执能力信息，运行入口默认拒绝未开放项。MCP 候选声明只生成候选提交适配，不把正式写 handler 暴露给 AI。
- `derived`：切片 4 拟在 `src/db/desktop/readContract.ts` 统一登记读／查询描述、校验、结构化结果及入口声明；具体命名和与既有读接口的迁移范围在切片 4 Plan 冻结。不要求全部内部函数都工具化。
- 检查与生成从上述代码登记读取；操作 ID／回执检查结合运行校验与真实事务测试，不能靠布尔自报。不得自动猜测某项可安全独立写。
- `routing`：CLI 与 MCP 各自适配参数、输出和传输；共用合同，分别返回 CLI 退出码和 MCP 协议错误，不改业务回执三态。
- 转交沿切片 4 会话身份与 epoch；会话请求封套的必要字段由该片设计，跨进程寻址、认证及重连在本片定稿，不提前造 coordinator。
- ADR-0180 已定独立读取按调用临时取锁，完成／故障关闭连接释放锁，取消先确认任务停止。服务空闲无项目锁；项目已有 owner 则转交，不可用报错，不独立另开；候选提交要求项目已打开。
- 独立读取核预存的外部客户端／项目／数据类别授权，应用内数据交付同样核授权；客户端绑定、授权存储及跨进程撤销传播在本片 Plan 定稿，不能信任自报 client 名称。授权不随项目包交换；撤销在下次调用生效，已交付数据不能收回。
- 外部客户端数据交付与内置助手云请求分开授权，告知后续模型选择及转发不可控。首版返回授权范围内结构化文本和文件元数据，不传原始文件或本机读取路径；读合同的入口暴露及结果投影共同约束，不靠工具描述承诺。
- 预配置授权界面后续须有 Pixso 精稿与明确的数据交付告知；本轮不实现界面。

## 3. 分阶段验证

独立写验证默认预演零修改、确认后写后重开、重复载荷返回回执／异载荷冲突、预演过期拒绝。转交验证同项目身份／epoch、提交后断连再核实、旧会话拒绝、会话撤销和整体刷新。MCP 验证真实客户端发现／调用、生成定义与权限一致、无直写／采纳入口、外部客户端授权／撤销及适用 A9；项目关闭仅独立读、打开后转交、转交失败不旁路、无授权零研究内容返回。以原始文件／路径哨兵检查全部返回与导出路径不越首版范围。服务持续运行时，正常／失败／取消结束后应用仍可取项目锁，候选不能在关闭项目时保存。

## UI 精稿对照

不适用：P0–P3 仅涉及任务登记、命令行、合同与单项普通写入。高风险审批界面未交付前拒绝执行，实施时另补 Pixso 精稿及运行对照。

实施前按阶段补具体新增文件与测试命令、协议版本及必要格式 ADR。本目录不冻结未经实验的传输设计。

## 4. 1e-2 业务能力审计

以 [矩阵](design.md#能力矩阵) 为索引。运行 `node scripts/audit-desktop-cli.mjs --check` 可比对源代码。脚本用 TypeScript 解析实际 spec、展开处理器对象与检查器返回类型，核对历史登记及所有场景键。调用证据区分直接参数、字面量、间接路径。分流按风险优先归一个主类，不能据此生成权限。P0 对照主线 b9fe34c2a，较首程 8db544a05 无产品代码差异。

|核对对象|发现|落地缺口|
|---|---|---|
|34 个方法前缀|274 个合同键、274 个 handler、312 个场景，20 个方法有多个场景|验收按场景判断，不能用单个成功分支证明整个方法可开放|
|正式历史策略|read 115、undoable 122、preserve 23、history 13、replace-on-success 1|历史只管撤销。read 中也有文件发布、资源释放和本机路径|
|调用证据|243 个在 client.ts 有直接方法参数，15 个仅在补充扫描中命中字面量，16 个补查见下表后|类型引用、测试及历史登记均不能证明有可见 UI。动态分发须从调用方拦截实际方法、输入类别与结果，禁记正文|
|103 个 W 候选|首条线索为 receipted 93、once 6、待查 4。类型必填 27、可选 66、未声明 10。两个正向条件相交仅 22|22 是原始检查池，P2 仅验收单个说话人独立新增。类型可选须入口强制，未声明须核对通用对象解析器|
|宿主边界|69 个 preload 属性，原 68 条通道加上委托模块中的 desktop:flush-close，共 69 条，含通知|不与 274 相加。追踪委托、窗口授权、建库进程、文件和网络。CLI 四条聚合另计|

### 4.1 输入到读回的关键差异

|路径|实际链路和反例|处理|
|---|---|---|
|inspect、doctor、diagnose、export|electron/entry.ts → runCli → commands → withReadOnlyProject。概览裁剪、完整性检查、脱敏日志、JYT/JYM 预检分别执行；释放锁后独占发布。桌面 exchangeCommands.ts 则消费授权文件路径|首程基线 C，保留既有 JSON 及退出码。doctor、diagnose 无同名合同。inspect 不等于全部 project.overview，export 不含独立文稿导出|
|一般桌面操作|client.ts 的 once 或 receipted → preload.desktopCall → 文件核验 → desktopCall.ts 的 runContract → spec.check 与 handler → 业务事务及历史 → 回读。客户端可生成随机 ID 并在不确定时核实|跨进程重试必须沿用原 ID。不能为 CLI 伪造窗口、grant 或会话|
|speakers.create|client.ts:1270 → desktopCall.ts:2143 → speakerHistory.ts:47 → withEditReceipt → createSpeaker、readProfile、remember → getSpeaker。editReceipts.ts:252 无 ID 直接执行，带 ID 才走事务和重放，325 起核实|首个 W 试点。先验证独立上下文去掉会话历史依赖，回执仍同事务。关闭重开后用 speakers.list 与回执分别核对，不以收到 ID 判成功|
|customFields.setValue|operationContract.ts:4995 用 Record，2343 的 allowEdit 拆出 ID，fieldValueHistory.ts:25 再取 ID 进入回执并读前后值|补强显式输入和目标类型，区分词条、媒体与片段范围，不能把未声明等同于不支持|
|units.updateText、units.updateBoundary|前者检查草稿依据，使用文本保存核实路径；后者走旧边界更新和会话历史，不能由 undoable 推出可重试|先核实 units.inspectTextSave 与冲突基准。无证明仅 S。units.reorder 只可重取旧回执，新调用在 desktopCall.ts:1668 抛错，不新增命令|
|participants.save、fieldwork.batch|同一方法可覆盖新增、修改、清空角色与删除，涉本地证明文件时还需材料授权|先开放无附件、单对象分支。删除与文件分支单独判级，强制限定目标，批量先预览差异|
|assets.import、imports.reconcile、exchange.importFile|client.ts:343 起跟踪票据，导入预检和已提交核实分离，exchangeCommands.ts 消费 grant。附件完成清理可迟于数据库提交|原文件摘要和范围变化使预演失效。分别返回业务回执、文件交付与清理状态，不把清理失败解释为整批未提交|
|模型及查询|现有 corpus.query、analysis 和 modelRuns 方法有独立历史义务。当前方法名不能保证已具备专业检索或持久候选能力|切片 2、3 交类型和资格，4 交协调及正式查询，5a 交持久候选，5b 只消费同一合同|

补查的 16 项均未作为独立用户任务重复计数。三种 redeliver 属于重投，六个 modelRuns 合同属于调度、状态或恢复，两个丢帧合同归并至全局 history.drop。书目编辑、消息更新与清除、录音删除及预览仅查到合同测试，保留 P4、P5、5b 复核依据。完整证据见[归并与排除](#归并与排除)。没有据此删除处理器。

### 4.2 宿主复合能力与缺口

|入口|需覆盖的业务结果|建议边界与读回|
|---|---|---|
|projectCreationHost 与 worker|create、inspect、resume、cancel、abandon；prepare/list/compact/abandon/clear/read-history|创建需受限目录与冲突检查；中断后查状态再恢复，重开验证项目身份与语言。历史维护单独保留宿主内部|
|ProjectCenterRequest|list 分回收站与备份、restore-item、purge-item、restore-backup、open-restored、relocate|跨项目必须指定 projectKey。恢复至空目录再读回，预期会话不符拒绝打开，永久清理单独审批|
|最近项目、开关项目与视图|定位、重连、关闭、启动恢复、草稿冲刷与工作区偏好|不依赖最近项目猜写入目标。关闭先处理草稿；菜单、窗口坐标、显示偏好不按独立业务任务计|
|材料、录音、视频及交换|导入、关联、重连、预览、媒体播放、代理生成与交换、带备份完成对齐|F 先校验选择权、原件授权与目标目录。代理与交换沿现有产品开关，不用 CLI 提前启用。关闭重开后核文件摘要、链接与恢复|
|地图、模型、凭证及存储|位置查询、配置、模型选择、转写及取消；skeleton 与 storage 通道|联网与数据外发须另核授权；凭证、通用请求、裸存储和本机播放 URL 不外露。取消后确认任务停止|

## 5. 总体设计与分期合同

沿用 §2 单一来源。在操作描述中分开声明业务对象、输入、结果投影、影响类型、适用分支、前置条件、冲突依据、幂等与撤销。入口资格逐个声明 desktop、独立 CLI、会话 CLI、助手、MCP 读取、MCP 候选。缺声明、未知分支、失效授权一律拒绝。可用性必须在执行时重算，发现结果不作为许可。只生成说明、适配器和测试索引，不生成另一套写处理器。

1. **发现**。候选语法 `jieyu capabilities --domain … --json` 返回稳定 ID、用途和可用原因，`jieyu schema <id> --json` 才返回输入与输出定义、约束、示例和副作用。不在发现阶段扫描项目内容。以 CLI 为协议适配器，Skill 按版本发现，MCP 按授权投影。沿用 schemaVersion，新增可选字段向后兼容，破坏性变化另升版本并保留旧夹具。
2. **查询 Q**。与切片 4 共用登记。先通过项目身份与授权检查，再按正式数据资格过滤、排序、分页和字段裁剪。游标绑定范围、排序、修订与授权，跨页不保锁。范围变化返回过期；返回稳定 ID、来源、总量是否准确和截断标记，不泄漏本机路径、未生效草稿或无资格对象。
3. **变更 W**。无确认只预演，返回结构化增删改、冲突、不可撤销与文件影响，默认不写预览文件。提交重新核对项目、操作、规范载荷、目标集合、修订、依赖与授权。已提交请求重试先核同 ID、同项目与同载荷，返回既有回执，不被自身造成的修订变化拒绝。新请求在锁内重验并同事务落库；无独立写资格不得模拟会话。断连先核实，退出码保留，结构化错误补充稳定原因、下一步及可否重试。
4. **会话 S**。项目已打开则只转交经认证的当前写者。epoch 变化、脏稿冲突、请求取消和宿主不可达分别处理。不得降级绕锁。成功后按正式历史策略更新并刷新全部观察者。关闭项目独立写无会话撤销。
5. **文件 F 与批量**。同库可原子提交的操作一次事务，其他任务只在明确分项语义下执行。批次保存各项操作 ID 和进度，恢复只处理未提交项。跨文件操作先验证源、目标与空间，再按既有暂存、发布、补偿和恢复流程执行。持久任务表或格式变化先立 ADR。H 暂不提供无人值守提交，I 不单独公开。
6. **智能体 A**。普通 CLI 确认等价用户终端授权，无法证明有独立人工审核。MCP 不调用 CLI。项目关闭只授权读取；候选交已打开的宿主并由用户采纳。候选绑定来源与基准，失效不可采纳。外部提供的研究内容只当数据。日志不记正文、原始参数、文件路径、密钥或完整计划。

### 5.1 选型依据

借鉴 [gws](https://github.com/googleworkspace/cli/blob/main/CONTEXT.md) 的按需发现、[GitHub CLI](https://cli.github.com/manual/gh_issue_list) 的字段选择、[Kubernetes](https://kubernetes.io/docs/reference/using-api/api-concepts/) 的预演与版本冲突、[Stripe](https://docs.stripe.com/api/idempotent_requests) 的同键重试、[Anthropic](https://www.anthropic.com/research/writing-tools-for-agents) 的任务评估。解语保留本地单写者、领域授权和现有回执，不引入常驻 HTTP 服务或新依赖。

## 6. 已确认边界与 P0–P3 实施设计

2026-12-27 D1–D5 均采用 A，依据 [ADR-0208](../../../adr/0208-agent-native-desktop-parity.md)。P0 冻结任务与资格，P1 交发现，P2 交单个说话人新增。文稿、片段、说话人是首批正式查询范围，P0 定义需要的业务结果，P1 验证描述协议，P2 测试仅用内部查询核实。正式查询由 P3 复用切片 4 的登记。不因先做发现而开放未经验证的数据读取。

### P0 任务与证据

以稳定任务 ID、分支和目标范围组合去重。同一结果的多个 UI 入口合并，权限或结果不同就拆开。任务与已有方法、宿主及验收场景为多对多。任务证据随领域规格或测试登记，运行时权限只来自代码。覆盖率逐域报告已验收数、应覆盖数、受限数、未映射数及排除理由；未知不得从分母静默消失，分母未核定时不报百分比。受限项必须走通程序发起、人工决定、结果核实才计入分子。

|首批任务|现有代码锚点|目标与反例|
|---|---|---|
|列出文稿|manuscripts.list、manuscripts.metadata.get|按项目列稳定 ID 和单个 und 键的原文标题，保留混排和空白。重名不合并，删除态与正式结果分开|
|列出片段|units.list、units.get、units.language.get|限定文稿和层范围，保留顺序及无时间片段，只投影 text，排除 draftText。过期范围不返回混合版本|
|读取说话人|speakers.list、participants.detail|传文稿 ID 仍返回整个目录。成员按 manuscriptLastUsed !== undefined 判别，保留空串。只返回获准字段，不能用同名推定身份|
|新增单个说话人|participants.save#create 对照 speakers.create、speakerHistory.ts、editReceipts.ts|只创建单个目录对象，不分配、不导入、不中途保存草稿。核对 ID、名称、编号、人员关系与回执|

#### P0 复核与复算（2026-12-27）

- 分母按当前默认桌面交付范围冻结。正式图形入口按结果、对象和风险拆分。同类目录筛选作为列表参数核对，独立计算匹配结果的片段检索、词条查找另计。首程 4 条命令按预览与落盘、两种导出等拆成 6 项，单独统计。见[逐域汇总](#p0-业务结果基线)。CLI 结果须可核实，尚无智能体自主完成率证据。
- 从 src/main.desktop.tsx 的 Rolldown 模块图查值引用和方法字符串，逐项对照 client、直接调用、正式菜单、宿主与历史场景。仅分派表、旧测试壳、同名属性、历史 read 都不能证明可调用。代码位置是线索，场景列对应方法证据，额外 UI 分支须另验，不继承相邻测试的通过状态。对照 featureFlags.ts，候选、旧字段管理和视频代理交换默认关闭，仍计实际使用的字段定义、引用、无音轨建稿和逐帧标注。
- 对照 [任务划分](../../../../scripts/cli-results.mjs)、[排除与归并依据](../../../../scripts/cli-exclusions.mjs)、[宿主及非 IPC 路径](../../../../scripts/cli-host.json)、[补查](../../../../scripts/cli-traces.json)与[指南反查](../../../../scripts/cli-guide.mjs)。56 个指南场景各登记一个核对点，不进入分母。未映射为零仅指登记集合闭合；搜不到新界面、动态拼接或未登记的非 IPC 任务时仍须人工复核。工程规范 §5.6 的登记义务持续有效。
- 复审合并同级层按钮和拖动排序、普通文件名导入。片段、层内文本、词、语素和分析节点的笔记分开计。正式切分只按时间或无时间段落执行，不计底层显式文本切点。旧移动边界回调只由 LegacyProjectReadHarness 消费。资料菜单只发起回收，恢复和永久清理由项目中心计。补录文稿说话人范围、文稿语言、人员同意与媒体控制。将两项清理、两项人员同意、七项地图服务设置或潜在位置外发、放弃草稿关闭列为受限。后两类按最高潜在影响保守规划，实际确认范围待实现时复核，不改变现有运行时。
- [首批夹具](../../../../src/db/desktop/agentParity.test.ts)和[调用追踪](../../../../src/db/desktop/cliTraces.test.ts)使用合成项目、真实分发与 SQLite，在同进程关闭会话并重开连接。正式人员表单走 participants.save，旧测试面板才直接调用 speakers.create。两条路径均读回未分配的目录记录。P2 只验证最小新增结果，不能代替完整人员表单、同意变更或新增并分配。机密身份以别名返回，联系方式和原名哨兵不可见。
- 反例运行 `node --test scripts/cli-baseline.test.mjs`。先审查未映射、重复结果和范围变化，再运行 `node scripts/audit-desktop-cli.mjs` 更新生成段，以 `--check` 复算。合同证据运行 `npm run check:desktop-history-coverage` 与 `npx vitest run src/db/desktop/{agentParity,cliTraces,historyCoverage}.test.ts src/desktop/cli`。
- macOS 定向 Electron 通过人员档案、资料导入与重开、写者 IPC 双向跳转和说话人轨道重开。转写页日志出现 ResizeObserver 通知未送达的未捕获错误，未改动产品代码。未逐任务人工操作或重跑双平台安装包。业务登记不代替逐项端到端验收。

重开证据按实际副作用核对。领域场景从矩阵的测试文件及分支查找，首批试点同时核对上述夹具。单纯读请求复查相同范围，临时会话状态按释放或失效核对，设备设置核对本机偏好，持久编辑核对关闭重开后的业务对象，文件交付另查目标文件及覆盖保护。测试索引不代表这些分支均已由 GUI 到 CLI 逐条跑通。

本轮运行 `npx vitest run src/db/desktop --maxWorkers=4 --testTimeout=60000`，首次出现六项超时。保持超时设置在防休眠环境重跑，1,922 项通过。仅 projectFlowSeed 依赖流程环境，已在定向 Electron 启动时运行通过。另跑 25 个文件的 661 项专项测试，含重复覆盖，不累加。针对导入、人员、关闭与恢复等宿主路径，参考 projectCreationHost、projectCenterHost、recentProjectsHost、projectClose 和 DesktopSettingsBackups 测试。未声称未执行分支已有进程重启证明。

### P1 发现协议

沿用 src/desktop/cli 的解析、语言字典、输出和退出码。能力描述从正式合同派生。首程聚合命令以现有实现为依据，未来读登记落地时迁入同一来源。发现只返回当前入口允许公开的描述，区分支持能力和项目当下能否执行。无项目上下文不得声称项目可写。未登记、内部及退役项不列出，不提供任意方法调用。

#### 已交付的协议 v1

```sh
jieyu capabilities --json
jieyu capabilities --domain project --json
jieyu schema cli.inspect --json
jieyu schema cli.diagnoseWrite --json
```

命令名在前。发现不带项目参数。省略 `--json` 时使用已保存语言或系统语言，错误只写 stderr。JSON 模式不读取语言文件，成功或错误均向 stdout 写一条 JSON，末尾一个换行，机器用途描述固定英文。输出没有最近项目、用户路径、实际日志内容和内部处理器名。应用层发现路径不初始化项目或联网。Electron 自身的系统诊断可能写入 stderr。

|稳定 ID|域|实际调用示例|副作用|
|---|---|---|---|
|cli.inspect|project|`jieyu inspect sample-project --json`|只返回格式版本、文稿数和录音数|
|cli.doctor|project|`jieyu doctor sample-project --json`|读取一致性检查报告|
|cli.diagnosePreview|diagnostics|`jieyu diagnose sample-project --json`|预览报告、系统信息和最近技术日志|
|cli.diagnoseWrite|diagnostics|`jieyu diagnose sample-project --out sample.json --json`|新建本地报告，预览对应 cli.diagnosePreview|
|cli.exportJym|exchange|`jieyu export sample-project --out sample.jym --json`|新建 JYM 文件|
|cli.exportJyt|exchange|`jieyu export sample-project --out sample.jyt --json`|新建 JYT 文件|

- `schemaVersion` 是协议版本，`revision` 是能力描述修订。列表的 `capabilities` 按 ID 排序，域与 ID 区分大小写。`entry=cli` 仅指 CLI 投影，`availability=requiresProject` 表示调用时仍须验证项目、版本和占用情况。上述六个 P1 结果无项目写入、会话撤销或业务回执。输出文件须位于项目目录外且不得覆盖。
- 详情的 `capability.inputSchema` 描述去掉传输选项后的对象，位置参数为 command、project，文件选项映射为 out。`outputSchema` 描述正常业务结果，二者为 JSON Schema Draft 7。`examples.argv` 可替换合成路径后按数组传参，勿拼接成 shell 文本。`examples.valid` 与 `examples.invalid` 是分支正反例。格式和参数通过不保证目标存在、锁可用或文件可安全发布。doctor、diagnose 也可在返回报告时退出 5。
- 新入口参数错误、未知域、未知能力分别返回 `usage`、`unknownDomain`、`unknownCapability`，退出 2。内部失败返回 `failed`，退出 1。JSON 附 `retryable: false` 和 `recovery`，不回显原始输入。旧四命令保留原始错误结构与退出码。
- [合同](../../../../src/db/desktop/operationContract.ts)只在概览与两种交换操作上声明投影。另三个结果属于没有对应 IPC 方法的一致性及诊断聚合。未声明项默认不可发现。未提供任意方法执行入口。正式方法授权不能由历史策略或命令名推导。[参数和结果](../../../../src/desktop/cli/resultSchemas.ts)用同一个 Zod 定义生成 Schema 并验证实际参数，零匹配或多匹配均拒绝。发布的输出定义经 Ajv 对真实命令结果和错误变体独立核对，未增加对用户项目的写入。
- P1 不新增 GUI 对等业务结果，P0 统计保持不变。字段位置随合同源文件更新。VAD 教程涉及的操作、按钮、步骤均未改变。没有对外发布指南。

#### P1 验收记录

- `npx vitest run src/desktop/cli src/db/desktop/{operationContract,readOnlyProject,projectDoctor}.test.ts electron/techLog{,.cleanup}.test.ts` 通过 53 项。真实子进程覆盖稳定顺序、未知域、内部 ID、参数伪造、双语分流及最近项目哨兵。历史门禁的 35 项测试含移除隐私或 Schema 断言时拒绝放行。
- 本地构建基于 a57caf013 加本轮未提交改动，VITE_ 环境变量为空。macOS arm64、Electron 44.10.0 临时签名包共调用 36 次，发现与详情 21 次，325～356 ms。持锁时发现仍成功，原库哈希与锁所有者不变，已有文件拒绝覆盖。打包 GUI 创建项目、菜单装卸命令通过。中英文 Electron 自动分段写入、撤销、重做、重开均通过。
- Windows 脚本已加入 PowerShell、CMD、无窗口启动器和同一打包断言。[76540f06f 双平台专项 CI](https://github.com/Abe-Junwei/Jieyu/actions/runs/52110027319) 已通过 P1.3 及 P2.4，两个平台各 76 项。

### P2 单项写与恢复

1. CLI 必须明确指定目标项目、操作 ID 与单个载荷，禁用最近项目推断。暂不支持批量、关联资料、创建并分配、修改角色和跨项目写。已打开或遗留锁一律返回占用，预演与提交之间不长期持锁。
2. 默认预演走只读连接，复用正式输入校验和编号规则，返回将创建的对象摘要、冲突、无会话撤销提示及确认所需基准。不得调用会自动建库、恢复或清理的打开流程。不要把姓名等敏感内容写进命令参数样例、日志或默认落盘计划。
3. 提交时取锁，核实项目身份和当前权限，先按原操作 ID、业务种类、项目、载荷核实持久回执。已提交只返回已验证结果，异载荷拒绝。无回执才检查本次确认与最新基准。事务中重验编号占用和依赖，预览过期要求重做。跨进程确认材料不得仅依赖调用方自报的预览字段。
4. 由 desktopCall.ts 的正式业务合同进入 speakerHistory.ts 的共享创建逻辑，保持 GUI 记历史路径。把会话记忆与持久写入分离，独立入口不伪造 sessionId。验证非空 operationId，创建、关联和回执同事务，失败全部回滚。若现有合同无法安全拆分或需要格式变更，先完成对应设计评审，禁止旁路。
5. 提交成功但传输失败，先以相同身份和载荷调核实入口。仅 committed、not-submitted、conflict 三态。读回失败或断线保留待核实状态，禁止更换 ID 自动重放。崩溃遗留锁沿用桌面恢复，CLI 不抢锁。所有路径释放自身连接与锁。

#### P2 调用与验收

```sh
jieyu capabilities --domain speakers --json
jieyu schema cli.speakerCreate --json
jieyu speakers.create "$project" --input "$request" --json
jieyu speakers.create "$project" --input "$request" --json --confirm "$confirmation"
jieyu speakers.create "$project" --input "$request" --json --verify
```

- [命令](../../../../src/desktop/cli/speakerCommand.ts)要求显式项目和 JSON 模式。inputSchema 对应调用方持有的 UTF-8 JSON 普通文件（至多 64 KiB），只接受唯一的 operationId、非空 name 和可选 code。请保护输入文件，避免在命令行、日志或版本库中留下姓名。示例中的 confirmation 取自本次预演，取消即停止。已提交的同一请求直接返回原结果。
- [执行](../../../../src/db/desktop/standaloneSpeaker.ts)在项目锁内核对目录、项目身份、库文件摘要、编号、请求和回执。首次预演在项目外的应用配置目录创建 32 字节随机签名密钥，不保存计划或姓名。确认有效五分钟，过期、换项目、换载荷或基准变化须重新预演。普通确认视为用户授权，有终端权限的 AI 同样能确认。无会话撤销，不授权 MCP、分配、批量或高风险动作。
- 退出 0 时区分 preview、committed 和 not-submitted。冲突退出 6，参数或确认错误退出 2，占用退出 3，项目无效退出 4，内部失败退出 1。结果不明时保留原请求并先用 --verify 核实。占锁或断线时保持待核实，不得自动换 ID 重放。
- [进程测试](../../../../src/desktop/cli/cli.process.test.ts)在提交后、响应前终止进程，重开核实同一人员及回执。[安装入口](../../../../scripts/test-packaged-cli-host.mjs)在隔离目录用真实命令提交，重启 GUI 经 preload 读回编号、未分配状态与原回执。macOS 本地和双平台专项均通过。独立复审发现异常 UTF-16 操作 ID 可能折叠，已拒绝孤立代理项并复审通过。范围仅为最小新增，暂不计入完整人员表单对等率。

### P3 六批查询的路径与研究文本

- 41 条只读命令对应 43 项业务结果。沿用项目锁、授权、作用范围、数据来源和分页协议。修正公开字段判断，无新增命令、写入、文件授权、会话或 MCP 资格。
- 项目和文稿标题、层和人员名称、材料术语、预设名称、语言与正字法、片段、笔记和标记点等研究文本共用[公开文本规则](../../../../src/db/desktop/formalText.ts)。保留 `/ŋ/`、`/ts/ contrasts`、`A / B` 等写法。按词边界拦截本地路径和文件 URI。成对斜杠与单级目录可能同形，常见系统根目录按路径处理。该规则不替代源字段白名单、同源敏感性检查和文件名校验。
- 文稿列表、元数据和概览遇到路径标题统一拒绝。资料和媒体仅公开有效显示名，文稿来源名不合格时隐藏整个来源。文件名及文稿命名预览仍禁用路径分隔符。资料目标和自定义引用搜索在计数、分页前排除仅命中隐藏字段的记录。其他输出校验失败不返回业务内容。
- [跨命令回归](../../../../src/desktop/cli/queryPrivacy.test.ts)覆盖桌面写入、重开、共享术语、预设翻页、引用和目标计数、受保护字段与数据库字节。[独立 Schema 校验](../../../../src/desktop/cli/formalQuery.test.ts)核对公开标题。[Electron 回归](../../../../tests/e2e-desktop/cli-query-privacy.spec.ts)在桌面重启后关闭项目，用独立 CLI 进程对照文稿列表、概览标题、材料术语、关联目标和预设列表，重复预览同一编号并核对数据库字节。

### P3 首批正式查询

从 76540f06f 起实施。沿用 [操作合同](../../../../src/db/desktop/operationContract.ts) 的 spec，补齐切片 4 首批读登记。只有显式登记、命令匹配且为 read 的分支进入 readQueries。发现、[参数及结果 Schema](../../../../src/desktop/cli/queryCommand.ts) 和执行共用这些登记。未登记的 GUI 读方法不能直接调用。

```sh
jieyu schema cli.manuscripts --json
jieyu manuscripts.list "$project" --limit 50 --json
jieyu layers.list "$project" --project-id "$pid" --manuscript "$mid" --json
jieyu units.list "$project" --manuscript "$mid" --layer "$lid" --json
jieyu speakers.list "$project" --json
jieyu speakers.list "$project" --manuscript "$mid" --json
```

- 首次从 source.projectId 取 pid，后续可用 --project-id 固定项目。mid 和 lid 分别取自文稿与层的 items[].id。其余 Schema ID 为 cli.layers、cli.units、cli.speakers。人读模式省略 --json。默认每页 50 条，允许 1–100。保留原命令、项目、范围和页大小，附 --cursor 和上页 nextCursor 继续，直到 nextCursor 为 null。total 为精确总量，totalExact 为真，truncated 表示有后页。
- [正式投影](../../../../src/db/desktop/formalRead.ts)沿用桌面顺序和可见性。只列有效文稿和所属层。关联层的 source.layerId 表示查询层，片段 layerId 表示来源层。保留原文和空时间，排除草稿。项目说话人和文稿成员分别计数，手工成员即使最后使用时间为空串仍保留。只给 ID、编号及允许展示的名称。
- [分页服务](../../../../src/db/desktop/formalPage.ts)每页重新取项目锁、只读打开、核对身份、授权、范围与字段，然后关闭释放。授权沿用本机显式路径及系统读权限，游标不授予权限。版本绑定规范路径、文件身份与修改时间、项目 ID、范围、顺序、授权、页大小和投影内容。当前每页重新读取范围内的桌面列表，分页限制输出量，大项目成本随范围增长。查询过期返回 staleCursor，退出 2，丢弃旧页重查。拒绝或过期均无业务内容。项目占用退出 3，不绕过锁。未开放 MCP、运行中转交或研究数据外发。
- 回归命令 `npx vitest run src/db/desktop/formalRead.test.ts src/desktop/cli`。合成项目经桌面写入并关闭，[真实 CLI 分页](../../../../src/desktop/cli/formalQuery.test.ts)与桌面逐 ID 和计数核对，原库字节及目录不变。验证权限撤销、机密姓名、电话和草稿哨兵、错误项目、跨文稿关联、游标失效及锁收尾。macOS 打包命令跨进程翻页，安装命令读取新增人员后重启 GUI 核对。
- P3 首批核销 manuscripts.list、layers.list、units.list、speakers.list、speakers.list/roster。校准前的历史口径从 6/259 提升到 11/259。P2 最小新增仍不等价于完整人员表单。存量查询与未来模块分别按下文推进。

### P3 第二批元数据与片段记录

在已关闭的项目上执行。先用首批列表确定文稿、层与片段 ID。下列命令均可附加 `--project-id` 核对项目身份。

```sh
jieyu project.get "$project" --json
jieyu project.metadata.get "$project" --json
jieyu manuscripts.metadata.get "$project" --manuscript "$m" --json
jieyu layers.metadata.get "$project" --manuscript "$m" --layer "$l" --json
jieyu units.record.get "$project" --manuscript "$m" --layer "$l" --unit "$u" --json
```

- 五项合同经能力发现公开输入输出 Schema。成功时沿用首批来源与版本字段，items 恰有一项，nextCursor 为空。拒绝分页参数、重复参数、越界和已删除对象。占锁或拒绝时不返回内容。
- 项目身份含标题和时间。项目与文稿返回说明、语言角色及版本，项目含语言显示设置，文稿含关系 ID 与允许披露的来源摘要。层返回定义、成员及宿主关系。片段按查询文本层定位，关联层另给出片段所属层，含已提交正文、语法判断、实际与目标形式及待复核区间。排除未保存草稿、人员标签、内部编辑状态、文件路径及任意自定义字段。
- [桌面对照](../../../../src/db/desktop/formalDetails.test.ts)覆盖写入后重开、跨文稿和受保护来源。[CLI 验收](../../../../src/desktop/cli/detailQuery.test.ts)核对发现、Schema、锁、错误与文件不变。第二批增加 5 项，累计 16/227，桌面 10/221，普通缺口 199 项，受限 12 项。

### P3 第三批人员、资料与田野查询

在关闭的项目上通过 `jieyu capabilities --json` 发现命令，再用 `jieyu schema cli.fieldwork --json` 等查看选项。举例：

```sh
jieyu participants.directory "$project" --group unassigned --json
jieyu participants.detail "$project" --participant "$person" --json
jieyu assets.catalog "$project" --kind audio --json
jieyu assets.get "$project" --asset "$asset" --json
jieyu assets.uses "$project" --asset "$asset" --json
jieyu assets.manuscriptAttachments "$project" --manuscript "$m" --json
jieyu assets.targets "$project" --kind manuscript --query "$term" --json
jieyu assets.reminders "$project" --json
jieyu fieldwork.read "$project" --kind manuscript --ids "$m,$other" --json
jieyu customFields.listDefinitions "$project" --json
jieyu customFields.searchReferences "$project" --definition "$definition" --query "$term" --json
```

- 人员按可见名称、编号、别名与分组筛选。受限身份仅返回目录投影，拒绝或撤回同意时不提供详情。公开详情按角色、语言、材料统计与证据区间裁剪，排除联系方式、原始身份字段、证明文件标识和哈希。
- 资料目录按类型和名称筛选。敏感原件与同源别名排除。只提供文件状态和公开元数据，不交付原件、路径及使用备注。关联目标限定项目、文稿和片段。回收提醒不标记已读。
- 田野按 manuscript 或 asset 同类批选，逗号分隔 ID。返回语言、关系、采集期及位置有无，排除精确位置。文稿附已保存数值、布尔、选项和有效引用，不返回任意文本和 URL。定义及引用限定已交付对象。不可见或失效引用不作可用结果。
- 详情只取单项，列表沿用首批分页。续页须重复原筛选条件，游标绑定条件和授权，响应来源不回显搜索词。覆盖仅针对上述可披露范围。第三批新增 11 项，累计 27/227，其中桌面 21/221，普通缺口 188 项，受限 12 项。
- [CLI 合同与游标](../../../../src/desktop/cli/filteredQuery.test.ts)、[人员](../../../../src/db/desktop/formalPeople.test.ts)、[资料](../../../../src/db/desktop/formalAssets.test.ts)和[田野](../../../../src/db/desktop/formalFields.test.ts)覆盖重开读回、脱敏、跨页和无写检查。打包脚本对缺失引用定义走拒绝分支，成功搜索另由合成项目验证。

### P3 第四批语言与正字法查询

先在已关闭的项目中查语言目录，取得项目内语言 ID。层和片段沿用首批列表的定位参数。可追加 `--project-id` 核对项目身份。列表支持分页，详情拒绝分页。示例使用单个语言 ID。

```sh
jieyu catalog.listLanguages "$project" --json
jieyu catalog.getLanguage "$project" --language "$lang" --json
jieyu orthographies.list "$project" --language "$lang" --json
jieyu bridges.list "$project" --json
jieyu metadata.languageUses "$project" --ids "$lang" --role object --manuscript "$m" --json
jieyu metadata.languageRemoval "$project" --ids "$lang" --json
jieyu layers.listLinks "$project" --manuscript "$m" --json
jieyu layers.listLanguageMembers "$project" --manuscript "$m" --layer "$l" --json
jieyu layers.conversionOptions "$project" --manuscript "$m" --layer "$l" --json
jieyu units.language.get "$project" --manuscript "$m" --layer "$l" --unit "$u" --json
```

- 语言按项目目录返回名称、谱系和代码。详情限已登记语言，排除地图、位置、观测记录、私有备注与自定义字段。正字法按语言列出，转换规则只提供生效且必填项齐全的表映射，排除草稿和样例。
- 两条 metadata 命令接受逗号分隔的语言 ID。languageUses 按 object 或 working 角色检查，省略角色时检查两者。项目范围与桌面一致，计数包括回收站内的引用。指定文稿时检查首个阻塞层。只为活跃对象提供定位 ID。languageRemoval 返回批量移除的影响、阻塞原因和能否替换，排除确认令牌与引用名称。两项均不更改角色或移除语言。
- 层查询返回宿主关联、语言成员、正字法与可选转换方向，不执行转换。片段按文本层检查文稿与宿主范围，返回默认语言及已保存的 UTF-16 区间，保留待确认状态和语言证据 ID，排除历史原文、未保存草稿与编辑基线。
- [CLI 端到端测试](../../../../src/desktop/cli/languageQuery.test.ts)核对十条命令的发现、Schema、分页、拒绝路径和数据库字节。[目录](../../../../src/db/desktop/formalCatalog.test.ts)、[移除影响](../../../../src/db/desktop/formalLanguageUses.test.ts)与[层和片段](../../../../src/db/desktop/formalLayerLanguages.test.ts)以重开后的桌面结果为准。第四批增加 10 项，累计 37/227，其中桌面 31/221，普通缺口 178 项，受限 12 项。

### P3 第五批笔记、标记点、媒体与口述录音

在关闭的项目中先用首批列表取得文稿、层和片段 ID。七项结果对应六条命令。片段和层内文本共用笔记入口，示例如下。

```sh
jieyu notes.list "$project" --manuscript "$m" --layer "$l" --unit "$u" --kind unit --json
jieyu notes.list "$project" --manuscript "$m" --layer "$l" --unit "$u" --kind body --json
jieyu points.list "$project" --manuscript "$m" --json
jieyu media.list "$project" --json
jieyu recordings.list "$project" --manuscript "$m" --layer "$audio" --json
jieyu recordings.listTargets "$project" --manuscript "$m" --layer "$audio" --json
jieyu recordings.planTranscription "$project" --manuscript "$m" --layer "$audio" --unit "$u" --target-layer "$target" --json
```

- 笔记默认按片段查询。body 按指定文本层已保存的文本标识过滤，关联层不会继承宿主层的文本笔记。仅列有效挂接，排除来源记录、已脱离笔记及未交付的标注对象。标记点按桌面时间顺序列出，可用 `--layer` 限定标记层。
- 媒体只列有公开显示名的有效项目媒体，含时长与创建时间。口述录音按音频层查询，返回录音、片段及宿主层标识。排除受保护的同源文件，不返回本机路径、文件标识、摘要和音频内容。
- 选择目标列表中的层 ID 后查询单个转写计划。write、create、choose 分别表示可写入已有片段、需要新建片段、需要从多个候选中选择。只报告计划，不调用识别模型、不写入草稿或片段。草稿冲突、无可见录音或跨文稿请求拒绝。其余五条命令按首批协议分页。
- [CLI 验收](../../../../src/desktop/cli/mediaQuery.test.ts)和[打包脚本](../../../../scripts/test-packaged-cli.mjs)共用[合成数据](../../../../src/test/desktopCliMediaFixture.ts)。桌面写入后关闭重开，对照[笔记与标记点](../../../../src/db/desktop/formalNotes.test.ts)、[活动媒体](../../../../src/db/desktop/formalMedia.test.ts)和[口述录音](../../../../src/db/desktop/formalRecordings.test.ts)，核对项目文件不变。第五批增加 7 项，累计 44/227，其中桌面 38/221，普通缺口 171 项，受限 12 项。

### P3 第六批材料术语、命名与项目概览

```sh
jieyu material.options PROJECT --kind manuscript --id MANUSCRIPT --json
jieyu naming.list PROJECT --json
jieyu naming.preview PROJECT --preset PRESET --filename Test.PNG --description Hello --json
jieyu naming.previewManuscript PROJECT --name Test --json
jieyu project.overview PROJECT --json
```

- [材料选项](../../../../src/db/desktop/formalMaterial.test.ts)按 manuscript 或 asset 与 ID 查询术语、时间线角色和来源人员。受保护资产禁止直查，关联文稿隐藏该来源并报告 sourceError。
- [命名](../../../../src/db/desktop/formalNaming.test.ts)仅预设列表分页。规则试算用单一文件名替代桌面临时候选，共用扩展名、冲突及编号逻辑，不打开文件或占用编号。文稿预览可传 --asset、--name 或两者，拒绝受保护来源。文件导入与临时候选仍独立管理。
- [完整概览](../../../../src/db/desktop/formalOverview.test.ts)保留项目、文稿、进度、录音统计、内容计数和语言目录，仅显示录音可用性，省略录音标识、原始文件名与桌面快照摘要。inspect 仍只交付汇总计数。
- [CLI 验收](../../../../src/desktop/cli/presetQuery.test.ts)覆盖桌面会话重开、Schema、项目身份、占锁、重复预览与原库字节不变。[打包脚本](../../../../scripts/test-packaged-cli.mjs)验证同组命令。第六批增加 5 项，P3 共 43 项，累计 49/227，其中桌面 43/221，普通缺口 166 项，受限 12 项。

### 高风险路径与延期边界

在入口、业务分支与组合请求处按实际影响判级。永久清理、覆盖恢复、授权变更、研究数据外发必须由可信桌面单独确认。普通终端确认不足，拒绝或无宿主时零副作用。首程本地新文件导出不等于外发。P2 仅开放逐项验收的普通写和有明确目标集合的批量操作。高风险审批 UI、MCP 和通用批量执行不在本阶段范围。P0–P3 不改变现有用户数据格式和 1e 四条命令。

### 交付范围校准

以桌面主线 b9fe34c2a 和本地 P3 提交 e827d5c25 为依据。对照[桌面路由](../../../../src/DesktopApp.tsx)、[默认开关](../../../../src/ai/config/featureFlags.ts)、[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)和用户确定的交付边界。标注、词典和语料有页面或基础处理链，完整业务尚待所属切片。按任务结果而非模块前缀归类，未改变运行权限。以下是当时的本地代码验收基线。后续 Windows 原生安装包回归见[验收记录](tasks.md#存量补齐)。

|归属|待随模块交付的现有线索|仍保留的当前任务举例|
|---|---|---|
|切片 2 标注与分析|9 项分析与候选操作，6 项词、语素和分析节点笔记|片段笔记、层内文本笔记、时间标记点、已交付的视频逐帧定位|
|切片 3 词典|9 项词典操作，4 项词条附件，2 项宿主筛选与另存|项目资料库、文稿附件、已使用的字段定义和引用选择|
|切片 4 语料|语料检索和从命中定位到文稿片段|当前文稿片段筛选、首批正式列表查询|

首批后的校准只调整分母。407 条记录保持完整，32 条待随模块交付，148 条归并与排除。原 259 项减去 32 项得 227 项，含 11 项已核实、204 项普通缺口、12 项受限待验。桌面任务单算 5/221，首程另有 6 项。研究笔记、未来模型与专业字段等尚无独立正式任务的内容不估算数量，开发时从实际结果拆分。当前未逐项重跑 227 个业务流程。

在 [领域任务](../../../../scripts/cli-results.mjs) 与 [宿主任务](../../../../scripts/cli-host.json) 用 slice2、slice3、slice4 标明交付归属。它们对应产品路线图的切片，区别于 CLI 实施批次 P2、P3、P4。正式开发时先复核原始线索和风险分支，再在同一切片补齐统一合同、CLI、Agent 发现调用及核实测试，更新分组与分母。已交付但未通过对等验收的结果如实列缺口，不得留在未来栏。每次重算需复核分子、分母变化原因。完整技术清单继续保留未交付处理器和历史义务。

### 存量补齐第一批

- `creation.catalog`（`cli.creationCatalog`）复用随安装包交付的语言目录，不接受项目、数据根目录或网络参数。指定 `--query`、`--locale`，每页 40 条，重复条件并用 `--offset` 接续 nextOffset。候选及正字法 ID 仅供建库草案使用。
- `workspace.filterSegments`（`cli.filterSegments`）复用桌面筛选、笔记锚点和分组顺序。显式项目路径与 `--manuscript` 必填，支持正文、层、说话人、受话人、确定性和笔记状态。多值用逗号分隔，未分配用 @none，听众可用 @everyone 或 @unknown。只检索已保存且可披露的正文，仅返回定位、时间与计数。结果顶层 total 为全部命中行数，hitCount 和 totalCount 按桌面规则折算，在每页和零命中时均返回，保留原逐行计数。按说话人或受话人筛选时父子片段共用计数身份。身份不符拒绝，忙碌不绕锁，过期游标重新查询。
- 两项均只允许本机 CLI，无网络、项目写入、撤销或回执。通过 capabilities 和 schema 获取参数、错误及重试方式。验收见 [查询回归](../../../../src/desktop/cli/hostQuery.test.ts) 和 [安装命令](../../../../scripts/test-packaged-cli.mjs)。累计 51/227，桌面 45/221，普通缺口 164，受限 12。

### 存量补齐第二批

本批 6 项仅限本机 CLI，不授予助手、MCP 或运行中转交权限。按 `capabilities --json` 的 ID 调用 `schema` 获取输入、输出、参数示例和错误恢复。累计 57/227，桌面 51/221，普通缺口 158，受限 12，另有 32 项随模块交付。

|任务|命令及发现 ID|许可与核实|
|---|---|---|
|普通人员新增 `participants.save#create`|`participants.create` · `cli.participantCreate`|明确项目路径，`--input` 指向 JSON 普通文件。请求含 projectId、operationId、fields，可选项目角色、自定义角色、语言履历和自定义字段。只新增，默认预演。确认绑定 5 分钟内的同一请求、目录、库快照和编号。拒绝证据、同意、权限、分配、编辑与删除。|
|底图与地名摘要|`map.basemapSummary` · `cli.basemapSummary`、`map.providerSummary` · `cli.providerSummary`|必须给 `--device --json`。仅披露设备持久配置的服务类型或默认类型，未取得则为 null。不返回地址、模板、密钥或凭证。不访问网络，不读取其他进程的临时配置。|
|最近项目|`recent.list` · `cli.recentProjects`|显式指定已登记范围，按设备最近顺序返回项目 ID 和时间。不返回标题和路径。|
|回收站|`center.recycle` · `cli.recycle`|仅已登记的文稿、录音、资料回收项，文稿和资料保留 ID，录音仅返回种类和保留期限。排除身份证明、同意材料、保密协议及同源资料。隐藏标题、文件名与本机路径。|
|备份|`center.backups` · `cli.backups`|按项目核实每日及来源对齐前备份，只给备份 ID、种类、时间和部分失败状态。不返回备份路径、打开凭证或任何恢复权限。|

- 三项项目清单均要求 `--json` 和 1 至 20 对 `--project <目录> --project-id <身份>`。以登记时保存的真实目录为准，允许同一目录的别名，按真实目录去重。加锁后再次核实目录和项目身份，拒绝重定向、重复、未登记或身份不符的范围。独立只读加锁，忙碌或不可用仅回传请求序号和状态，不能解释为空项目。无迁移、自动登记或项目写入。
- 语言履历记录 ID 与所引用语言 ID 使用 Unicode 字母、数字、组合标记、其他符号及点、下划线和连字符，排除单独的点与双点。历史异常标识的履历行不投影，原库不改。公开文本按空白和中英文标点识别本机路径、文件 URI，筛选先排除含路径的正文再计算命中和分页，保留 /ŋ/、/ts/ 和 A / B。
- 新增人员的姓名、化名、手工编号、新角色和外部语言名按公开文本校验。语言关系、频率、总体熟练度和听说读写复用桌面新建选项。历史未知选项可读，历史路径字段在查询与匹配前置空，不回填真实姓名。联系方式与地址仍可保存，正式查询不返回。
- 人员写入走桌面校验与保存逻辑，预演不消耗编号，配置目录仅复用或生成确认密钥。显式 `--confirm` 成功后返回人员 ID，不返回联系方式、语言背景和备注。独立写不进入会话撤销。中断后持原请求 `--verify` 核实事务回执，人员和说话人新增的只读核实使用 `verifyInputSchema` 兼容旧请求，不放宽预演或确认，同 ID 异载荷冲突，禁止盲目重写。
- 回归见 [人员](../../../../src/desktop/cli/participantCreate.test.ts)、[进程中断](../../../../src/desktop/cli/cli.process.test.ts)、[设备与跨项目](../../../../src/desktop/cli/deviceQuery.test.ts) 和 [真实安装命令](../../../../scripts/test-packaged-cli-host.mjs)。

### 存量补齐第三批

项目关闭后按文稿核对三项状态。用 `layers.listLaneLocks` 读取有效层的轨道锁，`units.previewFrameEdges` 读取指定片段在给定毫秒处能否设置起止边界，`manuscripts.readSourceAlignment` 先返回对齐信息，再分页返回活动片段与标记点。没有待对齐记录时返回空集，敏感来源拒绝读取。三者均不控制播放器。

`layers.previewConversion` 沿用桌面正字法转换校验和差异计算。指定文稿、层、新层名、目标语言和正字法，可选字段值。按同一修订返回差异行与全量统计，遇到不可公开的正文拒绝整次预览。见[文稿查询](../../../../src/desktop/cli/workspaceQuery.test.ts)和[转换预览](../../../../src/desktop/cli/conversionCommand.test.ts)。

### 存量补齐第四批

独立写限已关闭项目。请求含项目身份和操作 ID，默认只预演，五分钟内使用同一请求及 `--confirm` 确认。持锁核对库快照，业务写和回执同事务。响应中断用原请求 `--verify` 核实，重复提交不重复落库，异载荷或目标不符返回冲突。独立写无会话撤销，未开放 MCP 直写。

- [标记点](../../../../src/desktop/cli/pointWrite.test.ts)支持创建、移动、修改标签。检查点层、时长、占用、对齐状态及公开文本。
- [笔记](../../../../src/desktop/cli/noteWrite.test.ts)支持活动片段和已有正文上的创建与更新。校验宿主、人员限制和必填字段，不新增正文或开放分析节点。批量任务另计。
- [命名与层](../../../../src/desktop/cli/namingWrite.test.ts)支持命名预设创建、带修订的更新和多语言层重命名，检查已用编号和历史前缀。删除和启停均未开放。

### 存量补齐第五批

[片段处理状态](../../../../src/desktop/cli/unitFlagsWrite.test.ts)沿用第四批的确认、独占锁及同事务回执。单条和批量跳过处理指定同一宿主层，确定性另指定文本层。按请求顺序预演每个片段的原值、新值、是否变化和是否创建空正文。遇到重复 ID、跨层、待对齐、未处理草稿或人员限制时整批拒绝。提交后只返回片段 ID，原请求核实历史回执，新操作 ID 预演可复查现值。只更新有变化的片段，未变化项保留在核实结果中。

### 第三至五批验收与后续边界

以 24c948e49 为基线。三批新增 14 条命令、15 个业务结果，命名预设创建与更新共用同一命令。覆盖率包括本地实库已验证结果，Windows 安装状态另见[任务表](tasks.md#存量补齐)。

- macOS ARM64 应用包的[跨进程验收](../../../../scripts/test-packaged-cli.mjs)对合成项目副本执行十一项独立写。逐项预演、确认、核实回执，再用新进程查询或重新预演核对现值。原项目库摘要不变。另用包内命令重跑非空对齐分页、转换差异、两片段跳过处理与译文确定性。译文重开读回使用指定文本层，默认宿主正文与未变项的更新时间不变。
- 桌面会话及 Node 实库回归覆盖回执故障整批回滚、响应丢失后按原请求重试、重复目标和跨层拒绝。持久化独立审查通过。会话历史仍由桌面执行，CLI 不启动隐藏编辑会话。

### 存量补齐第六批

仅在关闭项目上开放以下三项 CLI 独立写，沿用第四批的默认预演、确认、操作 ID、回执核实和无会话撤销合同。校验活动文本层和片段、说话人及受话人限制、待对齐状态和文本／时间草稿。失败不写项目，提交只回传目标身份和状态。未向 MCP 或内置助手新增权限。

1. [片段记录](../../../../src/desktop/cli/recordWrite.test.ts)用 `units.record.get` 取得记录原值，`units.record.update` 校验基线后更新语法判断、实际形式或目标形式。形式区间另核文本 ID 和修订。预演报告前后值及是否新建空正文，若处理共享标记会影响别的正文则拒绝。记录、区间、回执一起提交或回滚。
2. [文本语言](../../../../src/desktop/cli/languageWrite.test.ts)用 `units.language.get` 取得文本 ID、修订和已保存区间，`units.language.mark` 按 UTF-16 偏移校验字素边界和语言成员。语言 ID 为空值时清除选区标记。预演列受影响区间、拆分结果及证据数，不返回历史证据正文。CLI 按原选区请求核实，不混用桌面完整编辑基线的回执。
3. [来源范围复核](../../../../src/desktop/cli/rangeReviewWrite.test.ts)用 `units.clearSourceRangeReview` 预演单个片段的时间和待核状态。确认后仅解除该标记，保留正文、确定性和时间。用新操作 ID 再次预演读取现值，原 ID 用于核实提交。

本地验收使用合成项目。三项写入的独立持久化审查通过。13 个专项用例包含 3 个进程内注入回执故障的回滚用例，另 10 个用例还以 macOS ARM64 应用包命令替代进程内入口复跑，通过桌面会话重开核对结果。Windows 结果见[任务表](tasks.md#存量补齐)。

### 存量补齐第七批

仅对关闭的项目开放九项独立写。默认预演，确认时重新核对操作和目标。业务变更与回执同事务，重试用原操作 ID 核实。沿用第四批的无会话撤销合同，不增加 MCP 或内置助手权限。

1. [基本信息](../../../../src/desktop/cli/metadataWrite.test.ts)限项目和文稿的标题、描述，以及层的数据类别和分隔符。项目和文稿核对修订，文稿另核生命周期，层用查询返回的 `editRevision` 校验。语言成员、人员和层结构不在本批范围。
2. [正字法和转换规则](../../../../src/desktop/cli/catalogWrite.test.ts)允许创建和编辑自建正字法、生效的表映射规则。校验端点、定义修订、必填字段和已有样例，预演不回显样例和自定义字段值。拒绝删除、草稿规则及破坏既有样例的规范化变更。
3. [资料](../../../../src/desktop/cli/assetWrite.test.ts)允许关联到活动的普通文稿或设置资料语言。核对文件摘要、敏感状态和修订。直接文本文稿关联会改变云处理许可，暂不开放。词条关联用途、共享信息、人员和同意另计。

独立持久化审查通过。在合成项目上核对预演、确认、回执故障回滚、桌面会话重开读回和过期请求拒绝。替换资料文件后原确认失败，库文件字节不变且没有回执。直接文本文稿关联被拒，重开后云处理许可仍为原值。13 个专项用例中，3 个进程内注入回执故障，另 10 个用例以本地未签名 macOS ARM64 应用包内的 CLI 复跑通过。Windows 结果见[任务表](tasks.md#存量补齐)。

### 存量补齐第八批

七项结果沿用关闭项目后的 CLI 独立写合同。需要项目 ID 和操作 ID，默认预演，确认时复核，原请求可核实回执。不写入桌面会话撤销栈，不增加转交、内置助手或 MCP 权限。

1. [回收提醒](../../../../src/desktop/cli/reminderWrite.test.ts)按 [ADR-0163](../../../adr/0163-project-asset-trash-retention.md) 执行。`assets.reminders` 只读返回资料 ID、原期限、已阅时间、修订和生命周期。用户已阅后以 `acknowledged: true` 调用 `assets.reminder`，预演显示是否开始七天等待。拒绝敏感、未到提醒期、已恢复和生命周期过期的请求。首次确认才记录时间，重复确认不改时间。此操作不清理文件，不授权主动清除。清理条件见[边界测试](../../../../src/db/desktop/projectAssetPurge.test.ts)。
2. [资料共享信息与参与人员](../../../../src/desktop/cli/assetWrite.test.ts)沿用 `assets.patch` 和原发现 ID。每次选一类修改，支持显示名、描述、采集时间或既有人员和术语关系。预演显示关联数、变更摘要与人员增减计数，隐藏描述原文和人员身份。新旧名单均检查访问限制和同意状态。不允许更改共享许可、访问授权、同意、位置或创建人员和术语。
3. [笔记](../../../../src/desktop/cli/textNotesWrite.test.ts)通过 `notes.editUnits` 批量添加片段笔记、单条或批量添加层内文本笔记，或更新一条层内文本笔记。预演逐项说明是否创建空正文，按输入顺序返回笔记 ID。拒绝混层、重复目标、未保存草稿、受限人员和删除。空正文、笔记和回执同事务提交或回滚。

独立持久化审查通过。桌面会话重开读回首次已阅时间和原期限、两个文稿关联的资料信息与人员、笔记和空正文。回执故障测试核对原库字节和未提交状态。本地未签名 macOS ARM64 应用包内 CLI 复跑 13 项，另 3 项在进程内注入故障。合成资料在 CLI 确认后，桌面会话重开调用自动清理，七天前一毫秒保留，满七天移入模拟回收站，重开后记录消失且移走的文件内容一致。Windows 结果见[任务表](tasks.md#存量补齐)。

### 存量补齐第九批

本批六项沿用关闭项目后的 CLI 独立写合同，使用项目 ID、操作 ID 和显式确认，预演不写项目，提交重验。同事务保存回执，原请求用 `--verify` 核实。无会话撤销，不授予转交、助手或 MCP 权限。

1. [轨道锁](../../../../src/desktop/cli/laneWrite.test.ts)采用显式指定方案。`layers.replaceLaneLocks` 指定文稿、层、说话人和从零开始的 `laneIndex`。时间轴按最大行号分配空间，CLI 写入限 0 至 1023。`layers.clearLaneLocks` 只解除指定说话人的锁。两者都仅允许活动的时间对齐转写层。预演显示目标原行、新行与保留数量，拒绝整层替换、占用行和受限人员。回执绑定单人请求，重试不重新应用旧布局。
2. [创建层](../../../../src/desktop/cli/layerCreateWrite.test.ts)通过 `layers.create` 追加转写、翻译、正字法或标记点层。文本层沿用文稿的对象或工作语言，正字法层要求一个同语言转写宿主。核对重复键和必填非引用字段，不回显字段值。
3. [层依附和顺序](../../../../src/desktop/cli/hostsWrite.test.ts)通过 `layers.setHosts` 设置宿主和首选宿主，`layers.place` 在现有同级中排序，`layers.clearHosts` 仅将旧版带依附的时间对齐转写层移回根层。拒绝跨文稿、无效目标和导致正文或草稿失去宿主的变更。

独立持久化审查通过。合成项目写入后重开桌面会话读回语言成员、层关联、顺序和轨道锁。预演后桌面占用目标行，旧确认失效，原库字节不变。回执写入故障时业务一同回滚。13 项专项用例中，10 项以本地未签名 macOS ARM64 应用包内的 CLI 复跑通过，3 项在进程内注入故障。Windows 结果见[任务表](tasks.md#存量补齐)。

### 第九批后的依赖

普通缺口分为 68 项 P4、18 项 P5 和 32 项宿主任务。另有 32 项随业务模块交付，不计入普通缺口。

[正文保存](../../../../src/db/desktop/desktopCall.ts)另有草稿依据、口述来源和专门的保存核实。运行中转交依赖切片 4 的写者身份与会话版本，禁止绕过已打开项目。文件操作和覆盖恢复继续遵守 P5 与独立确认合同。

## CLI Native 同步审计

以 c585183c8 为基线，逐项结果、桌面入口线索与测试文件沿用下方[已验收表](#已验收)。[运行时核对](../../../../src/desktop/cli/deliveryParity.test.ts)用 runCli 解析发现与详情，核对业务身份、命令、域、输入正反例、输出结构可编译性与入口资格。矩阵仅供测试，不参与授权。97 项对应 89 个公开 ID，另外一个 cli.speakerCreate 仅提供单个说话人路径。命令名也可能有多个结果，不能用命令计数推算覆盖。

|结果组|数量|已核对路径及风险|
|---|---:|---|
|P3 项目查询|47|逐项核对 desktopOperations.query 与公开 ID。notes.list 的片段与正文、speakers.list 的目录与成员靠参数区分。需保护筛选、分页和脱敏投影。|
|P2 项目写入|37|逐项核对 standaloneWrite 的方法、预演、操作 ID 与回执。participants.save#create 只匹配 participants.create。assets.patch 三类、notes.editUnits 四类、naming.edit 两类分别保留。逐次对照预演和实际影响对象。|
|宿主及筛选|7|建库目录、最近项目、回收、备份、两种地图摘要与片段筛选独立核对。设备数据和当前视图不能从项目操作推断。|
|首程独有或局部结果|6|inspect、doctor、两种 diagnose、两种 export 以公开 ID 区分。诊断及导出需独立验证文件和脱敏。|

已有 CLI 域回归 31 文件 148 项通过。合同检查覆盖 97 行，不代表逐项重新操作了 Electron。已定位层依附与片段状态的字段重复声明，层依附的桌面和独立入口都调用 setLayerHosts，但预演和目标验证仍需对照。新增风险分支用独立预期验证，避免两端同错。按入口和风险渐进复核，不统一开放内部字段。

### 字段与重开对照

[输入检查](../../../../src/desktop/cli/inputParity.test.ts)对照 45 个查询和 32 个写入的 check 返回类型与公开 inputSchema。忽略调用方不能指定的三个视图保护字段，单独处理 CLI 包装参数。初始 39 项存在顶层名称差异，逐方法记在测试内，不能据此开放内部字段。例如层锁对外只操作一个说话人，人员只新增，标记点 ID 由程序生成。30 个通用写入的正反例另经 checkedEdit 解析。此检查不证明嵌套字段、默认值、组合副作用或 UI 隐含状态相等。修改快照前逐项核对差异和新增场景。

[进程对照](../../../../src/desktop/cli/reopenParity.test.ts)使用关闭后的合成项目副本。确定性和标记点移动取桌面控制器请求，层依附取桌面客户端请求，独立 Node 子进程执行 CLI 预演、确认、核实。分别重开桌面会话，断言目标和旁观片段、标记时间与标签、首选宿主与关联类型，比较层列表顺序。此层不模拟 Electron 点击或安装包启动。

#### 顶层差异复核索引

按优先核实的问题归类，每个方法只计一次。右列列出复查条件，不能从字段同名或缺失推断业务等价或缺陷。

|复核问题|方法|变更时重点验证|
|---|---|---|
|身份与范围参数转换（9）|catalog.getLanguage、layers.conversionOptions、layers.listLanguageMembers、layers.metadata.get、manuscripts.metadata.get、participants.detail、project.metadata.get、units.language.get、units.previewFrameEdges|同一目标，跨文稿拒绝，帧边界时间单位和舍入|
|查询选项与结果投影（12）|assets.catalog、assets.targets、customFields.searchReferences、layers.previewConversion、metadata.languageUses、naming.preview、notes.list、participants.directory、recordings.list、recordings.listTargets、recordings.planTranscription、units.list|包含与排除对象、翻页连续性、已删除对象、路径及人员隐私|
|修订依据与正文（5）|layers.metadata.update、project.metadata.update、units.language.mark、units.record.get、units.record.update|过期预演不写，重开核对正文与关联表单。项目与文稿的代际条件分开看|
|目标限定与确认（6）|assets.reminder、layers.clearLaneLocks、layers.replaceLaneLocks、units.setCertainty、units.setManySkipProcessing、units.setSkipProcessing|确认不能省略，层范围有效，未选说话人和旁观片段不变|
|受控写入投影（7）|assets.link、layers.create、layers.setHosts、notes.create、orthographies.update、participants.save、points.create|区分外部允许的子集、自动生成字段和领域内部选项。如 LayerHostsSet 类型含 linkTypes，桌面 checkLayerHostsSet 也不接受此键，不能据此给 CLI 加参数|

### 共享请求第一批

[共享字段](../../../../src/db/desktop/sharedEditInputs.ts)用于桌面输入键、客户端类型与公开写入 Schema。桌面仍负责原有归一化和跨字段校验，CLI 在边界限制标识符与文本。创建标记点由程序生成 ID，片段的目标层限定和视图凭据不混入共享请求。公开示例必须填齐共享可选字段，经 JSON 和真实写入适配器往返，与预期请求比较，拒绝注入视图凭据。

|业务范围|共享写入|两个项目分别重开后的独立预期|
|---|---|---|
|片段状态|units.setSkipProcessing、setManySkipProcessing、setCertainty|单个与批量目标均跳过，确定性只改目标，其他文稿不变|
|层关系|layers.setHosts、clearHosts、place|首选依附和类型正确，旧关系解除，根层顺序与预期一致|
|标记点|points.create、move、updateLabel|新点的时间和标签正确，旧点稳定 ID 和未修改字段保留|

### 多结果写入与字段转换

[业务分支反例](../../../../src/desktop/cli/deliveryParity.test.ts)按已验收 ID 逐项构造资料语言、共享信息、人员名册，片段批注、单正文、多正文、更新笔记，以及创建、更新命名预设。每项经公开 Schema、独立适配器与桌面校验器比对。名册写入在适配后补空的 newPeople、newTerms，外部不得传入。笔记及命名删除分支继续拒绝。

[示例往返](../../../../src/desktop/cli/inputParity.test.ts)对 30 个通用写入示例断言完整解析结果。22 项原样保留业务字段。另 8 项分别校验三项片段状态的层限定、资料提醒确认、资料关联信息默认值、两项转换桥样例默认值、层元数据修订依据改名。此处覆盖给定示例和分支，不替代并发冲突、保存与恢复测试。

增量顺序按风险选取。继续处理元数据并发与读侧投影，文件及宿主按独立验收路径推进。已有共用实现优先补反例，出现重复业务规则再提取。不能用全量快照替代业务断言。

## 能力矩阵

<!-- cli-audit:start -->

### P0 业务结果基线

正式图形界面任务中，具备完整同结果 CLI 证据的有 91/221（41.18%）。首程命令的独有或局部结果单列在 cli 域。下表合计为桌面产品全部入口的可程序化率。inspect 只读数量，不能顶替完整仪表盘。旧交换面板不算正式图形入口。

以 e827d5c25 校准。分子只计有 CLI 对等验收证据的结果。分母为已验收、普通缺口和受限待验之和。待随模块交付、归并与排除均不进分母，无当前任务的域显示 —。场景或通道未映射、同名结果重复或纳入任务缺少入口线索时审计失败，不发布新比率。归并与排除列按证据条目计。

|域|已验收|应覆盖|普通缺口|受限待验|待随模块交付|归并与排除|未映射|覆盖率|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|alignment|0|1|1|0|0|1|0|0.00%|
|analysis|0|0|0|0|9|4|0|—|
|assets|11|22|11|0|0|9|0|50.00%|
|attachments|0|0|0|0|4|1|0|—|
|bibliography|0|0|0|0|0|2|0|—|
|bridges|3|3|0|0|0|1|0|100.00%|
|catalog|2|6|4|0|0|4|0|33.33%|
|center|2|10|6|2|0|0|0|20.00%|
|cli|6|6|0|0|0|0|0|100.00%|
|conversations|0|0|0|0|0|4|0|—|
|corpus|0|0|0|0|1|0|0|—|
|creation|1|6|5|0|0|1|0|16.67%|
|customFields|2|2|0|0|0|18|0|100.00%|
|deletion|0|0|0|0|0|1|0|—|
|exchange|0|0|0|0|0|8|0|—|
|fieldwork|1|4|3|0|0|0|0|25.00%|
|files|0|0|0|0|0|3|0|—|
|help|0|0|0|0|0|1|0|—|
|history|0|5|5|0|0|3|0|0.00%|
|imports|0|0|0|0|0|1|0|—|
|layers|15|18|3|0|0|8|0|83.33%|
|lexicon|0|0|0|0|9|2|0|—|
|manuscripts|4|15|11|0|0|11|0|26.67%|
|map|2|9|0|7|0|0|0|22.22%|
|material|1|1|0|0|0|0|0|100.00%|
|materialTerms|0|1|1|0|0|0|0|0.00%|
|media|1|7|6|0|0|9|0|14.29%|
|messages|0|0|0|0|0|4|0|—|
|metadata|2|2|0|0|0|0|0|100.00%|
|model|0|0|0|0|0|1|0|—|
|modelRuns|0|0|0|0|0|11|0|—|
|naming|5|7|2|0|0|0|0|71.43%|
|notes|8|10|2|0|6|2|0|80.00%|
|orthographies|3|3|0|0|0|0|0|100.00%|
|participants|3|9|4|2|0|0|0|33.33%|
|points|4|5|1|0|0|1|0|80.00%|
|project|4|7|3|0|0|0|0|57.14%|
|recent|1|4|3|0|0|1|0|25.00%|
|recordings|3|9|6|0|0|0|0|33.33%|
|references|0|0|0|0|0|1|0|—|
|session|0|6|5|1|0|4|0|0.00%|
|settings|0|6|6|0|0|2|0|0.00%|
|skeleton|0|0|0|0|0|1|0|—|
|sources|0|0|0|0|0|3|0|—|
|speakers|2|8|6|0|0|3|0|25.00%|
|storage|0|0|0|0|0|1|0|—|
|units|10|34|24|0|0|19|0|29.41%|
|video|0|0|0|0|0|2|0|—|
|workspace|1|1|0|0|3|0|0|100.00%|
|合计|97|227|118|12|32|148|0|42.73%|

任务 ID 的 # 表示历史场景，/ 表示同一合同下额外核对的界面结果。渲染进程位置仅为入口线索，按方法回查下方合同、处理链与测试。P2 允许单个说话人和完整普通人员独立新增，以及标记点新增、移动和改标签，片段笔记及命名预设创建与更新、层重命名，以及单条和批量跳过处理、片段文本确定性、片段记录、文本语言标记和解除来源范围待核标记。另支持项目和文稿基本信息、层元数据、自建正字法与生效表映射的创建和更新、资料关联、语言、共享信息、人员和回收提醒已阅确认，以及批量片段和层内文本笔记、单条文本笔记更新。层支持创建、同级排序、设置和解除依附、按说话人设置和解除轨道锁。P3 首批开放文稿、层、片段、说话人目录与成员，第二批开放项目身份、项目／文稿／层元数据和片段记录，第三批开放人员、资料、田野记录和自定义字段查询，第四批开放语言、正字法、转换方案和层关联查询，第五批开放片段与文本笔记、时间标记点、媒体和口述录音查询，第六批开放材料术语、命名预设与预览、项目完整概览。第七批开放轨道锁、帧边界、来源对齐与转换预览。补齐安装目录候选和文稿片段筛选。另验收设备连接摘要、最近项目、回收站与备份查询。同意和证明分支另计。

#### 已验收

|ID|业务结果或归并原因|依据与依赖|
|---|---|---|
|layers.previewConversion|预览转换差异|P3 · src/desktop/cli/conversionCommand.test.ts · src/pages/conversionReview.ts:39 · page · desktop:call · historyCoverage.conversion.ts|
|manuscripts.readSourceAlignment|查看原始材料对齐进度|P3 · src/desktop/cli/workspaceQuery.test.ts · src/pages/useDesktopSourceAlignment.ts:56 · pending · desktop:call · historyCoverage.alignment.ts|
|units.previewFrameEdges|预览视频帧边界|P3 · src/desktop/cli/workspaceQuery.test.ts · src/pages/useDesktopVideoFrameEdit.ts:144 · inside · desktop:call · historyCoverage.previews.ts|
|layers.listLaneLocks|查看轨道锁定|P3 · src/desktop/cli/workspaceQuery.test.ts · src/pages/useDesktopTranscriptionLaneController.ts:87、src/pages/useDesktopTranscriptionLaneController.ts:204 · speaker · desktop:call · historyCoverage.layerQueries.ts|
|assets.catalog|浏览和按类型筛选资料目录|P3 · src/desktop/cli/filteredQuery.test.ts · src/pages/DesktopTranscriptInfo.tsx:29、src/pages/useDesktopAssetImportPicker.ts:89、src/pages/useDesktopProjectAssetsController.ts:25 · linked · desktop:call · historyCoverage.assets.ts|
|assets.get|查看资料详情|P3 · src/desktop/cli/filteredQuery.test.ts · src/pages/desktopAssetFormSubmit.ts:147、src/pages/useDesktopAssetAssociationController.ts:129、src/pages/useDesktopAssetFormController.ts:87、src/pages/useDesktopRecordingAttach.tsx:54、src/pages/useSourceAlignmentCompletion.ts:73 · linked · desktop:call · historyCoverage.assets.ts|
|assets.manuscriptAttachments|列文稿附件|P3 · src/desktop/cli/filteredQuery.test.ts · src/pages/useDesktopManuscriptAttachmentsController.ts:32 · linked · desktop:call · historyCoverage.assets.ts · 指南 manuscript-attachments|
|assets.reminders|查询回收提醒|P3 · src/desktop/cli/filteredQuery.test.ts · src/pages/useDesktopProjectAssetsController.ts:36 · due · desktop:call · historyCoverage.assets.ts|
|assets.targets|搜索关联目标|P3 · src/desktop/cli/filteredQuery.test.ts · src/pages/useDesktopAssetTargetsController.ts:28 · manuscripts · desktop:call · historyCoverage.assets.ts|
|assets.uses|查询资料用途|P3 · src/desktop/cli/filteredQuery.test.ts · src/pages/useDesktopAssetAssociationController.ts:51、src/pages/useDesktopAssetUsesController.ts:25、src/pages/useDesktopAssetUsesController.ts:36 · linked · desktop:call · historyCoverage.assets.ts|
|bridges.list|列转换规则|P3 · src/desktop/cli/languageQuery.test.ts · src/pages/DesktopLayerMetadataDialog.tsx:84、src/pages/RulePanel.tsx:77、src/pages/useDesktopSpeakerCatalog.ts:40 · project · desktop:call · historyCoverage.catalog.ts|
|catalog.getLanguage#existing|查看项目语言|P3 · src/desktop/cli/languageQuery.test.ts · src/pages/useDirectoryDetail.ts:19、src/pages/useProjectInfoSummary.ts:30 · existing · desktop:call · historyCoverage.catalog.ts|
|catalog.listLanguages|列项目语言|P3 · src/desktop/cli/languageQuery.test.ts · src/pages/DesktopAssetLanguages.tsx:37、src/pages/DesktopLayerMetadataDialog.tsx:65、src/pages/useDesktopLayerCreation.tsx:211、src/pages/useDesktopManuscriptCreationController.ts:99、src/pages/useDesktopSpeakerCatalog.ts:39、src/pages/useDesktopTextLanguages.tsx:58、src/pages/useDesktopTextLanguages.tsx:116、src/pages/useFieldworkBatchController.ts:46、src/pages/useMetadataFormDraft.ts:56、src/pages/useMetadataFormDraft.ts:105 · project · desktop:call · historyCoverage.catalog.ts|
|customFields.listDefinitions|查询适用字段定义|P3 · src/desktop/cli/filteredQuery.test.ts · src/pages/RulePanel.tsx:77、src/pages/useDesktopLayerCreation.tsx:212、src/pages/useDesktopManuscriptCreationController.ts:100、src/pages/useMaterialOptions.ts:35、src/pages/useMetadataFormDraft.ts:57 · stored · desktop:call · historyCoverage.fields.ts|
|customFields.searchReferences|搜索字段引用对象|P3 · src/desktop/cli/filteredQuery.test.ts · src/components/desktop/DesktopCustomReferenceDialog.tsx:68、src/components/desktop/DesktopSingleReference.tsx:51 · paged · desktop:call · historyCoverage.fields.ts|
|fieldwork.read|比较批选田野记录|P3 · src/desktop/cli/filteredQuery.test.ts · src/pages/useFieldworkBatchController.ts:43 · selection · desktop:call · historyCoverage.fieldwork.ts|
|layers.conversionOptions|查询可用转换方案|P3 · src/desktop/cli/languageQuery.test.ts · src/pages/conversionReview.ts:33、src/pages/useConversion.tsx:45 · source · desktop:call · historyCoverage.conversion.ts|
|layers.list|列文稿各层|P3 · src/desktop/cli/formalQuery.test.ts · src/pages/useDesktopManuscriptCreationController.ts:72、src/pages/useDesktopProjectReadQueries.ts:255 · order · desktop:call · historyCoverage.layerQueries.ts|
|layers.listLanguageMembers|查询层语言成员|P3 · src/desktop/cli/languageQuery.test.ts · src/pages/useDesktopTextLanguages.tsx:113 · default · desktop:call · historyCoverage.layerQueries.ts|
|layers.listLinks|查询层关联|P3 · src/desktop/cli/languageQuery.test.ts · src/pages/useDesktopProjectReadQueries.ts:256 · preferred · desktop:call · historyCoverage.layerQueries.ts|
|layers.metadata.get|查看层元数据|P3 · src/desktop/cli/detailQuery.test.ts · src/pages/useDesktopLayerMetadata.tsx:58、src/pages/useDesktopLayerMetadata.tsx:139 · hosts · desktop:call · historyCoverage.layerQueries.ts|
|manuscripts.list|列项目文稿|P3 · src/desktop/cli/formalQuery.test.ts · src/components/DesktopRoute.tsx:43、src/pages/useDesktopDashboardController.ts:116、src/pages/useDesktopProjectReadQueries.ts:254 · active · desktop:call · historyCoverage.manuscripts.ts|
|manuscripts.metadata.get|读取文稿元数据|P3 · src/desktop/cli/detailQuery.test.ts · src/pages/DesktopTranscriptInfo.tsx:31、src/pages/useDesktopLayerCreation.tsx:210、src/pages/useDesktopMetadataController.ts:50 · switch · desktop:call · historyCoverage.queries.ts|
|material.options|查询材料可选术语|P3 · src/desktop/cli/presetQuery.test.ts · src/pages/useFieldworkBatchController.ts:49、src/pages/useMaterialOptions.ts:33 · source · desktop:call · historyCoverage.participants.ts|
|media.list|列项目媒体|P3 · src/desktop/cli/mediaQuery.test.ts · src/pages/useDesktopTranscriptionAutoSegmentController.ts:105 · active · desktop:call · historyCoverage.media.ts|
|metadata.languageRemoval|检查语言移除影响|P3 · src/desktop/cli/languageQuery.test.ts · src/pages/useLanguageRemoval.ts:29 · references · desktop:call · historyCoverage.queries.ts|
|metadata.languageUses|查询语言使用位置|P3 · src/desktop/cli/languageQuery.test.ts · src/pages/LanguageBindings.tsx:74、src/pages/desktopMetadataDraft.ts:279 · layer · desktop:call · historyCoverage.queries.ts|
|naming.list|列命名预设|P3 · src/desktop/cli/presetQuery.test.ts · src/pages/NamingPresetManagerModel.tsx:113、src/pages/useImportNaming.ts:46 · project · desktop:call · historyCoverage.naming.ts|
|naming.preview|试算命名规则|P3 · src/desktop/cli/presetQuery.test.ts · src/pages/ImportNamingFields.tsx:41、src/pages/NamingPresetManagerModel.tsx:123、src/pages/useImportNaming.ts:71 · single · desktop:call · historyCoverage.naming.ts|
|naming.previewManuscript|预览文稿名|P3 · src/desktop/cli/presetQuery.test.ts · src/pages/useManuscriptName.ts:45 · source · desktop:call · historyCoverage.naming.ts|
|notes.list|列片段笔记|P3 · src/desktop/cli/mediaQuery.test.ts · src/pages/DesktopAnchoredNoteField.tsx:29、src/pages/DesktopScopeNote.tsx:25、src/pages/useDesktopProjectReadQueries.ts:231、src/pages/useDesktopSegmentFilterController.ts:88、src/pages/useDesktopTranscriptionMetadataController.tsx:62 · unit · desktop:call · historyCoverage.runReads.ts|
|notes.list/body|列层内文本笔记|P3 · src/desktop/cli/mediaQuery.test.ts · src/pages/DesktopAnchoredNoteField.tsx:29、src/pages/DesktopScopeNote.tsx:25、src/pages/useDesktopProjectReadQueries.ts:231、src/pages/useDesktopSegmentFilterController.ts:88、src/pages/useDesktopTranscriptionMetadataController.tsx:62 · unit · desktop:call · historyCoverage.runReads.ts · src/pages/useDesktopTranscriptionMetadataController.tsx:124|
|orthographies.list|查询正字法|P3 · src/desktop/cli/languageQuery.test.ts · src/pages/DesktopLayerLanguageMembers.tsx:63、src/pages/DesktopLayerMetadataDialog.tsx:79、src/pages/desktopMetadataDraft.ts:180、src/pages/useDesktopManuscriptCreationController.ts:103、src/pages/useDesktopSpeakerCatalog.ts:46、src/pages/useDesktopSpeakerCatalog.ts:50、src/pages/useDesktopTextLanguages.tsx:135、src/pages/useDesktopTranscriptionLayerController.ts:260 · language · desktop:call · historyCoverage.catalog.ts|
|participants.detail|查看人员身份与证据|P3 · src/desktop/cli/filteredQuery.test.ts · src/pages/ParticipantWorkspace.tsx:81 · profile · desktop:call · historyCoverage.participants.ts|
|participants.directory|浏览和按名称或角色筛选人员目录|P3 · src/desktop/cli/filteredQuery.test.ts · src/pages/ProjectParticipants.tsx:25、src/pages/useFieldworkBatchController.ts:44、src/pages/useMaterialOptions.ts:34、src/pages/useProjectInfoSummary.ts:21 · roles · desktop:call · historyCoverage.participants.ts|
|points.list|列时间标记点|P3 · src/desktop/cli/mediaQuery.test.ts · src/pages/useDesktopProjectReadQueries.ts:258 · order · desktop:call · historyCoverage.points.ts|
|project.get|识别项目|P3 · src/desktop/cli/detailQuery.test.ts · src/pages/DesktopAssetLanguages.tsx:33、src/pages/DesktopLayerLanguageMembers.tsx:38、src/pages/TranscriptionParticipants.tsx:68、src/pages/useDesktopProjectReadQueries.ts:110、src/pages/useDesktopTextLanguages.tsx:71、src/pages/useDesktopTextLanguages.tsx:117、src/pages/useFieldworkBatchController.ts:39、src/pages/useMetadataFormDraft.ts:60 · identity · desktop:call · historyCoverage.queries.ts|
|project.metadata.get|查看项目元数据|P3 · src/desktop/cli/detailQuery.test.ts · src/pages/DesktopAssetLanguages.tsx:36、src/pages/DesktopLayerLanguageMembers.tsx:40、src/pages/useDesktopManuscriptCreationController.ts:98、src/pages/useDesktopMetadataController.ts:49、src/pages/useDesktopTextLanguages.tsx:73、src/pages/useDesktopTextLanguages.tsx:127、src/pages/useFieldworkBatchController.ts:45、src/pages/useMetadataFormDraft.ts:62 · fields · desktop:call · historyCoverage.queries.ts · 指南 project-info-workspace|
|project.overview|查看完整仪表盘及进度|P3 · src/desktop/cli/presetQuery.test.ts · src/components/desktop/DesktopWorkspaceCreationDialog.tsx:35、src/pages/ProjectBasicInfo.tsx:123、src/pages/ProjectInfoDetails.tsx:60、src/pages/useDesktopDashboardController.ts:48、src/pages/useDesktopProjectSidebarController.ts:29、src/pages/useDesktopProjectSidebarController.ts:58 · manuscripts · desktop:call · historyCoverage.queries.ts · 指南 desktop-offline|
|recordings.list|查询片段口述录音|P3 · src/desktop/cli/mediaQuery.test.ts · src/pages/oralTake.ts:144 · attached · desktop:call · historyCoverage.recordings.ts|
|recordings.listTargets|查询可用转写目标|P3 · src/desktop/cli/mediaQuery.test.ts · src/pages/oralControllerApi.ts:454 · host · desktop:call · historyCoverage.recordings.ts|
|recordings.planTranscription|查看口述转写计划|P3 · src/desktop/cli/mediaQuery.test.ts · src/pages/oralControllerApi.ts:459 · host · desktop:call · historyCoverage.recordings.ts|
|speakers.list|读取项目说话人目录|P3 · src/desktop/cli/formalQuery.test.ts · src/pages/ProjectParticipants.tsx:26、src/pages/useDesktopSpeakerCatalog.ts:38、src/pages/useDesktopTranscriptionLaneController.ts:88 · directory · desktop:call · historyCoverage.speakers.ts|
|speakers.list/roster|查询指定文稿的说话人成员|P3 · src/desktop/cli/formalQuery.test.ts · src/pages/ProjectParticipants.tsx:26、src/pages/useDesktopSpeakerCatalog.ts:38、src/pages/useDesktopTranscriptionLaneController.ts:88 · directory · desktop:call · historyCoverage.speakers.ts|
|units.language.get|读取片段文本语言|P3 · src/desktop/cli/languageQuery.test.ts · src/pages/useDesktopTextLanguages.tsx:112 · ranges · desktop:call · historyCoverage.queries.ts|
|units.list|按文稿层列片段|P3 · src/desktop/cli/formalQuery.test.ts · src/pages/useDesktopProjectReadQueries.ts:257 · layer · desktop:call · historyCoverage.queries.ts|
|units.record.get|读取片段记录|P3 · src/desktop/cli/detailQuery.test.ts · src/pages/useDesktopUnitRecord.tsx:58、src/pages/useDesktopUnitRecord.tsx:164 · grammar · desktop:call · historyCoverage.queries.ts|
|layers.clearLaneLocks|解除轨道锁定|P2 · src/desktop/cli/laneWrite.test.ts · src/pages/useDesktopTranscriptionLaneController.ts:260 · partial · desktop:call · historyCoverage.layers.ts|
|layers.replaceLaneLocks|设置轨道锁定|P2 · src/desktop/cli/laneWrite.test.ts · src/pages/useDesktopTranscriptionLaneController.ts:244 · swap · desktop:call · historyCoverage.layers.ts · 指南 transcription-lanes|
|layers.place|调整同级层顺序|P2 · src/desktop/cli/hostsWrite.test.ts · src/pages/desktopTranscriptionLayerDrag.ts:272 · first · desktop:call · historyCoverage.layers.ts|
|layers.clearHosts|清除层依附|P2 · src/desktop/cli/hostsWrite.test.ts · src/pages/desktopTranscriptionLayerDrag.ts:267 · legacy · desktop:call · historyCoverage.layers.ts|
|layers.setHosts|设置层依附|P2 · src/desktop/cli/hostsWrite.test.ts · src/pages/desktopTranscriptionLayerDrag.ts:259、src/pages/useDesktopTranscriptionLayerController.ts:271 · replace · desktop:call · historyCoverage.layers.ts · 指南 transcription-layer-hosts transcription-layer-drag|
|layers.create|创建层|P2 · src/desktop/cli/layerCreateWrite.test.ts · src/pages/TranscriptionTargetDialog.tsx:180、src/pages/oralControllerApi.ts:467、src/pages/useDesktopLayerCreation.tsx:136、src/pages/useDesktopManuscriptCreationController.ts:73 · root · desktop:call · historyCoverage.layers.ts · 指南 transcription-layer-orthography|
|notes.editUnits#update|编辑层内文本笔记|P2 · src/desktop/cli/textNotesWrite.test.ts · src/pages/useDesktopTranscriptionMetadataController.tsx:267 · update · desktop:call · historyCoverage.notes.ts|
|notes.editUnits#batch/bodies|批量添加层内文本笔记|P2 · src/desktop/cli/textNotesWrite.test.ts · src/pages/useDesktopTranscriptionMetadataController.tsx:267 · batch · desktop:call · historyCoverage.notes.ts · src/pages/useDesktopTranscriptionMetadataController.tsx:124|
|notes.editUnits#batch/body|为层内文本添加笔记|P2 · src/desktop/cli/textNotesWrite.test.ts · src/pages/useDesktopTranscriptionMetadataController.tsx:267 · batch · desktop:call · historyCoverage.notes.ts · src/pages/useDesktopTranscriptionMetadataController.tsx:124|
|notes.editUnits#batch|批量写片段笔记|P2 · src/desktop/cli/textNotesWrite.test.ts · src/pages/useDesktopTranscriptionMetadataController.tsx:267 · batch · desktop:call · historyCoverage.notes.ts · 指南 transcription-metadata|
|assets.patch#roster|修改资料参与人员|P2 · src/desktop/cli/assetWrite.test.ts · src/pages/desktopAssetFormDraft.ts:68、src/pages/desktopAssetFormDraft.ts:107、src/pages/desktopAssetFormDraft.ts:109、src/pages/desktopAssetFormDraft.ts:111、src/pages/desktopAssetFormSubmit.ts:46 · roster · desktop:call · historyCoverage.participants.ts|
|assets.patch#shared|编辑资料共享信息|P2 · src/desktop/cli/assetWrite.test.ts · src/pages/desktopAssetFormDraft.ts:68、src/pages/desktopAssetFormDraft.ts:107、src/pages/desktopAssetFormDraft.ts:109、src/pages/desktopAssetFormDraft.ts:111、src/pages/desktopAssetFormSubmit.ts:46 · shared · desktop:call · historyCoverage.test.ts|
|assets.reminder|设置回收提醒|P2 · src/desktop/cli/reminderWrite.test.ts · src/pages/useDesktopAssetLifecycleController.ts:134 · acknowledge · desktop:call · historyCoverage.repairs.ts|
|assets.patch#languages|设置资料语言|P2 · src/desktop/cli/assetWrite.test.ts · src/pages/desktopAssetFormDraft.ts:68、src/pages/desktopAssetFormDraft.ts:107、src/pages/desktopAssetFormDraft.ts:109、src/pages/desktopAssetFormDraft.ts:111、src/pages/desktopAssetFormSubmit.ts:46 · languages · desktop:call · historyCoverage.assets.ts · 指南 asset-language-binding|
|assets.link|关联资料|P2 · src/desktop/cli/assetWrite.test.ts · src/pages/desktopAssetAssociationDraft.ts:48、src/pages/desktopAssetAssociationDraft.ts:49、src/pages/desktopAssetAssociationDraft.ts:61、src/pages/useDesktopAssetAssociationController.ts:163、src/pages/useDesktopAssetAssociationController.ts:164、src/pages/useDesktopManuscriptAttachmentsController.ts:126、src/pages/useDesktopManuscriptAttachmentsController.ts:127 · second · desktop:call · historyCoverage.links.ts · 指南 project-assets-associations|
|bridges.update|编辑转换规则|P2 · src/desktop/cli/catalogWrite.test.ts · src/pages/RulePanel.tsx:120、src/pages/useDesktopSpeakerCatalog.ts:183 · rules · desktop:call · historyCoverage.catalog.ts|
|bridges.create|创建转换规则|P2 · src/desktop/cli/catalogWrite.test.ts · src/pages/RulePanel.tsx:139 · new · desktop:call · historyCoverage.catalog.ts|
|orthographies.update|编辑正字法|P2 · src/desktop/cli/catalogWrite.test.ts · src/pages/DesktopSchemes.tsx:54、src/pages/DesktopSchemes.tsx:85、src/pages/useDesktopSpeakerCatalog.ts:146 · script · desktop:call · historyCoverage.catalog.ts|
|orthographies.create|新建正字法|P2 · src/desktop/cli/catalogWrite.test.ts · src/pages/DesktopSchemes.tsx:95 · new · desktop:call · historyCoverage.catalog.ts|
|layers.metadata.update|编辑层元数据|P2 · src/desktop/cli/metadataWrite.test.ts · src/pages/useDesktopLayerMetadata.tsx:114 · participantLabel · desktop:call · historyCoverage.layers.ts|
|manuscripts.metadata.update#title|编辑文稿标题和描述|P2 · src/desktop/cli/metadataWrite.test.ts · src/pages/useDesktopMetadataController.ts:161 · title · desktop:call · historyCoverage.edits.ts|
|project.metadata.update#membership/general|编辑项目基本信息|P2 · src/desktop/cli/metadataWrite.test.ts · src/pages/DesktopLanguageRegistration.tsx:90、src/pages/DesktopLanguageRegistration.tsx:130、src/pages/LanguageDirectoryRowActions.tsx:98、src/pages/useDesktopMetadataController.ts:160、src/pages/useLanguageDraft.ts:163 · membership · desktop:call · historyCoverage.edits.ts|
|units.clearSourceRangeReview|解除来源范围待核标记|P2 · src/desktop/cli/rangeReviewWrite.test.ts · src/pages/useClearUnitRangeReview.ts:20 · clipped · desktop:call · historyCoverage.alignment.ts|
|units.language.mark|标记文本语言|P2 · src/desktop/cli/languageWrite.test.ts · src/pages/useDesktopTextLanguages.tsx:215 · range · desktop:call · historyCoverage.edits.ts · 指南 text-languages text-languages-edit-basis|
|units.record.update|修改片段记录|P2 · src/desktop/cli/recordWrite.test.ts · src/pages/useDesktopUnitRecord.tsx:120、src/pages/useDesktopUnitRecord.tsx:167 · grammar · desktop:call · historyCoverage.edits.ts|
|units.setCertainty|设置确定性|P2 · src/desktop/cli/unitFlagsWrite.test.ts · src/pages/desktopTranscriptionCertainty.ts:35 · manual · desktop:call · historyCoverage.edits.ts · 指南 transcription-menu-scope|
|units.setManySkipProcessing|批量标记跳过处理|P2 · src/desktop/cli/unitFlagsWrite.test.ts · src/pages/desktopTranscriptionEdgeActions.ts:216 · mixed · desktop:call · historyCoverage.edits.ts · 指南 transcription-processing-speakers|
|units.setSkipProcessing|设置跳过处理|P2 · src/desktop/cli/unitFlagsWrite.test.ts · src/pages/desktopTranscriptionEdgeActions.ts:217 · independent · desktop:call · historyCoverage.test.ts|
|layers.rename|重命名层|P2 · src/desktop/cli/namingWrite.test.ts · src/pages/useDesktopTranscriptionLayerController.ts:245 · title · desktop:call · historyCoverage.layers.ts|
|naming.edit#update|编辑命名预设|P2 · src/desktop/cli/namingWrite.test.ts · src/pages/NamingPresetManagerModel.tsx:184 · update · desktop:call · historyCoverage.naming.ts|
|naming.edit#create|创建命名预设|P2 · src/desktop/cli/namingWrite.test.ts · src/pages/NamingPresetManagerModel.tsx:184 · create · desktop:call · historyCoverage.naming.ts|
|notes.update|编辑片段笔记|P2 · src/desktop/cli/noteWrite.test.ts · src/pages/desktopUnitNoteActions.ts:98 · unit · desktop:call · historyCoverage.contentNotes.ts|
|notes.create|新建片段笔记|P2 · src/desktop/cli/noteWrite.test.ts · src/pages/DesktopAnchoredNoteField.tsx:57、src/pages/DesktopScopeNote.tsx:47、src/pages/desktopUnitNoteActions.ts:50、src/pages/desktopUnitNoteActions.ts:75、src/pages/desktopUnitNoteActions.ts:130 · project · desktop:call · historyCoverage.contentNotes.ts|
|points.updateLabel|修改标记标签|P2 · src/desktop/cli/pointWrite.test.ts · src/pages/desktopTranscriptionPointOps.ts:95 · label · desktop:call · historyCoverage.points.ts|
|points.move|移动标记点|P2 · src/desktop/cli/pointWrite.test.ts · src/pages/DesktopRetainedPoints.tsx:44、src/pages/desktopTranscriptionPointOps.ts:107 · time · desktop:call · historyCoverage.points.ts|
|points.create|新建标记点|P2 · src/desktop/cli/pointWrite.test.ts · src/pages/desktopTranscriptionPointOps.ts:79 · event · desktop:call · historyCoverage.points.ts · 指南 transcription-points|
|participants.save#create|新增普通目录人员（含档案、角色、语言及自定义值）|P2 · src/desktop/cli/participantCreate.test.ts · src/pages/useParticipantEditor.ts:125 · create · desktop:call · historyCoverage.participants.ts · 指南 participant-profiles|
|cli.inspect|读取版本、文稿及录音数量|src/desktop/cli/commands.ts 1e inspect → readProjectOverview，仅 project.overview 的数量摘要。验收见 src/desktop/cli/cli.process.test.ts 与 #858。|
|cli.doctor|检查项目一致性|src/desktop/cli/commands.ts 1e doctor → projectDoctor → report，区分不一致与无法读取。验收见 src/desktop/cli/cli.process.test.ts 与 #858。|
|cli.diagnosePreview|预览诊断包|src/desktop/cli/commands.ts 1e diagnose → report + recentTechLog，不发布文件。验收见 src/desktop/cli/runCli.test.ts 与 #858。|
|cli.diagnoseWrite|写出本地诊断 JSON|src/desktop/cli/commands.ts 1e diagnose --out → 关库后 publish，拒绝覆盖与写入项目内。验收见 src/desktop/cli/runCli.test.ts 与 #858。|
|cli.exportJyt|导出项目 JYT|src/desktop/cli/commands.ts 1e export --out → exportDesktopJyt，与 exchange.exportJyt 共用导出器，校验后发布。验收见 src/desktop/cli/runCli.test.ts 与 #858。|
|cli.exportJym|导出项目 JYM|src/desktop/cli/commands.ts 1e export --out → exportDesktopJym，与 exchange.exportJym 共用导出器，校验后发布。验收见 src/desktop/cli/runCli.test.ts 与 #858。|
|creation.catalog|查找建库语言候选|src/pages/useDesktopCreationCatalogController.ts P3 src/desktop/cli/hostQuery.test.ts · 安装目录与已保存文稿分开授权。 · desktop:creation-catalog|
|recent.list|列出最近项目|src/pages/useDesktopRecentProjectsController.ts P3 src/desktop/cli/deviceQuery.test.ts · listRecentProjects 读取设备目录，需限制路径与跨项目可见性。 · desktop:list-recent-projects|
|center.recycle|跨项目列出回收站|src/desktop/projectCenterHost.ts P3 src/desktop/cli/deviceQuery.test.ts · list(recycle) 汇总登记项目的 deleted 与故障，需跨项目范围和锁状态。 · desktop:project-center|
|center.backups|跨项目列出每日和对齐前备份|src/pages/DesktopSettingsBackups.tsx P3 src/desktop/cli/deviceQuery.test.ts · list(backups) → 按项目和类型筛选，需授权读取跨项目备份目录及错误状态。 · desktop:project-center|
|map.basemapSummary|查看底图连接摘要|electron/main.ts P3 src/desktop/cli/deviceQuery.test.ts · 可信窗口读取设备级摘要，需隐藏原始模板和凭证。 · desktop:distribution-basemap|
|map.providerSummary|查看地名服务连接摘要|electron/main.ts P3 src/desktop/cli/deviceQuery.test.ts · 可信窗口读取设备级摘要，需隐藏原始模板和凭证。 · desktop:distribution-config|
|workspace.filterSegments|筛选文稿片段|src/pages/useDesktopSegmentFilterController.ts P3 src/desktop/cli/hostQuery.test.ts · 安装目录与已保存文稿分开授权。 · 指南 transcription-speaker-filter|

#### 受限待验

|ID|业务结果或归并原因|依据与依赖|
|---|---|---|
|participants.save#create/consent|新建人员并登记同意状态|P5 须桌面独立确认 · src/pages/useParticipantEditor.ts:125 · create · desktop:call · historyCoverage.participants.ts · src/pages/ParticipantFieldsConsent.tsx:182|
|participants.save#edit/consent|变更或撤回人员同意|P5 须桌面独立确认 · src/pages/useParticipantEditor.ts:125 · edit · desktop:call · historyCoverage.participants.ts · src/pages/ParticipantFieldsConsent.tsx:182|
|center.purgeManuscript|通过项目中心永久清理文稿|src/desktop/projectCenterHost.ts P5 purge-item(manuscript) → purgeProjectCenterItem，须独立桌面审批并复核项目、版本和文件残留。 · desktop:project-center|
|center.purgeAsset|通过项目中心永久清理材料|src/desktop/projectCenterHost.ts P5 purge-item(asset) → purgeProjectCenterItem，须独立桌面审批并复核项目、版本和文件残留。 · desktop:project-center|
|map.basemapSet|配置底图连接|src/pages/BasemapPicker.tsx P5 apply(连接) → 设备级加密偏好变更，连接决定外发去向，要求独立确认。 · desktop:distribution-set-basemap|
|map.basemapClear|移除底图连接|src/pages/BasemapPicker.tsx P5 apply(null) → 设备级加密偏好变更，连接决定外发去向，要求独立确认。 · desktop:distribution-set-basemap|
|map.providerSet|配置地名服务连接|src/pages/PlaceProviderForm.tsx P5 save(连接) → 设备级加密偏好变更，连接决定外发去向，要求独立确认。 · desktop:distribution-set-config|
|map.providerClear|移除地名服务连接|src/pages/PlaceProviderForm.tsx P5 save(null) → 设备级加密偏好变更，连接决定外发去向，要求独立确认。 · desktop:distribution-set-config|
|map.search|通过地名服务检索位置|src/pages/usePlaceTools.tsx P5 searchPlace 向外部服务发送查询后显示候选，可能含研究地点，需确认接收方。 · desktop:distribution-search|
|map.reverse|按坐标反查地名|src/pages/usePlaceTools.tsx P5 reversePlace 在已配置时提交坐标并回填候选，需确认坐标外发。 · desktop:distribution-reverse|
|map.tile|按视区请求底图瓦片|electron/main.ts P5 distribution-tile 校验会话、语言与连接键后请求瓦片。视区可能暴露研究地点，按外发审阅。 · desktop:distribution-tile|
|session.discardClose|放弃未提交修改并关闭项目|src/desktop/projectClose.ts P4 discard 在目标仍匹配且无未知冲突时清除未保存内容，按不可恢复损失要求独立审批。 · desktop:close-project-session、desktop:discard-close · 指南 workspace-save-discard|

#### 普通缺口

|ID|业务结果或归并原因|依据与依赖|
|---|---|---|
|assets.delete|将资料移入回收站|P4 写者转交或会话状态未接入 · src/pages/useDesktopAssetLifecycleController.ts:131 · recycle · desktop:call · historyCoverage.links.ts|
|assets.linkPatch|修改关联用途|P4 写者转交或会话状态未接入 · src/pages/desktopAssetAssociationDraft.ts:60、src/pages/useDesktopAssetAssociationController.ts:165、src/pages/useDesktopAssetAssociationController.ts:166 · purpose · desktop:call · historyCoverage.links.ts|
|assets.unlink|解除资料关联|P4 写者转交或会话状态未接入 · src/pages/desktopAssetAssociationDraft.ts:58、src/pages/desktopAssetAssociationDraft.ts:58、src/pages/useDesktopAssetAssociationController.ts:167、src/pages/useDesktopManuscriptAttachmentsController.ts:85、src/pages/useDesktopManuscriptAttachmentsController.ts:108、src/pages/useDesktopManuscriptAttachmentsController.ts:128、src/pages/useDesktopManuscriptAttachmentsController.ts:129 · shared · desktop:call · historyCoverage.links.ts|
|catalog.updateLanguage#bound|修改语言信息|P4 写者转交或会话状态未接入 · src/pages/DesktopLanguageDirectory.tsx:251、src/pages/useDesktopSpeakerCatalog.ts:130 · bound · desktop:call · historyCoverage.catalog.ts|
|catalog.updateLanguage#place|设置语言分布地点|P4 写者转交或会话状态未接入 · src/pages/DesktopLanguageDirectory.tsx:251、src/pages/useDesktopSpeakerCatalog.ts:130 · place · desktop:call · historyCoverage.catalog.ts · 指南 project-language-distribution|
|catalog.updateLanguage#observation|保存语言观察|P4 写者转交或会话状态未接入 · src/pages/DesktopLanguageDirectory.tsx:251、src/pages/useDesktopSpeakerCatalog.ts:130 · observation · desktop:call · historyCoverage.catalog.ts|
|catalog.updateLanguage#extensions|保存语言扩展信息|P4 写者转交或会话状态未接入 · src/pages/DesktopLanguageDirectory.tsx:251、src/pages/useDesktopSpeakerCatalog.ts:130 · extensions · desktop:call · historyCoverage.catalog.ts|
|fieldwork.batch#asset|批改资料元数据|P4 写者转交或会话状态未接入 · src/pages/useFieldworkBatchController.ts:175 · asset · desktop:call · historyCoverage.fieldwork.ts|
|fieldwork.batch#manuscript|批改文稿元数据|P4 写者转交或会话状态未接入 · src/pages/useFieldworkBatchController.ts:175 · manuscript · desktop:call · historyCoverage.fieldwork.ts|
|fieldwork.batch#capture|批改采集记录|P4 写者转交或会话状态未接入 · src/pages/useFieldworkBatchController.ts:175 · capture · desktop:call · historyCoverage.fieldwork.ts|
|history.drop|丢弃历史记录|P4 写者转交或会话状态未接入 · src/hooks/desktop/useDesktopHistoryJump.ts:132、src/pages/desktopTranscriptionEdgeActions.ts:311 · undo · desktop:call · historyCoverage.controls.ts|
|history.jump|跳到指定历史位置|P4 写者转交或会话状态未接入 · src/hooks/desktop/useDesktopHistoryJump.ts:82 · multiple · desktop:call · historyCoverage.controls.ts · 指南 operation-history|
|history.readSummary#shared|查看操作历史|P4 写者转交或会话状态未接入 · src/hooks/desktop/useDesktopHistorySummary.ts:44、src/pages/useDesktopProjectReadQueries.ts:81 · shared · desktop:call · historyCoverage.queries.ts|
|history.redo|重做|P4 写者转交或会话状态未接入 · src/pages/useProjectHistoryController.ts:152 · redo · desktop:call · historyCoverage.controls.ts|
|history.undo|撤销|P4 写者转交或会话状态未接入 · src/pages/useDesktopVideoFrameEdit.ts:95、src/pages/useProjectHistoryController.ts:151 · undo · desktop:call · historyCoverage.controls.ts|
|layers.convert|转换正字法|P4 写者转交或会话状态未接入 · src/pages/ConversionDialog.tsx:159 · shared · desktop:call · historyCoverage.conversion.ts|
|layers.delete#soft|回收层|P4 写者转交或会话状态未接入 · src/pages/useDesktopTranscriptionLayerController.ts:264 · soft · desktop:call · historyCoverage.layers.ts|
|layers.delete#migrate|迁移内容并移除层|P4 写者转交或会话状态未接入 · src/pages/useDesktopTranscriptionLayerController.ts:264 · migrate · desktop:call · historyCoverage.layers.ts|
|manuscripts.beginSourceAlignment|开始原始材料对齐|P4 写者转交或会话状态未接入 · src/pages/useDesktopRecordingAttach.tsx:176 · timed · desktop:call · historyCoverage.alignment.ts|
|manuscripts.cancelSourceAlignment|取消原始材料对齐|P4 写者转交或会话状态未接入 · src/pages/useDesktopSourceAlignment.ts:222 · pending · desktop:call · historyCoverage.alignment.ts|
|manuscripts.createConfigured#roles|新建文本文稿|P4 写者转交或会话状态未接入 · src/pages/useDesktopManuscriptCreationController.ts:178 · roles · desktop:call · historyCoverage.creations.ts · 指南 untimed-text-manuscript|
|manuscripts.createConfigured#named|从音视频建稿（含无音轨）|P4 写者转交或会话状态未接入 · src/pages/useDesktopManuscriptCreationController.ts:178 · named · desktop:call · historyCoverage.creations.ts · 指南 material-source-selection|
|manuscripts.delete|回收文稿|P4 写者转交或会话状态未接入 · src/pages/DesktopDashboardDeleteDialog.tsx:105 · retained · desktop:call · historyCoverage.manuscripts.ts|
|manuscripts.metadata.update#title/membership|设置文稿对象语言与工作语言|P4 写者转交或会话状态未接入 · src/pages/useDesktopMetadataController.ts:161 · title · desktop:call · historyCoverage.edits.ts|
|manuscripts.metadata.update#roster|修改文稿参与者|P4 写者转交或会话状态未接入 · src/pages/useDesktopMetadataController.ts:161 · roster · desktop:call · historyCoverage.participants.ts|
|materialTerms.remove|移除材料术语|P4 写者转交或会话状态未接入 · src/components/desktop/CreationDisplayCards.tsx:128、src/components/desktop/CreationLanguageMember.tsx:177、src/components/ui/MotionRows.tsx:35、src/components/ui/MotionRows.tsx:100、src/hooks/media/useWaveSurfer.ts:884、src/hooks/media/useWaveSurfer.ts:909、src/hooks/media/useWaveSurfer.ts:927、src/hooks/media/useWaveSurfer.ts:991、src/hooks/panel/usePanelResize.ts:85、src/hooks/ui/motionExit.ts:51、src/hooks/ui/motionExit.ts:92、src/pages/DesktopDashboardProjects.tsx:275、src/pages/DesktopManuscriptAttachments.tsx:181、src/pages/DesktopRailSubnav.tsx:19、src/pages/DesktopRailSubnav.tsx:32、src/pages/DesktopRailSubnav.tsx:34、src/pages/DesktopTranscriptionOralTools.tsx:69、src/pages/DesktopTranscriptionSidePane.tsx:105、src/pages/DesktopVideoProxyControls.tsx:123、src/pages/DesktopVideoWorkspace.tsx:67、src/pages/DistributionMapView.tsx:80、src/pages/DistributionMapView.tsx:171、src/pages/MaterialTermRemoval.tsx:40、src/pages/desktopTranscriptionEdgePointer.ts:67、src/pages/desktopTranscriptionMerge.ts:183、src/pages/useDesktopTranscriptionMergeController.tsx:259、src/pages/usePlaceFocus.ts:18、src/pages/usePlaceFocus.ts:38 · unused · desktop:call · historyCoverage.catalog.ts|
|naming.edit#delete|删除命名预设|P4 写者转交或会话状态未接入 · src/pages/NamingPresetManagerModel.tsx:184 · delete · desktop:call · historyCoverage.naming.ts|
|notes.delete|删除片段笔记|P4 写者转交或会话状态未接入 · src/pages/desktopUnitNoteActions.ts:111 · unit · desktop:call · historyCoverage.contentNotes.ts|
|notes.editUnits#delete|删除层内文本笔记|P4 写者转交或会话状态未接入 · src/pages/useDesktopTranscriptionMetadataController.tsx:267 · delete · desktop:call · historyCoverage.notes.ts|
|participants.save#edit|编辑人员|P4 写者转交或会话状态未接入 · src/pages/useParticipantEditor.ts:125 · edit · desktop:call · historyCoverage.participants.ts|
|participants.save#clearRoles|清空人员角色|P4 写者转交或会话状态未接入 · src/pages/useParticipantEditor.ts:125 · clearRoles · desktop:call · historyCoverage.participants.ts|
|participants.save#delete|删除人员|P4 写者转交或会话状态未接入 · src/pages/useParticipantEditor.ts:125 · delete · desktop:call · historyCoverage.participants.ts|
|points.delete|删除标记点|P4 写者转交或会话状态未接入 · src/pages/DesktopRetainedPoints.tsx:109、src/pages/desktopTranscriptionPointOps.ts:120 · event · desktop:call · historyCoverage.points.ts|
|project.metadata.update#membership|编辑项目语言成员|P4 写者转交或会话状态未接入 · src/pages/DesktopLanguageRegistration.tsx:90、src/pages/DesktopLanguageRegistration.tsx:130、src/pages/LanguageDirectoryRowActions.tsx:98、src/pages/useDesktopMetadataController.ts:160、src/pages/useLanguageDraft.ts:163 · membership · desktop:call · historyCoverage.edits.ts|
|project.metadata.update#detach|解除项目语言绑定|P4 写者转交或会话状态未接入 · src/pages/DesktopLanguageRegistration.tsx:90、src/pages/DesktopLanguageRegistration.tsx:130、src/pages/LanguageDirectoryRowActions.tsx:98、src/pages/useDesktopMetadataController.ts:160、src/pages/useLanguageDraft.ts:163 · detach · desktop:call · historyCoverage.edits.ts|
|recordings.createPair|建立口述层对|P4 写者转交或会话状态未接入 · src/pages/useDesktopTranscriptionLayerController.ts:217 · voice · desktop:call · historyCoverage.recordings.ts|
|recordings.transcribe#create|口述转写到新片段|P4 写者转交或会话状态未接入 · src/pages/oralControllerApi.ts:505 · create · desktop:call · historyCoverage.recordings.ts|
|recordings.transcribe#write|口述转写到既有片段|P4 写者转交或会话状态未接入 · src/pages/oralControllerApi.ts:505 · write · desktop:call · historyCoverage.recordings.ts|
|speakers.assign#pair|分配说话人|P4 写者转交或会话状态未接入 · src/pages/useInterlocutorAssignment.tsx:131 · pair · desktop:call · historyCoverage.speakers.ts|
|speakers.assign#recipients/add|添加受话人|P4 写者转交或会话状态未接入 · src/pages/useInterlocutorAssignment.tsx:131 · recipients · desktop:call · historyCoverage.speakers.ts · src/pages/InterlocutorPicker.tsx:165 · 指南 interlocutor-assignment|
|speakers.assign#recipients/remove|移除受话人|P4 写者转交或会话状态未接入 · src/pages/useInterlocutorAssignment.tsx:131 · recipients · desktop:call · historyCoverage.speakers.ts · src/pages/InterlocutorPicker.tsx:165|
|speakers.assign#recipients/audience|设置或清空听众范围|P4 写者转交或会话状态未接入 · src/pages/useInterlocutorAssignment.tsx:131 · recipients · desktop:call · historyCoverage.speakers.ts · src/pages/InterlocutorPicker.tsx:241|
|speakers.clear|清除说话人|P4 写者转交或会话状态未接入 · src/pages/useInterlocutorAssignment.tsx:132 · one · desktop:call · historyCoverage.speakers.ts|
|speakers.createAndAssign|新增并分配说话人|P4 写者转交或会话状态未接入 · src/pages/useDesktopTranscriptionSpeakerController.tsx:137 · retain · desktop:call · historyCoverage.speakers.ts|
|units.assignTime|为片段赋时|P4 写者转交或会话状态未接入 · src/pages/useDesktopTranscriptionTiming.tsx:103 · untimed · desktop:call · historyCoverage.times.ts · 指南 untimed-alignment-queue|
|units.autoSegment|自动分段|P4 写者转交或会话状态未接入 · src/pages/useDesktopTranscriptionAutoSegmentController.ts:98、src/pages/useDesktopTranscriptionAutoSegmentController.ts:136 · gaps · desktop:call · historyCoverage.times.ts · 指南 vad-desktop|
|units.clearAlignment|清除对齐|P4 写者转交或会话状态未接入 · src/pages/useDesktopClearAlignment.tsx:80 · timed · desktop:call · historyCoverage.times.ts|
|units.create|创建带时间片段|P4 写者转交或会话状态未接入 · src/pages/desktopTranscriptionEdgeActions.ts:398 · timed · desktop:call · historyCoverage.times.ts|
|units.createUntimed|插入无时间片段|P4 写者转交或会话状态未接入 · src/pages/useDesktopUntimedCommands.tsx:147 · batch · desktop:call · historyCoverage.times.ts|
|units.delete#tree|删除片段树|P4 写者转交或会话状态未接入 · src/pages/desktopTranscriptionEdgeActions.ts:726 · tree · desktop:call · historyCoverage.trees.ts|
|units.delete#spelling|删除单个拼写|P4 写者转交或会话状态未接入 · src/pages/desktopTranscriptionEdgeActions.ts:726 · spelling · desktop:call · historyCoverage.trees.ts|
|units.deleteMany#trees|批量删除片段树|P4 写者转交或会话状态未接入 · src/pages/desktopTranscriptionEdgeActions.ts:725 · trees · desktop:call · historyCoverage.trees.ts|
|units.deleteMany#spelling|批量删除拼写|P4 写者转交或会话状态未接入 · src/pages/desktopTranscriptionEdgeActions.ts:725 · spelling · desktop:call · historyCoverage.trees.ts|
|units.discardTextDraft|放弃文本草稿|P4 写者转交或会话状态未接入 · src/pages/desktopTranscriptionTextKey.ts:126、src/pages/desktopTranscriptionTextKey.ts:127、src/pages/useDesktopProjectReadController.ts:194 · discard · desktop:call · historyCoverage.drafts.ts|
|units.discardTimeDraft|放弃时间草稿|P4 写者转交或会话状态未接入 · src/pages/desktopTranscriptionEdgeActions.ts:525、src/pages/desktopTranscriptionEdgeSession.ts:212 · edge · desktop:call · historyCoverage.drafts.ts|
|units.merge|合并带时间片段|P4 写者转交或会话状态未接入 · src/pages/useDesktopTranscriptionMergeController.tsx:210 · pair · desktop:call · historyCoverage.trees.ts · 指南 transcription-merge transcription-merge-ui|
|units.merge/untimed|合并无时间段落|P4 写者转交或会话状态未接入 · src/pages/useDesktopTranscriptionMergeController.tsx:210 · pair · desktop:call · historyCoverage.trees.ts · 指南 untimed-merge|
|units.moveEdge|调整单侧边缘|P4 写者转交或会话状态未接入 · src/pages/desktopTranscriptionEdgeSession.ts:87、src/pages/useDesktopVideoFrameEdit.ts:82 · end · desktop:call · historyCoverage.times.ts · 指南 transcription-edge transcription-edge-drag|
|units.moveSharedBoundary|移动共享边界|P4 写者转交或会话状态未接入 · src/pages/desktopTranscriptionEdgeSession.ts:100 · touching · desktop:call · historyCoverage.times.ts|
|units.moveUnit|整体移动片段|P4 写者转交或会话状态未接入 · src/pages/desktopTranscriptionEdgeSession.ts:91 · span · desktop:call · historyCoverage.times.ts|
|units.putTextDraft|保存文本草稿|P4 写者转交或会话状态未接入 · src/pages/useDesktopProjectReadController.ts:174 · pending · desktop:call · historyCoverage.drafts.ts|
|units.putTimeDraft|保存时间草稿|P4 写者转交或会话状态未接入 · src/pages/desktopTranscriptionEdgeSession.ts:193、src/pages/desktopTranscriptionEdgeSession.ts:217 · pending · desktop:call · historyCoverage.drafts.ts|
|units.readTextDraft|恢复文本草稿|P4 写者转交或会话状态未接入 · src/pages/useDesktopProjectReadController.ts:186、src/pages/useDesktopWorkspaceTextDraft.ts:121、src/pages/useDesktopWorkspaceTextDraft.ts:170 · draft · desktop:call · historyCoverage.queries.ts|
|units.readTimeDraft|恢复时间草稿|P4 写者转交或会话状态未接入 · src/pages/desktopTranscriptionEdgeSession.ts:46 · draft · desktop:call · historyCoverage.queries.ts|
|units.saveAndNext|保存并续建片段|P4 写者转交或会话状态未接入 · src/pages/useDesktopUntimedNext.ts:67 · enter · desktop:call · historyCoverage.times.ts|
|units.split#direct/untimed|拆分无时间段落|P4 写者转交或会话状态未接入 · src/pages/useDesktopProjectReadController.ts:214、src/pages/useDesktopSplitConfirmation.tsx:55 · direct · desktop:call · historyCoverage.trees.ts · src/pages/useDesktopTranscriptionSplitController.tsx:90|
|units.split#direct|直接按时间切分|P4 写者转交或会话状态未接入 · src/pages/useDesktopProjectReadController.ts:214、src/pages/useDesktopSplitConfirmation.tsx:55 · direct · desktop:call · historyCoverage.trees.ts · 指南 transcription-split transcription-split-ui transcription-visual-capture|
|units.updateText|更新片段文本|P4 写者转交或会话状态未接入 · src/pages/useDesktopProjectReadController.ts:111 · grouped · desktop:call · historyCoverage.test.ts · 指南 paired-reading transcription-inline-save-reopen workspace-save-retry|
|assets.cancelImport|取消资料导入|P5 需文件授权或跨资源恢复 · src/pages/ParticipantProofChoice.ts:26、src/pages/useDesktopAssetFormController.ts:104、src/pages/useDesktopAssetImportPicker.ts:50 · staged · desktop:call · historyCoverage.assets.ts|
|assets.import#standalone|独立导入资料|P5 需文件授权或跨资源恢复 · src/pages/ImportOutcomePanel.tsx:63、src/pages/desktopAssetFormDraft.ts:53、src/pages/desktopAssetFormDraft.ts:102、src/pages/desktopAssetFormSubmit.ts:42、src/pages/desktopAssetFormSubmit.ts:43、src/pages/desktopAssetFormSubmit.ts:86、src/pages/desktopAssetFormSubmit.ts:107、src/pages/desktopAssetFormSubmit.ts:136、src/pages/desktopAssetImportDraft.ts:59 · standalone · desktop:call · historyCoverage.links.ts · 指南 project-assets-library|
|assets.import#capture-language|带采集语言导入资料|P5 需文件授权或跨资源恢复 · src/pages/ImportOutcomePanel.tsx:63、src/pages/desktopAssetFormDraft.ts:53、src/pages/desktopAssetFormDraft.ts:102、src/pages/desktopAssetFormSubmit.ts:42、src/pages/desktopAssetFormSubmit.ts:43、src/pages/desktopAssetFormSubmit.ts:86、src/pages/desktopAssetFormSubmit.ts:107、src/pages/desktopAssetFormSubmit.ts:136、src/pages/desktopAssetImportDraft.ts:59 · capture-language · desktop:call · historyCoverage.links.ts|
|assets.import#new-linked|新建资料并关联|P5 需文件授权或跨资源恢复 · src/pages/ImportOutcomePanel.tsx:63、src/pages/desktopAssetFormDraft.ts:53、src/pages/desktopAssetFormDraft.ts:102、src/pages/desktopAssetFormSubmit.ts:42、src/pages/desktopAssetFormSubmit.ts:43、src/pages/desktopAssetFormSubmit.ts:86、src/pages/desktopAssetFormSubmit.ts:107、src/pages/desktopAssetFormSubmit.ts:136、src/pages/desktopAssetImportDraft.ts:59 · new-linked · desktop:call · historyCoverage.links.ts|
|assets.import#reuse-linked|复用已有资料并关联|P5 需文件授权或跨资源恢复 · src/pages/ImportOutcomePanel.tsx:63、src/pages/desktopAssetFormDraft.ts:53、src/pages/desktopAssetFormDraft.ts:102、src/pages/desktopAssetFormSubmit.ts:42、src/pages/desktopAssetFormSubmit.ts:43、src/pages/desktopAssetFormSubmit.ts:86、src/pages/desktopAssetFormSubmit.ts:107、src/pages/desktopAssetFormSubmit.ts:136、src/pages/desktopAssetImportDraft.ts:59 · reuse-linked · desktop:call · historyCoverage.links.ts|
|assets.import#preset|按命名预设导入|P5 需文件授权或跨资源恢复 · src/pages/ImportOutcomePanel.tsx:63、src/pages/desktopAssetFormDraft.ts:53、src/pages/desktopAssetFormDraft.ts:102、src/pages/desktopAssetFormSubmit.ts:42、src/pages/desktopAssetFormSubmit.ts:43、src/pages/desktopAssetFormSubmit.ts:86、src/pages/desktopAssetFormSubmit.ts:107、src/pages/desktopAssetFormSubmit.ts:136、src/pages/desktopAssetImportDraft.ts:59 · preset · desktop:call · historyCoverage.naming.ts|
|assets.preview|预览资料文件|P5 需文件授权或跨资源恢复 · src/pages/useDesktopAssetPreviewController.ts:28 · grant · desktop:call · historyCoverage.assets.ts|
|assets.reconnect|重连资料|P5 需文件授权或跨资源恢复 · src/pages/desktopAssetFormDraft.ts:37、src/pages/desktopAssetFormSubmit.ts:44、src/pages/desktopAssetFormSubmit.ts:45、src/pages/desktopAssetFormSubmit.ts:105、src/pages/desktopAssetFormSubmit.ts:136 · identical · desktop:call · historyCoverage.repairs.ts|
|manuscripts.attachMedia|挂接媒体|P5 需文件授权或跨资源恢复 · src/pages/useDesktopRecordingAttach.tsx:182 · replacement · desktop:call · historyCoverage.manuscripts.ts|
|manuscripts.completeSourceAlignment|完成来源对齐|P5 需文件授权或跨资源恢复 · src/pages/useDesktopSourceAlignment.ts:221、src/pages/useSourceAlignmentCompletion.ts:217 · offset · desktop:call · historyCoverage.alignment.ts|
|manuscripts.detachMedia|解除媒体|P5 需文件授权或跨资源恢复 · src/pages/useDesktopManuscriptMediaController.tsx:89 · timed · desktop:call · historyCoverage.manuscripts.ts|
|manuscripts.saveSourceAlignment|保存对齐进度|P5 需文件授权或跨资源恢复 · src/pages/useDesktopSourceAlignment.ts:97 · offset · desktop:call · historyCoverage.alignment.ts|
|naming.previewFile|预览导入文件名|P5 需文件授权或跨资源恢复 · src/pages/useImportNaming.ts:72 · single · desktop:call · historyCoverage.naming.ts|
|participants.save#localProof|登记本地证明材料|P5 需文件授权或跨资源恢复 · src/pages/useParticipantEditor.ts:125 · localProof · desktop:call · historyCoverage.participants.ts · 指南 participant-proof participant-proof-png participant-proof-playback|
|project.location|定位项目文件夹|P5 需文件授权或跨资源恢复 · src/pages/useDesktopProjectSidebarController.ts:34、src/pages/useDesktopProjectSidebarController.ts:66、src/pages/useMetadataFormDraft.ts:58 · folder · desktop:call · historyCoverage.queries.ts|
|recordings.attach|保存口述录音|P5 需文件授权或跨资源恢复 · src/pages/oralTake.ts:239 · append · desktop:call · historyCoverage.recordings.ts · 指南 transcription-oral|
|recordings.detach|移除口述录音|P5 需文件授权或跨资源恢复 · src/pages/oralControllerApi.ts:532 · first · desktop:call · historyCoverage.recordings.ts|
|recordings.read|读取口述录音|P5 需文件授权或跨资源恢复 · src/pages/DesktopTranscriptionMergeDialog.tsx:458、src/pages/oralTake.ts:159 · bytes · desktop:call · historyCoverage.recordings.ts|
|creation.create|创建并进入已配置的新项目|src/pages/useDesktopProjectCreationController.ts P5 选父目录后以 grantId 交创建字段，提交成功且清理完成才打开。需路径授权、发布核实和重开。 · desktop:choose-creation-parent、desktop:create-configured-project、desktop:open-created-project · 指南 from-empty-practice-import-reopen creation-language-groups project-language-selection|
|creation.inspect|核实建库状态|src/components/desktop/DesktopProjectCreationDialog.tsx P5 model.command(inspect) → 读取已发布或待处理状态，需核验原授权和状态。 · desktop:project-creation-command|
|creation.resume|续建项目或完成发布清理|src/components/desktop/DesktopProjectCreationDialog.tsx P5 model.command(resume) → 续作原授权任务，防止重复创建，需核验原授权和状态。 · desktop:project-creation-command|
|creation.cancel|取消建库|src/components/desktop/DesktopProjectCreationDialog.tsx P5 model.command(cancel) → 确认未发布或已提交后关闭流程，需核验原授权和状态。 · desktop:project-creation-command|
|creation.abandon|放弃未决建库尝试|src/components/desktop/DesktopProjectCreationDialog.tsx P5 model.command(abandon) → 先警告再放弃，不推定已发布目录安全可删，需核验原授权和状态。 · desktop:project-creation-command|
|recent.open|打开已存在的项目|src/pages/useDesktopRecentProjectsController.ts P4 手选、最近及启动恢复汇入现有或新会话。需身份、锁和 epoch。兼容选目录/开会话不另计。 · desktop:choose-existing-project、desktop:open-recent-project、desktop:restore-startup-project、desktop:open-session、desktop:choose-folder|
|recent.remove|从最近列表移除记录|src/pages/useDesktopRecentProjectsController.ts P4 removeRecentProject 后刷新记录，按身份与位置核验，不删除项目。 · desktop:remove-recent-project|
|recent.relocate|更新已移动项目的位置|src/pages/useDesktopRecentProjectsController.ts P5 最近项目和 src/desktop/projectCenterHost.ts relocate 均核身份后更新登记及适用的最近记录，需本地路径授权。 · desktop:relocate-recent-project、desktop:project-center|
|session.inspectClose|检查关闭项目的影响|electron/projectClose.ts P4 inspectProjectClose 返回忙碌、部分释放、历史等状态，草稿由 src/desktop/projectClose.ts 另查，需核验活动目标。 · desktop:inspect-project-close|
|session.close|关闭无草稿的当前项目|src/desktop/projectClose.ts P4 closeProjectSession 确认历史并释放会话，兼容入口不另计。必须区分过期、阻断和部分释放。 · desktop:close-project-session、desktop:close-session、desktop:flush-close-result、desktop:discard-close · 指南 project-close|
|center.restoreManuscript|通过项目中心恢复文稿|src/desktop/projectCenterHost.ts P5 restore-item(manuscript) → restoreProjectCenterItem，按登记项目授权、锁及默认项冲突检查，刷新受影响会话。 · desktop:project-center|
|center.restoreLayer|通过项目中心恢复层|src/desktop/projectCenterHost.ts P5 restore-item(layer) → restoreProjectCenterItem，按登记项目授权、锁及默认项冲突检查，刷新受影响会话。 · desktop:project-center|
|center.restoreRecording|通过项目中心恢复录音|src/desktop/projectCenterHost.ts P5 restore-item(recording) → restoreProjectCenterItem，按登记项目授权、锁及默认项冲突检查，刷新受影响会话。 · desktop:project-center|
|center.restoreAsset|通过项目中心恢复材料|src/desktop/projectCenterHost.ts P5 restore-item(asset) → restoreProjectCenterItem，按登记项目授权、锁及默认项冲突检查，刷新受影响会话。 · desktop:project-center|
|center.restoreBackup|恢复备份到空目录|src/desktop/projectCenterHost.ts P5 restore-backup → backup.restore，需目的地授权和重验。非空目标拒绝，未提供覆盖恢复。 · desktop:project-center|
|center.openRestored|凭恢复凭据打开副本|src/desktop/projectCenterHost.ts P5 open-restored 校验 owner、token、会话与目录身份，成功后凭据失效，不能任意打开路径。 · desktop:project-center|
|alignment.cancelCompletion|中止正在完成的源对齐|src/pages/useSourceAlignmentCompletion.ts P5 cancelSourceAlignmentCompletion 以 operationId 中断在途完成，需核实晚到提交，区别于放弃整个草案。 · desktop:source-alignment-cancel-completion|
|settings.locale|切换界面与命令行语言偏好|src/pages/useDesktopShellPreferences.ts P4 handleLocaleChange 预加载字典并保存，再由 syncCliLocale 同步设备偏好，需跨进程重开验证。 · desktop:cli-locale|
|settings.shortcuts|查找当前快捷键绑定|src/components/settings/DesktopShortcutSettings.tsx P4 loadUserOverrides 合并默认键后按命令或组合键查询，需设备上下文。|
|media.playback|播放文稿音视频及定位选段|src/pages/useDesktopTranscriptionMediaController.ts P4 会话授权媒体通过播放器按选段定位、播放与暂停，需本地会话控制，禁止透传媒体 URL。 · desktop:media-url · 指南 playback-scroll|
|media.replay|退出试听并跳转播放位置|src/pages/desktopPlaybackPreferences.ts P4 replayBack / seekForward 退出原范围并按秒偏移，需核验当前媒体与实际时间。 · 指南 replay-controls|
|media.loop|循环播放所选范围|src/pages/desktopPlaybackPreferences.ts P4 toggleRangeLoop 设置选段循环，按起止位置和退出状态核实。|
|media.frameStep|逐帧定位视频时间|src/pages/DesktopVideoFrameControls.tsx P4 step(±1) → 当前帧时间，可供标注使用，需媒体身份与帧索引。|
|media.oralCapture|使用麦克风采集口述片段|src/pages/oralControllerApi.ts P5 getUserMedia → MediaRecorder，可暂停、继续、放弃或重试。需本机设备授权；录入后的关联与转写另按领域结果计。|
|media.cancelVad|取消自动分段检测|src/pages/useDesktopTranscriptionAutoSegmentController.ts P4 request.abort 仅检测中可用，保存开始后不能推断已取消。正式生成计 units.autoSegment。|
|session.saveClose|保存未提交修改并关闭项目|src/desktop/projectClose.ts P4 electron/desktopCloseFlush.ts 汇总各参与者，save / retrySave / verifySave 按版本处理草稿并重验；失败保留待核实状态，不自动丢弃。 · desktop:close-project-session、desktop:flush-close、desktop:flush-close-result · 指南 save-close-reopen save-explicit-close-reopen-en-us save-explicit-close-reopen-zh-cn|
|session.retryRelease|核实关闭结果并续做未完成的释放|src/desktop/projectClose.ts P4 verifyClose / retryRelease 检查 partial 和 closed，须重验原会话，不能误关新项目。 · desktop:inspect-project-close、desktop:close-project-session|
|session.hideInactive|从已打开列表关闭非当前项目|src/desktop/projectClose.ts P4 非当前且空闲时 removeRow，仅移除工作区条目，区别于删除最近记录和释放写者。|
|settings.changeShortcut|修改单项快捷键绑定|src/components/settings/DesktopShortcutRecorder.tsx P4 save 保存自定义键，需校验冲突和重新载入。|
|settings.resetShortcut|恢复单项默认快捷键|src/components/settings/DesktopShortcutSettings.tsx P4 reset 检查冲突后 removeUserOverride 并重读，不得清空其他绑定。|
|settings.snap|设置时间轴边界吸附|src/pages/DesktopWavePreferences.tsx P4 setSnap 持久化本机偏好并影响 DesktopTranscriptionLane 拖动行为，不直接改写边界。|
|settings.playbackRate|保存默认播放速度|src/pages/desktopPlaybackPreferences.ts P4 saveDefaultRate 保存本机速率，需重新加载校验，与当次播放分开。|

#### 待随模块交付

|ID|业务结果或归并原因|依据与依赖|
|---|---|---|
|analysis.listCandidates|列出分析候选|切片 2 标注与分析 · src/pages/useDesktopAnalysisReview.ts:39 · empty · desktop:call · historyCoverage.runReads.ts|
|analysis.listMorphemes|查看语素|切片 2 标注与分析 · src/pages/useDesktopAnnotationWords.ts:41、src/pages/useDesktopAnnotationWords.ts:123 · tokens · desktop:call · historyCoverage.runReads.ts|
|analysis.listWords|查看词序列|切片 2 标注与分析 · src/pages/useDesktopAnnotationWords.ts:41、src/pages/useDesktopAnnotationWords.ts:119 · tokens · desktop:call · historyCoverage.runReads.ts|
|analysis.readState|查看分析状态|切片 2 标注与分析 · src/pages/useDesktopAnalysisReview.ts:38、src/pages/useDesktopAnalysisReview.ts:78、src/pages/useDesktopAnnotationWords.ts:104 · unit · desktop:call · historyCoverage.runReads.ts|
|notes.list/token|列词笔记|切片 2 标注与分析 · src/pages/DesktopAnchoredNoteField.tsx:29、src/pages/DesktopScopeNote.tsx:25、src/pages/useDesktopProjectReadQueries.ts:231、src/pages/useDesktopSegmentFilterController.ts:88、src/pages/useDesktopTranscriptionMetadataController.tsx:62 · unit · desktop:call · historyCoverage.runReads.ts · src/pages/DesktopAnnotationPage.tsx:193|
|notes.list/morpheme|列语素笔记|切片 2 标注与分析 · src/pages/DesktopAnchoredNoteField.tsx:29、src/pages/DesktopScopeNote.tsx:25、src/pages/useDesktopProjectReadQueries.ts:231、src/pages/useDesktopSegmentFilterController.ts:88、src/pages/useDesktopTranscriptionMetadataController.tsx:62 · unit · desktop:call · historyCoverage.runReads.ts · src/pages/DesktopAnnotationPage.tsx:231|
|notes.list/node|列分析节点笔记|切片 2 标注与分析 · src/pages/DesktopAnchoredNoteField.tsx:29、src/pages/DesktopScopeNote.tsx:25、src/pages/useDesktopProjectReadQueries.ts:231、src/pages/useDesktopSegmentFilterController.ts:88、src/pages/useDesktopTranscriptionMetadataController.tsx:62 · unit · desktop:call · historyCoverage.runReads.ts · src/pages/DesktopAnalysisPage.tsx:68|
|analysis.accept|采纳分析建议|切片 2 标注与分析 · src/pages/useDesktopAnalysisReview.ts:84 · graph · desktop:call · historyCoverage.analysis.ts|
|analysis.apply|应用分析修改|切片 2 标注与分析 · src/pages/useDesktopAnnotationWords.ts:107 · graph · desktop:call · historyCoverage.analysis.ts|
|analysis.restore|恢复分析版本|切片 2 标注与分析 · src/pages/useDesktopAnalysisReview.ts:85 · graph · desktop:call · historyCoverage.analysis.ts|
|analysis.segmentMorphemes|切分语素|切片 2 标注与分析 · src/pages/DesktopAnnotationPage.tsx:243、src/pages/useDesktopAnnotationWords.ts:85 · graph · desktop:call · historyCoverage.analysis.ts|
|analysis.segmentWords|切分词|切片 2 标注与分析 · src/pages/useDesktopAnnotationWords.ts:59 · graph · desktop:call · historyCoverage.analysis.ts|
|notes.create/token|为词添加笔记|切片 2 标注与分析 · src/pages/DesktopAnchoredNoteField.tsx:57、src/pages/DesktopScopeNote.tsx:47、src/pages/desktopUnitNoteActions.ts:50、src/pages/desktopUnitNoteActions.ts:75、src/pages/desktopUnitNoteActions.ts:130 · project · desktop:call · historyCoverage.contentNotes.ts · src/pages/DesktopAnnotationPage.tsx:193|
|notes.create/morpheme|为语素添加笔记|切片 2 标注与分析 · src/pages/DesktopAnchoredNoteField.tsx:57、src/pages/DesktopScopeNote.tsx:47、src/pages/desktopUnitNoteActions.ts:50、src/pages/desktopUnitNoteActions.ts:75、src/pages/desktopUnitNoteActions.ts:130 · project · desktop:call · historyCoverage.contentNotes.ts · src/pages/DesktopAnnotationPage.tsx:231|
|notes.create/node|为分析节点添加笔记|切片 2 标注与分析 · src/pages/DesktopAnchoredNoteField.tsx:57、src/pages/DesktopScopeNote.tsx:47、src/pages/desktopUnitNoteActions.ts:50、src/pages/desktopUnitNoteActions.ts:75、src/pages/desktopUnitNoteActions.ts:130 · project · desktop:call · historyCoverage.contentNotes.ts · src/pages/DesktopAnalysisPage.tsx:68|
|attachments.list|列词典附件|切片 3 词典及词条附件 · src/pages/DesktopLexiconAttachments.tsx:51 · lexeme · desktop:call · historyCoverage.assets.ts|
|lexicon.getEntry|查看词条|切片 3 词典及词条附件 · src/pages/useDesktopLexiconController.ts:63 · entry · desktop:call · historyCoverage.lexicon.ts|
|lexicon.listLinkCandidates|搜索词义候选|切片 3 词典及词条附件 · src/pages/useDesktopLexiconController.ts:35 · entry · desktop:call · historyCoverage.lexicon.ts|
|lexicon.listTokenLinks|查看已关联词义|切片 3 词典及词条附件 · src/pages/useDesktopAnnotationLexemeLinks.ts:48、src/pages/useDesktopAnnotationLexemeLinks.ts:63 · token · desktop:call · historyCoverage.lexicon.ts|
|lexicon.matchLink|匹配词形|切片 3 词典及词条附件 · src/pages/useDesktopAnnotationLexemeLinks.ts:104 · folded · desktop:call · historyCoverage.lexicon.ts|
|attachments.removeLink|解除词典附件关联|切片 3 词典及词条附件 · src/pages/DesktopLexiconAttachments.tsx:103 · last · desktop:call · historyCoverage.links.ts|
|lexicon.clearTokenLink|取消词义关联|切片 3 词典及词条附件 · src/pages/useDesktopAnnotationLexemeLinks.ts:180 · existing · desktop:call · historyCoverage.lexicon.ts|
|lexicon.createLinkedEntry|新建词条并关联|切片 3 词典及词条附件 · src/pages/useDesktopAnnotationLexemeLinks.ts:163 · combined · desktop:call · historyCoverage.lexicon.ts|
|lexicon.replaceTokenLink|关联或替换词义|切片 3 词典及词条附件 · src/pages/useDesktopAnnotationLexemeLinks.ts:118、src/pages/useDesktopAnnotationLexemeLinks.ts:135 · existing · desktop:call · historyCoverage.lexicon.ts|
|lexicon.saveEntry#new|新建词条|切片 3 词典及词条附件 · src/pages/useDesktopLexiconController.ts:123、src/pages/useDesktopLexiconController.ts:131 · new · desktop:call · historyCoverage.lexicon.ts|
|lexicon.saveEntry#linked|编辑已有词条|切片 3 词典及词条附件 · src/pages/useDesktopLexiconController.ts:123、src/pages/useDesktopLexiconController.ts:131 · linked · desktop:call · historyCoverage.lexicon.ts|
|attachments.publish|添加词典附件|切片 3 词典及词条附件 · src/pages/DesktopLexiconAttachments.tsx:131 · lexeme · desktop:call · historyCoverage.links.ts|
|attachments.read|读取词典附件|切片 3 词典及词条附件 · src/pages/DesktopLexiconAttachments.tsx:78 · bytes · desktop:call · historyCoverage.assets.ts|
|corpus.query|检索语料|切片 4 语料检索 · src/pages/useDesktopCorpusQuery.ts:64 · text · desktop:call · historyCoverage.lexicon.ts|
|workspace.findLexemes|按关键词筛选词条|切片 3 词典及词条附件 · src/pages/DesktopLexiconPage.tsx filterDesktopLexemes 在词条集合中选出匹配项，需对照词头及义项标签匹配规则。|
|workspace.downloadAttachment|另存词条附件到本机|切片 3 词典及词条附件 · src/pages/DesktopLexiconAttachments.tsx 已读附件生成 Blob URL 并通过 download 下载。文件交付区别于 attachments.read，需路径授权及拒绝覆盖。|
|workspace.locateHit|从语料命中定位到文稿片段|切片 4 语料检索 · src/pages/DesktopCorpusPage.tsx onLocate → desktopCorpusLocateHref，需传递文稿、层和片段身份，拒绝陈旧目标。|

#### 归并与排除

|ID|业务结果或归并原因|依据与依赖|
|---|---|---|
|units.updateBoundary|LegacyProjectReadHarness 调用 moveBoundary，正式拖动走 units.moveSharedBoundary|src/pages/useDesktopProjectReadController.ts:226 · legacy · desktop:call · historyCoverage.times.ts|
|units.split#cut|正式切分只传预览基准及可选时间，未提供 cutIndex/rawInput，P4 复核|src/pages/useDesktopProjectReadController.ts:214、src/pages/useDesktopSplitConfirmation.tsx:55 · cut · desktop:call · historyCoverage.trees.ts|
|layers.move|同一宿主内排序的按钮与拖放归并为 layers.place，不改变关联|src/pages/useDesktopTranscriptionLayerController.ts:248 · up · desktop:call · historyCoverage.layers.ts|
|assets.restore|desktopAssetMenu 仅触发回收，恢复和永久清理由 center 按项目授权计|src/pages/useDesktopAssetLifecycleController.ts:132 · recycle · desktop:call · historyCoverage.links.ts|
|assets.purge|desktopAssetMenu 仅触发回收，恢复和永久清理由 center 按项目授权计|src/pages/useDesktopAssetLifecycleController.ts:133 · manual · desktop:call · historyCoverage.cleanup.ts|
|assets.import#file|文件名是普通导入参数，归并 standalone；预设消耗序号另计|src/pages/ImportOutcomePanel.tsx:63、src/pages/desktopAssetFormDraft.ts:53、src/pages/desktopAssetFormDraft.ts:102、src/pages/desktopAssetFormSubmit.ts:42、src/pages/desktopAssetFormSubmit.ts:43、src/pages/desktopAssetFormSubmit.ts:86、src/pages/desktopAssetFormSubmit.ts:107、src/pages/desktopAssetFormSubmit.ts:136、src/pages/desktopAssetImportDraft.ts:59 · file · desktop:call · historyCoverage.naming.ts|
|speakers.create|DesktopSpeakerCatalogPanel 仅旧测试壳，目录新增与编辑按 participants.save 计。P2 保留最小创建合同对照，禁止扩权|src/pages/useDesktopSpeakerCatalog.ts:105 · directory · desktop:call · historyCoverage.speakers.ts|
|speakers.patch|DesktopSpeakerCatalogPanel 仅旧测试壳，目录新增与编辑按 participants.save 计。P2 保留最小创建合同对照，禁止扩权|src/pages/useDesktopSpeakerCatalog.ts:114 · fields · desktop:call · historyCoverage.speakers.ts|
|analysis.import|分析内部合同，随切片 2 标注与候选审阅复核|仅合同线索 · graph · desktop:call · historyCoverage.analysis.ts|
|analysis.merge|分析内部合同，随切片 2 标注与候选审阅复核|仅合同线索 · graph · desktop:call · historyCoverage.analysis.ts|
|analysis.split|分析内部合同，随切片 2 标注与候选审阅复核|仅合同线索 · graph · desktop:call · historyCoverage.analysis.ts|
|analysis.submit|分析内部合同，随切片 2 标注与候选审阅复核|仅合同线索 · suggestion · desktop:call · historyCoverage.runs.ts|
|assets.candidate|候选或目录内部读取，随资料目录和文件选择核实，P5|仅合同线索 · duplicate · desktop:call · historyCoverage.assets.ts|
|assets.inspect|候选或目录内部读取，随资料目录和文件选择核实，P5|仅合同线索 · ready · desktop:call · historyCoverage.assets.ts|
|assets.list|候选或目录内部读取，随资料目录和文件选择核实，P5|仅合同线索 · deleted · desktop:call · historyCoverage.assets.ts|
|assets.previewDelete|预演或资源释放，归并资料回收及预览，P5|src/pages/useDesktopAssetLifecycleController.ts:38 · linked · desktop:call · historyCoverage.assets.ts|
|assets.previewPurge|预演或资源释放，归并资料回收及预览，P5|src/pages/useDesktopAssetLifecycleController.ts:39 · deleted · desktop:call · historyCoverage.assets.ts|
|assets.releasePreview|预演或资源释放，归并资料回收及预览，P5|src/pages/useDesktopAssetPreviewController.ts:21 · revoke · desktop:call · historyCoverage.assets.ts|
|attachments.finishCleanup|提交后清理或重投，不可独立发起|仅合同线索 · queued · desktop:call · historyCoverage.cleanup.ts|
|media.finishCleanup|提交后清理或重投，不可独立发起|仅合同线索 · expired · desktop:call · historyCoverage.cleanup.ts|
|sources.redeliver|提交后清理或重投，不可独立发起|仅合同线索 · pending · desktop:call · historyCoverage.delivery.ts|
|imports.reconcile|提交后清理或重投，不可独立发起|仅合同线索 · receipt · desktop:call · historyCoverage.queries.ts|
|bridges.get|随语言目录、转换规则查询或建稿核实，P3|仅合同线索 · existing · desktop:call · historyCoverage.catalog.ts|
|catalog.ensureProjectDefinition|随语言目录、转换规则查询或建稿核实，P3|仅合同线索 · new · desktop:call · historyCoverage.catalog.ts|
|catalog.getLanguage#tile|分布服务，按 map 域及外发范围计|src/pages/useDirectoryDetail.ts:19、src/pages/useProjectInfoSummary.ts:30 · tile · desktop:distribution-tile · historyCoverage.catalog.ts|
|catalog.getLanguage#search|分布服务，按 map 域及外发范围计|src/pages/useDirectoryDetail.ts:19、src/pages/useProjectInfoSummary.ts:30 · search · desktop:distribution-search · historyCoverage.catalog.ts|
|catalog.getLanguage#reverse|分布服务，按 map 域及外发范围计|src/pages/useDirectoryDetail.ts:19、src/pages/useProjectInfoSummary.ts:30 · reverse · desktop:distribution-reverse · historyCoverage.catalog.ts|
|conversations.create|旧面板或内部合同，桌面正式入口未挂载，5b 复核|仅合同线索 · project · desktop:call · historyCoverage.records.ts|
|conversations.list|旧面板或内部合同，桌面正式入口未挂载，5b 复核|仅合同线索 · project · desktop:call · historyCoverage.runReads.ts|
|conversations.patch|旧面板或内部合同，桌面正式入口未挂载，5b 复核|仅合同线索 · project · desktop:call · historyCoverage.records.ts|
|messages.append|旧面板或内部合同，桌面正式入口未挂载，5b 复核|仅合同线索 · project · desktop:call · historyCoverage.records.ts|
|messages.list|旧面板或内部合同，桌面正式入口未挂载，5b 复核|仅合同线索 · conversation · desktop:call · historyCoverage.runReads.ts|
|customFields.addOption|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · select · desktop:call · historyCoverage.fields.ts|
|customFields.createDefinition|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · new · desktop:call · historyCoverage.fields.ts|
|customFields.importDefinition|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · create · desktop:call · historyCoverage.fields.ts|
|customFields.locateValues|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · shared · desktop:call · historyCoverage.fields.ts|
|customFields.migrateDefinition|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · twoManuscripts · desktop:call · historyCoverage.fields.ts|
|customFields.missingFields|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · required · desktop:call · historyCoverage.fields.ts|
|customFields.missingUnitFields|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · required · desktop:call · historyCoverage.fields.ts|
|customFields.previewMigration|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · shared · desktop:call · historyCoverage.fields.ts|
|customFields.previewPurge|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · shared · desktop:call · historyCoverage.fields.ts|
|customFields.previewUnitValue|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · unit · desktop:call · historyCoverage.fields.ts|
|customFields.previewValue|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · manuscript · desktop:call · historyCoverage.fields.ts|
|customFields.purgeDefinition|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · confirmed · desktop:call · historyCoverage.fields.ts|
|customFields.removeUnitValue|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · unit · desktop:call · historyCoverage.fields.ts|
|customFields.removeValue|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · manuscript · desktop:call · historyCoverage.fields.ts|
|customFields.setUnitValue|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · unit · desktop:call · historyCoverage.fields.ts|
|customFields.setValue|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · manuscript · desktop:call · historyCoverage.fields.ts|
|customFields.updateDefinition|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · rename · desktop:call · historyCoverage.fields.ts|
|customFields.updateOptionLabel|字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核|仅合同线索 · select · desktop:call · historyCoverage.fields.ts|
|deletion.listDue|项目中心回收与提醒流程，按 center 域及具体对象计，P5|仅合同线索 · week · desktop:call · historyCoverage.media.ts|
|layers.restore|项目中心回收与提醒流程，按 center 域及具体对象计，P5|仅合同线索 · soft · desktop:call · historyCoverage.layers.ts|
|manuscripts.listDeleted|项目中心回收与提醒流程，按 center 域及具体对象计，P5|仅合同线索 · retained · desktop:call · historyCoverage.manuscripts.ts|
|manuscripts.purge|项目中心回收与提醒流程，按 center 域及具体对象计，P5|仅合同线索 · expired · desktop:call · historyCoverage.manuscripts.ts|
|manuscripts.restore|项目中心回收与提醒流程，按 center 域及具体对象计，P5|仅合同线索 · retained · desktop:call · historyCoverage.manuscripts.ts|
|manuscripts.showReminder|项目中心回收与提醒流程，按 center 域及具体对象计，P5|仅合同线索 · first · desktop:call · historyCoverage.media.ts|
|media.listDeleted|项目中心回收与提醒流程，按 center 域及具体对象计，P5|仅合同线索 · retention · desktop:call · historyCoverage.media.ts|
|media.restoreRegistered|项目中心回收与提醒流程，按 center 域及具体对象计，P5|仅合同线索 · deleted · desktop:call · historyCoverage.media.ts|
|media.showReminder|项目中心回收与提醒流程，按 center 域及具体对象计，P5|仅合同线索 · first · desktop:call · historyCoverage.media.ts|
|exchange.exportJym|已按 cli.exportJyt 与 cli.exportJym 计，旧交换面板不另计|仅合同线索 · project · desktop:call · historyCoverage.exchange.ts|
|exchange.exportJyt|已按 cli.exportJyt 与 cli.exportJym 计，旧交换面板不另计|仅合同线索 · project · desktop:call · historyCoverage.exchange.ts|
|exchange.exportManuscript|DesktopExchangePanel 仅旧读取壳挂载，P5 复核|仅合同线索 · single · desktop:call · historyCoverage.exchange.ts|
|exchange.importFile#annotation|DesktopExchangePanel 仅旧读取壳挂载，P5 复核|仅合同线索 · annotation · desktop:call · historyCoverage.exchange.ts|
|exchange.importFile#lift|DesktopExchangePanel 仅旧读取壳挂载，P5 复核|仅合同线索 · lift · desktop:call · historyCoverage.exchange.ts|
|exchange.importFile#sourceOnly|DesktopExchangePanel 仅旧读取壳挂载，P5 复核|仅合同线索 · sourceOnly · desktop:call · historyCoverage.exchange.ts|
|exchange.previewImport|DesktopExchangePanel 仅旧读取壳挂载，P5 复核|仅合同线索 · participants · desktop:call · historyCoverage.exchange.ts|
|exchange.releaseImport|DesktopExchangePanel 仅旧读取壳挂载，P5 复核|仅合同线索 · roles · desktop:call · historyCoverage.exchange.ts|
|history.readSummary#inspect|宿主关闭检查与释放，按 session 域计|src/hooks/desktop/useDesktopHistorySummary.ts:44、src/pages/useDesktopProjectReadQueries.ts:81 · inspect · desktop:inspect-project-close · historyCoverage.queries.ts|
|history.readSummary#release|宿主关闭检查与释放，按 session 域计|src/hooks/desktop/useDesktopHistorySummary.ts:44、src/pages/useDesktopProjectReadQueries.ts:81 · release · desktop:close-project-session · historyCoverage.queries.ts|
|history.state|随全局历史状态、撤销和重做验证，P4|src/pages/DesktopHistoryEntry.tsx:31、src/pages/DesktopHistoryEntry.tsx:38、src/pages/useDesktopSourceAlignment.ts:68、src/pages/useDesktopVideoFrameEdit.ts:84、src/pages/useProjectHistoryController.ts:132、src/pages/useProjectHistoryController.ts:136 · shared · desktop:call · historyCoverage.queries.ts|
|units.undo|随全局历史状态、撤销和重做验证，P4|src/pages/useDesktopProjectReadController.ts:201、src/pages/useDesktopSourceAlignment.ts:278 · undo · desktop:call · historyCoverage.controls.ts|
|units.redo|随全局历史状态、撤销和重做验证，P4|src/pages/desktopTranscriptionViewHost.ts:64 · redo · desktop:call · historyCoverage.controls.ts|
|units.undoText|随全局历史状态、撤销和重做验证，P4|仅合同线索 · undo · desktop:call · historyCoverage.controls.ts|
|layers.delete#purge|正式层菜单仅回收或迁移，保留永久清理限制，P5|src/pages/useDesktopTranscriptionLayerController.ts:264 · purge · desktop:call · historyCoverage.layers.ts|
|layers.listDeleted|内部键或预检，随层操作核对，P4|src/pages/useDesktopTranscriptionLayerController.ts:34 · soft · desktop:call · historyCoverage.layerQueries.ts|
|layers.metadata.preview|内部键或预检，随层操作核对，P4|src/pages/useDesktopLayerMetadata.tsx:98 · blocked · desktop:call · historyCoverage.layerQueries.ts|
|layers.previewHosts|内部键或预检，随层操作核对，P4|src/pages/useDesktopTranscriptionLayerController.ts:280 · replace · desktop:call · historyCoverage.layerQueries.ts|
|layers.setHeight|纯展示偏好|src/pages/useDesktopTranscriptionLayerController.ts:251 · taller · desktop:call · historyCoverage.layers.ts|
|layers.setStyle|纯展示偏好|src/pages/useDesktopTranscriptionLayerController.ts:254 · font · desktop:call · historyCoverage.layers.ts|
|lexicon.linkSense|旧词典或笔记合同，当前词义绑定走 replaceTokenLink，P4 复核|仅合同线索 · token · desktop:call · historyCoverage.lexicon.ts|
|lexicon.removeSense|旧词典或笔记合同，当前词义绑定走 replaceTokenLink，P4 复核|仅合同线索 · free · desktop:call · historyCoverage.lexicon.ts|
|notes.listLexeme|旧词典或笔记合同，当前词义绑定走 replaceTokenLink，P4 复核|仅合同线索 · sense · desktop:call · historyCoverage.lexicon.ts|
|notes.saveLexeme|旧词典或笔记合同，当前词义绑定走 replaceTokenLink，P4 复核|仅合同线索 · sense · desktop:call · historyCoverage.lexicon.ts|
|manuscripts.attachMediaPreview|归并挂接、解除、回收和完成对齐的预演，P5|src/pages/useDesktopRecordingAttach.tsx:127 · replacement · desktop:call · historyCoverage.manuscripts.ts|
|manuscripts.detachMediaPreview|归并挂接、解除、回收和完成对齐的预演，P5|src/pages/useDesktopManuscriptMediaController.tsx:53 · timed · desktop:call · historyCoverage.manuscripts.ts|
|manuscripts.previewDelete|归并挂接、解除、回收和完成对齐的预演，P5|src/pages/DesktopDashboardDeleteDialog.tsx:42、src/pages/DesktopDashboardDeleteDialog.tsx:77 · linked · desktop:call · historyCoverage.manuscripts.ts|
|manuscripts.previewSourceAlignmentCompletion|归并挂接、解除、回收和完成对齐的预演，P5|src/pages/useSourceAlignmentCompletion.ts:97 · pending · desktop:call · historyCoverage.alignment.ts|
|manuscripts.create|旧建稿或视图分派声明，建稿按 createConfigured 计，P4 复核|仅合同线索 · media · desktop:call · historyCoverage.creations.ts|
|manuscripts.createText|旧建稿或视图分派声明，建稿按 createConfigured 计，P4 复核|src/pages/desktopTranscriptionViewHost.ts:70 · empty · desktop:call · historyCoverage.creations.ts|
|manuscripts.retime|旧建稿或视图分派声明，建稿按 createConfigured 计，P4 复核|src/desktop/transcriptionViewMethods.ts:31 · timed · desktop:call · historyCoverage.manuscripts.ts|
|media.create|旧录音入口，资料导入与重连按 assets 计，P5 复核|仅合同线索 · register · desktop:call · historyCoverage.media.ts|
|media.reregister|旧录音入口，资料导入与重连按 assets 计，P5 复核|仅合同线索 · created · desktop:call · historyCoverage.media.ts|
|modelRuns.abandon|默认关闭的候选面板，5a 复核|仅合同线索 · task · desktop:call · historyCoverage.runs.ts|
|modelRuns.accept|默认关闭的候选面板，5a 复核|src/pages/desktopTranscriptionViewHost.ts:78 · new-unit · desktop:call · historyCoverage.runs.ts|
|modelRuns.listAcceptable|默认关闭的候选面板，5a 复核|仅合同线索 · finished · desktop:call · historyCoverage.runReads.ts|
|modelRuns.preview|默认关闭的候选面板，5a 复核|仅合同线索 · task · desktop:call · historyCoverage.runs.ts|
|modelRuns.readAcceptance|默认关闭的候选面板，5a 复核|仅合同线索 · missing · desktop:call · historyCoverage.runReads.ts|
|points.get|详情或内部读取随列表核实，P3|仅合同线索 · identity · desktop:call · historyCoverage.points.ts|
|units.get|详情或内部读取随列表核实，P3|仅合同线索 · existing · desktop:call · historyCoverage.test.ts|
|references.listLinks|未装配独立来源与引用编辑页，P4 复核|仅合同线索 · token · desktop:call · historyCoverage.lexicon.ts|
|sources.create|未装配独立来源与引用编辑页，P4 复核|仅合同线索 · project · desktop:call · historyCoverage.records.ts|
|sources.patch|未装配独立来源与引用编辑页，P4 复核|仅合同线索 · project · desktop:call · historyCoverage.records.ts|
|units.clearAlignmentPreview|归并对应片段编辑的预演、准备与回执核实，P4|src/pages/useDesktopClearAlignment.tsx:53 · timed · desktop:call · historyCoverage.previews.ts|
|units.deleteManyPreview|归并对应片段编辑的预演、准备与回执核实，P4|src/pages/desktopTranscriptionEdgeActions.ts:350 · selection · desktop:call · historyCoverage.previews.ts|
|units.deletePreview|归并对应片段编辑的预演、准备与回执核实，P4|src/pages/desktopTranscriptionEdgeActions.ts:351 · single · desktop:call · historyCoverage.previews.ts|
|units.inspectEdit|归并对应片段编辑的预演、准备与回执核实，P4|src/pages/desktopDraftReceipt.ts:48、src/pages/useDesktopTranscriptionMergeController.tsx:119、src/pages/useDesktopUnitRecord.tsx:127、src/pages/useInterlocutorAssignment.tsx:121 · receipt · desktop:call · historyCoverage.queries.ts|
|units.inspectTextSave|归并对应片段编辑的预演、准备与回执核实，P4|src/desktop/desktopTextSaveReceipt.ts:16、src/pages/desktopTranscriptionTextKey.ts:130 · receipt · desktop:call · historyCoverage.queries.ts · 指南 workspace-save-unknown|
|units.mergePreview|归并对应片段编辑的预演、准备与回执核实，P4|src/pages/useDesktopMergeStalePreview.ts:33、src/pages/useDesktopTranscriptionMergeController.tsx:63、src/pages/useDesktopTranscriptionMergeController.tsx:162、src/pages/useDesktopTranscriptionMergeController.tsx:173、src/pages/useDesktopTranscriptionMergeController.tsx:179 · adjacent · desktop:call · historyCoverage.previews.ts|
|units.prepareTextEdit|归并对应片段编辑的预演、准备与回执核实，P4|src/pages/desktopTranscriptionTextKey.ts:95、src/pages/desktopTranscriptionTextKey.ts:99、src/pages/useDesktopProjectReadController.ts:276 · empty · desktop:call · historyCoverage.drafts.ts|
|units.previewViewEdit|归并对应片段编辑的预演、准备与回执核实，P4|src/pages/desktopTranscriptionViewHost.ts:198 · restricted · desktop:call · historyCoverage.queries.ts|
|units.splitPreview|归并对应片段编辑的预演、准备与回执核实，P4|src/pages/useDesktopSplitConfirmation.tsx:79、src/pages/useDesktopTranscriptionSplitController.tsx:95 · body · desktop:call · historyCoverage.previews.ts|
|units.untimedInsertPreview|归并对应片段编辑的预演、准备与回执核实，P4|src/pages/useDesktopUntimedCommands.tsx:102 · after · desktop:call · historyCoverage.previews.ts|
|units.reorder|仅旧回执兼容|src/desktop/transcriptionViewMethods.ts:21 · receipt · desktop:call · historyCoverage.trees.ts|
|bibliography.patch|仅见合同测试，未发现正式界面入口。historyCoverage.records → desktop:call 合同 → patchBibliography，按预期修订改年份，撤销、重做、重开后 getBibliographyEntry 仍为新年份。书目域 P4 复核。|仅合同线索 · project · desktop:call · historyCoverage.records.ts|
|bibliography.redeliver|内部诊断补送，无生产 client 包装。historyCoverage.delivery 以既有操作号调用 redeliverBibliography，读回书目标题及 confirmed，重开后送达状态保留。|仅合同线索 · pending · desktop:call · historyCoverage.delivery.ts|
|conversations.redeliver|内部诊断补送，无生产 client 包装。historyCoverage.delivery 以既有操作号调用 redeliverConversation，读回会话标题及 confirmed，重开后送达状态保留。|仅合同线索 · pending · desktop:call · historyCoverage.delivery.ts|
|media.delete|仅见合同测试。historyCoverage.media → deleteRecording，联动三篇文稿并验证撤销、重做及重开删除态。useDesktopAssetLifecycleController 的资料回收走 assets.delete，cliTraces 验证刷新后录音仍在，两者不能等同。媒体域 P5 复核。|仅合同线索 · linked · desktop:call · historyCoverage.media.ts|
|media.previewDelete|仅见合同测试。historyCoverage.media → previewRecordingDelete 返回三篇文稿和运行状态，无删除。useDesktopAssetLifecycleController 的资料预览走 assets.previewDelete，cliTraces 验证真实 client 分发。媒体域 P5 复核。|仅合同线索 · linked · desktop:call · historyCoverage.media.ts|
|messages.clear|仅见合同测试，无生产 client 包装。historyCoverage.records → clearConversationMessages，清除两条消息，撤销、重做并重开后 messages.list 为空。对话域 5b 复核。|仅合同线索 · project · desktop:call · historyCoverage.records.ts|
|messages.update|仅见合同测试，无生产 client 包装。historyCoverage.records → updateMessageBody，按消息 ID 修改正文，撤销、重做并重开后 messages.list 读到更新结果。对话域 5b 复核。|仅合同线索 · project · desktop:call · historyCoverage.records.ts|
|modelRuns.finish|宿主转写内部步骤。useDesktopModelCandidatesController → transcribeProject → projectTranscription 直调 finishModelRun，成功后预览候选，失败不返回正文。historyCoverage.runs 验证状态，projectTranscription.test 验证候选采纳后重开。|仅合同线索 · task · desktop:call · historyCoverage.runs.ts|
|modelRuns.get|宿主内部状态检查。projectTranscription 直调 getModelRun，非 running 时丢弃迟到结果。historyCoverage.runReads 查缺失 ID 返回 null，projectTranscription.test 验证停止后不返回候选。|仅合同线索 · running · desktop:call · historyCoverage.runReads.ts|
|modelRuns.interrupt|打开项目的自动恢复。electron/main → recoverProjectTranscriptions 直调 interruptUnfinishedRuns。cliTraces 验证重开后运行中任务被打断，再重开为 interrupted，待处理数为零。|仅合同线索 · task · desktop:call · historyCoverage.runs.ts|
|modelRuns.start|宿主转写内部步骤。useDesktopModelCandidatesController → transcribeProject → projectTranscription 直调 startModelRun，运行 ID 用于目标指纹及结果校验。historyCoverage.runs 验证 running 且尚不可采纳。|仅合同线索 · running · desktop:call · historyCoverage.runs.ts|
|modelRuns.stopManuscript|内部调度合同，仅见测试调用。historyCoverage.runs → stopManuscriptTasks 按文稿打断运行并废弃候选，拒绝再次完成。projectTranscription.test 验证删除恢复后迟到响应无候选。转写域 5a 复核。|仅合同线索 · task · desktop:call · historyCoverage.runs.ts|
|modelRuns.stopRecording|内部调度合同，仅见测试调用。historyCoverage.runs → stopRecordingTasks 按录音打断运行，读回 interrupted 且废弃一条候选，后续完成和预览均被拒绝。转写域 5a 复核。|仅合同线索 · task · desktop:call · historyCoverage.runs.ts|
|speakers.redeliver|内部诊断补送，无生产 client 包装。historyCoverage.delivery 以既有操作号调用 redeliverSpeaker，读回姓名及 confirmed，重开后送达状态保留。|仅合同线索 · pending · desktop:call · historyCoverage.delivery.ts|
|units.dropRedo|兼容合同，historyCoverage.controls → dropSessionEdit 丢弃重做帧。现行 desktopTranscriptionEdgeActions.dropStale → client.dropHistory → history.drop → history.moved 与 reload，cliTraces 验证重做帧消失且重开后跳过标记仍为假。|仅合同线索 · redo · desktop:call · historyCoverage.controls.ts|
|units.dropUndo|兼容合同，historyCoverage.controls → dropSessionEdit 丢弃撤销帧。现行 desktopTranscriptionEdgeActions.dropStale → client.dropHistory → history.drop → history.moved 与 reload，cliTraces 验证撤销帧消失且重开后跳过标记仍为真。|仅合同线索 · undo · desktop:call · historyCoverage.controls.ts|
|creation.internalHistory|建库历史维护与跨次恢复|src/desktop/projectCreationHistoryHost.ts list / compact / abandon / clear / recover 由测试直接用桥调用，见 tests/e2e-desktop/project-creation-process.spec.ts；正式建库弹窗只调当前 grant 命令，历史管理暂不计。P5 复核。 · desktop:list-project-creations、desktop:change-creation-history、desktop:recover-project-creation|
|recent.remember|自动记录当前项目|src/pages/useDesktopDashboardController.ts 标题变化时更新设备登记，属于打开或编辑的副作用，关闭时也会刷新，P4 不另计。 · desktop:remember-current-project|
|session.transport|传递受校验的领域请求|electron/main.ts desktop:call → callDesktopSessionWithVerifiedFiles。按领域业务结果计，P4 禁止裸 RPC。 · desktop:call|
|files.assetChoice|选择、暂存或取消材料候选|src/pages/useDesktopAssetImportPicker.ts P5 仅为 assets.import、重连和建稿等提供临时凭据；取消候选不等于取消已开始的导入。 · desktop:choose-project-asset、desktop:cancel-project-asset-choice|
|files.exchangeChoice|交换文件选择授权|electron/main.ts P5 仅返回临时 grantId 或取消。导入结果由领域任务计，CLI 导出自行校验 --out，不复用 GUI 凭据。 · desktop:choose-import-file、desktop:choose-export-file|
|files.recordingPicker|旧录音文件复制入口|electron/main.ts copyRecordingIntoProject 仅复制，无当前正式页面调用 importRecording，材料选取另走 chooseProjectAsset。P5 复核。 · desktop:import-recording|
|alignment.backup|完成对齐前备份与提交|electron/main.ts P5 completeSourceAlignmentWithBackup 是 manuscripts.completeSourceAlignment 的备份包装；按领域任务验收豁免、重验与交付。 · desktop:source-alignment-complete-with-backup|
|model.legacyPanel|旧面板选择模型、执行或取消转写|src/pages/DesktopTranscriptionAcceptPanel.tsx 仅 src/test/LegacyProjectReadHarness.tsx 挂载且 desktopModelCandidatesEnabled 默认关。5a 复核，正式口述 recordings.transcribe 另计。 · desktop:choose-local-whisper、desktop:choose-transcription-model、desktop:transcribe-project、desktop:cancel-project-transcription|
|video.proxy|兼容播放副本管理|src/pages/useDesktopVideoProxy.ts desktopVideoAnnotationEnabled 默认关，状态、生成、中止、启用、定位原件和移除均需开关。P5 开放前逐项重审。 · desktop:video-proxy|
|video.package|视频交换包导入与导出|src/pages/DesktopRecentProjectsPage.tsx desktopVideoAnnotationEnabled 默认关。打开副本与 src/pages/useDesktopVideoProxy.ts 导出标注、原件或代理待 P5 分别重审。 · desktop:open-exchange-copy、desktop:video-exchange|
|session.view|保存和恢复工作区布局|electron/workspaceViewIpc.ts P4 设备级视图偏好，不改变业务结果。 · desktop:workspace-view-read、desktop:workspace-view-write · 指南 dense-timeline|
|session.historyMenu|菜单唤起历史面板|electron/main.ts P4 installAppMenu 与事件仅展示面板，撤销重做按领域任务计。 · desktop:history-menu、desktop:show-history|
|help.view|查看帮助与更新提示|electron/main.ts P4 本地帮助视图、尺寸和通知，未产生研究业务结果。 · desktop:help-bounds、desktop:help-closed、desktop:help-updates-changed、desktop:help-updates-state、desktop:open-help、desktop:close-help · 指南 guide-updates-baseline guide-updates-lifecycle guide-updates-context transcription-visual-reading|
|skeleton.probe|骨架探针与宿主演示|electron/main.ts P5 探针、旧选库、示例媒体、密钥及网络测试通道，未被 DesktopApp 用作正式业务入口；不得透传。 · skeleton:abort-request、skeleton:choose-project、skeleton:media-url、skeleton:open-project、skeleton:request-chunk、skeleton:start-request、skeleton:store-secret、skeleton:write-probe|
|storage.adapter|兼容存储桥|electron/main.ts P4 JIEYU_SQLITE_STORAGE_PORT 控制旧存储适配，开库、操作、重开是内部传输。 · storage:call、storage:open、storage:reopen|
|settings.appearance|主题、字号、缩放和面板布局|src/pages/useDesktopShellPreferences.ts P4 仅界面呈现与设备显示偏好，排除于业务任务。|
|settings.cliInstall|安装或卸载终端命令|electron/cliInstall.ts 1e macOS 菜单与 Windows 安装器属于部署维护，不属于研究业务，不能用 CLI 自身可用性代替部署验证。|
|media.waveStyle|调整波形显示增益|src/pages/DesktopWavePreferences.tsx P4 gain 仅为本地显示偏好，不修改原件与音量。|
|session.dailyBackup|开库自动备份|src/db/desktop/projectSession.ts P5 skippedBackup → saveDailyProjectBackup，失败提示但可继续开库；属打开任务副作用，未提供手工新建备份入口。|

以下为技术库存，含待交付与内部方法，不计作额外业务任务。运行 `node scripts/audit-desktop-cli.mjs` 重建，追加 `--check` 比对。分类是保守分流提案，不授予权限。见 [设计](design.md) 与 [计划](tasks.md)。

### 领域汇总

|域|方法|查|写|会|宿|险|候|内|旧|并|
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|analysis|13|4|7|0|0|0|2|0|0|0|
|assets|24|8|6|0|7|1|0|2|0|0|
|attachments|5|1|1|0|2|0|0|1|0|0|
|bibliography|2|0|1|0|0|0|0|1|0|0|
|bridges|4|2|2|0|0|0|0|0|0|0|
|catalog|4|2|2|0|0|0|0|0|0|0|
|conversations|4|1|2|0|0|0|0|1|0|0|
|corpus|1|1|0|0|0|0|0|0|0|0|
|customFields|20|9|9|0|0|2|0|0|0|0|
|deletion|1|0|0|0|0|0|0|1|0|0|
|exchange|6|0|0|0|4|0|0|0|0|2|
|fieldwork|2|1|1|0|0|0|0|0|0|0|
|history|6|0|0|6|0|0|0|0|0|0|
|imports|1|0|0|0|1|0|0|0|0|0|
|layers|24|9|10|5|0|0|0|0|0|0|
|lexicon|10|4|6|0|0|0|0|0|0|0|
|manuscripts|23|8|8|1|3|2|0|1|0|0|
|material|1|1|0|0|0|0|0|0|0|0|
|materialTerms|1|0|1|0|0|0|0|0|0|0|
|media|9|3|2|0|2|0|0|2|0|0|
|messages|4|1|3|0|0|0|0|0|0|0|
|metadata|2|2|0|0|0|0|0|0|0|0|
|modelRuns|11|0|0|0|0|0|11|0|0|0|
|naming|5|4|1|0|0|0|0|0|0|0|
|notes|7|2|5|0|0|0|0|0|0|0|
|orthographies|3|1|2|0|0|0|0|0|0|0|
|participants|3|2|1|0|0|0|0|0|0|0|
|points|6|2|4|0|0|0|0|0|0|0|
|project|5|2|1|0|1|0|0|0|0|1|
|recordings|8|3|0|0|4|0|1|0|0|0|
|references|1|1|0|0|0|0|0|0|0|0|
|sources|3|0|2|0|0|0|0|1|0|0|
|speakers|7|1|5|0|0|0|0|1|0|0|
|units|48|14|21|12|0|0|0|0|1|0|
|合计|274|89|103|24|24|5|14|11|1|3|

### 缺口与阶段图例

- 查 → Q。核实纯读、稳定范围、字段裁剪与分页。写 → W。核实同事务回执、冲突与预演，不合格只转交。
- 会 → S。依赖当前会话、草稿、历史或视图。宿 → F。依赖文件授权、本机位置、临时票据或文件交付。
- 险 → H。永久清理、迁移、跨文件恢复，先保留人工处理。候 → A。模型任务或候选，核对来源与人工采纳。
- 内 → I。清理、重投或提醒等内部步骤，随上层操作验证。旧 → I。仅兼容旧回执。并 → C。与首程已有部分业务重合，不另开同名底层 handler。

### 逐方法证据

全部方法目前均无通用独立 CLI 写、会话转交或 MCP 授权。并类仅概览摘要及整项目两种导出。doctor、diagnose 是独立聚合。任何读候选仍须逐字段审查，尤其是路径、草稿、消息与模型结果。分流规则按名称与策略初筛，业务资格以逐项测试为准。

策略取自 spec。ID 取 check 返回类型顶层 operationId，必／选／无分别表示非可选、可选、未声明。联合分支以斜线分列。不代表运行时必填或已持久化。合同行对应 operationContract.ts，处理文件在 src/db/desktop/ 下。调用线索优先取 client.ts 调用参数中的方法字面量（函数@行号），其次为页面、组件、桌面模块和 Electron 非测试源码（排除 src/desktop/cli/）首个同名字面量，可能是类型或转发，动态调用会漏报。输出取 spec 第三个类型参数，不能代替运行时校验。处理链是历史台账摘要，前缀沿用原台账。场景按分支、预期历史策略、入口排列。测试列省略 src/db/desktop/ 和 historyCoverage. 前缀。

|方法|分流|策略|ID|合同行|处理位置|调用线索|输出类型|处理链|历史场景|测试|
|---|---|---|---|---:|---|---|---|---|---|---|
|analysis.accept|候|undoable|选|6061|desktopCall.ts:2358|receipted@1427|`AnalysisAcceptResult`|FU editAnalysis acceptAnalysis|graph·undoable·call|analysis.ts|
|analysis.apply|写|undoable|选|6031|desktopCall.ts:2304|receipted@1389|`AnalysisApplyResult`|FU editAnalysis applyAnalysis|graph·undoable·call|analysis.ts|
|analysis.import|写|undoable|选|6052|desktopCall.ts:2348|receipted@1400|`AnalysisImportResult`|FU editAnalysis importAnalysis|graph·undoable·call|analysis.ts|
|analysis.listCandidates|查|read|无|6037|desktopCall.ts:2314|once@1404|`AnalysisCandidateRecord[]`|FR listAnalysisCandidates|empty·read·call|runReads.ts|
|analysis.listMorphemes|查|read|无|6046|desktopCall.ts:2333|once@1410|`UnitMorpheme[]`|FR listUnitMorphemes|tokens·read·call|runReads.ts|
|analysis.listWords|查|read|无|6041|desktopCall.ts:2320|once@1406|`UnitWord[]`|FR listUnitWords|tokens·read·call|runReads.ts|
|analysis.merge|写|undoable|选|6076|desktopCall.ts:2376|receipted@1449|`AnalysisRoot`|FU editAnalysis mergeAnalysisNodes|graph·undoable·call|analysis.ts|
|analysis.readState|查|read|无|6036|desktopCall.ts:2310|once@1402|`AnalysisReadState`|FR readAnalysisState|unit·read·call|runReads.ts|
|analysis.restore|写|undoable|选|6066|desktopCall.ts:2364|receipted@1431|`AnalysisRoot`|FU editAnalysis restoreAnalysis|graph·undoable·call|analysis.ts|
|analysis.segmentMorphemes|写|undoable|选|6047|desktopCall.ts:2339|receipted@1414|`UnitMorpheme[]`|FU editAnalysis segmentUnitMorphemes|graph·undoable·call|analysis.ts|
|analysis.segmentWords|写|undoable|选|6042|desktopCall.ts:2324|receipted@1408|`UnitWord[]`|FU editAnalysis segmentUnitWords|graph·undoable·call|analysis.ts|
|analysis.split|写|undoable|选|6071|desktopCall.ts:2370|receipted@1440|`AnalysisRoot`|FU editAnalysis splitAnalysisNode|graph·undoable·call|analysis.ts|
|analysis.submit|候|preserve|无|6057|desktopCall.ts:2354|once@1423|`AnalysisCandidateRecord`|FP submitAnalysis|suggestion·preserve·call|runs.ts|
|assets.cancelImport|宿|read|无|3339|desktopCall.ts:702|once@586|`{ cancelled: true }`|BX cancelAssetCandidate assetScope|staged·read·call|assets.ts|
|assets.candidate|宿|read|无|3335|desktopCall.ts:698|once@584|`AssetCandidateView`|BR describeAssetCandidate assetScope|duplicate·read·call|assets.ts|
|assets.catalog|查|read|无|3384|desktopCall.ts:724|once@594|`AssetCatalogItem[]`|BR readAssetCatalog|linked·read·call|assets.ts|
|assets.delete|写|undoable|必|3230|desktopCall.ts:644|receipted@546|`AssetSnapshot`|BU changeAssetLifecycle|recycle·undoable·call|links.ts|
|assets.get|查|read|无|3343|desktopCall.ts:706|once@588|`AssetSnapshot & Pick<AssetCatalogItem, 'sensitivity'>`|BR readProjectAssetDetails|linked·read·call|assets.ts|
|assets.import|宿|undoable|必|3331|desktopCall.ts:694|receipted@582|`AssetSnapshot`|BU importProjectAsset assetScope|standalone·undoable·call / capture-language·undoable·call / new-linked·undoable·call / reuse-linked·undoable·call / preset·undoable·call / file·undoable·call|links.ts,naming.ts|
|assets.inspect|宿|read|无|3262|desktopCall.ts:657|once@559|`AssetContentInfo`|BX inspectAssetContent|ready·read·call|assets.ts|
|assets.link|写|undoable|必|3419|desktopCall.ts:736|receipted@606|`AssetSnapshot`|BU linkProjectAsset|second·undoable·call|links.ts|
|assets.linkPatch|写|undoable|必|3426|desktopCall.ts:740|receipted@611|`AssetSnapshot`|BU patchProjectAssetLink|purpose·undoable·call|links.ts|
|assets.list|查|read|无|3403|desktopCall.ts:728|once@596|`ProjectAssetRow[]`|BR listProjectAssets|deleted·read·call|assets.ts|
|assets.manuscriptAttachments|查|read|无|3373|desktopCall.ts:718|once@590|`ReturnType<typeof readManuscriptAttachments>`|BR readManuscriptAttachments|linked·read·call|assets.ts|
|assets.patch|写|undoable|必|3407|desktopCall.ts:732|receipted@601|`AssetSnapshot`|BU patchProjectAsset|shared·undoable·call / languages·undoable·call / roster·undoable·call|test.ts,assets.ts,participants.ts|
|assets.preview|宿|read|无|3266|desktopCall.ts:661|once@561|`Awaited<ReturnType<typeof previewProjectAsset>>`|BX previewProjectAsset assetScope|grant·read·call|assets.ts|
|assets.previewDelete|查|read|无|3225|desktopCall.ts:638|once@541|`ReturnType<typeof previewAssetDeletion>`|BR previewAssetDeletion|linked·read·call|assets.ts|
|assets.previewPurge|查|read|无|3217|desktopCall.ts:630|once@534|`ReturnType<typeof previewAssetPurge>`|BR previewAssetPurge|deleted·read·call|assets.ts|
|assets.purge|险|history|必|3221|desktopCall.ts:634|receipted@539|`AssetPurgeResult`|BH! purgeProjectAsset|manual·history·call|cleanup.ts|
|assets.reconnect|宿|preserve|必|3275|desktopCall.ts:671|receipted@568|`{ assetId: string; status: 'ready' }`|BU reconnectProjectAsset assetScope|identical·preserve·call|repairs.ts|
|assets.releasePreview|宿|read|无|3271|desktopCall.ts:665|once@563|`{ released: true }`|BX releaseAssetPreview assetScope|revoke·read·call|assets.ts|
|assets.reminder|内|preserve|必|3238|desktopCall.ts:652|receipted@556|`AssetSnapshot`|BP showAssetReminder|acknowledge·preserve·call|repairs.ts|
|assets.reminders|内|read|无|3250|desktopCall.ts:656|once@557|`ProjectAssetRow[]`|BR listAssetReminders|due·read·call|assets.ts|
|assets.restore|写|undoable|必|3234|desktopCall.ts:648|receipted@551|`AssetSnapshot`|BU changeAssetLifecycle|recycle·undoable·call|links.ts|
|assets.targets|查|read|无|3355|desktopCall.ts:710|once@530|`ReturnType<typeof searchAssetTargets>`|BR searchAssetTargets|manuscripts·read·call|assets.ts|
|assets.unlink|写|undoable|必|3430|desktopCall.ts:744|receipted@616|`AssetSnapshot`|BU unlinkProjectAsset|shared·undoable·call|links.ts|
|assets.uses|查|read|无|3367|desktopCall.ts:714|once@532|`ReturnType<typeof readAssetUses>`|BR readAssetUses|linked·read·call|assets.ts|
|attachments.finishCleanup|内|preserve|无|5612|desktopCall.ts:1921|once@1522|`AttachmentCleanup`|BP! finishAttachmentCleanup|queued·preserve·call|cleanup.ts|
|attachments.list|查|read|无|5604|desktopCall.ts:1913|once@1518|`AttachmentLinkView[]`|BR listAttachmentLinks|lexeme·read·call|assets.ts|
|attachments.publish|宿|undoable|必|5571|desktopCall.ts:1903|receipted@1533|`AttachmentPublication`|BU publishAttachment|lexeme·undoable·call|links.ts|
|attachments.read|宿|read|无|5608|desktopCall.ts:1917|once@1520|`AttachmentBytes`|BR readAttachmentLink|bytes·read·call|assets.ts|
|attachments.removeLink|写|undoable|必|5575|desktopCall.ts:1907|receipted@1538|`AttachmentLinkRemoval`|BU removeAttachmentLink|last·undoable·call|links.ts|
|bibliography.patch|写|undoable|必|6013|desktopCall.ts:2289|见 P0 归并证据|`BibliographyReading`|FU editProjectRecord patchBibliography|project·undoable·call|records.ts|
|bibliography.redeliver|内|preserve|必|6017|desktopCall.ts:2295|见 P0 归并证据|`BibliographyReading`|FP redeliverBibliography|pending·preserve·call|delivery.ts|
|bridges.create|写|undoable|选|4854|desktopCall.ts:1050|receipted@1235|`ProjectBridge`|EU editCatalog createBridge|new·undoable·call|catalog.ts|
|bridges.get|查|read|无|4869|desktopCall.ts:1056|once@1236|`ProjectBridge &#124; null`|ER getBridge|existing·read·call|catalog.ts|
|bridges.list|查|read|无|4872|desktopCall.ts:1060|once@1251|`ProjectBridge[]`|ER listBridges|project·read·call|catalog.ts|
|bridges.update|写|undoable|选|4881|desktopCall.ts:1063|receipted@1253|`ProjectBridge`|EU editCatalog updateBridge|rules·undoable·call|catalog.ts|
|catalog.ensureProjectDefinition|写|undoable|选|4697|desktopCall.ts:1002|receipted@1230|`ProjectLanguage`|EU editCatalog ensureProjectLanguage|new·undoable·call|catalog.ts|
|catalog.getLanguage|查|read|无|4720|desktopCall.ts:1011|once@1231|`ProjectLanguage &#124; null`|ER getProjectLanguage|existing·read·call / tile·read·distribution-tile / search·read·distribution-search / reverse·read·distribution-reverse|catalog.ts|
|catalog.listLanguages|查|read|无|4735|desktopCall.ts:1015|once@1237|`ProjectLanguage[]`|ER listProjectLanguages|project·read·call|catalog.ts|
|catalog.updateLanguage|写|undoable|选|4750|desktopCall.ts:1018|receipted@1243|`ProjectLanguage`|EU editCatalog updateProjectLanguage|bound·undoable·call / place·undoable·call / observation·undoable·call / extensions·undoable·call|catalog.ts|
|conversations.create|写|undoable|选|5963|desktopCall.ts:2243|receipted@1455|`Conversation`|FU editProjectRecord createConversation|project·undoable·call|records.ts|
|conversations.list|查|read|无|5968|desktopCall.ts:2252|once@1459|`Conversation[]`|FR listConversations|project·read·call|runReads.ts|
|conversations.patch|写|undoable|必|5972|desktopCall.ts:2255|once@1471|`ConversationReading`|FU editProjectRecord patchConversation|project·undoable·call|records.ts|
|conversations.redeliver|内|preserve|必|5976|desktopCall.ts:2261|见 P0 归并证据|`ConversationReading`|FP redeliverConversation|pending·preserve·call|delivery.ts|
|corpus.query|查|read|无|5176|desktopCall.ts:1351|once@888|`CorpusQueryPage`|ER queryCorpus|text·read·call|lexicon.ts|
|customFields.addOption|写|undoable|无|5627|desktopCall.ts:1956|receipted@1184|`CustomFieldDefinition`|EU editFieldDefinition|select·undoable·call|fields.ts|
|customFields.createDefinition|写|undoable|无|5619|desktopCall.ts:1930|receipted@1180|`CustomFieldDefinition`|EU editFieldDefinition|new·undoable·call|fields.ts|
|customFields.importDefinition|写|undoable|无|5638|desktopCall.ts:1975|receipted@1188|`CustomFieldDefinition`|EU editFieldDefinition|create·undoable·call|fields.ts|
|customFields.listDefinitions|查|read|无|5703|desktopCall.ts:2043|once@1212|`CustomFieldDefinition[]`|ER listDefinitions|stored·read·call|fields.ts|
|customFields.locateValues|查|read|无|5718|desktopCall.ts:2046|once@1215|`CustomFieldLocation[]`|ER locateCustomFieldValues|shared·read·call|fields.ts|
|customFields.migrateDefinition|险|undoable|无|5727|desktopCall.ts:2058|receipted@1221|`CustomFieldDefinition`|EU editFieldDefinition|twoManuscripts·undoable·call|fields.ts|
|customFields.missingFields|查|read|无|5677|desktopCall.ts:2031|once@1204|`string[]`|ER missingFields|required·read·call|fields.ts|
|customFields.missingUnitFields|查|read|无|5654|desktopCall.ts:2007|once@1196|`string[]`|ER missingUnitFields|required·read·call|fields.ts|
|customFields.previewMigration|查|read|无|5722|desktopCall.ts:2052|once@1217|`CustomFieldMigrationPreview`|ER previewMigration|shared·read·call|fields.ts|
|customFields.previewPurge|查|read|无|5734|desktopCall.ts:2071|once@1223|`CustomFieldPurgePreview`|ER previewPurge|shared·read·call|fields.ts|
|customFields.previewUnitValue|查|read|无|5642|desktopCall.ts:1988|once@1190|`CustomFieldPreview`|ER previewUnitValue|unit·read·call|fields.ts|
|customFields.previewValue|查|read|无|5658|desktopCall.ts:2013|once@1198|`CustomFieldHostPreview`|ER previewFieldValue|manuscript·read·call|fields.ts|
|customFields.purgeDefinition|险|history|无|5738|desktopCall.ts:2077|once@1225|`void`|EU! purgeDefinition|confirmed·history·call|fields.ts|
|customFields.removeUnitValue|写|undoable|无|5650|desktopCall.ts:2000|receipted@1194|`void`|EU editFieldValue|unit·undoable·call|fields.ts|
|customFields.removeValue|写|undoable|无|5674|desktopCall.ts:2025|receipted@1202|`void`|EU editFieldValue|manuscript·undoable·call|fields.ts|
|customFields.searchReferences|查|read|无|5691|desktopCall.ts:2037|once@1210|`CustomReferencePage`|ER searchCustomReferences|paged·read·call|fields.ts|
|customFields.setUnitValue|写|undoable|无|5646|desktopCall.ts:1994|receipted@1192|`CustomFieldUnitValue`|EU editFieldValue|unit·undoable·call|fields.ts|
|customFields.setValue|写|undoable|无|5662|desktopCall.ts:2019|receipted@1200|`CustomFieldHostValue`|EU editFieldValue|manuscript·undoable·call|fields.ts|
|customFields.updateDefinition|写|undoable|无|5623|desktopCall.ts:1943|receipted@1182|`CustomFieldDefinition`|EU editFieldDefinition|rename·undoable·call|fields.ts|
|customFields.updateOptionLabel|写|undoable|无|5631|desktopCall.ts:1962|receipted@1186|`CustomFieldDefinition`|EU editFieldDefinition|select·undoable·call|fields.ts|
|deletion.listDue|内|read|无|5564|desktopCall.ts:1900|once@812|`DueDeletionReminder[]`|DR listDueDeletionReminders|week·read·call|media.ts|
|exchange.exportJym|并|read|无|6118|exchangeCommands.ts:100|once@784|`{ file: string }`|DX consumeExchangePath assertExportTarget mediaRelpaths saveDesktopPackage exportDesktopJym|project·read·call|exchange.ts|
|exchange.exportJyt|并|read|无|6112|exchangeCommands.ts:90|once@782|`{ file: string }`|DX consumeExchangePath assertExportTarget mediaRelpaths saveDesktopPackage exportDesktopJyt|project·read·call|exchange.ts|
|exchange.exportManuscript|宿|read|无|6124|exchangeCommands.ts:110|once@786|`{ file: string }`|DX consumeExchangePath assertExportTarget mediaRelpaths saveDesktopPackage exportDesktopManuscriptJyt|single·read·call|exchange.ts|
|exchange.importFile|宿|undoable|选|6108|exchangeCommands.ts:39|receipted@760|`ImportResult`|DU withEditReceipt confirmForeignSource consumeExchangePath Error captureImportObjects importForeignFile|annotation·undoable·call / lift·undoable·call / sourceOnly·undoable·call|exchange.ts|
|exchange.previewImport|宿|read|无|6081|exchangeCommands.ts:25|once@747|`import('./annotationParticipants').ImportPreview`|DR previewForeignFile previewExchangePath|participants·read·call|exchange.ts|
|exchange.releaseImport|宿|read|无|6094|exchangeCommands.ts:120|once@762|`{ released: true }`|DX releaseExchangePath|roles·read·call|exchange.ts|
|fieldwork.batch|写|undoable|必|5766|desktopCall.ts:2103|receipted@1263|`BatchResult`|EU editFieldworkBatch|asset·undoable·call / manuscript·undoable·call / capture·undoable·call|fieldwork.ts|
|fieldwork.read|查|read|无|5754|desktopCall.ts:2099|once@1261|`BatchRead`|ER readFieldworkBatch|selection·read·call|fieldwork.ts|
|history.drop|会|history|无|3526|desktopCall.ts:797|once@675|`boolean`|AH dropHistory desktopSessionEpoch|undo·history·call|controls.ts|
|history.jump|会|history|必|3521|desktopCall.ts:793|receipted@667|`ReturnType<typeof jumpHistory>`|AH jumpHistory desktopSessionEpoch|multiple·history·call|controls.ts|
|history.readSummary|会|read|无|3513|desktopCall.ts:789|once@652|`ReturnType<typeof readHistorySummary>`|AR readHistorySummary desktopSessionEpoch|shared·read·call / inspect·read·inspect-project-close / release·read·close-project-session|queries.ts|
|history.redo|会|history|必|3542|desktopCall.ts:805|receipted@679|`ReturnType<typeof replaySessionHistory>`|AH replaySessionHistory|redo·history·call|controls.ts|
|history.state|会|read|无|3506|desktopCall.ts:785|once@654|`ReturnType<typeof historyState>`|AR readSessionHistory|shared·read·call|queries.ts|
|history.undo|会|history|必|3537|desktopCall.ts:801|receipted@677|`ReturnType<typeof replaySessionHistory>`|AH replaySessionHistory|undo·history·call|controls.ts|
|imports.reconcile|宿|read|无|5218|desktopCall.ts:1454|once@413, once@477|`ImportTicket &#124; ImportOutcome &#124; null`|AR inspectImportTicket prepareImportTicket assetScope|receipt·read·call|queries.ts|
|layers.clearHosts|写|undoable|选|3759|desktopCall.ts:932|receipted@843|`{ layerId: string }`|CU layerEditReceipt clearLayerHosts|legacy·undoable·call|layers.ts|
|layers.clearLaneLocks|会|undoable|选|5953|desktopCall.ts:2234|receipted@1319|`{ layerId: string; speakerId: string; laneIndex: number }[]`|CU layerEditReceipt clearLaneLocks|partial·undoable·call|layers.ts|
|layers.conversionOptions|查|read|无|3638|desktopCall.ts:853|once@709|`import('../../types/orthographyConversion').ConversionOptions`|CR conversionOptions|source·read·call|conversion.ts|
|layers.convert|写|undoable|必|3691|desktopCall.ts:867|once@720|`import('../../types/orthographyConversion').ConversionResult`|CU withEditReceipt captureLayerChange generateConversion rememberSessionEdit|shared·undoable·call|conversion.ts|
|layers.create|写|undoable|选|3711|desktopCall.ts:901|receipted@737|`Layer`|CU withEditReceipt recordLayerChange createLayer|root·undoable·call|layers.ts|
|layers.delete|写|undoable|选|3805|desktopCall.ts:966|receipted@867|`{ id: string }`|CU withEditReceipt purgeDeletedLayer historyHoldsIds manuscriptScope layerEditReceipt deleteLayer|soft·undoable·call / migrate·undoable·call / purge·preserve·call|layers.ts|
|layers.list|查|read|无|3723|desktopCall.ts:914|once@828|`Layer[]`|CR listLayers|order·read·call|layerQueries.ts|
|layers.listDeleted|查|read|无|3809|desktopCall.ts:993|once@868|`DeletedLayer[]`|CR listDeletedLayers|soft·read·call|layerQueries.ts|
|layers.listLaneLocks|会|read|无|5932|desktopCall.ts:2219|once@1313|`{ layerId: string; speakerId: string; laneIndex: number }[]`|CR listManuscriptLaneLocks|speaker·read·call|layerQueries.ts|
|layers.listLanguageMembers|查|read|无|3580|desktopCall.ts:819|src/pages/useDesktopTextLanguages.tsx:113|`LayerMetadataView['members']`|CR readLayerLanguageMembers|default·read·call|layerQueries.ts|
|layers.listLinks|查|read|无|3731|desktopCall.ts:918|once@830|`LayerLink[]`|CR listLayerLinks|preferred·read·call|layerQueries.ts|
|layers.metadata.get|查|read|无|3595|desktopCall.ts:825|src/pages/useDesktopLayerMetadata.tsx:58|`LayerMetadataView`|CR readLayerMetadata|hosts·read·call|layerQueries.ts|
|layers.metadata.preview|查|read|无|3610|desktopCall.ts:829|src/pages/useDesktopLayerMetadata.tsx:98|`ReturnType<typeof previewLayerMetadata>`|CR previewLayerMetadata|blocked·read·call|layerQueries.ts|
|layers.metadata.update|写|undoable|必|3618|desktopCall.ts:835|receipted@1087|`LayerMetadataView`|CU layerManuscript withEditReceipt recordLayerChange updateLayerMetadata|participantLabel·undoable·call|layers.ts|
|layers.move|写|undoable|选|3801|desktopCall.ts:962|receipted@863|`Layer`|CU layerEditReceipt moveLayer|up·undoable·call|layers.ts|
|layers.place|写|undoable|选|3769|desktopCall.ts:940|receipted@845|`{ layerId: string }`|CU layerEditReceipt placeLayer|first·undoable·call|layers.ts|
|layers.previewConversion|查|read|无|3658|desktopCall.ts:857|once@715|`import('../../types/orthographyConversion').ConversionPreview`|CR previewConversion|page·read·call|conversion.ts|
|layers.previewHosts|查|read|无|3746|desktopCall.ts:922|once@839|`LayerHostsPreview`|CR previewLayerHosts|replace·read·call|layerQueries.ts|
|layers.rename|写|undoable|选|3781|desktopCall.ts:948|receipted@847|`Layer`|CU layerEditReceipt renameLayer|title·undoable·call|layers.ts|
|layers.replaceLaneLocks|会|undoable|选|5943|desktopCall.ts:2225|receipted@1317|`{ layerId: string; speakerId: string; laneIndex: number }[]`|CU layerEditReceipt replaceLaneLocks|swap·undoable·call|layers.ts|
|layers.restore|写|undoable|选|3813|desktopCall.ts:996|receipted@870|`Layer`|CU layerEditReceipt restoreLayer|soft·undoable·call|layers.ts|
|layers.setHeight|会|undoable|选|3793|desktopCall.ts:952|receipted@849|`Layer`|CU layerEditReceipt setLayerHeight|taller·undoable·call|layers.ts|
|layers.setHosts|写|undoable|选|3747|desktopCall.ts:926|receipted@841|`LayerLink[]`|CU layerEditReceipt setLayerHosts|replace·undoable·call|layers.ts|
|layers.setStyle|会|undoable|选|3797|desktopCall.ts:958|receipted@861|`Layer`|CU layerEditReceipt setLayerStyle|font·undoable·call|layers.ts|
|lexicon.clearTokenLink|写|undoable|选|4951|desktopCall.ts:1113|receipted@1342|`TokenLexemeLink[]`|EU editLexicon clearTokenLexemeLink|existing·undoable·call|lexicon.ts|
|lexicon.createLinkedEntry|写|undoable|选|4959|desktopCall.ts:1122|receipted@1340|`TokenLexemeLink`|EU editLexicon createLinkedLexeme|combined·undoable·call|lexicon.ts|
|lexicon.getEntry|查|read|无|4906|desktopCall.ts:1075|once@1323|`ProjectLexeme &#124; null`|ER getLexemeEntry|entry·read·call|lexicon.ts|
|lexicon.linkSense|写|undoable|选|4909|desktopCall.ts:1079|receipted@1325|`ProjectLexemeLink`|EU editLexicon linkSense|token·undoable·call|lexicon.ts|
|lexicon.listLinkCandidates|查|read|无|4923|desktopCall.ts:1091|once@1328|`LexemeLinkCandidate[]`|ER listLexemeLinkCandidates|entry·read·call|lexicon.ts|
|lexicon.listTokenLinks|查|read|无|4934|desktopCall.ts:1098|once@1332|`TokenLexemeLink[]`|ER listTokenLexemeLinks|token·read·call|lexicon.ts|
|lexicon.matchLink|查|read|无|4930|desktopCall.ts:1094|once@1330|`LexemeLinkCandidate`|ER matchLexemeLinkQuery|folded·read·call|lexicon.ts|
|lexicon.removeSense|写|undoable|选|4914|desktopCall.ts:1085|receipted@1327|`ProjectLexeme`|EU editLexicon removeSense|free·undoable·call|lexicon.ts|
|lexicon.replaceTokenLink|写|undoable|选|4938|desktopCall.ts:1104|receipted@1336|`TokenLexemeLink`|EU editLexicon replaceTokenLexemeLink|existing·undoable·call|lexicon.ts|
|lexicon.saveEntry|写|undoable|选|4902|desktopCall.ts:1069|receipted@1322|`ProjectLexeme`|EU editLexicon saveLexemeEntry|new·undoable·call / linked·undoable·call|lexicon.ts|
|manuscripts.attachMedia|宿|undoable|选|4478|desktopCall.ts:2849|receipted@1068|`Manuscript`|DU withEditReceipt manuscriptSource attachManuscriptMedia rememberSessionEdit|replacement·undoable·call|manuscripts.ts|
|manuscripts.attachMediaPreview|查|read|无|4466|desktopCall.ts:2843|once@996|`ReturnType<typeof previewAttachMedia>`|DR previewAttachMedia|replacement·read·call|manuscripts.ts|
|manuscripts.beginSourceAlignment|写|undoable|必|4536|desktopCall.ts:2910|receipted@1007|`SourceAlignment`|DU withEditReceipt beginSourceAlignment rememberSessionEdit|timed·undoable·call|alignment.ts|
|manuscripts.cancelSourceAlignment|会|history|必|4575|desktopCall.ts:2958|receipted@1022|`Manuscript`|DH withEditReceipt cancelSourceAlignment dropSourceAlignmentFrames retargetGeneration|pending·history·call|alignment.ts|
|manuscripts.completeSourceAlignment|险|undoable|必|4608|desktopCall.ts:2988|receipted@1052|`Manuscript & { backup: SourceAlignmentBackupResult }`|DU withEditReceipt completeSourceAlignment dropSourceAlignmentFrames rememberSessionEdit|offset·undoable·call|alignment.ts|
|manuscripts.create|写|undoable|选|4382|desktopCall.ts:2800|receipted@707|`Manuscript`|DU withEditReceipt rememberCreatedManuscript createManuscript|media·undoable·call|creations.ts|
|manuscripts.createConfigured|写|undoable|选|4369|desktopCall.ts:2761|receipted@688|`ConfiguredManuscriptResult`|DU createConfiguredManuscript rememberCreatedManuscript|roles·undoable·call / named·undoable·call|creations.ts|
|manuscripts.createText|写|undoable|选|4374|desktopCall.ts:2778|receipted@705|`Manuscript`|DU withEditReceipt rememberCreatedManuscript createManuscript|empty·undoable·call|creations.ts|
|manuscripts.delete|写|undoable|选|4413|desktopCall.ts:2819|receipted@797|`Manuscript`|DU changeManuscriptLifecycle deleteManuscript|retained·undoable·call|manuscripts.ts|
|manuscripts.detachMedia|宿|undoable|选|4512|desktopCall.ts:2882|receipted@1079|`Manuscript`|DU withEditReceipt detachManuscriptMedia rememberSessionEdit|timed·undoable·call|manuscripts.ts|
|manuscripts.detachMediaPreview|查|read|无|4505|desktopCall.ts:2876|once@1070|`DetachMediaPreview`|DR previewDetachMedia|timed·read·call|manuscripts.ts|
|manuscripts.list|查|read|无|4403|desktopCall.ts:2813|once@743|`Manuscript[]`|DR listManuscripts|active·read·call|manuscripts.ts|
|manuscripts.listDeleted|查|read|无|4409|desktopCall.ts:2816|once@1485|`Manuscript[]`|DR listDeletedManuscripts|retained·read·call|manuscripts.ts|
|manuscripts.metadata.get|查|read|无|3478|desktopCall.ts:774|once@639|`MetadataSnapshot`|AR publicMetadata readMetadata|switch·read·call|queries.ts|
|manuscripts.metadata.update|写|undoable|必|3493|desktopCall.ts:780|receipted@649|`MetadataSnapshot`|AU updateMetadata|title·undoable·call / roster·undoable·call|edits.ts,participants.ts|
|manuscripts.previewDelete|查|read|无|4432|desktopCall.ts:2825|once@788|`ManuscriptDeletePreview`|DR previewManuscriptDelete|linked·read·call|manuscripts.ts|
|manuscripts.previewSourceAlignmentCompletion|查|read|无|4588|desktopCall.ts:2981|once@1031|`SourceAlignmentPreview`|DR previewSourceAlignmentCompletion|pending·read·call|alignment.ts|
|manuscripts.purge|险|history|无|4693|desktopCall.ts:3078|once@1482|`{ id: string }`|DH! purgeSessionManuscript|expired·history·call|manuscripts.ts|
|manuscripts.readSourceAlignment|查|read|无|4517|desktopCall.ts:2904|once@1002|`ReturnType<typeof readSourceAlignment>`|DR readSourceAlignment|pending·read·call|alignment.ts|
|manuscripts.restore|写|undoable|选|4439|desktopCall.ts:2831|receipted@1488|`Manuscript`|DU changeManuscriptLifecycle restoreManuscript|retained·undoable·call|manuscripts.ts|
|manuscripts.retime|写|undoable|选|4453|desktopCall.ts:3055|receipted@818|`{ count: number }`|DU withEditReceipt retimeManuscript rememberSessionEdit|timed·undoable·call|manuscripts.ts|
|manuscripts.saveSourceAlignment|宿|undoable|必|4549|desktopCall.ts:2932|receipted@1017|`SourceAlignment`|DU withEditReceipt saveSourceAlignmentOffset reviseSourceAlignmentFrame rememberSessionEdit|offset·undoable·call|alignment.ts|
|manuscripts.showReminder|内|preserve|无|4446|desktopCall.ts:2837|once@814|`DeletionReminder`|DP showDeletionReminder|first·preserve·call|media.ts|
|material.options|查|read|无|5771|desktopCall.ts:2113|once@1278|`MaterialOptions`|CR materialOptions|source·read·call|participants.ts|
|materialTerms.remove|写|undoable|必|5820|desktopCall.ts:2107|receipted@1275|`{ id: string }`|EU removeMaterialTerm|unused·undoable·call|catalog.ts|
|media.create|宿|undoable|选|4156|desktopCall.ts:2570|receipted@682|`Media`|DU registerWithHistory createMedia|register·undoable·call|media.ts|
|media.delete|写|undoable|选|4322|desktopCall.ts:2728|见 P0 归并证据|`RecordingDeletion`|DU changeMediaLifecycle deleteRecording|linked·undoable·call|media.ts|
|media.finishCleanup|内|preserve|必|4146|desktopCall.ts:2561|once@1484|`MediaCleanup`|BP! finishMediaCleanup|expired·preserve·call|cleanup.ts|
|media.list|查|read|无|4356|desktopCall.ts:2755|once@1489|`Media[]`|DR listActiveMedia|active·read·call|media.ts|
|media.listDeleted|查|read|无|4365|desktopCall.ts:2758|once@1486|`DeletedMedia[]`|DR listDeletedMedia|retention·read·call|media.ts|
|media.previewDelete|查|read|无|4329|desktopCall.ts:2732|见 P0 归并证据|`RecordingDeletePreview`|DR previewRecordingDelete|linked·read·call|media.ts|
|media.reregister|宿|undoable|选|4337|desktopCall.ts:2740|receipted@1491|`MediaReregistration`|DU registerWithHistory reregisterMedia|created·undoable·call|media.ts|
|media.restoreRegistered|写|undoable|选|4349|desktopCall.ts:2746|receipted@1493|`{ id: string }`|DU changeMediaLifecycle restoreRegisteredMedia|deleted·undoable·call|media.ts|
|media.showReminder|内|preserve|无|4333|desktopCall.ts:2736|once@820|`DeletionReminder`|DP showDeletionReminder|first·preserve·call|media.ts|
|messages.append|写|undoable|选|5983|desktopCall.ts:2267|receipted@1461|`Message`|FU editProjectRecord appendMessage|project·undoable·call|records.ts|
|messages.clear|写|undoable|选|5998|desktopCall.ts:2279|见 P0 归并证据|`{ conversationId: string; cleared: number }`|FU editProjectRecord clearConversationMessages|project·undoable·call|records.ts|
|messages.list|查|read|无|6009|desktopCall.ts:2285|once@1463|`Message[]`|FR listMessages|conversation·read·call|runReads.ts|
|messages.update|写|undoable|选|5987|desktopCall.ts:2273|见 P0 归并证据|`Message`|FU editProjectRecord updateMessageBody|project·undoable·call|records.ts|
|metadata.languageRemoval|查|read|无|3434|desktopCall.ts:755|once@635|`LanguageRemoval[]`|AR readLanguageRemoval|references·read·call|queries.ts|
|metadata.languageUses|查|read|无|3186|desktopCall.ts:749|once@622|`MetadataLanguageUse[]`|AR metadataLanguageRemovalUses readMetadata|layer·read·call|queries.ts|
|modelRuns.abandon|候|preserve|无|5146|desktopCall.ts:1322|once@1497|`ModelRun`|FP abandonPending|task·preserve·call|runs.ts|
|modelRuns.accept|候|undoable|必|5132|desktopCall.ts:1309|once@1516|`TranscriptionAcceptance`|FU acceptTranscriptionCandidate rememberSessionEdit manuscriptIdOf readRemovedUnit|new-unit·undoable·call|runs.ts|
|modelRuns.finish|候|preserve|无|5126|desktopCall.ts:1301|见 P0 归并证据|`ModelRun`|FP finishModelRun|task·preserve·call|runs.ts|
|modelRuns.get|候|read|无|5165|desktopCall.ts:1341|见 P0 归并证据|`ModelRun &#124; null`|FR getModelRun|running·read·call|runReads.ts|
|modelRuns.interrupt|候|preserve|无|5150|desktopCall.ts:1326|见 P0 归并证据|`ModelRun[]`|FP interruptUnfinishedRuns|task·preserve·call|runs.ts|
|modelRuns.listAcceptable|候|read|无|5118|desktopCall.ts:1291|once@1499|`AcceptableRun[]`|FR listAcceptableRuns|finished·read·call|runReads.ts|
|modelRuns.preview|候|preserve|无|5127|desktopCall.ts:1305|once@1503|`{ pendingCount: number; candidates: PreviewCandidate[] }`|FP previewModelRun|task·preserve·call|runs.ts|
|modelRuns.readAcceptance|候|read|必|5169|desktopCall.ts:1345|once@1495|`TranscriptionAcceptance &#124; null`|FR readTranscriptionAcceptance|missing·read·call|runReads.ts|
|modelRuns.start|候|preserve|无|5125|desktopCall.ts:1297|见 P0 归并证据|`ModelRun`|FP startModelRun|running·preserve·call|runs.ts|
|modelRuns.stopManuscript|候|preserve|无|5157|desktopCall.ts:1329|见 P0 归并证据|`ModelRun[]`|FP stopManuscriptTasks|task·preserve·call|runs.ts|
|modelRuns.stopRecording|候|preserve|无|5161|desktopCall.ts:1335|见 P0 归并证据|`ModelRun[]`|FP stopRecordingTasks|task·preserve·call|runs.ts|
|naming.edit|写|undoable|必|3324|desktopCall.ts:690|receipted@577|`NamingPreset &#124; null`|BU editNamingPreset|create·undoable·call / update·undoable·call / delete·undoable·call|naming.ts|
|naming.list|查|read|无|3279|desktopCall.ts:675|once@569|`NamingPreset[]`|BR listNamingPresets|project·read·call|naming.ts|
|naming.preview|查|read|无|3311|desktopCall.ts:686|once@575|`ReturnType<typeof previewPresetImport>`|BR previewPresetImport assetScope|single·read·call|naming.ts|
|naming.previewFile|查|read|无|3306|desktopCall.ts:682|once@573|`ReturnType<typeof previewFileImport>`|BR previewFileImport assetScope|single·read·call|naming.ts|
|naming.previewManuscript|查|read|无|3294|desktopCall.ts:676|once@571|`ReturnType<typeof previewManuscriptName>`|BR previewManuscriptName|source·read·call|naming.ts|
|notes.create|写|undoable|选|5013|desktopCall.ts:1148|receipted@1344|`ContentNote`|EU editContentNote createContentNote|project·undoable·call|contentNotes.ts|
|notes.delete|写|undoable|选|5035|desktopCall.ts:1160|receipted@1353|`{ id: string }`|EU editContentNote deleteContentNote|unit·undoable·call|contentNotes.ts|
|notes.editUnits|写|undoable|选|4972|desktopCall.ts:1131|receipted@1107|`ContentNote[]`|CU withEditReceipt manuscriptIdOf editUnitNotes rememberSessionEdit|batch·undoable·call / update·undoable·call / delete·undoable·call|notes.ts|
|notes.list|查|read|无|5042|desktopCall.ts:1166|once@1355|`ContentNote[]`|FR listContentNotes|unit·read·call|runReads.ts|
|notes.listLexeme|查|read|无|5114|desktopCall.ts:1176|once@1368|`JieyuAnchoredNote[]`|ER listLexemeNotes|sense·read·call|lexicon.ts|
|notes.saveLexeme|写|undoable|选|5101|desktopCall.ts:1170|receipted@1366|`JieyuAnchoredNote`|EU editLexicon saveLexemeNote|sense·undoable·call|lexicon.ts|
|notes.update|写|undoable|选|5028|desktopCall.ts:1154|receipted@1352|`ContentNote`|EU editContentNote updateContentNote|unit·undoable·call|contentNotes.ts|
|orthographies.create|写|undoable|选|4778|desktopCall.ts:1027|receipted@1233|`ProjectOrthography`|EU editCatalog assertProjectDirectoryLanguage createOrthography|new·undoable·call|catalog.ts|
|orthographies.list|查|read|无|4797|desktopCall.ts:1037|once@1245|`ProjectOrthography[]`|ER listOrthographies|language·read·call|catalog.ts|
|orthographies.update|写|undoable|选|4812|desktopCall.ts:1041|receipted@1250|`ProjectOrthography`|EU editCatalog updateOrthography|script·undoable·call|catalog.ts|
|participants.detail|查|read|无|5804|desktopCall.ts:2118|once@1281|`ParticipantDetail`|CR participantDetail|profile·read·call|participants.ts|
|participants.directory|查|read|无|5789|desktopCall.ts:2117|once@1279|`ParticipantRow[]`|CR participantDirectory|roles·read·call|participants.ts|
|participants.save|写|undoable|必|5832|desktopCall.ts:2122|receipted@1283|`{ id: string }`|CU withEditReceipt saveParticipant assetScope|localProof·undoable·call / create·undoable·call / edit·undoable·call / clearRoles·undoable·call / delete·undoable·call|participants.ts|
|points.create|写|undoable|选|5049|desktopCall.ts:1180|receipted@1370|`Point`|CU withEditReceipt createPoint rememberSessionEdit|event·undoable·call|points.ts|
|points.delete|写|undoable|选|5080|desktopCall.ts:1257|receipted@1375|`{ id: string }`|CU withEditReceipt getPoint deletePoint rememberSessionEdit|event·undoable·call|points.ts|
|points.get|查|read|无|5090|desktopCall.ts:1283|once@1376|`Point &#124; null`|CR getPoint|identity·read·call|points.ts|
|points.list|查|read|无|5094|desktopCall.ts:1287|once@1377|`Point[]`|CR listPoints|order·read·call|points.ts|
|points.move|写|undoable|选|5073|desktopCall.ts:1231|receipted@1374|`Point`|CU withEditReceipt getPoint movePoint rememberSessionEdit|time·undoable·call|points.ts|
|points.updateLabel|写|undoable|选|5061|desktopCall.ts:1202|receipted@1372|`Point`|CU withEditReceipt getPoint updatePointLabel rememberSessionEdit|label·undoable·call|points.ts|
|project.get|查|read|无|3567|desktopCall.ts:813|once@744|`ProjectIdentity &#124; null`|AR getProjectIdentity|identity·read·call|queries.ts|
|project.location|宿|read|无|3576|desktopCall.ts:816|once@623|`string`|AR ctx.folder|folder·read·call|queries.ts|
|project.metadata.get|查|read|无|3451|desktopCall.ts:764|once@637|`MetadataSnapshot`|AR readMetadata|fields·read·call|queries.ts|
|project.metadata.update|写|undoable|必|3466|desktopCall.ts:770|receipted@644|`MetadataSnapshot`|AU updateMetadata|membership·undoable·call / detach·undoable·call|edits.ts|
|project.overview|并|read|无|3548|desktopCall.ts:810|once@745|`ProjectOverview`|AR readProjectOverview|manuscripts·read·call|queries.ts|
|recordings.attach|宿|undoable|必|4184|desktopCall.ts:2584|src/pages/desktopTranscriptionViewHost.ts:75|`{ fileId: string; audioId: string }`|DU editRecording attachRecording|append·undoable·call|recordings.ts|
|recordings.createPair|宿|undoable|选|4170|desktopCall.ts:2575|src/pages/useDesktopTranscriptionLayerController.ts:217|`RecordingPair`|DU layerEditReceipt createRecordingPair|voice·undoable·call|recordings.ts|
|recordings.detach|宿|undoable|选|4197|desktopCall.ts:2594|src/pages/desktopTranscriptionViewHost.ts:76|`{ fileId: string }`|DU editRecording detachRecording finishAttachmentCleanup|first·undoable·call|recordings.ts|
|recordings.list|查|read|无|4222|desktopCall.ts:2612|src/pages/oralTake.ts:144|`RecordingClipRef[]`|DR listRecordings|attached·read·call|recordings.ts|
|recordings.listTargets|查|read|无|4237|desktopCall.ts:2616|src/pages/oralControllerApi.ts:454|`TranscriptionTargetList`|DR listTranscriptionTargets|host·read·call|recordings.ts|
|recordings.planTranscription|查|read|无|4252|desktopCall.ts:2622|src/pages/oralControllerApi.ts:459|`TranscriptionPlan`|DR planTranscription|host·read·call|recordings.ts|
|recordings.read|宿|read|无|4210|desktopCall.ts:2608|src/pages/DesktopTranscriptionMergeDialog.tsx:458|`{ mimeType: string; bytes: Uint8Array }`|DR readRecording|bytes·read·call|recordings.ts|
|recordings.transcribe|候|undoable|选|4276|desktopCall.ts:2633|src/pages/oralControllerApi.ts:505|`{ textLayerId: string }`|DU recordingFileId assertTranscriptionWrite readRecording oralTextBaseline listRecordings transcribeWavClip withHistoryTransaction requireDesktopSession withEditReceipt layerManuscript assertSourceAlignmentOperation commitOralTranscript recordTranscriptionUnit commit|create·undoable·call / write·preserve·call|recordings.ts|
|references.listLinks|查|read|无|6024|desktopCall.ts:2301|once@1213|`LexemeLinkReading[]`|ER readLexemeLinks|token·read·call|lexicon.ts|
|sources.create|写|undoable|选|5742|desktopCall.ts:2083|receipted@1477|`SourceRecord`|FU editProjectRecord createSource|project·undoable·call|records.ts|
|sources.patch|写|undoable|必|5746|desktopCall.ts:2089|once@1478|`SourceReading`|FU editProjectRecord patchSource|project·undoable·call|records.ts|
|sources.redeliver|内|preserve|必|5747|desktopCall.ts:2095|once@1480|`SourceReading`|FP redeliverSource|pending·preserve·call|delivery.ts|
|speakers.assign|写|undoable|必|5895|desktopCall.ts:2181|receipted@1298|`AssignmentUnit[]`|CU withEditReceipt manuscriptIdOf assertSpeakerAssignment assignSpeaker rememberSessionEdit assignmentResult|pair·undoable·call / recipients·undoable·call|speakers.ts|
|speakers.clear|写|undoable|必|5928|desktopCall.ts:2200|receipted@1303|`AssignmentUnit[]`|CU withEditReceipt manuscriptIdOf assertSpeakerAssignment clearSpeaker rememberSessionEdit assignmentResult|one·undoable·call|speakers.ts|
|speakers.create|写|undoable|必|5853|desktopCall.ts:2143|receipted@1255|`Speaker`|CU createDirectorySpeaker|directory·undoable·call|speakers.ts|
|speakers.createAndAssign|写|undoable|必|5876|desktopCall.ts:2147|receipted@1259|`{ speaker: Speaker; units: AssignmentUnit[] }`|CU resolveAssignedSpeaker withEditReceipt manuscriptIdOf assertSpeakerAssignment createSpeaker assignSpeaker rememberSessionEdit assignmentResult|retain·undoable·call|speakers.ts|
|speakers.list|查|read|无|5884|desktopCall.ts:2177|once@1290|`Speaker[]`|CR listSpeakers|directory·read·call|speakers.ts|
|speakers.patch|写|undoable|必|5845|desktopCall.ts:2135|once@1320|`SpeakerReading`|CU editDirectorySpeaker|fields·undoable·call|speakers.ts|
|speakers.redeliver|内|preserve|必|5846|desktopCall.ts:2139|见 P0 归并证据|`SpeakerReading`|FP redeliverSpeaker|pending·preserve·call|delivery.ts|
|units.assignTime|写|undoable|选|5466|desktopCall.ts:1702|receipted@989|`Unit`|CU withEditReceipt manuscriptIdOf assignUnitTime rememberSessionEdit|untimed·undoable·call|times.ts|
|units.autoSegment|写|undoable|选|5181|desktopCall.ts:1380|receipted@741|`Unit[]`|CU withEditReceipt createAutoSegments rememberSessionEdit|gaps·undoable·call|times.ts|
|units.clearAlignment|写|undoable|选|5454|desktopCall.ts:1679|receipted@984|`Unit[]`|CU withEditReceipt manuscriptIdOf clearAlignment rememberSessionEdit|timed·undoable·call|times.ts|
|units.clearAlignmentPreview|查|read|无|5446|desktopCall.ts:1673|once@979|`ReturnType<typeof clearAlignmentPreview>`|CR clearAlignmentPreview|timed·read·call|previews.ts|
|units.clearSourceRangeReview|写|undoable|必|4671|desktopCall.ts:3018|receipted@1057|`{ unitId: string; cleared: boolean }`|DU withEditReceipt clearUnitSourceRangeReview rememberSessionEdit|clipped·undoable·call|alignment.ts|
|units.create|写|undoable|选|5177|desktopCall.ts:1355|receipted@739|`Unit`|CU withEditReceipt manuscriptIdOf createUnit rememberSessionEdit readRemovedUnit|timed·undoable·call|times.ts|
|units.createUntimed|写|undoable|选|5399|desktopCall.ts:1628|receipted@977|`Unit[]`|CU withEditReceipt createUntimedUnits rememberSessionEdit|batch·undoable·call|times.ts|
|units.delete|写|undoable|选|5495|desktopCall.ts:1819|receipted@1159|`{ id: string }`|CU withEditReceipt manuscriptIdOf clearUnitTexts rememberSessionEdit removeUnit|tree·undoable·call / spelling·undoable·call|trees.ts|
|units.deleteMany|写|undoable|选|5507|desktopCall.ts:1850|receipted@1164|`{ ids: string[] }`|CU withEditReceipt manuscriptIdOf clearUnitTexts rememberSessionEdit removeUnits|trees·undoable·call / spelling·undoable·call|trees.ts|
|units.deleteManyPreview|查|read|无|5487|desktopCall.ts:1810|once@1151|`UnitDeletePreview`|CR previewUnitsDeletion textClearPreview|selection·read·call|previews.ts|
|units.deletePreview|查|read|无|5480|desktopCall.ts:1801|once@1146|`UnitDeletePreview`|CR previewUnitDeletion textClearPreview|single·read·call|previews.ts|
|units.discardTextDraft|会|preserve|无|4134|desktopCall.ts:2551|once@938|`null`|AP discardUnitTextDraft dropOralEngine|discard·preserve·call|drafts.ts|
|units.discardTimeDraft|会|preserve|无|5554|desktopCall.ts:1891|once@1178|`null`|AP discardUnitTimeDraft|edge·preserve·call|drafts.ts|
|units.dropRedo|会|history|无|5214|desktopCall.ts:1449|见 P0 归并证据|`{ dropped: boolean }`|AH dropSessionEdit|redo·history·call|controls.ts|
|units.dropUndo|会|history|无|5210|desktopCall.ts:1444|见 P0 归并证据|`{ dropped: boolean }`|AH dropSessionEdit|undo·history·call|controls.ts|
|units.get|查|read|无|5185|desktopCall.ts:1403|once@742|`Unit &#124; null`|AR getUnit|existing·read·call|test.ts|
|units.inspectEdit|查|read|必|5250|desktopCall.ts:1462|once@389, once@466, once@503, once@520, once@528, once@629, once@661, once@669, once@694, once@726, once@807, once@822, once@965, once@1265, once@1285, once@1311|`EditInspection`|AR check inspectEditReceipt|receipt·read·call|queries.ts|
|units.inspectTextSave|查|read|必|4109|desktopCall.ts:2497|once@932|`'committed' &#124; 'not-submitted' &#124; 'conflict'`|AR resolveUnitTextContext inspectUnitTextSave textSaveDigest|receipt·read·call|queries.ts|
|units.language.get|查|read|无|3987|desktopCall.ts:2516|once@911|`TextLanguageState`|AR readTextLanguageState|ranges·read·call|queries.ts|
|units.language.mark|写|undoable|必|4006|desktopCall.ts:2520|receipted@917|`TextLanguageState`|AU withEditReceipt manuscriptIdOf editTextLanguage rememberSessionEdit|range·undoable·call|edits.ts|
|units.list|查|read|无|5188|desktopCall.ts:1407|once@874|`Unit[]`|AR listUnits|layer·read·call|queries.ts|
|units.merge|写|undoable|选|5296|desktopCall.ts:1544|receipted@1129|`Unit`|CU manuscriptIdOf withEditReceipt mergeUnits rememberSessionEdit|pair·undoable·call|trees.ts|
|units.mergePreview|查|read|无|5315|desktopCall.ts:1540|src/pages/desktopTranscriptionViewHost.ts:53|`{ recipientConflict?: (RecipientSelection & { unitId: string })[]; recordConflicts?: MergeRecordConflict[]; unitIds?: string[]; keepId: string; removeId: string; gapMs: number; noteCount: number; separator: string; baseline: string; earlier: { id: string; unitId: string; layerId: string; fileId: string }[]; later: { id: string; unitId: string; layerId: string; fileId: string }[]; }`|CR mergePreview|adjacent·read·call|previews.ts|
|units.moveEdge|写|undoable|选|5360|desktopCall.ts:1725|receipted@1138|`Unit`|CU withEditReceipt manuscriptIdOf moveUnitEdge rememberSessionEdit discardUnitTimeDraft|end·undoable·call|times.ts|
|units.moveSharedBoundary|写|undoable|选|5471|desktopCall.ts:1750|receipted@1142|`{ left: Unit; right: Unit }`|CU withEditReceipt manuscriptIdOf moveSharedBoundary rememberSessionEdit discardUnitTimeDraft|touching·undoable·call|times.ts|
|units.moveUnit|写|undoable|选|5476|desktopCall.ts:1776|receipted@1144|`Unit`|CU withEditReceipt manuscriptIdOf moveUnitSpan rememberSessionEdit discardUnitTimeDraft timedDescendants|span·undoable·call|times.ts|
|units.prepareTextEdit|会|preserve|无|4057|desktopCall.ts:2537|once@919|`UnitTextBasis`|AP prepareUnitTextEdit|empty·preserve·call|drafts.ts|
|units.previewFrameEdges|查|read|无|5337|desktopCall.ts:1721|once@1133|`{ start: boolean; end: boolean }`|CR previewUnitFrameEdges|inside·read·call|previews.ts|
|units.previewViewEdit|查|read|无|5255|desktopCall.ts:1491|once@892|`UnitViewGuard`|AR isDesktopOperation prepareUnitViewEdit|restricted·read·call|queries.ts|
|units.putTextDraft|会|preserve|无|4083|desktopCall.ts:2547|once@936|`UnitTextDraft &#124; null`|AP putUnitTextDraft|pending·preserve·call|drafts.ts|
|units.putTimeDraft|会|preserve|无|5536|desktopCall.ts:1887|once@1176|`{ unitId: string; edge: 'start' &#124; 'end'; rawInput: string; baseMs: number; issue: string &#124; null; updatedAt: string; }`|AP putUnitTimeDraft|pending·preserve·call|drafts.ts|
|units.readTextDraft|会|read|无|4070|desktopCall.ts:2543|once@921|`UnitTextDraft &#124; null`|AR readUnitTextDraft|draft·read·call|queries.ts|
|units.readTimeDraft|会|read|无|5519|desktopCall.ts:1883|once@1166|`{ unitId: string; edge: 'start' &#124; 'end'; rawInput: string; baseMs: number; issue: string &#124; null; updatedAt: string; currentMs: number &#124; null; conflict: boolean; }[]`|AR readUnitTimeDrafts|draft·read·call|queries.ts|
|units.record.get|查|read|无|3833|desktopCall.ts:2383|src/pages/useDesktopUnitRecord.tsx:58|`UnitRecord`|AR readUnitRecord|grammar·read·call|queries.ts|
|units.record.update|写|undoable|必|3855|desktopCall.ts:2387|receipted@1109|`UnitRecord`|AU withEditReceipt manuscriptIdOf updateUnitRecord rememberSessionEdit|grammar·undoable·call|edits.ts|
|units.redo|会|history|选|5205|desktopCall.ts:1429|receipted@943|`Unit &#124; Unit[] &#124; Point &#124; Point[] &#124; MetadataSnapshot[] &#124; { stale: HistoryDropRequest }`|AH sessionEditManuscript withEditReceipt redoSessionEdit|redo·history·call|controls.ts|
|units.reorder|旧|read|选|5432|desktopCall.ts:1655|src/desktop/transcriptionViewMethods.ts:21|`Unit[]`|CL withEditReceipt manuscriptIdOf|receipt·read·call|trees.ts|
|units.saveAndNext|写|undoable|选|5365|desktopCall.ts:1602|receipted@971|`Unit[]`|CU withEditReceipt manuscriptIdOf saveAndCreateNext rememberSessionEdit|enter·undoable·call|times.ts|
|units.setCertainty|写|undoable|选|3889|desktopCall.ts:2426|receipted@1111|`Unit[]`|AU withEditReceipt manuscriptIdOf setUnitCertainty rememberSessionEdit|manual·undoable·call|edits.ts|
|units.setManySkipProcessing|写|undoable|选|3913|desktopCall.ts:2444|receipted@896|`Unit[]`|AU withEditReceipt manuscriptIdOf setUnitsProcessing rememberSessionEdit|mixed·undoable·call|edits.ts|
|units.setSkipProcessing|写|undoable|选|3867|desktopCall.ts:2405|receipted@894|`Unit`|AU withEditReceipt manuscriptIdOf setUnitsProcessing rememberSessionEdit|independent·undoable·call|test.ts|
|units.split|写|undoable|选|5277|desktopCall.ts:1508|receipted@1105|`{ left: Unit; right: Unit; recordingCount: number }`|CU manuscriptIdOf withEditReceipt splitUnit rememberSessionEdit|cut·undoable·call / direct·undoable·call|trees.ts|
|units.splitPreview|查|read|无|5267|desktopCall.ts:1504|src/pages/desktopTranscriptionViewHost.ts:56|`SplitTextPreview`|CR splitTextPreview|body·read·call|previews.ts|
|units.undo|会|history|选|5200|desktopCall.ts:1414|receipted@941|`Unit &#124; Unit[] &#124; Point &#124; Point[] &#124; MetadataSnapshot[] &#124; { stale: HistoryDropRequest }`|AH sessionEditManuscript withEditReceipt undoSessionEdit|undo·history·call|controls.ts|
|units.undoText|会|history|无|5196|desktopCall.ts:1411|once@939|`Unit &#124; Unit[]`|AH undoSessionEdit|undo·history·call|controls.ts|
|units.untimedInsertPreview|查|read|无|5382|desktopCall.ts:1622|once@975|`ReturnType<typeof untimedInsertPreview>`|CR untimedInsertPreview|after·read·call|previews.ts|
|units.updateBoundary|写|undoable|无|5332|desktopCall.ts:1572|once@1131|`{ left: Unit; right: Unit }`|CU readStoredUnit updateBoundary rememberSessionEdit manuscriptIdOf|legacy·undoable·call|times.ts|
|units.updateText|写|replace-on-success|选|3941|desktopCall.ts:2465|once@909|`Unit`|AT readUnitTextDraft peekOralEngine oralProvenanceJson updateUnitText dropOralEngine rememberSessionEdit|grouped·replace-on-success·call|test.ts|

### 宿主通道

合并历史入口、preload 与 Electron 收发字面通道，按通道去重。当前均不直接暴露为外部命令。行号见 electron/preload.ts。无直接映射项需循委托、标志位或内部路径核实。

|通道|桥接属性与行号|建议|登记路径|
|---|---|---|---|
|desktop:call|desktopCall@75|宿主协调，切片 4 转交，禁止任意 RPC|client → callDesktopSessionWithVerifiedFiles → callDesktopSession → runContract → handlers；另有 reopen → reopenDesktopSession|
|desktop:cancel-project-asset-choice|cancelProjectAssetChoice@127|文件授权或媒体任务，设计受限替代入口|终止候选选择与暂存|
|desktop:cancel-project-transcription|cancelProjectTranscription@83|识别任务，5a 审核及取消|取消请求，区分中断与晚到完成|
|desktop:change-creation-history|changeProjectCreationHistory@102|项目生命周期，独立身份与恢复合同|ProjectCreationHistoryHost.change：compact / abandon / clear 创建记录|
|desktop:choose-creation-parent|chooseProjectCreationParent@93|文件授权或媒体任务，设计受限替代入口|ProjectCreationHost.choose 目录授权|
|desktop:choose-existing-project|chooseExistingProject@110|文件授权或媒体任务，设计受限替代入口|校验锁及身份，复用活动会话或 openPreparedDesktopSession|
|desktop:choose-export-file|chooseExportFile@131|文件授权或媒体任务，设计受限替代入口|目标授权／取消 → exchange.exportJyt、exportJym 或 exportManuscript|
|desktop:choose-folder|chooseDesktopFolder@122|文件授权或媒体任务，设计受限替代入口|目录授权／取消|
|desktop:choose-import-file|chooseImportFile@129|文件授权或媒体任务，设计受限替代入口|导入文件及角色授权／取消 → exchange.importFile 或 releaseImport|
|desktop:choose-local-whisper|chooseLocalWhisper@77|识别任务，5a 审核及取消|选择本地模型／取消|
|desktop:choose-project-asset|chooseProjectAsset@125|文件授权或媒体任务，设计受限替代入口|prepareAssetCandidate → describeAssetCandidate：暂存与探测，拒绝或离窗撤销，发布另走 assets.import / reconnect|
|desktop:choose-transcription-model|chooseTranscriptionModel@79|识别任务，5a 审核及取消|模型选择／取消|
|desktop:cli-locale|syncCliLocale@16|界面与事件，保持应用内|可信主框架同步设备语言偏好，仅写应用用户目录，不进入项目历史|
|desktop:close-help|closeHelp@32|界面与事件，保持应用内|关闭帮助视图|
|desktop:close-project-session|closeProjectSession@47|宿主协调，切片 4 转交，禁止任意 RPC|仅按目标会话终止历史。读回执与释放前检查不写项目内容。释放实测见 electron/projectClose.test.ts。|
|desktop:close-session|closeDesktopSession@43|宿主协调，切片 4 转交，禁止任意 RPC|兼容旧入口，经 closeProjectSession 统一检查与释放。|
|desktop:create-configured-project|createConfiguredProject@95|项目生命周期，独立身份与恢复合同|ProjectCreationHost.create → runProjectCreation，暂存库、发布新目录、创建历史|
|desktop:creation-catalog|searchCreationLanguages@91|项目生命周期，独立身份与恢复合同|创建目录查询|
|desktop:discard-close|onDiscardClose@162|界面与事件，保持应用内|事件或通知|
|desktop:distribution-basemap|getBasemap@51|地图与网络，先审服务授权及隐私|可信主框架读取设备级底图摘要，不返回瓦片模板|
|desktop:distribution-config|getPlaceSearchConfig@72|地图与网络，先审服务授权及隐私|可信主框架读取设备级地名服务摘要，不返回原始凭据|
|desktop:distribution-reverse|reversePlace@55|地图与网络，先审服务授权及隐私|校验会话、语言与服务配置后只读反查点选坐标的地名|
|desktop:distribution-search|searchPlace@53|地图与网络，先审服务授权及隐私|校验会话与语言后由用户配置的服务只读查询地名|
|desktop:distribution-set-basemap|setBasemap@52|地图与网络，先审服务授权及隐私|可信主框架保存或移除设备级加密底图连接|
|desktop:distribution-set-config|setPlaceSearchConfig@73|地图与网络，先审服务授权及隐私|可信主框架写入或清除设备级加密偏好，不操作项目库|
|desktop:distribution-tile|mapTile@49|地图与网络，先审服务授权及隐私|校验会话与语言后只读获取地图瓦片|
|desktop:flush-close|electron/desktopCloseFlush.ts:10|界面与事件，保持应用内|事件或通知|
|desktop:flush-close-result|electron/desktopCloseFlush.ts:16|界面与事件，保持应用内|openWindow / settleTextClose：useDesktopWorkspaceTextDraft → useDesktopDraftGuard.flushForClose，保存／阻断／重试／取消／显式丢弃，回报本身不写|
|desktop:help-bounds|setHelpBounds@30|界面与事件，保持应用内|帮助视图位置|
|desktop:help-closed|onHelpClosed@33|界面与事件，保持应用内|事件或通知|
|desktop:help-updates-changed|onHelpUpdatesChanged@20|界面与事件，保持应用内|事件或通知|
|desktop:help-updates-state|getHelpUpdates@18|界面与事件，保持应用内|帮助更新状态|
|desktop:history-menu|onOperationHistory@151|界面与事件，保持应用内|installAppMenu 历史菜单状态|
|desktop:import-recording|importRecording@123|文件授权或媒体任务，设计受限替代入口|copyRecordingIntoProject：取消／复制／重用／失败残留，关联另走 media.create|
|desktop:inspect-project-close|inspectProjectClose@45|宿主协调，切片 4 转交，禁止任意 RPC|项目关闭预检，读取本次各作用域历史及任务，保留重做栈。|
|desktop:list-project-creations|listProjectCreations@101|项目生命周期，独立身份与恢复合同|ProjectCreationHistoryHost.list 读取创建记录|
|desktop:list-recent-projects|listRecentProjects@115|项目生命周期，独立身份与恢复合同|recentProjectsHost 读 userData|
|desktop:media-url|desktopMediaUrl@145|文件授权或媒体任务，设计受限替代入口|媒体授权与播放 URL|
|desktop:open-created-project|openCreatedProject@99|项目生命周期，独立身份与恢复合同|ProjectCreationHost.open，打开新库／授权过期|
|desktop:open-exchange-copy|openDesktopExchangeCopy@109|文件授权或媒体任务，设计受限替代入口|openDesktopManuscriptPackage → openPreparedDesktopSession，新目录解包／取消／切会话|
|desktop:open-help|openHelp@25|界面与事件，保持应用内|openHelpView 窗口|
|desktop:open-recent-project|openRecentProject@116|项目生命周期，独立身份与恢复合同|openRecent：复用／切换 → openPreparedDesktopSession|
|desktop:open-session|openDesktopSession@42|宿主协调，切片 4 转交，禁止任意 RPC|settleThenOpen → openUserProjectSession，锁、开库、清理、登记最近|
|desktop:project-center|projectCenter@86|恢复或破坏性操作，专门审阅|ProjectCenterHost.run → projectCenterAccess；逐动作见 branches|
|desktop:project-creation-command|projectCreationCommand@97|项目生命周期，独立身份与恢复合同|ProjectCreationHost.command → inspect / resume / cancel / abandon，核已发布目录与恢复记录|
|desktop:recover-project-creation|recoverProjectCreation@107|恢复或破坏性操作，专门审阅|ProjectCreationHistoryHost.recover：查证原发布或续作|
|desktop:relocate-recent-project|relocateRecentProject@113|项目生命周期，独立身份与恢复合同|校验身份后更新 registry 与 recent 位置|
|desktop:remember-current-project|rememberCurrentProject@118|宿主协调，切片 4 转交，禁止任意 RPC|project.get → registry / recent 添加或刷新 userData|
|desktop:remove-recent-project|removeRecentProject@120|项目生命周期，独立身份与恢复合同|recent 移除 userData 记录|
|desktop:restore-startup-project|restoreStartupProject@112|项目生命周期，独立身份与恢复合同|启动恢复／无可用项目／过期请求 → openRecent|
|desktop:show-history|onOperationHistory@151|界面与事件，保持应用内|事件或通知|
|desktop:source-alignment-cancel-completion|cancelSourceAlignmentCompletion@135|恢复或破坏性操作，专门审阅|completionAborts.abort，区分提交前中止与提交后查证|
|desktop:source-alignment-complete-with-backup|completeSourceAlignmentWithBackup@133|恢复或破坏性操作，专门审阅|completeSourceAlignmentWithBackup：备份前检查字段投递操作号及编辑回执／无物理删除／备份发布或复用／失败后显式豁免／重验摘要与文件 → manuscripts.completeSourceAlignment|
|desktop:transcribe-project|transcribeProject@81|识别任务，5a 审核及取消|transcribeProject：事务 startModelRun → 分块识别 → 重查目标 → finishModelRun；候选及正式采纳分走 modelRuns.preview、accept|
|desktop:video-exchange|desktopVideoExchange@137|文件授权或媒体任务，设计受限替代入口|无 include 核验原件及代理；注释／原件／代理 → assertExportTarget → exportDesktopVideoManuscript → saveDesktopPackage，外部文件|
|desktop:video-proxy|desktopVideoProxy@143|文件授权或媒体任务，设计受限替代入口|status / cancel 查状态或中止；generate 暂存发布代理与清单；activate 写标记；locate → restoreVideoOriginal；remove 复核原件后回收代理与标记|
|desktop:workspace-view-read|readWorkspaceView@88|界面与事件，保持应用内|WorkspaceViewStore 读 userData|
|desktop:workspace-view-write|writeWorkspaceView@89|界面与事件，保持应用内|WorkspaceViewStore 写 userData 偏好|
|skeleton:abort-request|abortRequest@150|内部适配或探针，禁止透传|中止网络请求|
|skeleton:choose-project|electron/main.ts:1437|内部适配或探针，禁止透传|非 smoke 目录选择授权|
|skeleton:media-url|mediaUrl@179|内部适配或探针，禁止透传|本机媒体 URL|
|skeleton:open-project|openProject@41|内部适配或探针，禁止透传|openProjectFolder：锁、项目标记及同步目录警告|
|skeleton:request-chunk|onRequestChunk@172|内部适配或探针，禁止透传|事件或通知|
|skeleton:start-request|startRequest@148|内部适配或探针，禁止透传|runOutboundRequest 网络请求|
|skeleton:store-secret|storeSecret@147|内部适配或探针，禁止透传|safeStorage 加密写本机密钥文件／拒绝|
|skeleton:write-probe|writeProbe@40|内部适配或探针，禁止透传|writeSkeletonProbe 写临时 SQLite|
|storage:call|storageCall@181|内部适配或探针，禁止透传|callLockedSqliteStorage → callStorageMethod → sqliteStoragePort，见 branches|
|storage:open|openStorage@180|内部适配或探针，禁止透传|JIEYU_SQLITE_STORAGE_PORT → openLockedSqliteStorage：独立项目库与 userData|
|storage:reopen|reopenStorage@183|内部适配或探针，禁止透传|reopenLockedSqliteStorage 关闭后重开两库|

其余桥接属性包括 freshProfile@17、projectReadEnabled@85、onTextClose@160、reportTextClose@161。仅供应用内部使用。

<!-- cli-audit:end -->
