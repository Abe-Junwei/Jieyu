---
title: 桌面写入历史覆盖门禁 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-15
source_of_truth: desktop-history-coverage-spec
---

# Tasks — 桌面写入历史覆盖门禁

## 执行顺序

1d-5 合并后独立启动。按[需求](./requirements.md)和[设计](./design.md)执行。
各分组保护测试、失效反例与回放证据见本文件在提交 dacf703e0 的记录。

- [x] 盘点所有写者、调用路径和分支，建立独立于生产契约的测试登记与 CI 检查。补测未登记旁路、漏用例、误标 read 和未批准放宽。
- [x] 先跑通单稿跳过状态、正文合组、共享资料改名、资料清除。接入同连接写入计数、真实回读和回放，故意漏帧、错范围、漏共享参与者、误报无变化、错删步骤、重做漏字段，逐项证明能拦截。
- [x] 分域拆除 keep，补缺失的撤销能力。逐项复核 clear、不可逆及 preserve，冻结独立名单、理由、范围、批准记录和回放用例。核对复合回滚、重试、旧回执、修订和异步竞态。
- [ ] 用 fast-check 组合编辑、撤销、重做、跳回、清理与跨稿操作，保留失败种子。核对持久结果、摘要和各栈。确认无待迁项，运行 typecheck、定向 Vitest、文档及工作流检查，核对修复后 CI 全量执行证据。

## 分批提交与验收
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
| [ ] | 07 收口 | 从 UndoPolicy 删除 keep，核实调用方和旧回执。对照已合并基点确认待迁为零、每个例外有决定及回放证据。同步 ENGINEERING.md §8.1 与路线图，附 CI、重开和故障结果。合并前核对最终 HEAD 的 desktop-flow 及全量 quality，按 ADR-0051 清退已完成规格 |

### 每组交付顺序与回退

1. 先提交独立预期、基线行为和保护测试。未知分支保持待迁，禁止跳过或用当前缺陷充当目标。再将业务修复、声明切换、历史保护与对应测试一起提交。删除旧保护之前复验等价覆盖。
2. 逐项记录方法、分支、批准编号、依据、真实入口、影响范围、命令、结果和未覆盖项。不可逆或 preserve 未获决定前保留待迁，继续其他组。新增提示先按设计中的 UI 精稿对照 完成确认。未批准的不可逆操作不可靠改标 history 绕过。
3. 失败时停止该组迁移，保留失败夹具和最小复现。仅回退该组业务与契约切换，恢复原有保护并复跑前序用例。不得把已发布的文件或已提交写入按未提交处理。涉及新持久格式时先走仓库格式决策，不能假设旧程序可读。

### 验证命令

- 基线与每组必跑 `npm run typecheck`、`npx vitest run src/db/desktop/operationContract.test.ts src/db/desktop/sessionHistory.test.ts src/db/desktop/historyJump.test.ts`。加跑该组领域测试，B 组含 `npx vitest run src/db/desktop/projectAssetPurge.test.ts`。
- 01、02 分别落地后加跑 `npm run check:desktop-history-coverage -- --base origin/main` 和 `npx vitest run src/db/desktop/historyCoverage.test.ts`。06 加跑 `npx vitest run src/db/desktop/sessionHistory.fuzz.test.ts`。01 起按实际运行结果记录证据。
- 真实桌面用 `npm run test:e2e:desktop-project -- --grep "1d-1 input history grouping|1d-5 writer IPC"`，项目中心、清理、换源和新增提示另按变更追加对应入口用例。完整 desktop-flow 以 CI 为准。
- 交付前运行 `npm run check:changed -- --base origin/main`、`npm run check:architecture-guard`、`npm run check:docs-governance`、`npm run check:dev-agent-workflow-verify`、`npm run check:agent-evals:smoke`。核对 CI quality 的完整 test:vitest 和逐键执行报告。

## 07 收口与验收证据
- 对照合并基点 6578b2f22 及本地 origin/main 3fd5a57c0。桌面契约 257 项，read 103、undoable 117、preserve 23、history 13、replace-on-success 1，clear 与 keep 均为零。删除 UndoPolicy 的 keep 及登记表中的待迁类型。静态检查拒绝任何 pending 方法，包括冻结方法。保留独立空 clear 名单、穷尽解析和未知 clear 反例。冲突处理的 keep 选项不属于撤销策略。
- 入口与结果。运行 npm run check:desktop-history-coverage -- --base origin/main，检查 3749 个写点，方法待迁 0，违规 0。按 CI 的 verbose 命令运行 historyCoverage.test.ts 与 check-desktop-history-coverage.test.ts，共 385 项通过，逐键核 269 个实际场景。含 25 个 preserve 场景，两个是混合方法的分支。检查范围为登记入口和相对冻结提交的写点差异，未将全部冻结写点逐个认定为通过行为验收。
- 读回与失败。Electron 定向 1d-1 input history grouping 和 1d-5 writer IPC 均通过，核自动保存、原生撤销重做和双向跳转。SQLite 会话关闭重开核持久结果。新增拆词回放同时核词义链接、笔记挂接及候选。保留旧回执读回和同号冲突测试。已批准的清理规则按关闭删除会话释放历史后验收成功、失败和未知结果。录音解除、转写、分析采纳与恢复的页面测试额外核操作号，原目标和版本断言保留。
- [PR #779](https://github.com/Abe-Junwei/Jieyu/pull/779) 的 5beb5ec46 已核对 [quality 日志](https://github.com/Abe-Junwei/Jieyu/actions/runs/49103121255/job/151045556026)。门禁与回放两文件 385 项通过，登记的 269 个场景逐键匹配成功。全量 Vitest 9822 项通过、64 项跳过。Chromium 通过。用户在同一提交的隔离项目 Clip 手测中文输入法、自动保存及撤销重做后反馈通过。
- 同一提交的 desktop-flow 首轮有两项失败。回执未知时，新输入暂存失败不得抢先弹出离开确认，离开及关闭时仍禁止丢弃。退出会话时中断任务，显式取消才记取消。保留原断言，本地 Electron 定向复验失败重试、丢弃、未知结果恢复及模型任务重启共 4 项通过。修复后各平台最终状态以 [PR 当前提交检查](https://github.com/Abe-Junwei/Jieyu/pull/779/checks) 为准。
