---
title: CLI MCP 共用合同 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-27
source_of_truth: desktop-cli-contract-access-spec
---

# Agent Native 业务接入设计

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

不适用：P0–P2 仅涉及任务登记、命令行、合同与单项普通写入。高风险审批界面未交付前拒绝执行，实施时另补 Pixso 精稿及运行对照。

实施前按阶段补具体新增文件与测试命令、协议版本及必要格式 ADR。本目录不冻结未经实验的传输设计。

## 4. 1e-2 静态审计结果

以 [矩阵](design.md#能力矩阵) 为索引。运行 `node scripts/audit-desktop-cli.mjs --check` 可比对源代码。脚本用 TypeScript 解析实际 spec、展开处理器对象与检查器返回类型，核对历史登记及所有场景键。调用证据区分直接参数、字面量、间接路径。分流按风险优先归一个主类，不能据此生成权限。所有数字均为 8db544a05 的快照。

|核对对象|发现|落地缺口|
|---|---|---|
|34 个方法前缀|274 个合同键、274 个 handler、312 个场景，20 个方法有多个场景|验收按场景判断，不能用单个成功分支证明整个方法可开放|
|正式历史策略|read 115、undoable 122、preserve 23、history 13、replace-on-success 1|历史只管撤销。read 中也有文件发布、资源释放和本机路径|
|调用证据|243 个在 client.ts 有直接方法参数，15 个仅在补充扫描中命中字面量，16 个待追踪|类型引用、测试及历史登记均不能证明有可见 UI。动态分发须从调用方拦截实际方法、输入类别与结果，禁记正文|
|103 个 W 候选|首条线索为 receipted 93、once 6、待查 4。类型必填 27、可选 66、未声明 10。两个正向条件相交仅 22|22 是优先检查池，独立写已验收数为零。类型可选须入口强制，未声明须核对通用对象解析器|
|宿主边界|69 个 preload 属性，合并 63 条历史入口与桥接字面通道后为 68 条，含通知|不与 274 相加。追踪委托、窗口授权、建库进程、文件和网络。CLI 四条聚合另计|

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

16 个待追踪项按下一步归并。核媒体旧入口 media.delete、media.previewDelete 与资料回收路径；核 bibliography.patch、messages.clear/update 的调用来源；核 bibliography、conversations、speakers 的 redeliver 是否只供恢复；核 modelRuns 的 start/get/finish/interrupt/stopManuscript/stopRecording 是否只由内部调度；核 units.dropUndo/dropRedo 与会话历史替代关系。先记录合成项目触发动作与接收 handler，仍无生产入口时保留为内部待判，禁止按名称补命令或删代码。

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

## 6. 已确认边界与 P0–P2 实施设计

2026-12-27 D1–D5 均采用 A，依据 [ADR-0208](../../../adr/0208-agent-native-desktop-parity.md)。P0 冻结任务与资格，P1 交发现，P2 交单个说话人新增。文稿、片段、说话人是首批正式查询范围，P0 定义需要的业务结果，P1 验证描述协议，P2 测试仅用内部查询核实。正式查询由 P3 复用切片 4 的登记。不因先做发现而开放未经验证的数据读取。

### P0 任务与证据

以稳定任务 ID、分支和目标范围组合去重。同一结果的多个 UI 入口合并，权限或结果不同就拆开。任务与已有方法、宿主及验收场景为多对多。任务证据随领域规格或测试登记，运行时权限只来自代码。覆盖率逐域报告已验收数、应覆盖数、受限数、未映射数及排除理由；未知不得从分母静默消失，分母未核定时不报百分比。受限项必须走通程序发起、人工决定、结果核实才计入分子。

|首批任务|现有代码锚点|目标与反例|
|---|---|---|
|列出文稿|manuscripts.list、manuscripts.metadata.get|按项目列稳定 ID 和多语标题。重名不合并，删除态与正式结果分开|
|列出片段|units.list、units.get、units.language.get|限定文稿和层范围，保留顺序及无时间片段，排除未生效草稿。过期范围不返回混合版本|
|读取说话人|speakers.list、participants.detail|分清项目目录、文稿分配、人物身份。只返回获准字段，不能用同名推定身份|
|新增单个说话人|speakers.create、speakerHistory.ts、editReceipts.ts|只创建单个目录对象，不分配、不导入、不中途保存草稿。核对 ID、名称、编号、人员关系与回执|

### P1 发现协议

沿用 src/desktop/cli 的解析、语言字典、输出和退出码。能力描述从正式合同派生。首程聚合命令以现有实现为依据，未来读登记落地时迁入同一来源。发现只返回当前入口允许公开的描述，区分支持能力和项目当下能否执行。无项目上下文不得声称项目可写。未登记、内部及退役项不列出，不提供任意方法调用。

- 计划语法为 `jieyu capabilities [--domain <域>] --json` 和 `jieyu schema <能力ID> --json`。命令名与选项在实现前用黄金夹具核定。发现不打开项目、不触发初始化或联网，不扫描最近项目。
- 列表按稳定 ID 排序，含协议版本、用途、影响、入口与可用条件。详情增加输入和输出 Schema、必需范围、预演、授权、撤销、回执及合成正反例。区分业务修订与协议版本。定义、实际参数解析和结果投影分别验证，未知字段与越权分支拒绝。
- 保持既有四命令的 schemaVersion、退出码和 JSON 输出分流。新命令错误给出稳定分类、能否重试与恢复动作。无效调用不能泄漏内部方法、路径或内容。P1 用合成未开放写项验证拒绝，不能先发布可执行写入口。

### P2 单项写与恢复

1. CLI 必须明确指定目标项目、操作 ID 与单个载荷，禁用最近项目推断。暂不支持批量、关联资料、创建并分配、修改角色和跨项目写。已打开或遗留锁一律返回占用，预演与提交之间不长期持锁。
2. 默认预演走只读连接，复用正式输入校验和编号规则，返回将创建的对象摘要、冲突、无会话撤销提示及确认所需基准。不得调用会自动建库、恢复或清理的打开流程。不要把姓名等敏感内容写进命令参数样例、日志或默认落盘计划。
3. 提交时取锁，核实项目身份和当前权限，先按原操作 ID、业务种类、项目、载荷核实持久回执。已提交只返回已验证结果，异载荷拒绝。无回执才检查本次确认与最新基准。事务中重验编号占用和依赖，预览过期要求重做。跨进程确认材料不得仅依赖调用方自报的预览字段。
4. 由 desktopCall.ts 的正式业务合同进入 speakerHistory.ts 的共享创建逻辑，保持 GUI 记历史路径。把会话记忆与持久写入分离，独立入口不伪造 sessionId。验证非空 operationId，创建、关联和回执同事务，失败全部回滚。若现有合同无法安全拆分或需要格式变更，先完成对应设计评审，禁止旁路。
5. 提交成功但传输失败，先以相同身份和载荷调核实入口。仅 committed、not-submitted、conflict 三态。读回失败或断线保留待核实状态，禁止更换 ID 自动重放。崩溃遗留锁沿用桌面恢复，CLI 不抢锁。所有路径释放自身连接与锁。

### 高风险路径与延期边界

在入口、业务分支与组合请求处按实际影响判级。永久清理、覆盖恢复、授权变更、研究数据外发必须由可信桌面单独确认。普通终端确认不足，拒绝或无宿主时零副作用。首程本地新文件导出不等于外发。P2 只交普通写和拒绝反例，不提交高风险审批 UI、MCP 或任何批量命令。P0–P2 不改变现有用户数据格式和 1e 四条命令。

## 能力矩阵

<!-- cli-audit:start -->

基于 8db544a05。运行 `node scripts/audit-desktop-cli.mjs` 重建，追加 `--check` 比对。分类是保守分流提案，不授予权限。见 [设计](design.md) 与 [计划](tasks.md)。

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

策略取自 spec。ID 取 check 返回类型顶层 operationId，必／选／无分别表示非可选、可选、未声明。联合分支以斜线分列。不代表运行时必填或已持久化。合同行对应 operationContract.ts，处理文件在 src/db/desktop/ 下。调用线索优先取 client.ts 调用参数中的方法字面量（函数@行号），其次为页面、组件、桌面模块和 Electron 非测试源码首个同名字面量，可能是类型或转发，动态调用会漏报。输出取 spec 第三个类型参数，不能代替运行时校验。处理链是历史台账摘要，前缀沿用原台账。场景按分支、预期历史策略、入口排列。测试列省略 src/db/desktop/ 和 historyCoverage. 前缀。

|方法|分流|策略|ID|合同行|处理位置|调用线索|输出类型|处理链|历史场景|测试|
|---|---|---|---|---:|---|---|---|---|---|---|
|analysis.accept|候|undoable|选|5297|desktopCall.ts:2358|receipted@1442|`AnalysisAcceptResult`|FU editAnalysis acceptAnalysis|graph·undoable·call|analysis.ts|
|analysis.apply|写|undoable|选|5267|desktopCall.ts:2304|receipted@1404|`AnalysisApplyResult`|FU editAnalysis applyAnalysis|graph·undoable·call|analysis.ts|
|analysis.import|写|undoable|选|5288|desktopCall.ts:2348|receipted@1415|`AnalysisImportResult`|FU editAnalysis importAnalysis|graph·undoable·call|analysis.ts|
|analysis.listCandidates|查|read|无|5273|desktopCall.ts:2314|once@1419|`AnalysisCandidateRecord[]`|FR listAnalysisCandidates|empty·read·call|runReads.ts|
|analysis.listMorphemes|查|read|无|5282|desktopCall.ts:2333|once@1425|`UnitMorpheme[]`|FR listUnitMorphemes|tokens·read·call|runReads.ts|
|analysis.listWords|查|read|无|5277|desktopCall.ts:2320|once@1421|`UnitWord[]`|FR listUnitWords|tokens·read·call|runReads.ts|
|analysis.merge|写|undoable|选|5312|desktopCall.ts:2376|receipted@1464|`AnalysisRoot`|FU editAnalysis mergeAnalysisNodes|graph·undoable·call|analysis.ts|
|analysis.readState|查|read|无|5272|desktopCall.ts:2310|once@1417|`AnalysisReadState`|FR readAnalysisState|unit·read·call|runReads.ts|
|analysis.restore|写|undoable|选|5302|desktopCall.ts:2364|receipted@1446|`AnalysisRoot`|FU editAnalysis restoreAnalysis|graph·undoable·call|analysis.ts|
|analysis.segmentMorphemes|写|undoable|选|5283|desktopCall.ts:2339|receipted@1429|`UnitMorpheme[]`|FU editAnalysis segmentUnitMorphemes|graph·undoable·call|analysis.ts|
|analysis.segmentWords|写|undoable|选|5278|desktopCall.ts:2324|receipted@1423|`UnitWord[]`|FU editAnalysis segmentUnitWords|graph·undoable·call|analysis.ts|
|analysis.split|写|undoable|选|5307|desktopCall.ts:2370|receipted@1455|`AnalysisRoot`|FU editAnalysis splitAnalysisNode|graph·undoable·call|analysis.ts|
|analysis.submit|候|preserve|无|5293|desktopCall.ts:2354|once@1438|`AnalysisCandidateRecord`|FP submitAnalysis|suggestion·preserve·call|runs.ts|
|assets.cancelImport|宿|read|无|3132|desktopCall.ts:702|once@585|`{ cancelled: true }`|BX cancelAssetCandidate assetScope|staged·read·call|assets.ts|
|assets.candidate|宿|read|无|3128|desktopCall.ts:698|once@583|`AssetCandidateView`|BR describeAssetCandidate assetScope|duplicate·read·call|assets.ts|
|assets.catalog|查|read|无|3154|desktopCall.ts:724|once@593|`AssetCatalogItem[]`|BR readAssetCatalog|linked·read·call|assets.ts|
|assets.delete|写|undoable|必|3063|desktopCall.ts:644|receipted@545|`AssetSnapshot`|BU changeAssetLifecycle|recycle·undoable·call|links.ts|
|assets.get|查|read|无|3136|desktopCall.ts:706|once@587|`AssetSnapshot & Pick<AssetCatalogItem, 'sensitivity'>`|BR readProjectAssetDetails|linked·read·call|assets.ts|
|assets.import|宿|undoable|必|3124|desktopCall.ts:694|receipted@581|`AssetSnapshot`|BU importProjectAsset assetScope|standalone·undoable·call / capture-language·undoable·call / new-linked·undoable·call / reuse-linked·undoable·call / preset·undoable·call / file·undoable·call|links.ts,naming.ts|
|assets.inspect|宿|read|无|3079|desktopCall.ts:657|once@558|`AssetContentInfo`|BX inspectAssetContent|ready·read·call|assets.ts|
|assets.link|写|undoable|必|3170|desktopCall.ts:736|receipted@605|`AssetSnapshot`|BU linkProjectAsset|second·undoable·call|links.ts|
|assets.linkPatch|写|undoable|必|3174|desktopCall.ts:740|receipted@610|`AssetSnapshot`|BU patchProjectAssetLink|purpose·undoable·call|links.ts|
|assets.list|查|read|无|3162|desktopCall.ts:728|once@595|`ProjectAssetRow[]`|BR listProjectAssets|deleted·read·call|assets.ts|
|assets.manuscriptAttachments|查|read|无|3149|desktopCall.ts:718|once@589|`ReturnType<typeof readManuscriptAttachments>`|BR readManuscriptAttachments|linked·read·call|assets.ts|
|assets.patch|写|undoable|必|3166|desktopCall.ts:732|receipted@600|`AssetSnapshot`|BU patchProjectAsset|shared·undoable·call / languages·undoable·call / roster·undoable·call|test.ts,assets.ts,participants.ts|
|assets.preview|宿|read|无|3083|desktopCall.ts:661|once@560|`Awaited<ReturnType<typeof previewProjectAsset>>`|BX previewProjectAsset assetScope|grant·read·call|assets.ts|
|assets.previewDelete|查|read|无|3058|desktopCall.ts:638|once@540|`ReturnType<typeof previewAssetDeletion>`|BR previewAssetDeletion|linked·read·call|assets.ts|
|assets.previewPurge|查|read|无|3050|desktopCall.ts:630|once@533|`ReturnType<typeof previewAssetPurge>`|BR previewAssetPurge|deleted·read·call|assets.ts|
|assets.purge|险|history|必|3054|desktopCall.ts:634|receipted@538|`AssetPurgeResult`|BH! purgeProjectAsset|manual·history·call|cleanup.ts|
|assets.reconnect|宿|preserve|必|3092|desktopCall.ts:671|receipted@567|`{ assetId: string; status: 'ready' }`|BU reconnectProjectAsset assetScope|identical·preserve·call|repairs.ts|
|assets.releasePreview|宿|read|无|3088|desktopCall.ts:665|once@562|`{ released: true }`|BX releaseAssetPreview assetScope|revoke·read·call|assets.ts|
|assets.reminder|内|preserve|必|3071|desktopCall.ts:652|receipted@555|`AssetSnapshot`|BP showAssetReminder|acknowledge·preserve·call|repairs.ts|
|assets.reminders|内|read|无|3075|desktopCall.ts:656|once@556|`ProjectAssetRow[]`|BR listAssetReminders|due·read·call|assets.ts|
|assets.restore|写|undoable|必|3067|desktopCall.ts:648|receipted@550|`AssetSnapshot`|BU changeAssetLifecycle|recycle·undoable·call|links.ts|
|assets.targets|查|read|无|3141|desktopCall.ts:710|once@529|`ReturnType<typeof searchAssetTargets>`|BR searchAssetTargets|manuscripts·read·call|assets.ts|
|assets.unlink|写|undoable|必|3178|desktopCall.ts:744|receipted@615|`AssetSnapshot`|BU unlinkProjectAsset|shared·undoable·call|links.ts|
|assets.uses|查|read|无|3145|desktopCall.ts:714|once@531|`ReturnType<typeof readAssetUses>`|BR readAssetUses|linked·read·call|assets.ts|
|attachments.finishCleanup|内|preserve|无|4945|desktopCall.ts:1921|once@1537|`AttachmentCleanup`|BP! finishAttachmentCleanup|queued·preserve·call|cleanup.ts|
|attachments.list|查|read|无|4937|desktopCall.ts:1913|once@1533|`AttachmentLinkView[]`|BR listAttachmentLinks|lexeme·read·call|assets.ts|
|attachments.publish|宿|undoable|必|4904|desktopCall.ts:1903|receipted@1548|`AttachmentPublication`|BU publishAttachment|lexeme·undoable·call|links.ts|
|attachments.read|宿|read|无|4941|desktopCall.ts:1917|once@1535|`AttachmentBytes`|BR readAttachmentLink|bytes·read·call|assets.ts|
|attachments.removeLink|写|undoable|必|4908|desktopCall.ts:1907|receipted@1553|`AttachmentLinkRemoval`|BU removeAttachmentLink|last·undoable·call|links.ts|
|bibliography.patch|写|undoable|必|5249|desktopCall.ts:2289|待追踪|`BibliographyReading`|FU editProjectRecord patchBibliography|project·undoable·call|records.ts|
|bibliography.redeliver|内|preserve|必|5253|desktopCall.ts:2295|待追踪|`BibliographyReading`|FP redeliverBibliography|pending·preserve·call|delivery.ts|
|bridges.create|写|undoable|选|4268|desktopCall.ts:1050|receipted@1250|`ProjectBridge`|EU editCatalog createBridge|new·undoable·call|catalog.ts|
|bridges.get|查|read|无|4275|desktopCall.ts:1056|once@1251|`ProjectBridge &#124; null`|ER getBridge|existing·read·call|catalog.ts|
|bridges.list|查|read|无|4278|desktopCall.ts:1060|once@1266|`ProjectBridge[]`|ER listBridges|project·read·call|catalog.ts|
|bridges.update|写|undoable|选|4282|desktopCall.ts:1063|receipted@1268|`ProjectBridge`|EU editCatalog updateBridge|rules·undoable·call|catalog.ts|
|catalog.ensureProjectDefinition|写|undoable|选|4161|desktopCall.ts:1002|receipted@1245|`ProjectLanguage`|EU editCatalog ensureProjectLanguage|new·undoable·call|catalog.ts|
|catalog.getLanguage|查|read|无|4184|desktopCall.ts:1011|once@1246|`ProjectLanguage &#124; null`|ER getProjectLanguage|existing·read·call / tile·read·distribution-tile / search·read·distribution-search / reverse·read·distribution-reverse|catalog.ts|
|catalog.listLanguages|查|read|无|4187|desktopCall.ts:1015|once@1252|`ProjectLanguage[]`|ER listProjectLanguages|project·read·call|catalog.ts|
|catalog.updateLanguage|写|undoable|选|4194|desktopCall.ts:1018|receipted@1258|`ProjectLanguage`|EU editCatalog updateProjectLanguage|bound·undoable·call / place·undoable·call / observation·undoable·call / extensions·undoable·call|catalog.ts|
|conversations.create|写|undoable|选|5199|desktopCall.ts:2243|receipted@1470|`Conversation`|FU editProjectRecord createConversation|project·undoable·call|records.ts|
|conversations.list|查|read|无|5204|desktopCall.ts:2252|once@1474|`Conversation[]`|FR listConversations|project·read·call|runReads.ts|
|conversations.patch|写|undoable|必|5208|desktopCall.ts:2255|once@1486|`ConversationReading`|FU editProjectRecord patchConversation|project·undoable·call|records.ts|
|conversations.redeliver|内|preserve|必|5212|desktopCall.ts:2261|待追踪|`ConversationReading`|FP redeliverConversation|pending·preserve·call|delivery.ts|
|corpus.query|查|read|无|4526|desktopCall.ts:1351|once@897|`CorpusQueryPage`|ER queryCorpus|text·read·call|lexicon.ts|
|customFields.addOption|写|undoable|无|4960|desktopCall.ts:1956|receipted@1199|`CustomFieldDefinition`|EU editFieldDefinition|select·undoable·call|fields.ts|
|customFields.createDefinition|写|undoable|无|4952|desktopCall.ts:1930|receipted@1195|`CustomFieldDefinition`|EU editFieldDefinition|new·undoable·call|fields.ts|
|customFields.importDefinition|写|undoable|无|4971|desktopCall.ts:1975|receipted@1203|`CustomFieldDefinition`|EU editFieldDefinition|create·undoable·call|fields.ts|
|customFields.listDefinitions|查|read|无|5028|desktopCall.ts:2043|once@1227|`CustomFieldDefinition[]`|ER listDefinitions|stored·read·call|fields.ts|
|customFields.locateValues|查|read|无|5035|desktopCall.ts:2046|once@1230|`CustomFieldLocation[]`|ER locateCustomFieldValues|shared·read·call|fields.ts|
|customFields.migrateDefinition|险|undoable|无|5044|desktopCall.ts:2058|receipted@1236|`CustomFieldDefinition`|EU editFieldDefinition|twoManuscripts·undoable·call|fields.ts|
|customFields.missingFields|查|read|无|5010|desktopCall.ts:2031|once@1219|`string[]`|ER missingFields|required·read·call|fields.ts|
|customFields.missingUnitFields|查|read|无|4987|desktopCall.ts:2007|once@1211|`string[]`|ER missingUnitFields|required·read·call|fields.ts|
|customFields.previewMigration|查|read|无|5039|desktopCall.ts:2052|once@1232|`CustomFieldMigrationPreview`|ER previewMigration|shared·read·call|fields.ts|
|customFields.previewPurge|查|read|无|5051|desktopCall.ts:2071|once@1238|`CustomFieldPurgePreview`|ER previewPurge|shared·read·call|fields.ts|
|customFields.previewUnitValue|查|read|无|4975|desktopCall.ts:1988|once@1205|`CustomFieldPreview`|ER previewUnitValue|unit·read·call|fields.ts|
|customFields.previewValue|查|read|无|4991|desktopCall.ts:2013|once@1213|`CustomFieldHostPreview`|ER previewFieldValue|manuscript·read·call|fields.ts|
|customFields.purgeDefinition|险|history|无|5055|desktopCall.ts:2077|once@1240|`void`|EU! purgeDefinition|confirmed·history·call|fields.ts|
|customFields.removeUnitValue|写|undoable|无|4983|desktopCall.ts:2000|receipted@1209|`void`|EU editFieldValue|unit·undoable·call|fields.ts|
|customFields.removeValue|写|undoable|无|5007|desktopCall.ts:2025|receipted@1217|`void`|EU editFieldValue|manuscript·undoable·call|fields.ts|
|customFields.searchReferences|查|read|无|5024|desktopCall.ts:2037|once@1225|`CustomReferencePage`|ER searchCustomReferences|paged·read·call|fields.ts|
|customFields.setUnitValue|写|undoable|无|4979|desktopCall.ts:1994|receipted@1207|`CustomFieldUnitValue`|EU editFieldValue|unit·undoable·call|fields.ts|
|customFields.setValue|写|undoable|无|4995|desktopCall.ts:2019|receipted@1215|`CustomFieldHostValue`|EU editFieldValue|manuscript·undoable·call|fields.ts|
|customFields.updateDefinition|写|undoable|无|4956|desktopCall.ts:1943|receipted@1197|`CustomFieldDefinition`|EU editFieldDefinition|rename·undoable·call|fields.ts|
|customFields.updateOptionLabel|写|undoable|无|4964|desktopCall.ts:1962|receipted@1201|`CustomFieldDefinition`|EU editFieldDefinition|select·undoable·call|fields.ts|
|deletion.listDue|内|read|无|4897|desktopCall.ts:1900|once@811|`DueDeletionReminder[]`|DR listDueDeletionReminders|week·read·call|media.ts|
|exchange.exportJym|并|read|无|5349|exchangeCommands.ts:100|once@783|`{ file: string }`|DX consumeExchangePath assertExportTarget mediaRelpaths saveDesktopPackage exportDesktopJym|project·read·call|exchange.ts|
|exchange.exportJyt|并|read|无|5348|exchangeCommands.ts:90|once@781|`{ file: string }`|DX consumeExchangePath assertExportTarget mediaRelpaths saveDesktopPackage exportDesktopJyt|project·read·call|exchange.ts|
|exchange.exportManuscript|宿|read|无|5350|exchangeCommands.ts:110|once@785|`{ file: string }`|DX consumeExchangePath assertExportTarget mediaRelpaths saveDesktopPackage exportDesktopManuscriptJyt|single·read·call|exchange.ts|
|exchange.importFile|宿|undoable|选|5344|exchangeCommands.ts:39|receipted@759|`ImportResult`|DU withEditReceipt confirmForeignSource consumeExchangePath Error captureImportObjects importForeignFile|annotation·undoable·call / lift·undoable·call / sourceOnly·undoable·call|exchange.ts|
|exchange.previewImport|宿|read|无|5317|exchangeCommands.ts:25|once@746|`import('./annotationParticipants').ImportPreview`|DR previewForeignFile previewExchangePath|participants·read·call|exchange.ts|
|exchange.releaseImport|宿|read|无|5330|exchangeCommands.ts:120|once@761|`{ released: true }`|DX releaseExchangePath|roles·read·call|exchange.ts|
|fieldwork.batch|写|undoable|必|5076|desktopCall.ts:2103|receipted@1278|`BatchResult`|EU editFieldworkBatch|asset·undoable·call / manuscript·undoable·call / capture·undoable·call|fieldwork.ts|
|fieldwork.read|查|read|无|5071|desktopCall.ts:2099|once@1276|`BatchRead`|ER readFieldworkBatch|selection·read·call|fieldwork.ts|
|history.drop|会|history|无|3228|desktopCall.ts:797|once@674|`boolean`|AH dropHistory desktopSessionEpoch|undo·history·call|controls.ts|
|history.jump|会|history|必|3223|desktopCall.ts:793|receipted@666|`ReturnType<typeof jumpHistory>`|AH jumpHistory desktopSessionEpoch|multiple·history·call|controls.ts|
|history.readSummary|会|read|无|3215|desktopCall.ts:789|once@651|`ReturnType<typeof readHistorySummary>`|AR readHistorySummary desktopSessionEpoch|shared·read·call / inspect·read·inspect-project-close / release·read·close-project-session|queries.ts|
|history.redo|会|history|必|3244|desktopCall.ts:805|receipted@678|`ReturnType<typeof replaySessionHistory>`|AH replaySessionHistory|redo·history·call|controls.ts|
|history.state|会|read|无|3208|desktopCall.ts:785|once@653|`ReturnType<typeof historyState>`|AR readSessionHistory|shared·read·call|queries.ts|
|history.undo|会|history|必|3239|desktopCall.ts:801|receipted@676|`ReturnType<typeof replaySessionHistory>`|AH replaySessionHistory|undo·history·call|controls.ts|
|imports.reconcile|宿|read|无|4563|desktopCall.ts:1454|once@412, once@476|`ImportTicket &#124; ImportOutcome &#124; null`|AR inspectImportTicket prepareImportTicket assetScope|receipt·read·call|queries.ts|
|layers.clearHosts|写|undoable|选|3359|desktopCall.ts:932|receipted@850|`{ layerId: string }`|CU layerEditReceipt clearLayerHosts|legacy·undoable·call|layers.ts|
|layers.clearLaneLocks|会|undoable|选|5194|desktopCall.ts:2234|receipted@1334|`{ layerId: string; speakerId: string; laneIndex: number }[]`|CU layerEditReceipt clearLaneLocks|partial·undoable·call|layers.ts|
|layers.conversionOptions|查|read|无|3293|desktopCall.ts:853|once@708|`import('../../types/orthographyConversion').ConversionOptions`|CR conversionOptions|source·read·call|conversion.ts|
|layers.convert|写|undoable|必|3323|desktopCall.ts:867|once@719|`import('../../types/orthographyConversion').ConversionResult`|CU withEditReceipt captureLayerChange generateConversion rememberSessionEdit|shared·undoable·call|conversion.ts|
|layers.create|写|undoable|选|3343|desktopCall.ts:901|receipted@736|`Layer`|CU withEditReceipt recordLayerChange createLayer|root·undoable·call|layers.ts|
|layers.delete|写|undoable|选|3384|desktopCall.ts:966|receipted@876|`{ id: string }`|CU withEditReceipt purgeDeletedLayer historyHoldsIds manuscriptScope layerEditReceipt deleteLayer|soft·undoable·call / migrate·undoable·call / purge·preserve·call|layers.ts|
|layers.list|查|read|无|3347|desktopCall.ts:914|once@827|`Layer[]`|CR listLayers|order·read·call|layerQueries.ts|
|layers.listDeleted|查|read|无|3388|desktopCall.ts:993|once@877|`DeletedLayer[]`|CR listDeletedLayers|soft·read·call|layerQueries.ts|
|layers.listLaneLocks|会|read|无|5184|desktopCall.ts:2219|once@1328|`{ layerId: string; speakerId: string; laneIndex: number }[]`|CR listManuscriptLaneLocks|speaker·read·call|layerQueries.ts|
|layers.listLanguageMembers|查|read|无|3262|desktopCall.ts:819|src/pages/useDesktopTextLanguages.tsx:113|`LayerMetadataView['members']`|CR readLayerLanguageMembers|default·read·call|layerQueries.ts|
|layers.listLinks|查|read|无|3350|desktopCall.ts:918|once@829|`LayerLink[]`|CR listLayerLinks|preferred·read·call|layerQueries.ts|
|layers.metadata.get|查|read|无|3269|desktopCall.ts:825|src/pages/useDesktopLayerMetadata.tsx:58|`LayerMetadataView`|CR readLayerMetadata|hosts·read·call|layerQueries.ts|
|layers.metadata.preview|查|read|无|3273|desktopCall.ts:829|src/pages/useDesktopLayerMetadata.tsx:98|`ReturnType<typeof previewLayerMetadata>`|CR previewLayerMetadata|blocked·read·call|layerQueries.ts|
|layers.metadata.update|写|undoable|必|3281|desktopCall.ts:835|receipted@1096|`LayerMetadataView`|CU layerManuscript withEditReceipt recordLayerChange updateLayerMetadata|participantLabel·undoable·call|layers.ts|
|layers.move|写|undoable|选|3380|desktopCall.ts:962|receipted@872|`Layer`|CU layerEditReceipt moveLayer|up·undoable·call|layers.ts|
|layers.place|写|undoable|选|3364|desktopCall.ts:940|receipted@854|`{ layerId: string }`|CU layerEditReceipt placeLayer|first·undoable·call|layers.ts|
|layers.previewConversion|查|read|无|3301|desktopCall.ts:857|once@714|`import('../../types/orthographyConversion').ConversionPreview`|CR previewConversion|page·read·call|conversion.ts|
|layers.previewHosts|查|read|无|3354|desktopCall.ts:922|once@838|`LayerHostsPreview`|CR previewLayerHosts|replace·read·call|layerQueries.ts|
|layers.rename|写|undoable|选|3368|desktopCall.ts:948|receipted@856|`Layer`|CU layerEditReceipt renameLayer|title·undoable·call|layers.ts|
|layers.replaceLaneLocks|会|undoable|选|5189|desktopCall.ts:2225|receipted@1332|`{ layerId: string; speakerId: string; laneIndex: number }[]`|CU layerEditReceipt replaceLaneLocks|swap·undoable·call|layers.ts|
|layers.restore|写|undoable|选|3392|desktopCall.ts:996|receipted@879|`Layer`|CU layerEditReceipt restoreLayer|soft·undoable·call|layers.ts|
|layers.setHeight|会|undoable|选|3372|desktopCall.ts:952|receipted@858|`Layer`|CU layerEditReceipt setLayerHeight|taller·undoable·call|layers.ts|
|layers.setHosts|写|undoable|选|3355|desktopCall.ts:926|receipted@848|`LayerLink[]`|CU layerEditReceipt setLayerHosts|replace·undoable·call|layers.ts|
|layers.setStyle|会|undoable|选|3376|desktopCall.ts:958|receipted@870|`Layer`|CU layerEditReceipt setLayerStyle|font·undoable·call|layers.ts|
|lexicon.clearTokenLink|写|undoable|选|4344|desktopCall.ts:1113|receipted@1357|`TokenLexemeLink[]`|EU editLexicon clearTokenLexemeLink|existing·undoable·call|lexicon.ts|
|lexicon.createLinkedEntry|写|undoable|选|4352|desktopCall.ts:1122|receipted@1355|`TokenLexemeLink`|EU editLexicon createLinkedLexeme|combined·undoable·call|lexicon.ts|
|lexicon.getEntry|查|read|无|4299|desktopCall.ts:1075|once@1338|`ProjectLexeme &#124; null`|ER getLexemeEntry|entry·read·call|lexicon.ts|
|lexicon.linkSense|写|undoable|选|4302|desktopCall.ts:1079|receipted@1340|`ProjectLexemeLink`|EU editLexicon linkSense|token·undoable·call|lexicon.ts|
|lexicon.listLinkCandidates|查|read|无|4316|desktopCall.ts:1091|once@1343|`LexemeLinkCandidate[]`|ER listLexemeLinkCandidates|entry·read·call|lexicon.ts|
|lexicon.listTokenLinks|查|read|无|4327|desktopCall.ts:1098|once@1347|`TokenLexemeLink[]`|ER listTokenLexemeLinks|token·read·call|lexicon.ts|
|lexicon.matchLink|查|read|无|4323|desktopCall.ts:1094|once@1345|`LexemeLinkCandidate`|ER matchLexemeLinkQuery|folded·read·call|lexicon.ts|
|lexicon.removeSense|写|undoable|选|4307|desktopCall.ts:1085|receipted@1342|`ProjectLexeme`|EU editLexicon removeSense|free·undoable·call|lexicon.ts|
|lexicon.replaceTokenLink|写|undoable|选|4331|desktopCall.ts:1104|receipted@1351|`TokenLexemeLink`|EU editLexicon replaceTokenLexemeLink|existing·undoable·call|lexicon.ts|
|lexicon.saveEntry|写|undoable|选|4295|desktopCall.ts:1069|receipted@1337|`ProjectLexeme`|EU editLexicon saveLexemeEntry|new·undoable·call / linked·undoable·call|lexicon.ts|
|manuscripts.attachMedia|宿|undoable|选|3964|desktopCall.ts:2849|receipted@1077|`Manuscript`|DU withEditReceipt manuscriptSource attachManuscriptMedia rememberSessionEdit|replacement·undoable·call|manuscripts.ts|
|manuscripts.attachMediaPreview|查|read|无|3952|desktopCall.ts:2843|once@1005|`ReturnType<typeof previewAttachMedia>`|DR previewAttachMedia|replacement·read·call|manuscripts.ts|
|manuscripts.beginSourceAlignment|写|undoable|必|4011|desktopCall.ts:2910|receipted@1016|`SourceAlignment`|DU withEditReceipt beginSourceAlignment rememberSessionEdit|timed·undoable·call|alignment.ts|
|manuscripts.cancelSourceAlignment|会|history|必|4050|desktopCall.ts:2958|receipted@1031|`Manuscript`|DH withEditReceipt cancelSourceAlignment dropSourceAlignmentFrames retargetGeneration|pending·history·call|alignment.ts|
|manuscripts.completeSourceAlignment|险|undoable|必|4083|desktopCall.ts:2988|receipted@1061|`Manuscript & { backup: SourceAlignmentBackupResult }`|DU withEditReceipt completeSourceAlignment dropSourceAlignmentFrames rememberSessionEdit|offset·undoable·call|alignment.ts|
|manuscripts.create|写|undoable|选|3870|desktopCall.ts:2800|receipted@706|`Manuscript`|DU withEditReceipt rememberCreatedManuscript createManuscript|media·undoable·call|creations.ts|
|manuscripts.createConfigured|写|undoable|选|3857|desktopCall.ts:2761|receipted@687|`ConfiguredManuscriptResult`|DU createConfiguredManuscript rememberCreatedManuscript|roles·undoable·call / named·undoable·call|creations.ts|
|manuscripts.createText|写|undoable|选|3862|desktopCall.ts:2778|receipted@704|`Manuscript`|DU withEditReceipt rememberCreatedManuscript createManuscript|empty·undoable·call|creations.ts|
|manuscripts.delete|写|undoable|选|3899|desktopCall.ts:2819|receipted@796|`Manuscript`|DU changeManuscriptLifecycle deleteManuscript|retained·undoable·call|manuscripts.ts|
|manuscripts.detachMedia|宿|undoable|选|3998|desktopCall.ts:2882|receipted@1088|`Manuscript`|DU withEditReceipt detachManuscriptMedia rememberSessionEdit|timed·undoable·call|manuscripts.ts|
|manuscripts.detachMediaPreview|查|read|无|3991|desktopCall.ts:2876|once@1079|`DetachMediaPreview`|DR previewDetachMedia|timed·read·call|manuscripts.ts|
|manuscripts.list|查|read|无|3891|desktopCall.ts:2813|once@742|`Manuscript[]`|DR listManuscripts|active·read·call|manuscripts.ts|
|manuscripts.listDeleted|查|read|无|3895|desktopCall.ts:2816|once@1500|`Manuscript[]`|DR listDeletedManuscripts|retained·read·call|manuscripts.ts|
|manuscripts.metadata.get|查|read|无|3199|desktopCall.ts:774|once@638|`MetadataSnapshot`|AR publicMetadata readMetadata|switch·read·call|queries.ts|
|manuscripts.metadata.update|写|undoable|必|3203|desktopCall.ts:780|receipted@648|`MetadataSnapshot`|AU updateMetadata|title·undoable·call / roster·undoable·call|edits.ts,participants.ts|
|manuscripts.previewDelete|查|read|无|3918|desktopCall.ts:2825|once@787|`ManuscriptDeletePreview`|DR previewManuscriptDelete|linked·read·call|manuscripts.ts|
|manuscripts.previewSourceAlignmentCompletion|查|read|无|4063|desktopCall.ts:2981|once@1040|`SourceAlignmentPreview`|DR previewSourceAlignmentCompletion|pending·read·call|alignment.ts|
|manuscripts.purge|险|history|无|4157|desktopCall.ts:3078|once@1497|`{ id: string }`|DH! purgeSessionManuscript|expired·history·call|manuscripts.ts|
|manuscripts.readSourceAlignment|查|read|无|4003|desktopCall.ts:2904|once@1011|`ReturnType<typeof readSourceAlignment>`|DR readSourceAlignment|pending·read·call|alignment.ts|
|manuscripts.restore|写|undoable|选|3925|desktopCall.ts:2831|receipted@1503|`Manuscript`|DU changeManuscriptLifecycle restoreManuscript|retained·undoable·call|manuscripts.ts|
|manuscripts.retime|写|undoable|选|3939|desktopCall.ts:3055|receipted@817|`{ count: number }`|DU withEditReceipt retimeManuscript rememberSessionEdit|timed·undoable·call|manuscripts.ts|
|manuscripts.saveSourceAlignment|宿|undoable|必|4024|desktopCall.ts:2932|receipted@1026|`SourceAlignment`|DU withEditReceipt saveSourceAlignmentOffset reviseSourceAlignmentFrame rememberSessionEdit|offset·undoable·call|alignment.ts|
|manuscripts.showReminder|内|preserve|无|3932|desktopCall.ts:2837|once@813|`DeletionReminder`|DP showDeletionReminder|first·preserve·call|media.ts|
|material.options|查|read|无|5081|desktopCall.ts:2113|once@1293|`MaterialOptions`|CR materialOptions|source·read·call|participants.ts|
|materialTerms.remove|写|undoable|必|5097|desktopCall.ts:2107|receipted@1290|`{ id: string }`|EU removeMaterialTerm|unused·undoable·call|catalog.ts|
|media.create|宿|undoable|选|3680|desktopCall.ts:2570|receipted@681|`Media`|DU registerWithHistory createMedia|register·undoable·call|media.ts|
|media.delete|写|undoable|选|3815|desktopCall.ts:2728|待追踪|`RecordingDeletion`|DU changeMediaLifecycle deleteRecording|linked·undoable·call|media.ts|
|media.finishCleanup|内|preserve|必|3670|desktopCall.ts:2561|once@1499|`MediaCleanup`|BP! finishMediaCleanup|expired·preserve·call|cleanup.ts|
|media.list|查|read|无|3849|desktopCall.ts:2755|once@1504|`Media[]`|DR listActiveMedia|active·read·call|media.ts|
|media.listDeleted|查|read|无|3853|desktopCall.ts:2758|once@1501|`DeletedMedia[]`|DR listDeletedMedia|retention·read·call|media.ts|
|media.previewDelete|查|read|无|3822|desktopCall.ts:2732|待追踪|`RecordingDeletePreview`|DR previewRecordingDelete|linked·read·call|media.ts|
|media.reregister|宿|undoable|选|3830|desktopCall.ts:2740|receipted@1506|`MediaReregistration`|DU registerWithHistory reregisterMedia|created·undoable·call|media.ts|
|media.restoreRegistered|写|undoable|选|3842|desktopCall.ts:2746|receipted@1508|`{ id: string }`|DU changeMediaLifecycle restoreRegisteredMedia|deleted·undoable·call|media.ts|
|media.showReminder|内|preserve|无|3826|desktopCall.ts:2736|once@819|`DeletionReminder`|DP showDeletionReminder|first·preserve·call|media.ts|
|messages.append|写|undoable|选|5219|desktopCall.ts:2267|receipted@1476|`Message`|FU editProjectRecord appendMessage|project·undoable·call|records.ts|
|messages.clear|写|undoable|选|5234|desktopCall.ts:2279|待追踪|`{ conversationId: string; cleared: number }`|FU editProjectRecord clearConversationMessages|project·undoable·call|records.ts|
|messages.list|查|read|无|5245|desktopCall.ts:2285|once@1478|`Message[]`|FR listMessages|conversation·read·call|runReads.ts|
|messages.update|写|undoable|选|5223|desktopCall.ts:2273|待追踪|`Message`|FU editProjectRecord updateMessageBody|project·undoable·call|records.ts|
|metadata.languageRemoval|查|read|无|3182|desktopCall.ts:755|once@634|`LanguageRemoval[]`|AR readLanguageRemoval|references·read·call|queries.ts|
|metadata.languageUses|查|read|无|3030|desktopCall.ts:749|once@621|`MetadataLanguageUse[]`|AR metadataLanguageRemovalUses readMetadata|layer·read·call|queries.ts|
|modelRuns.abandon|候|preserve|无|4496|desktopCall.ts:1322|once@1512|`ModelRun`|FP abandonPending|task·preserve·call|runs.ts|
|modelRuns.accept|候|undoable|必|4482|desktopCall.ts:1309|once@1531|`TranscriptionAcceptance`|FU acceptTranscriptionCandidate rememberSessionEdit manuscriptIdOf readRemovedUnit|new-unit·undoable·call|runs.ts|
|modelRuns.finish|候|preserve|无|4476|desktopCall.ts:1301|待追踪|`ModelRun`|FP finishModelRun|task·preserve·call|runs.ts|
|modelRuns.get|候|read|无|4515|desktopCall.ts:1341|待追踪|`ModelRun &#124; null`|FR getModelRun|running·read·call|runReads.ts|
|modelRuns.interrupt|候|preserve|无|4500|desktopCall.ts:1326|待追踪|`ModelRun[]`|FP interruptUnfinishedRuns|task·preserve·call|runs.ts|
|modelRuns.listAcceptable|候|read|无|4468|desktopCall.ts:1291|once@1514|`AcceptableRun[]`|FR listAcceptableRuns|finished·read·call|runReads.ts|
|modelRuns.preview|候|preserve|无|4477|desktopCall.ts:1305|once@1518|`{ pendingCount: number; candidates: PreviewCandidate[] }`|FP previewModelRun|task·preserve·call|runs.ts|
|modelRuns.readAcceptance|候|read|必|4519|desktopCall.ts:1345|once@1510|`TranscriptionAcceptance &#124; null`|FR readTranscriptionAcceptance|missing·read·call|runReads.ts|
|modelRuns.start|候|preserve|无|4475|desktopCall.ts:1297|待追踪|`ModelRun`|FP startModelRun|running·preserve·call|runs.ts|
|modelRuns.stopManuscript|候|preserve|无|4507|desktopCall.ts:1329|待追踪|`ModelRun[]`|FP stopManuscriptTasks|task·preserve·call|runs.ts|
|modelRuns.stopRecording|候|preserve|无|4511|desktopCall.ts:1335|待追踪|`ModelRun[]`|FP stopRecordingTasks|task·preserve·call|runs.ts|
|naming.edit|写|undoable|必|3119|desktopCall.ts:690|receipted@576|`NamingPreset &#124; null`|BU editNamingPreset|create·undoable·call / update·undoable·call / delete·undoable·call|naming.ts|
|naming.list|查|read|无|3096|desktopCall.ts:675|once@568|`NamingPreset[]`|BR listNamingPresets|project·read·call|naming.ts|
|naming.preview|查|read|无|3114|desktopCall.ts:686|once@574|`ReturnType<typeof previewPresetImport>`|BR previewPresetImport assetScope|single·read·call|naming.ts|
|naming.previewFile|查|read|无|3109|desktopCall.ts:682|once@572|`ReturnType<typeof previewFileImport>`|BR previewFileImport assetScope|single·read·call|naming.ts|
|naming.previewManuscript|查|read|无|3104|desktopCall.ts:676|once@570|`ReturnType<typeof previewManuscriptName>`|BR previewManuscriptName|source·read·call|naming.ts|
|notes.create|写|undoable|选|4400|desktopCall.ts:1148|receipted@1359|`ContentNote`|EU editContentNote createContentNote|project·undoable·call|contentNotes.ts|
|notes.delete|写|undoable|选|4416|desktopCall.ts:1160|receipted@1368|`{ id: string }`|EU editContentNote deleteContentNote|unit·undoable·call|contentNotes.ts|
|notes.editUnits|写|undoable|选|4365|desktopCall.ts:1131|receipted@1116|`ContentNote[]`|CU withEditReceipt manuscriptIdOf editUnitNotes rememberSessionEdit|batch·undoable·call / update·undoable·call / delete·undoable·call|notes.ts|
|notes.list|查|read|无|4423|desktopCall.ts:1166|once@1370|`ContentNote[]`|FR listContentNotes|unit·read·call|runReads.ts|
|notes.listLexeme|查|read|无|4464|desktopCall.ts:1176|once@1383|`JieyuAnchoredNote[]`|ER listLexemeNotes|sense·read·call|lexicon.ts|
|notes.saveLexeme|写|undoable|选|4451|desktopCall.ts:1170|receipted@1381|`JieyuAnchoredNote`|EU editLexicon saveLexemeNote|sense·undoable·call|lexicon.ts|
|notes.update|写|undoable|选|4412|desktopCall.ts:1154|receipted@1367|`ContentNote`|EU editContentNote updateContentNote|unit·undoable·call|contentNotes.ts|
|orthographies.create|写|undoable|选|4222|desktopCall.ts:1027|receipted@1248|`ProjectOrthography`|EU editCatalog assertProjectDirectoryLanguage createOrthography|new·undoable·call|catalog.ts|
|orthographies.list|查|read|无|4230|desktopCall.ts:1037|once@1260|`ProjectOrthography[]`|ER listOrthographies|language·read·call|catalog.ts|
|orthographies.update|写|undoable|选|4237|desktopCall.ts:1041|receipted@1265|`ProjectOrthography`|EU editCatalog updateOrthography|script·undoable·call|catalog.ts|
|participants.detail|查|read|无|5093|desktopCall.ts:2118|once@1296|`ParticipantDetail`|CR participantDetail|profile·read·call|participants.ts|
|participants.directory|查|read|无|5086|desktopCall.ts:2117|once@1294|`ParticipantRow[]`|CR participantDirectory|roles·read·call|participants.ts|
|participants.save|写|undoable|必|5109|desktopCall.ts:2122|receipted@1298|`{ id: string }`|CU withEditReceipt saveParticipant assetScope|localProof·undoable·call / create·undoable·call / edit·undoable·call / clearRoles·undoable·call / delete·undoable·call|participants.ts|
|points.create|写|undoable|选|4424|desktopCall.ts:1180|receipted@1385|`Point`|CU withEditReceipt createPoint rememberSessionEdit|event·undoable·call|points.ts|
|points.delete|写|undoable|选|4436|desktopCall.ts:1257|receipted@1390|`{ id: string }`|CU withEditReceipt getPoint deletePoint rememberSessionEdit|event·undoable·call|points.ts|
|points.get|查|read|无|4446|desktopCall.ts:1283|once@1391|`Point &#124; null`|CR getPoint|identity·read·call|points.ts|
|points.list|查|read|无|4450|desktopCall.ts:1287|once@1392|`Point[]`|CR listPoints|order·read·call|points.ts|
|points.move|写|undoable|选|4432|desktopCall.ts:1231|receipted@1389|`Point`|CU withEditReceipt getPoint movePoint rememberSessionEdit|time·undoable·call|points.ts|
|points.updateLabel|写|undoable|选|4428|desktopCall.ts:1202|receipted@1387|`Point`|CU withEditReceipt getPoint updatePointLabel rememberSessionEdit|label·undoable·call|points.ts|
|project.get|查|read|无|3254|desktopCall.ts:813|once@743|`ProjectIdentity &#124; null`|AR getProjectIdentity|identity·read·call|queries.ts|
|project.location|宿|read|无|3258|desktopCall.ts:816|once@622|`string`|AR ctx.folder|folder·read·call|queries.ts|
|project.metadata.get|查|read|无|3191|desktopCall.ts:764|once@636|`MetadataSnapshot`|AR readMetadata|fields·read·call|queries.ts|
|project.metadata.update|写|undoable|必|3195|desktopCall.ts:770|receipted@643|`MetadataSnapshot`|AU updateMetadata|membership·undoable·call / detach·undoable·call|edits.ts|
|project.overview|并|read|无|3250|desktopCall.ts:810|once@744|`ProjectOverview`|AR readProjectOverview|manuscripts·read·call|queries.ts|
|recordings.attach|宿|undoable|必|3708|desktopCall.ts:2584|src/pages/desktopTranscriptionViewHost.ts:75|`{ fileId: string; audioId: string }`|DU editRecording attachRecording|append·undoable·call|recordings.ts|
|recordings.createPair|宿|undoable|选|3694|desktopCall.ts:2575|src/pages/useDesktopTranscriptionLayerController.ts:217|`RecordingPair`|DU layerEditReceipt createRecordingPair|voice·undoable·call|recordings.ts|
|recordings.detach|宿|undoable|选|3721|desktopCall.ts:2594|src/pages/desktopTranscriptionViewHost.ts:76|`{ fileId: string }`|DU editRecording detachRecording finishAttachmentCleanup|first·undoable·call|recordings.ts|
|recordings.list|查|read|无|3746|desktopCall.ts:2612|src/pages/oralTake.ts:144|`RecordingClipRef[]`|DR listRecordings|attached·read·call|recordings.ts|
|recordings.listTargets|查|read|无|3750|desktopCall.ts:2616|src/pages/oralControllerApi.ts:454|`TranscriptionTargetList`|DR listTranscriptionTargets|host·read·call|recordings.ts|
|recordings.planTranscription|查|read|无|3757|desktopCall.ts:2622|src/pages/oralControllerApi.ts:459|`TranscriptionPlan`|DR planTranscription|host·read·call|recordings.ts|
|recordings.read|宿|read|无|3734|desktopCall.ts:2608|src/pages/DesktopTranscriptionMergeDialog.tsx:458|`{ mimeType: string; bytes: Uint8Array }`|DR readRecording|bytes·read·call|recordings.ts|
|recordings.transcribe|候|undoable|选|3769|desktopCall.ts:2633|src/pages/oralControllerApi.ts:505|`{ textLayerId: string }`|DU recordingFileId assertTranscriptionWrite readRecording oralTextBaseline listRecordings transcribeWavClip withHistoryTransaction requireDesktopSession withEditReceipt layerManuscript assertSourceAlignmentOperation commitOralTranscript recordTranscriptionUnit commit|create·undoable·call / write·preserve·call|recordings.ts|
|references.listLinks|查|read|无|5260|desktopCall.ts:2301|once@1228|`LexemeLinkReading[]`|ER readLexemeLinks|token·read·call|lexicon.ts|
|sources.create|写|undoable|选|5059|desktopCall.ts:2083|receipted@1492|`SourceRecord`|FU editProjectRecord createSource|project·undoable·call|records.ts|
|sources.patch|写|undoable|必|5063|desktopCall.ts:2089|once@1493|`SourceReading`|FU editProjectRecord patchSource|project·undoable·call|records.ts|
|sources.redeliver|内|preserve|必|5064|desktopCall.ts:2095|once@1495|`SourceReading`|FP redeliverSource|pending·preserve·call|delivery.ts|
|speakers.assign|写|undoable|必|5147|desktopCall.ts:2181|receipted@1313|`AssignmentUnit[]`|CU withEditReceipt manuscriptIdOf assertSpeakerAssignment assignSpeaker rememberSessionEdit assignmentResult|pair·undoable·call / recipients·undoable·call|speakers.ts|
|speakers.clear|写|undoable|必|5180|desktopCall.ts:2200|receipted@1318|`AssignmentUnit[]`|CU withEditReceipt manuscriptIdOf assertSpeakerAssignment clearSpeaker rememberSessionEdit assignmentResult|one·undoable·call|speakers.ts|
|speakers.create|写|undoable|必|5121|desktopCall.ts:2143|receipted@1270|`Speaker`|CU createDirectorySpeaker|directory·undoable·call|speakers.ts|
|speakers.createAndAssign|写|undoable|必|5133|desktopCall.ts:2147|receipted@1274|`{ speaker: Speaker; units: AssignmentUnit[] }`|CU resolveAssignedSpeaker withEditReceipt manuscriptIdOf assertSpeakerAssignment createSpeaker assignSpeaker rememberSessionEdit assignmentResult|retain·undoable·call|speakers.ts|
|speakers.list|查|read|无|5141|desktopCall.ts:2177|once@1305|`Speaker[]`|CR listSpeakers|directory·read·call|speakers.ts|
|speakers.patch|写|undoable|必|5113|desktopCall.ts:2135|once@1335|`SpeakerReading`|CU editDirectorySpeaker|fields·undoable·call|speakers.ts|
|speakers.redeliver|内|preserve|必|5114|desktopCall.ts:2139|待追踪|`SpeakerReading`|FP redeliverSpeaker|pending·preserve·call|delivery.ts|
|units.assignTime|写|undoable|选|4799|desktopCall.ts:1702|receipted@998|`Unit`|CU withEditReceipt manuscriptIdOf assignUnitTime rememberSessionEdit|untimed·undoable·call|times.ts|
|units.autoSegment|写|undoable|选|4531|desktopCall.ts:1380|receipted@740|`Unit[]`|CU withEditReceipt createAutoSegments rememberSessionEdit|gaps·undoable·call|times.ts|
|units.clearAlignment|写|undoable|选|4787|desktopCall.ts:1679|receipted@993|`Unit[]`|CU withEditReceipt manuscriptIdOf clearAlignment rememberSessionEdit|timed·undoable·call|times.ts|
|units.clearAlignmentPreview|查|read|无|4779|desktopCall.ts:1673|once@988|`ReturnType<typeof clearAlignmentPreview>`|CR clearAlignmentPreview|timed·read·call|previews.ts|
|units.clearSourceRangeReview|写|undoable|必|4146|desktopCall.ts:3018|receipted@1066|`{ unitId: string; cleared: boolean }`|DU withEditReceipt clearUnitSourceRangeReview rememberSessionEdit|clipped·undoable·call|alignment.ts|
|units.create|写|undoable|选|4527|desktopCall.ts:1355|receipted@738|`Unit`|CU withEditReceipt manuscriptIdOf createUnit rememberSessionEdit readRemovedUnit|timed·undoable·call|times.ts|
|units.createUntimed|写|undoable|选|4732|desktopCall.ts:1628|receipted@986|`Unit[]`|CU withEditReceipt createUntimedUnits rememberSessionEdit|batch·undoable·call|times.ts|
|units.delete|写|undoable|选|4828|desktopCall.ts:1819|receipted@1174|`{ id: string }`|CU withEditReceipt manuscriptIdOf clearUnitTexts rememberSessionEdit removeUnit|tree·undoable·call / spelling·undoable·call|trees.ts|
|units.deleteMany|写|undoable|选|4840|desktopCall.ts:1850|receipted@1179|`{ ids: string[] }`|CU withEditReceipt manuscriptIdOf clearUnitTexts rememberSessionEdit removeUnits|trees·undoable·call / spelling·undoable·call|trees.ts|
|units.deleteManyPreview|查|read|无|4820|desktopCall.ts:1810|once@1166|`UnitDeletePreview`|CR previewUnitsDeletion textClearPreview|selection·read·call|previews.ts|
|units.deletePreview|查|read|无|4813|desktopCall.ts:1801|once@1161|`UnitDeletePreview`|CR previewUnitDeletion textClearPreview|single·read·call|previews.ts|
|units.discardTextDraft|会|preserve|无|3658|desktopCall.ts:2551|once@947|`null`|AP discardUnitTextDraft dropOralEngine|discard·preserve·call|drafts.ts|
|units.discardTimeDraft|会|preserve|无|4887|desktopCall.ts:1891|once@1193|`null`|AP discardUnitTimeDraft|edge·preserve·call|drafts.ts|
|units.dropRedo|会|history|无|4559|desktopCall.ts:1449|待追踪|`{ dropped: boolean }`|AH dropSessionEdit|redo·history·call|controls.ts|
|units.dropUndo|会|history|无|4555|desktopCall.ts:1444|待追踪|`{ dropped: boolean }`|AH dropSessionEdit|undo·history·call|controls.ts|
|units.get|查|read|无|4535|desktopCall.ts:1403|once@741|`Unit &#124; null`|AR getUnit|existing·read·call|test.ts|
|units.inspectEdit|查|read|必|4595|desktopCall.ts:1462|once@388, once@465, once@502, once@519, once@527, once@628, once@660, once@668, once@693, once@725, once@806, once@821, once@974, once@1280, once@1300, once@1326|`EditInspection`|AR check inspectEditReceipt|receipt·read·call|queries.ts|
|units.inspectTextSave|查|read|必|3633|desktopCall.ts:2497|once@941|`'committed' &#124; 'not-submitted' &#124; 'conflict'`|AR resolveUnitTextContext inspectUnitTextSave textSaveDigest|receipt·read·call|queries.ts|
|units.language.get|查|read|无|3532|desktopCall.ts:2516|once@920|`TextLanguageState`|AR readTextLanguageState|ranges·read·call|queries.ts|
|units.language.mark|写|undoable|必|3542|desktopCall.ts:2520|receipted@926|`TextLanguageState`|AU withEditReceipt manuscriptIdOf editTextLanguage rememberSessionEdit|range·undoable·call|edits.ts|
|units.list|查|read|无|4538|desktopCall.ts:1407|once@883|`Unit[]`|AR listUnits|layer·read·call|queries.ts|
|units.merge|写|undoable|选|4641|desktopCall.ts:1544|receipted@1144|`Unit`|CU manuscriptIdOf withEditReceipt mergeUnits rememberSessionEdit|pair·undoable·call|trees.ts|
|units.mergePreview|查|read|无|4660|desktopCall.ts:1540|src/pages/desktopTranscriptionViewHost.ts:53|`{ recipientConflict?: (RecipientSelection & { unitId: string })[]; recordConflicts?: MergeRecordConflict[]; unitIds?: string[]; keepId: string; removeId: string; gapMs: number; noteCount: number; separator: string; baseline: string; earlier: { id: string; unitId: string; layerId: string; fileId: string }[]; later: { id: string; unitId: string; layerId: string; fileId: string }[]; }`|CR mergePreview|adjacent·read·call|previews.ts|
|units.moveEdge|写|undoable|选|4693|desktopCall.ts:1725|receipted@1153|`Unit`|CU withEditReceipt manuscriptIdOf moveUnitEdge rememberSessionEdit discardUnitTimeDraft|end·undoable·call|times.ts|
|units.moveSharedBoundary|写|undoable|选|4804|desktopCall.ts:1750|receipted@1157|`{ left: Unit; right: Unit }`|CU withEditReceipt manuscriptIdOf moveSharedBoundary rememberSessionEdit discardUnitTimeDraft|touching·undoable·call|times.ts|
|units.moveUnit|写|undoable|选|4809|desktopCall.ts:1776|receipted@1159|`Unit`|CU withEditReceipt manuscriptIdOf moveUnitSpan rememberSessionEdit discardUnitTimeDraft timedDescendants|span·undoable·call|times.ts|
|units.prepareTextEdit|会|preserve|无|3581|desktopCall.ts:2537|once@928|`UnitTextBasis`|AP prepareUnitTextEdit|empty·preserve·call|drafts.ts|
|units.previewFrameEdges|查|read|无|4682|desktopCall.ts:1721|once@1148|`{ start: boolean; end: boolean }`|CR previewUnitFrameEdges|inside·read·call|previews.ts|
|units.previewViewEdit|查|read|无|4600|desktopCall.ts:1491|once@901|`UnitViewGuard`|AR isDesktopOperation prepareUnitViewEdit|restricted·read·call|queries.ts|
|units.putTextDraft|会|preserve|无|3607|desktopCall.ts:2547|once@945|`UnitTextDraft &#124; null`|AP putUnitTextDraft|pending·preserve·call|drafts.ts|
|units.putTimeDraft|会|preserve|无|4869|desktopCall.ts:1887|once@1191|`{ unitId: string; edge: 'start' &#124; 'end'; rawInput: string; baseMs: number; issue: string &#124; null; updatedAt: string; }`|AP putUnitTimeDraft|pending·preserve·call|drafts.ts|
|units.readTextDraft|会|read|无|3594|desktopCall.ts:2543|once@930|`UnitTextDraft &#124; null`|AR readUnitTextDraft|draft·read·call|queries.ts|
|units.readTimeDraft|会|read|无|4852|desktopCall.ts:1883|once@1181|`{ unitId: string; edge: 'start' &#124; 'end'; rawInput: string; baseMs: number; issue: string &#124; null; updatedAt: string; currentMs: number &#124; null; conflict: boolean; }[]`|AR readUnitTimeDrafts|draft·read·call|queries.ts|
|units.record.get|查|read|无|3412|desktopCall.ts:2383|src/pages/useDesktopUnitRecord.tsx:58|`UnitRecord`|AR readUnitRecord|grammar·read·call|queries.ts|
|units.record.update|写|undoable|必|3423|desktopCall.ts:2387|receipted@1118|`UnitRecord`|AU withEditReceipt manuscriptIdOf updateUnitRecord rememberSessionEdit|grammar·undoable·call|edits.ts|
|units.redo|会|history|选|4550|desktopCall.ts:1429|receipted@952|`Unit &#124; Unit[] &#124; Point &#124; Point[] &#124; MetadataSnapshot[] &#124; { stale: HistoryDropRequest }`|AH sessionEditManuscript withEditReceipt redoSessionEdit|redo·history·call|controls.ts|
|units.reorder|旧|read|选|4765|desktopCall.ts:1655|src/desktop/transcriptionViewMethods.ts:21|`Unit[]`|CL withEditReceipt manuscriptIdOf|receipt·read·call|trees.ts|
|units.saveAndNext|写|undoable|选|4698|desktopCall.ts:1602|receipted@980|`Unit[]`|CU withEditReceipt manuscriptIdOf saveAndCreateNext rememberSessionEdit|enter·undoable·call|times.ts|
|units.setCertainty|写|undoable|选|3442|desktopCall.ts:2426|receipted@1126|`Unit[]`|AU withEditReceipt manuscriptIdOf setUnitCertainty rememberSessionEdit|manual·undoable·call|edits.ts|
|units.setManySkipProcessing|写|undoable|选|3469|desktopCall.ts:2444|receipted@905|`Unit[]`|AU withEditReceipt manuscriptIdOf setUnitsProcessing rememberSessionEdit|mixed·undoable·call|edits.ts|
|units.setSkipProcessing|写|undoable|选|3427|desktopCall.ts:2405|receipted@903|`Unit`|AU withEditReceipt manuscriptIdOf setUnitsProcessing rememberSessionEdit|independent·undoable·call|test.ts|
|units.split|写|undoable|选|4622|desktopCall.ts:1508|receipted@1114|`{ left: Unit; right: Unit; recordingCount: number }`|CU manuscriptIdOf withEditReceipt splitUnit rememberSessionEdit|cut·undoable·call / direct·undoable·call|trees.ts|
|units.splitPreview|查|read|无|4612|desktopCall.ts:1504|src/pages/desktopTranscriptionViewHost.ts:56|`SplitTextPreview`|CR splitTextPreview|body·read·call|previews.ts|
|units.undo|会|history|选|4545|desktopCall.ts:1414|receipted@950|`Unit &#124; Unit[] &#124; Point &#124; Point[] &#124; MetadataSnapshot[] &#124; { stale: HistoryDropRequest }`|AH sessionEditManuscript withEditReceipt undoSessionEdit|undo·history·call|controls.ts|
|units.undoText|会|history|无|4541|desktopCall.ts:1411|once@948|`Unit &#124; Unit[]`|AH undoSessionEdit|undo·history·call|controls.ts|
|units.untimedInsertPreview|查|read|无|4715|desktopCall.ts:1622|once@984|`ReturnType<typeof untimedInsertPreview>`|CR untimedInsertPreview|after·read·call|previews.ts|
|units.updateBoundary|写|undoable|无|4677|desktopCall.ts:1572|once@1146|`{ left: Unit; right: Unit }`|CU readStoredUnit updateBoundary rememberSessionEdit manuscriptIdOf|legacy·undoable·call|times.ts|
|units.updateText|写|replace-on-success|选|3486|desktopCall.ts:2465|once@918|`Unit`|AT readUnitTextDraft peekOralEngine oralProvenanceJson updateUnitText dropOralEngine rememberSessionEdit|grouped·replace-on-success·call|test.ts|

### 宿主通道

合并历史入口与 preload 字面通道，按通道去重。当前均不直接暴露为外部命令。行号见 electron/preload.ts。无直接映射项需循委托、标志位或内部路径核实。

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
|desktop:flush-close-result|间接|界面与事件，保持应用内|openWindow / settleTextClose：useDesktopWorkspaceTextDraft → useDesktopDraftGuard.flushForClose，保存／阻断／重试／取消／显式丢弃，回报本身不写|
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
|skeleton:choose-project|间接|内部适配或探针，禁止透传|非 smoke 目录选择授权|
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
