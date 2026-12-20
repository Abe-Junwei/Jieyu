---
title: 桌面持久化变更的验收证据基线
doc_type: execution-governance-ledger
status: active
owner: repo
last_reviewed: 2026-12-15
source_of_truth: desktop-persistence-evidence
---

# 桌面持久化变更的验收证据基线

## 同口径复查

以 [AGENTS.md](../../../AGENTS.md) 的独立审查要求为分界。每次复查固定起点，从该提交向前按 Git 日志顺序选取最近 10 个改变桌面数据库持久化行为的提交。一个提交只计一次，列明抽查的行为。只读、测试、夹具、纯文档和仅拒绝打开异常库的改动单列。此样本不覆盖未触及桌面数据库目录的写入。

- **记录率**分两层统计。第一层查提交说明，第二层合并同提交新增或更新的验收记录。须能识别写入行为、重开层级和读回结果，并能在该版本找到对应断言。仅有测试总数、同连接查询、内存状态、旧文档或后补报告均不足。每个提交最多贡献一次。
- **复验**按原提交运行，分清进程重启、项目库重开与会话重开。保留失败与未验边界，复验不追记为原始证据。一个代表场景通过不能外推到整批功能。
- **独立审查**按提交核对未参与实施者的审查结论。另计独立发现、经复现确认的问题数，同一根因仅计一次。没有记录时记未知。下一组从 4c5c4ab49 之后的提交取样，排除与本组重复的提交，不因凑数回溯到规则生效前。

## 2026-12-15 首组

取样命令为 `git log -16 --format='%h %s' 4c5c4ab49^ -- src/db/desktop`。本组 16 条中，d9397294d 只读项目概况，47cce9741、5b8bf72f8、5beb5ec46、6152b59f9 只改测试或夹具。fb989373f 拒绝歧义标题，合成异常库重开拒绝已复验，单列为负例。

**提交说明可追溯 3/10，纳入同提交验收记录后为 6/10。** 下表的“未找到”只表示缺少同提交的对应记录。原提交均早于独立审查要求，未取得可确认审查者独立性和复现结果的完整材料，效果基线未知。

| 提交 | 当时的证据位置 | 抽查入口与复验断言 |
| --- | --- | --- |
| 7d4a5b9a8 | 提交说明 | 新建项目保存正字法。Electron 重启后从方案列表读回备注，核对对象与工作语言的绑定。 |
| 4034aa03f | 提交说明及面板任务 | 新建方言和土语。Electron 重启后目录中恰有两个子节点，类型、名称、父级和两种角色的默认方案正确。 |
| 979913ba8 | 未找到。此前工作区记录不归给本提交 | 单稿 JYT、视频标注 JYT、视频原件 JYM 安装到空目录后重开项目库，核祖先、使用中的方案、零坐标、观测和资料引用。 |
| 155ddd25b | 未找到。提交只报整批结果 | 通过 catalog.updateLanguage 修改和移除地点，撤销重做后重开会话，catalog.getLanguage 返回预期 ID 与内容。 |
| a386e333e | 提交说明 | 项目说明保存、重试、撤销重做、清空再撤销，重开会话由 project.metadata.get 读回原说明。原提交另有 Electron 重启记录。 |
| a75aa7d41 | 未找到。通用会话重开记录未覆盖身份缺失 | sources.create 在写后找不到项目身份时回滚，重开会话无残留。同号重试后再次重开仅有一条来源。见下方补验。 |
| 8ff91b961 | 未找到。只记录回放和总数 | analysis.apply 修改词性，重试、撤销重做并重开会话，analysis.listWords 读回 v。 |
| de10fbb77 | 历史覆盖任务 F-modelRuns.accept | 采纳转写后重试、撤销重做并重开会话，已采纳数 1、待采纳数 0、采纳正文 new、语段数 2。 |
| 022fbd66b | 历史覆盖任务 F-analysis.submit | 提交分析建议后保留历史，重开会话从 analysis.listCandidates 读到待处理建议。 |
| b7e694296 | 历史覆盖任务 F-sources.redeliver | 诊断重投与重复请求不改历史，撤销重做后重开会话，投递状态为 confirmed。 |

### 复验结果与方法

2026-12-15 在 macOS 本机按表中顺序复验，10 个代表场景均通过。前两项 Electron 各通过中英文 2 例。对应 Vitest 文件依次通过 18、18、16、51、41、354、354、346、345、337 项，另有歧义标题所在文件 44 项通过。跨提交重复用例不累加。身份缺失反例单独执行。以上结果只适用于各自版本，不折算为规则生效后的合规率。

在各提交的隔离副本使用合成数据。查原证据用 `git show <提交> -- docs/execution/specs` 和提交说明。历史覆盖任务位于 desktop-history-coverage，面板任务位于 desktop-fieldwork-metadata-panels。

- 前两项运行 `VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 VITE_DESKTOP_FIELDWORK_PANELS_ENABLED=1 npm run test:e2e:desktop-project -- --grep 'project creation varieties persist after reopening'`，分别核对中英文。仅 projectCreation 单测的即时 SQL 查询不足以证明重启。
- 数据库用例运行 `npx vitest run src/db/desktop/<文件>.test.ts --reporter=verbose`。前两项补查 projectCreation，交换用 projectExchange，地点、项目说明及歧义标题用 projectMetadata。最后五项用 historyCoverage。核对对应场景及共享的 edit、fixture.reopen 实现，确认关闭原会话后重新取连接。
- a75aa7d41 的补验使用临时合成 fixture。在当前连接建立临时视图 `CREATE TEMP VIEW project AS SELECT * FROM main.project WHERE NOT EXISTS (SELECT 1 FROM main.sources WHERE external_id='probe')`。调用 sources.create，传入 label 为 Audit、externalId 为 probe、operationId 为 probe-op。父提交未按预期抛错。该提交抛出 project is missing，来源行和历史均未改变。关闭重开后视图消失，查无 probe，用同号重试并重开，读到唯一的 Audit。此反例仅在隔离副本运行，未改生产库。
