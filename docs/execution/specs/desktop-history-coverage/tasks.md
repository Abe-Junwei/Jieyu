---
title: 桌面写入历史覆盖门禁 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-13
source_of_truth: desktop-history-coverage-spec
---

# Tasks — 桌面写入历史覆盖门禁

## 执行顺序

1d-5 合并后独立启动。按[需求](./requirements.md)和[设计](./design.md)执行。

2026-12-13 用户授权另开分支实施。工作树为 codex/history-coverage，基于合并 #775 后的 main 6578b2f22；接入 d20a43a8e 的分批方案，原工作区未提交内容保留。

- [x] 盘点所有写者、调用路径和分支，建立独立于生产契约的测试登记与 CI 检查。补测未登记旁路、漏用例、误标 read 和未批准放宽。
- [x] 先跑通单稿跳过状态、正文合组、共享资料改名、资料清除。接入同连接写入计数、真实回读和回放，故意漏帧、错范围、漏共享参与者、误报无变化、错删步骤、重做漏字段，逐项证明能拦截。
- [x] 分域拆除 keep，补缺失的撤销能力。逐项复核 clear、不可逆及 preserve，冻结独立名单、理由、范围、批准记录和回放用例。核对复合回滚、重试、旧回执、修订和异步竞态。
- [ ] 用 fast-check 组合编辑、撤销、重做、跳回、清理与跨稿操作，保留失败种子。核对持久结果、摘要和各栈。确认无待迁项，运行 typecheck、定向 Vitest、文档及工作流检查，核对修复后 CI 全量执行证据。

## 分批提交与验收

上面四项是汇总，按下表执行。每行可独立审阅，含多个领域的行再按[矩阵](./requirements.md)每组提交。方案基点 a66900875，实施从 1d-5 合并后的主线另开分支。所有框均指实施证据。保留原 clear 名单及前缀穷尽保护。

| 完成 | 提交范围 | 交付和通过条件 |
| --- | --- | --- |
| [x] | 00 基点对账 | 对照 operationContract.ts、operationCatalog.baseline.ts、desktopCall.ts 及 exchangeCommands.ts。运行时枚举方法和异步集合，相比 257 项的增删逐个解释。沿设计 §5 核对入口、实际事务、文件结果和行为分支，写入入口映射和待迁清单。逐项列出待裁决影响与可逆替代 |
| [x] | 01 静态检查 | 按设计 §6 接入检查脚本、类型约束与 CI。反例分别添加未登记入口、未知 clear、空场景、误标只读、新 keep、无依据扩张、超范围决定和删除断言。结构错误由静态检查拒绝，误标写入由真实执行拒绝 |
| [x] | 02 单稿试点 | historyCoverage.cases.ts、historyCoverage.test.ts 接入 units.setSkipProcessing。false→true 后查 units.get 和甲稿摘要，乙稿与项目不动。故意跳过记步、错记乙稿、误报无变化，核三次独立失败。同号重试不补帧、不重复写 |
| [x] | 03 正文试点 | units.updateText 连续两次同组、主动切组、自动保存、合成输入、陈旧草稿。核同帧 ID、两个操作 ID、首尾文本和语言范围。重做故意漏恢复一个字段应失败 |
| [x] | 04 共享试点 | assets.patch 改甲乙共同使用资料的名称，按 projectAssetHistory.ts 验项目及两稿共享同一身份。故意漏乙、制造乙后改、插入丙编辑。核阻断、分叉和重开后的名称及引用 |
| [x] | 05 清除试点 | assets.purge 按设计 §5 三路进入，验证依赖步骤与无关 undo/redo 混排。故意多删一步须失败。把定向移除机制测试与正式不可逆批准分列。四个试点先记录反例失败再恢复跑绿，禁止保留生产故障开关 |
| [x] | A 项目、稿件与正文 | projectMetadata.ts、unitTextIdentity.ts、textSave.ts、historyCommands.ts 及对应处理器。先迁查询，再迁独立写入和共享编辑，覆盖历史控制与草稿。准备空正文与输入提交不得形成两个用户步骤 |
| [x] | B 资料与附件 | projectAssetHistory.ts、projectAssetPurge.ts、projectCenterAccess.ts、projectSession.ts。按查询与授权、导入与关联、保留与清理分开。验证共享文件不误删，独立连接不碰活动栈 |
| [x] | C 层与语段 | layerHistory.ts、sessionEdit.ts、desktopCall.ts。按层、点、时间操作、拆合、人物分别迁移。回放检查身份与所有联动引用，旧 reorder 只读回执。复用 sessionHistory.fuzz.test.ts |
| [x] | D 媒体、稿件与交换 | sourceAlignmentOperations.ts、manuscriptCreationHistory.ts、exchangeCommands.ts、electron/main.ts。分录音、创建、换源、导入导出。校验文件等待后版本、备份取消与外部目标，clear 迁出后仍阻止不允许的对齐期编辑 |
| [x] | E 定义、字段、词条与备注 | 从 operationHandlers 逐组到领域函数，联改 historyInvalidation.ts、sessionEdit.ts。先单宿主后多引用，核删除前宿主及恢复顺序。备注保留现有局部中断直至可逆替代通过或取得逐项决定 |
| [x] | F 对话、投递与分析 | fieldDelivery.ts、modelRuns.ts、desktopCall.ts 对应处理器。区分原写、恢复投递、任务、候选、采纳和正式分析。先核独立写入不破坏旧编辑，再验正式修改完整回放 |
| [x] | 06 组合与故障 | sessionHistory.fuzz.test.ts 扩到项目、甲乙稿及无关丙。独立模型记录可见值、共享步骤和游标。生成分叉、阻断、清理、重试、跳回，逐步比较。分别在首次写后、候选登记后、提交丢回复、外部完成前插入故障，保留 seed、path 和缩减序列 |
| [ ] | 07 收口 | 从 UndoPolicy 删除 keep，核实调用方和旧回执。对照已合并基点确认待迁为零、每个例外有决定及回放证据。同步 copilot-instructions.md §8.1 与路线图，附 CI、重开和故障结果。合并前核对最终 HEAD 的 desktop-flow 及全量 quality，按 ADR-0051 清退已完成规格 |

### 每组交付顺序与回退

1. 先提交独立预期、基线行为和保护测试。未知分支保持待迁，禁止跳过或用当前缺陷充当目标。再将业务修复、声明切换、历史保护与对应测试一起提交。删除旧保护之前复验等价覆盖。
2. 逐项记录方法、分支、批准编号、依据、真实入口、影响范围、命令、结果和未覆盖项。不可逆或 preserve 未获决定前保留待迁，继续其他组。新增提示先按设计中的 UI 精稿对照 完成确认。未批准的不可逆操作不可靠改标 history 绕过。
3. 失败时停止该组迁移，保留失败夹具和最小复现。仅回退该组业务与契约切换，恢复原有保护并复跑前序用例。不得把已发布的文件或已提交写入按未提交处理。涉及新持久格式时先走仓库格式决策，不能假设旧程序可读。

### 验证命令

- 基线与每组必跑 `npm run typecheck`、`npx vitest run src/db/desktop/operationContract.test.ts src/db/desktop/sessionHistory.test.ts src/db/desktop/historyJump.test.ts`。加跑该组领域测试，B 组含 `npx vitest run src/db/desktop/projectAssetPurge.test.ts`。
- 01、02 分别落地后加跑 `npm run check:desktop-history-coverage -- --base origin/main` 和 `npx vitest run src/db/desktop/historyCoverage.test.ts`。06 加跑 `npx vitest run src/db/desktop/sessionHistory.fuzz.test.ts`。01 起按实际运行结果记录证据。
- 真实桌面用 `npm run test:e2e:desktop-project -- --grep "1d-1 input history grouping|1d-5 writer IPC"`，项目中心、清理、换源和新增提示另按变更追加对应入口用例。完整 desktop-flow 以 CI 为准。
- 交付前运行 `npm run check:changed -- --base origin/main`、`npm run check:architecture-guard`、`npm run check:docs-governance`、`npm run check:dev-agent-workflow-verify`、`npm run check:agent-evals:smoke`。核对 CI quality 的完整 test:vitest 和逐键执行报告。

## 首批保护测试（2026-12-13）

- 对账 6578b2f22 的契约与独立 operationContract 测试：257 个唯一方法，keep 223、clear 33、replace-on-success 1，与方案一致。00 的全写者及分支映射、01 静态检查仍待实施。
- 新增 historyCoverage.cases.ts 的同连接 total_changes、业务读回与独立预期检查；historyCoverage.test.ts 从真实 callDesktopSession 执行单稿跳过标记，核项目／甲乙丙稿、乙稿 redo、步骤身份、摘要、重复回执、undo／redo 和双向 jump。在编辑、撤销、重做三种终点分别关会话重开读回。
- 测试内分别注入漏记、错记乙稿、已写入却报告无变化，检查均拒绝，同号重试不补帧且不重复写入。另验无变化仅写回执、回执插入失败完整回滚，以及 query_only 下有效读取和注入误写被拒绝。无生产故障开关。
- `npx vitest run src/db/desktop/{historyCoverage,operationContract,sessionHistory,historyJump}.test.ts`：4 文件 27 项通过，新增 8 项。`npm run check:changed -- --base origin/main` 通过；仅新增测试辅助，无用户操作或帮助文案变化。02 的登记和公共执行器尚未齐备，保留未完成；其余试点和全域迁移未验收。
- Typecheck、定向 ESLint、完整架构守卫、文档治理、工作流检查及 smoke 8/8 通过。未改生产处理器、策略或格式；本批不以测试通过宣称全方法自动登记已交付，未运行 Electron 或远端 CI。

## 历史探针（修复前）

核查基线 95e2e235e。运行 operationContract、sessionHistory、historyJump、projectMetadata、projectAssetPurge 共 85 项通过。另用两项临时 SQLite 探针，完成后移除。

- 模拟 units.setSkipProcessing 漏记一次 rememberHistoryFrame，units.get 读回 true，历史与写前相同，同号重试仍未补帧。此为故障注入。直接调用中断策略解析器，虚构的 analysis.future、lexicon.future 配空参数返回空范围，其他未知方法抛错。虚构方法未注册到 IPC。
- 使用独立合成附件项目，assets.purge 返回 purged，重查资料已不存在，项目 undo 从 2 帧降为 0，revision 从 2 升为 3。该方法声明 keep，实际按资料 ID 移除步骤。

## 登记与门禁首批实施（2026-12-13）

- scripts/desktop-history-coverage.json 独立登记全部方法。units.get、units.setSkipProcessing、units.updateText、assets.patch 的场景经公共执行器执行并核对完成集合；前者声明 read，两种独立编辑声明 undoable，正文保留 replace-on-success。其余均待迁，不预批 preserve 或不可逆例外。
- check:desktop-history-coverage 对照冻结提交 6578b2f22，拒绝新增待迁／keep、漏登记、空场景、过期策略、未经决定的放宽和保护断言删除。TypeScript AST 扫描 IPC、连接、事务、SQL 及文件发布候选点；新增点必须绑定场景。冻结点仍待逐域审查，不代表实际可达入口或分支全部覆盖，00／01 保留未完成。
- 新检查接入 check:changed／pre-push 和 CI quality，quality 显式执行登记场景与门禁反例。22 项门禁测试覆盖漏入口、重复写点、空／缺场景、新 keep、待迁扩张、越界决定、删断言及条件／聚焦测试。公共执行器另从真实写入口证明误标 read 被 SQLite 拒绝，未完成的场景不能登记为执行成功。
- 正文场景核同组两次保存的步骤 ID、两个回执、语言范围身份、撤销重做、过期基准拒绝、主动切组及重开；故意漏恢复范围被拒绝。03 的 UI 自动保存／组词路由尚未复验。共享场景核项目与甲乙同帧、漏乙反例、乙后改阻断、丙独立编辑、分叉及重开后的资料名与引用；02／04 本批销账。
- 本批不变更存储格式或 UI。05 三路清除、全域迁移和组合测试待续；远端 CI 尚未执行。
- 验证：historyCoverage、operationContract、sessionHistory、historyJump、projectAssetOperations、unitTextUndo、textLanguages 与两个门禁套件，共 9 文件 128 项通过；typecheck、定向 ESLint、check:changed、完整架构守卫、文档／工作流及 smoke 8/8 通过。CI YAML 已解析核对；pre-push 夹具验证真实比较 SHA 传入新门禁。仅本地证据，未运行 Electron 或远端 CI。本批没有用户行为或 VAD 改动，不需要调整使用说明。

## 00 基点对账（2026-12-13）

- a66900875、6578b2f22 与实施分支运行契约均为 257 项，方法新增 0、移除 0。对照 operationCatalog.baseline.ts 的早期 128 项，reopen 在契约外，ADR-0122 移除 manuscripts.setTimeMapping 和 rollbackTimeMapping，之后新增 132 项逐名见 operationContract.test.ts。相比冻结提交，仅试点三处声明变化，units.get 改 read，units.setSkipProcessing 与 assets.patch 改 undoable。
- scripts/desktop-history-coverage.json 的 handlers 逐名对应 desktopCall.operationHandlers（252）与 exchangeCommands.desktopExchangeHandlers（5）。首段是需求矩阵的批次和目标，其余是处理器直接调用的符号或取值；实际声明仍看契约。coordinated 独立列出外部协调集合，含同步返回的 import、reconnect，不以 async 关键字推断。其余 247 项共用外层历史事务。methods 仍有 253 项待迁。
- entries 为 58 个不同 IPC 通道，展开创建注册器八项、handle 包装和重复关窗监听。branches 记录同一入口的不同写入效果及后台、构建路径；入口登记本身均待路由验收。重点包括资产查询前的重新探测写库、中心直清稿件、层永久清除、模型预览计数、开关下独立 StoragePort。review 按方法或分支列影响与可逆替代，涵盖全部 33 个 clear、矩阵 P 和破坏性分支。没有批准任何例外。
- 运行时 historyCoverage.test.ts 比对方法和外部协调集合，operationContract.test.ts 对照原独立名单。typecheck 及 historyCoverage、operationContract、sessionHistory、historyJump 共 4 文件 32 项通过。入口源码对账不代表逐路回放、Electron 或 CI 验收。

## 01 静态检查（2026-12-13）

- 对照 00 登记检查 IPC 通道、动态注册、处理器符号、外部协调集合和场景写者。新增回执分派也须绑定对应方法。按域列出登记键、待迁和例外，静态登记与 Vitest 逐键成功分开看。比较提交尚无登记时，按 00 清单的 Git 内容哈希 970076af3 从 HEAD 可达历史定位登记提交，保护已有场景及断言，原始待迁上限仍取 6578b2f22。命令行缺比较基点尝试取回历史，仍缺即失败。
- 反例覆盖未登记旁路、未知 clear、空场景、新 keep、待迁扩张、超范围决定、删断言和跳过测试。曾复现删除公共执行器调用却保留断言仍通过，补入调用对比后该反例被拒绝。另验把断言挪到无关函数、借用其他入口的场景、改回执路由。真实 SQLite 入口误标 read 时拒绝写入，业务与历史不变并恢复连接设置。公共执行器成功返回后才记为完成。
- 以 origin/main 运行 check:desktop-history-coverage，3477 个候选点（含 67 条回执分派），0 违规。check-desktop-history-coverage、check-local-gates、historyCoverage、operationContract、sessionHistory、historyJump 共 6 文件 84 项通过，其中静态门禁 30 项。typecheck、定向 ESLint 和架构检查通过。未新增业务策略、放宽已有保护或批准例外。03、05 与各域场景仍按原表验收。
- check:changed、文档治理（存量链接告警）、工作流检查及 smoke 8/8 通过。quality 的显式 Vitest 步骤改用 verbose，本地按该命令 43 项通过，日志逐键显示 4 个已登记场景。未推送，未运行远端 CI 或 Electron。

## 03 正文试点（2026-12-13）

- 沿用 units.updateText 的 grouped 场景。定时器测试核第 499 ms 不提交、第 500 ms 提交和连续输入 5 秒上限。组词中跨过两个定时器仍不提交正文，结束即提交最后输入一次。暂存失败时保留输入并阻止关窗。
- 定向 Electron 使用隔离项目、渲染进程虚拟时钟和派发的 composition 事件，主进程 IPC 与 SQLite 实写。两次空闲保存同组同帧，保留两个不同操作 ID；停顿后换组换帧。组词 5.2 秒期间正文、修订和双栈不变，结束只增一个正文帧，原生撤销重做恢复原文、最终文本及同一帧。未用系统输入法人工操作。
- 首轮桌面断言通过但出现两次未处理的 text draft conflicts。补 pageerror 检查后复现失败。模拟写后丢回复时，视图串行发送，后续草稿携带了前次提交前的旧基准。useDesktopDraftGuard 现在等同段在途保存结束，仅暂存仍待保存的最新输入。等待时新输入留在编辑器中，尚未单独落盘；恢复后重查正文、无残留草稿和三步逐次撤销。保留原陈旧基准拒绝、语言范围身份回放、故意漏恢复字段和关库重开检查。
- 最终验证：本页定向 desktop-project 命令 2/2 通过，无未处理冲突。useDesktopDraftGuard、useDesktopTextInputGroups、desktopTranscriptionViewHost、desktopTranscriptionTextKey、historyCoverage、operationContract、sessionHistory、historyJump、unitTextUndo 和 textLanguages 共 10 文件 123 项通过。typecheck、源码 ESLint、格式、check:changed、历史门禁、架构、文档治理、工作流检查及 smoke 8/8 通过。未跑远端 CI。

## 05 清除试点（2026-12-13）

- 定向移除机制。historyCoverage 新增 16 项，使用临时 SQLite 项目和模拟废纸篓回调。桌面 assets.purge 和项目中心 purge-item 可立即清除。自动清理在删除满 30 天确认提醒后，第 36 天跳过，第 37 天执行。三路均核独占文件、共享字节、已知失败和结果未知。失败或未知保留原栈，重开核对能否重试。手动同号重试不重复写，项目中心清除已关闭项目时活动项目不变。
- 项目栈混排目标资料和另一份资料的撤销、重做步骤。核对项目与甲乙稿的依赖帧移除、修订和摘要，丙稿不动。回放保留的改名及丙稿编辑后重开回读。测试内故意额外移除一条无关重做帧，三路均在 `purge must preserve unrelated redo` 失败（19 通过、3 失败），保留精确反例断言，无生产故障开关。
- 独立审批。assets.purge 仍为待迁 keep，未批准不可逆或 preserve 例外。历史门禁核 257 个方法、4 个已登记场景、253 项待迁、3477 个候选点，0 违规。
- historyCoverage、operationContract、sessionHistory、historyJump、projectAssetPurge、projectAssetOperations、projectCenterHost 和 check-desktop-history-coverage 共 8 文件 142 项通过。定向 `VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 npm run test:e2e:desktop-project -- --grep "1d2 native permanent purge|recycle bin unresolved asset lock|manual purge through the recycle bin"` 通过 5/5，含中英文资料清除、未决锁定及稿件清除重启。混排和错删由 SQLite 用例验证。未跑远端 CI。
- typecheck、定向 ESLint、check:changed、架构、文档治理、工作流检查及 smoke 8/8 通过。

## A 项目、稿件与正文（2026-12-13）

- [x] 查询。按需求矩阵 A 的四行 R 逐项登记。沿用 units.get 的已有场景并补缺失值，新迁 17 个 keep → read。经 desktop:call 逐键调用，同连接启用 query_only，检查 total_changes、业务返回值和项目及甲乙丙的历史。初次执行 17 项都在 keep 与 read 不符处失败，切换契约后 historyCoverage 46/46 通过。查询本身不提交操作，无写入回滚、操作重试或例外审批。回执查询另验未提交、已提交与载荷冲突。
- 语言引用与方言改名核对有无引用、替换名及基准变化。项目及稿件核对位置、身份、概览、角色语言、自定义值和切稿回读。历史状态及摘要核对项目与甲乙共享帧和修订，重开后读取空栈不创建历史。语段核对列表、正文、受话人、语言、草稿重开、回执和隐藏目标拒绝。
- 历史门禁对照 origin/main 核 257 个方法、21 个登记场景、236 项待迁、3477 个候选点，0 违规。A 仍有 20 项待迁，下一批先处理独立写入。未切换写入策略或批准例外。
- 定向 Vitest 覆盖 historyCoverage、operationContract、sessionHistory、historyJump、projectMetadata、projectOverview、unitViewScope、textSave、unitEdges、textLanguages、unitTextUndo、editReceipts 及 check-desktop-history-coverage，13 文件 220 项通过。
- 本页定向 desktop-project 命令通过 2/2。typecheck、定向 ESLint、格式、check:changed、架构、文档治理、工作流检查及 smoke 8/8 通过。未跑远端 CI。
- [x] 单稿语段写入。units.setCertainty、units.setManySkipProcessing、units.record.update、units.language.mark 经 desktop:call 从 keep 转 undoable。核手动确定性、混合与全同跳过、受话人、语言跨度、重试和过期拒绝。逐项核编辑、撤销、重做、双向跳转及重开，项目与乙丙不动。沿用查询批次中的契约、历史、元数据、语言、视图、回执和门禁测试，9 文件 204 项通过。typecheck、ESLint、历史门禁通过，25 个场景、232 项待迁。
- [x] 元数据写入。manuscripts.metadata.update 改标题，project.metadata.update 改标题并联动甲乙两层方言，均经 desktop:call 从 keep 转 undoable。核旧修订拒绝、同号重试、跨稿撤销重做、乙后改阻断、丙不阻断、甲分叉清共享重做和重开回读。沿用上一批 9 文件 212 项通过，typecheck、ESLint、历史门禁通过，27 个场景、230 项待迁。
- [x] 历史控制。矩阵 A 的 9 个 H 入口经 desktop:call 从 keep 转 history。核定向移动或丢弃、错帧拒绝、带回执的单步重试、摘要和重开。两步跳转在第二步注入 SQLite 拒绝，确认首步确定性、跳过值和栈完整回滚，去掉故障后同号重试并向前跳回。9 文件 221 项、typecheck、ESLint、历史门禁通过，36 个场景、221 项待迁。
- [x] A 组草稿机制。经 desktop:call 首次准备翻译落空行，重复准备零新增，首输仅一帧，撤销重做后身份不变，陈旧正文草稿拒绝。时间草稿旧基准保留输入并标冲突，正式时间不变。正文与时间暂存、丢弃逐次核实写、原栈、乙稿重做、项目撤销和重开。加跑 unitTextLayers、unitEdges、textSave 后 12 文件 253 项通过，typecheck、ESLint、历史门禁通过。5 个 P 方法仍待 ADR-0183 逐项决定，未改声明，按交付顺序继续 B。
- [x] 2026-12-13 用户逐项批准 A-units.prepareTextEdit、A-units.putTextDraft、A-units.putTimeDraft 保留历史。对应空正文身份、正文暂存、时间暂存经 desktop:call 转 preserve。甲稿已有撤销和重做时实写，核栈不变，双向回放旧确定性并重开。12 文件 256 项、typecheck、ESLint 和历史门禁通过，39 个场景、218 项待迁。用户明确 units.discardTextDraft、units.discardTimeDraft 暂留待迁。

- [x] 后续决定取代前述暂留。用户同意 A-units.discardTextDraft 和 A-units.discardTimeDraft 经 desktop:call 转 preserve。清理草稿不增加项目步骤、不清空重做，项目撤销无法找回丢弃的草稿。正文误丢弃恢复另议。核已有撤销和重做、重复丢弃、旧编辑双向回放、重开、丢弃终点保留起点。界面层覆盖主动放弃和输入回到正式值自动清理。A 组 40 个方法已登记，待迁 0。含 B 首批全域共 57 场景、200 项待迁，0 违规。
- 丢弃场景验证通过。historyCoverage 103 项，补充自动清理后 useDesktopDraftGuard 与 DesktopTranscriptionWorkspacePage.selection 共 86 项。check:changed 7 文件 253 项通过，typecheck、定向 ESLint、架构、文档治理、工作流和 smoke 8/8 通过。本次未重跑 Electron 或远端 CI。

## B 资料与附件（2026-12-13）

- [x] 查询与授权。矩阵 B 的 12 个 R 和 4 个 X 走 desktop:call，项目策略转 read。关联位置、删除预览与阻断、到期提醒、重复候选、附件字节和缺失分别核对。取消导入会回收暂存，预览会授予窗口令牌，释放后令牌失效。核跨窗口拒绝、检查期间重开和迟到拒绝。异步调用保持同连接只读至 Promise 结束并比对写入计数和各栈。
- 定向 Vitest 覆盖 historyCoverage、operationContract、historyJump、sessionHistory、projectMetadata、textLanguages、unitViewScope、editReceipts、projectAssetImport、projectAssetContent、projectAssetPurge、projectAssets、projectAssetOperations 及静态门禁，14 文件 353 项通过。typecheck、ESLint、历史门禁通过，55 个场景、202 项待迁。
- [x] 资料导入与关联。assets.import（独立新建、带关联新建、复用后新增关联）、assets.link、assets.linkPatch、assets.unlink 经 desktop:call 转 undoable。核同号重试、相同文件无新关联不记步、共享阻断、无关稿件不动、双向跳转、文件字节与关联身份顺序，逐场景在编辑、撤销、重做后重开。沿用上批并加 projectAssetMediaImport 共 15 文件 391 项通过。开启 VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 定向 desktop-project 运行 manuscript attachments: add remove history、1d2 native asset candidate confirmation、1d2 asset information and association、1d2 asset library UI import duplicate，中英文 10/10 通过。typecheck、ESLint、架构、历史门禁通过，63 个场景、196 项待迁。
- [x] 词条附件与资料回收站。attachments.publish、attachments.removeLink、assets.delete、assets.restore 经 desktop:call 转 undoable。核重复发布不重复记步、解除末次关联仍保留资料和文件、删除与恢复的生命周期代次、保留时间有无、同号重试、双向跳转及编辑、撤销、重做后逐次重开。沿用上批 15 文件 407 项通过。typecheck、ESLint、架构、历史门禁通过，67 个场景、192 项待迁。
- 当时待裁决的 B 组方法包括 assets.reconnect（同摘要修复文件）、assets.reminder（用户确认已阅提醒后记录时间）、assets.purge、attachments.finishCleanup 和 media.finishCleanup。移入回收站与恢复的验证不覆盖永久清除审批。
- Electron 资料回收站中英文 2/2 通过。词条图片用例首次在新版首页找不到旧版打开文件夹按钮，按 CI 默认首页配置单独重跑 1/1 通过，核真实预览、解除、文件保留与重开。check:changed 7 文件 294 项、文档治理、工作流及 smoke 8/8 通过。未跑远端 CI。
- [x] 用户逐项批准 B-assets.reconnect 和 B-assets.reminder 经 desktop:call 转 preserve。修复同摘要缺失文件后回放该资料改名，核文件身份及字节。确认已阅后回放另一份资料改名，核首次确认时间、保留期限和代次不变。仍拒绝覆盖已阅时间的旧删除撤销。含 projectAssetLifecycle 共 16 文件 426 项、typecheck、ESLint、历史门禁通过。Electron 首轮未指定 FFmpeg 时音频预期为空但测得 0.1 秒，按 CI 方式指定 JIEYU_DESKTOP_TEST_FFMPEG_PATH 后定向 1d2 managed image、1d2 asset lifecycle、1d2 native permanent purge 中英文 6/6 通过。69 个场景、190 项待迁。
- [x] 用户逐项批准 B-assets.purge 成功后仅移除依赖步骤，B-attachments.finishCleanup 和 B-media.finishCleanup 保留原历史。三者不可通过项目撤销恢复文件。沿用手动确认、自动到期、引用和历史持有检查，未放宽清理条件。门禁拒绝未批准的永久清除。临时项目模拟废纸篓，核文件、数据库、无关历史双向回放、重开和媒体回执。18 文件 447 项、typecheck、ESLint、历史门禁通过。B 待迁 0，全表 72 场景、187 项待迁，冻结写点仍需审计。

## C 层与语段（2026-12-13）

- [x] 层查询 8 项。核默认语言、首选宿主、依赖替换预览、有内容时阻止改变载体、跨稿隔离、层序、软删除和人物泳道锁。20 文件 466 项（含 sessionHistory.fuzz）、typecheck、ESLint 与历史门禁通过。80 场景，179 项待迁。前一批 B 的 check:changed 300 项、架构、文档、工作流、smoke 8/8 通过。
- [x] 层元数据、新建、替换宿主、解除旧宿主、放置、改名、调高、字体、移动 9 项转 undoable。显式指定测试层序，核独立步骤、同号重试、原稿撤销重做、其他稿历史、重开。20 文件 475 项、typecheck、ESLint 与历史门禁通过。89 场景，170 项待迁。
- [x] layers.restore 经 desktop:call 转 undoable。核恢复后首选宿主、撤销、重做、同号重试、重开。另测 layers.delete 的 soft 和 migrate，核语段及正文身份、所属层和双向回放。软删除时从 SQLite 核对隐藏语段。20 文件 478 项、typecheck、ESLint、历史门禁通过。Electron 层记录中英文、新建、宿主移动和拖动 5/5 通过。90 场景，169 项待迁。
- [x] 用户批准 C-layers.delete-purge。仅层及子层已删除、保留期满并通过引用和历史检查才可永久清除，保留其余历史。门禁逐一要求 soft 和 migrate 可撤销、purge 保留原历史，按实际入参核对。临时库核到期前和历史持有拒绝、清除后同号重试、跨稿重做与重开。20 文件 479 项、typecheck、ESLint、历史门禁通过。93 场景，168 项待迁。
- [x] 层泳道锁。替换与部分解除复用层差异回放和回执，重载后刷新锁定状态。核交换、重复行拒绝、无变化、同号重试、撤销重做、重开。22 文件 490 项、typecheck、ESLint、历史门禁通过。Electron 首轮解锁后快捷键未恢复，改用已有 closeMenu 确认退出层样式对话框再按撤销和重做，中英文 2/2 通过。95 场景，166 项待迁。
- [x] 点层 6 项。按稿和层核时间排序、身份、标签，核新建、改标签、移动、删除同号重试、撤销、重做和重开。23 文件 506 项、typecheck、ESLint、历史门禁通过。101 场景，160 项待迁。
- [x] 语段 7 项预览。帧边界原用写入回滚，query_only 下合法时间也返回不可移动。改为共享边界和子段裁剪校验，按 SQLite 同人物重叠与排序约束只读检查。8 个时间位置、两个方向对照真实移动后回滚。28 文件 619 项、typecheck、ESLint、历史门禁通过。108 场景，153 项待迁。
- [x] 语段时间 10 项。核手动新建、自动填空、单边、共边、整段、批量无时间、保存并新建、清除和重新指定时间。旧 updateBoundary 无回执，核空操作号集合。先复现原位置重复提交多出 3 次 SQLite 变更及多余步骤，现校验通过后相同时间零写入零记步。29 文件 641 项、typecheck、ESLint、历史门禁通过。118 场景，143 项待迁。
- [x] 拆分、合并按 ADR-0122 核新身份、旧到新映射和重开。单删、批删分别核整段和仅清关联正文，旧 reorder 查回执、新请求拒绝。语段备注批量新增、更新、删除核身份与正文载体。30 文件 665 项、typecheck、ESLint、历史门禁通过。Electron 7/7 覆盖波形边缘、拆分、合并及备注批量流程、点和自动分段。128 场景，137 项待迁。

- 人物单独创建可撤销，检查项目引用和历史持有，重做沿用原身份。修改按字段校验版本，事务提交后再投递诊断。2026-12-13 用户批准新建并分配只撤销分配，保留名册人物。C 待迁归零，覆盖门禁共 134 场景。定向 Vitest 33 文件 690 项通过，补充事务回滚后 sessionHistory 13 项通过。Electron 人物与泳道复测 5/5，英文批量选择用例已等待侧栏折叠后再选第二张卡。

## D 媒体、稿件与交换（2026-12-13）

- 2026-12-13 用户逐项批准 media.showReminder 与 manuscripts.showReminder 保留历史。manuscripts.purge 在手动确认或自动到期条件满足且清除成功后仅移除依赖该稿的步骤，无法完整回放的共享步骤整步移除，保留无关历史。
- 同日批准录音挂接、替换、解除分别记步并更新旧断言。撤销或重做仍需的文件继续保留，历史释放且无其他引用才可清理。以上待逐项实施和验证。

- 录音层创建、4 个查询、挂接及解除已核验。重复请求返回原结果，同内容复用，现有入口没有单独替换分支。撤销与重做恢复原身份、位置、文件及空载体，删除语段再恢复引起的版本递增不阻断早先录音。关闭应用在所有窗口同意退出后执行待清理队列。定向 Vitest 12 文件 310 项，类型、ESLint、覆盖门禁通过。Electron 首轮退出后仍有文件，补退出清理后复测 4/4，核解除后文件仍在、退出后清理、播放、重开和丢响应重试。
- 2026-12-13 用户批准 recordings.transcribe 到已有语段仅生成待确认草稿时保留原历史，保存才记一步。新语段和草稿一起记一步。
- 两条转写分支已有独立场景，模型返回后复核目标与来源，整次请求共用回执。同号重试不重新识别。核已有草稿经其他编辑撤销、重做和重开不变，新段回放保留身份及草稿。Vitest 14 文件 346 项、类型、ESLint、覆盖门禁 143 场景及 Electron 复测 2/2 通过。
- 媒体列表、回收列表、删除预览和到期查询在只读连接下验证，含提前七天临界点前后 1ms。媒体与稿件首次提醒时间在重复提醒、独立重做与撤销、项目重开后不变。类型、ESLint、覆盖门禁 149 场景和 Vitest 16 文件 369 项通过。
- media.create 与 media.reregister 共用资料登记回放。撤销保留原文件，重做校验摘要、身份及字段，文件变更时拒绝且原栈不动。同号重试与命中已删媒体等待选择均不增步。类型、ESLint、覆盖门禁 151 场景，Vitest 27 文件 545 项通过。
- media.delete 与 media.restoreRegistered 改为项目和引用稿共享步骤，验证多稿撤销、重做、双向跳转、提醒时间、重开和原先已删除稿件。2026-12-13 用户批准 D-media.delete 增加历史持有检查。projectAssetPurge 先核播放占用，再核释放播放后历史仍阻止清除，关闭项目释放历史后在临时目录验证清除。类型、ESLint、覆盖门禁 153 场景与 Vitest 29 文件 570 项通过。
- 稿件创建三入口共用新稿作用域与创建回放。同号请求、角色语言、原媒体、软删及恢复、重开读回通过。旧空栈测试先检查创建再重开，拆分和正文按顺序退到创建并继续核空栈。修复连续换源回放后创建步骤代次陈旧，核两次换源单独跳转和含创建三步双向跳转。类型、ESLint、覆盖门禁 156 场景通过。桌面数据库 105 文件 1212 项通过，1 个仅桌面造数用例在普通 Vitest 下跳过，Electron 造数与 3 项创建流程通过。
- 稿件列表、回收列表、删除预览、软删除和恢复已核验。连续删除、恢复、撤销两次、重做两次保留原提醒和单调递增的代次。恢复稿件同时恢复媒体时纳入项目历史，第二份稿件又恢复后拒绝隐藏共享媒体。类型、ESLint、覆盖门禁 161 场景与 Vitest 33 文件 637 项通过。
- 时间校准、换源、解除与两个预览已登记。同号重试、时间不变、连续校准双向回放、外部时间变化拒绝与重开读回通过。校准回放改用稿件生命周期代次并核对全部原时间，避免普通编辑代次覆盖校准基准。类型、ESLint、覆盖门禁 166 场景与 Vitest 38 文件 709 项通过。
- 对齐开始、保存偏移、读取、完成预览、取消、完成及清除复核已登记。偏移回执追加到原帧，完成只替换临时帧，期间正文仍在。类型、ESLint、门禁 173 场景与 Vitest 38 文件 716 项通过。开启对齐开关后定向 Electron 1 项通过，核换源、逐键保存、重开和按所示偏移完成。
- 用户逐项批准 D-manuscripts.purge 定向移除失效步骤。自动到期和项目中心手动确认共用活动会话事务，清除成功后按帧身份移除共享步骤。未提醒、未到期、旧确认拒绝，临时项目核共享资料、独立回放、重开和备份副本。类型、ESLint、门禁 174 场景及 Vitest 39 文件 727 项通过。
- 交换授权释放、JYT、JYM 与单稿导出经只读连接验证。每份包均导入另一临时目录并查回原语段，核文件授权单次消费、释放角色文件和拒绝覆盖项目音频。类型、ESLint、门禁 178 场景与 Vitest 42 文件 772 项通过。
- D-exchange.importFile 标注分支经用户批准保留项目源文件、音频和人物，项目和新稿共享一个创建步骤。缺配置拒绝，同号重试不重复消费授权。全层排除时单独撤销源登记。LIFT 词条、来源、插图和链接一并回放，核项目重开。D 待迁 0，全域 181 场景、87 方法待迁。类型、ESLint、覆盖门禁、架构、文档、工作流、smoke 8/8、check:changed 660 项通过。桌面库、项目中心、备份取消与门禁测试 1287 项通过，普通 Vitest 跳过 1 项桌面造数，Electron 单独执行。定向 Electron 组词及 IPC 2 项、开启 Dashboard 后中英文标注导入与手动清除重启 3 项通过。导入日志两次提示波形峰值不可用，未核验波形显示。未跑远端 CI。

## E 定义、字段、词条与备注（2026-12-13）

- 语言、正字法、转换桥五个查询通过只读实测。语言不存在时查询返回空，列正字法拒绝，不隐式创建。类型、ESLint、覆盖门禁 186 场景、Vitest 12 文件 434 项通过。
- 目录六项写入按项目记步，语言名称、别名和目录记录随同恢复。核已有语言复用、绑定顺序、正字法修改保留桥、同号回执、独立稿双栈、双向回放和重开。类型、ESLint、门禁 192 场景与 Vitest 12 文件 441 项通过。
- 字段九个查询核单稿与两稿定位、必填缺项、53 条人物引用分两页、迁移和永久清除预览，执行期项目库只读。类型、ESLint、门禁 201 场景、Vitest 19 文件 479 项通过。
- 用户批准 E-customFields.setValue 更新 projectMetadata 两个清栈断言。项目、稿件、语段字段写入和移除保留原步骤，重复相同值不记步。回放同步元数据版本，核其他稿件重做与重开。类型、ESLint、门禁 205 场景、Vitest 19 文件 483 项通过。
- 用户批准 E-customFields.purgeDefinition 依 ADR-0090 永久清除并定向移除失效步骤。另批准 E-lexicon.saveEntry 及 E-lexicon.replaceTokenLink 分步撤销并更新旧断言，空解除不记步。以下按顺序实施。
- 定义新增、导入和复用、重命名、选项新增和改名、跨稿迁移完成登记。迁移前后核甲乙稿同帧、丙稿不动、字段类型和值、旧版本拒绝、同号回执、重开读回。类型、ESLint、门禁 211 场景与 Vitest 19 文件 489 项通过。
- E-customFields.purgeDefinition 已按批准接入。过期预览拒绝，成功后同事务移除依赖字段的共享步骤和重做，清除有字段副本的回执结果并保留操作号防止重放。核独立重做、旧号冲突、重开及既有候选清除回归。类型、ESLint、门禁 212 场景与 Vitest 19 文件 490 项通过。
- 词条读取、候选、匹配、挂接列表、词义备注、语料和引用共七项只读登记，含 33000 语段分页回归。类型、ESLint、门禁 219 场景及 Vitest 24 文件 523 项通过。
- 词条写入和词义备注七项已迁移。按批准分别记录项目词条与稿件挂接，两个新建并挂接入口使用共享一步，撤销仅移除本次新建的投影。类型、ESLint、门禁 227 场景及 Vitest 23 文件 523 项通过。
- E 组笔记创建、修改、删除按原宿主记步，复用笔记及字段快照。跨稿中断改用 interruptHistory 独立验证，保留原共享前缀、过期跳转与失败回滚检查。类型、ESLint、门禁 230 场景，Vitest 29 文件 631 项通过。余 F 组 39 项。
- F 组来源、会话、消息和文献八项写入记项目步骤。按用户批准更新会话及追加消息的历史断言，来源创建丢回复查询回执，验证只创建一条来源及一步。F-sources.redeliver、F-speakers.redeliver、F-conversations.redeliver、F-bibliography.redeliver 逐项获批保留历史，核缺失回执、重复投递、撤销重做和重开。十项读取核只读及历史不动。类型、ESLint、门禁 252 场景及 Vitest 29 文件 570 项通过。
- F-modelRuns.start、finish、preview、abandon、interrupt、stopManuscript、stopRecording 和 F-analysis.submit 逐项批准 preserve。核实际任务状态、候选计数、迟到完成和预览拒绝、建议重开，正式分析与历史不变。类型、ESLint、门禁 260 场景及 Vitest 36 文件 636 项通过。
- F-modelRuns.accept 复用语段创建回放，采纳记录、正文及计数一起撤销和重做。同号重试不新增，重开核正式结果。类型、ESLint、门禁 261 场景及 Vitest 36 文件 637 项通过。
- F-analysis 八项正式编辑按批准更新旧清栈断言，保留分词前历史，分词与语素重复调用不记步。回放图、投影、关联和变更的候选，递增分析代次。统一四类诊断投递到历史事务提交后，延迟外键失败不发布。桌面域 1330 项通过、专用 seed 一项跳过，随后含投递回滚的定向 36 文件 646 项、类型、ESLint 和 269 场景通过，方法待迁为零。
- 06 组合与故障。sessionHistory.fuzz.test.ts 的 seed 20261213 固定覆盖阻断、跳回、分叉及移除重做，再生成 15 组后缀。独立模型逐步核可见值、各栈、共享身份、摘要游标和重开。原 seed 20261206 拆合 40 组保留。fast-check 失败输出 path 与缩减序列，本轮无失败反例。首次写入后与候选入栈后分别用触发器回滚，提交丢回复见 sourceFields，外部完成前失败见诊断延迟提交及清除 failed/unknown。类型、ESLint、门禁 269 场景和 Vitest 37 文件 650 项通过，单跑组合与故障 4 项通过。

## 07 收口与验收证据

- 对照合并基点 6578b2f22 及本地 origin/main 3fd5a57c0。桌面契约 257 项，read 103、undoable 117、preserve 23、history 13、replace-on-success 1，clear 与 keep 均为零。删除 UndoPolicy 的 keep 及登记表中的待迁类型。静态检查拒绝任何 pending 方法，包括冻结方法。保留独立空 clear 名单、穷尽解析和未知 clear 反例。冲突处理的 keep 选项不属于撤销策略。
- 入口与结果。运行 npm run check:desktop-history-coverage -- --base origin/main，检查 3749 个写点，方法待迁 0，违规 0。按 CI 的 verbose 命令运行 historyCoverage.test.ts 与 check-desktop-history-coverage.test.ts，共 385 项通过，逐键核 269 个实际场景。含 25 个 preserve 场景，两个是混合方法的分支。检查范围为登记入口和相对冻结提交的写点差异，未将全部冻结写点逐个认定为通过行为验收。
- 读回与失败。Electron 定向 1d-1 input history grouping 和 1d-5 writer IPC 均通过，核自动保存、原生撤销重做和双向跳转。SQLite 会话关闭重开核持久结果。新增拆词回放同时核词义链接、笔记挂接及候选。保留旧回执读回和同号冲突测试。已批准的清理规则按关闭删除会话释放历史后验收成功、失败和未知结果。录音解除、转写、分析采纳与恢复的页面测试额外核操作号，原目标和版本断言保留。
- 远端 CI quality 的完整 Vitest 和逐键报告须按本分支实际提交核验。全量 desktop-flow 和 Chromium 验收留给 CI，不能以本机定向 Electron 替代。
- 本地最终验证。npm run test:vitest -- --maxWorkers=6 首轮 7 项失败，修正三个页面测试文件的会话准备及操作号断言后复跑，1315 文件通过、5 文件跳过，9817 项通过、63 项跳过、0 失败。check:changed -- --base origin/main 41 文件 940 项通过。typecheck、lint:ci、架构、文档、工作流及 smoke 8/8 通过。热点报告中 useDesktopTranscriptionLaneController 为 261/300 行，未超过上限。07 仍待远端证据。
- [PR #779](https://github.com/Abe-Junwei/Jieyu/pull/779) 的 5beb5ec46 已核对 [quality 日志](https://github.com/Abe-Junwei/Jieyu/actions/runs/49103121255/job/151045556026)。门禁与回放两文件 385 项通过，登记的 269 个场景逐键匹配成功。全量 Vitest 9822 项通过、64 项跳过。Chromium 通过。用户在同一提交的隔离项目 Clip 手测中文输入法、自动保存及撤销重做后反馈通过。
- 同一提交的 desktop-flow 首轮有两项失败。回执未知时，新输入暂存失败不得抢先弹出离开确认，离开及关闭时仍禁止丢弃。退出会话时中断任务，显式取消才记取消。保留原断言，本地 Electron 定向复验失败重试、丢弃、未知结果恢复及模型任务重启共 4 项通过。修复后各平台最终状态以 [PR 当前提交检查](https://github.com/Abe-Junwei/Jieyu/pull/779/checks) 为准。
