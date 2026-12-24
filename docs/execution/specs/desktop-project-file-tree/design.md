---
title: 逻辑文件夹 P0 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-project-file-tree-spec
depends_on:
  - ./requirements.md
---

# 逻辑文件夹 P0 设计

唯一归属：**当前规划批次 1d-6 准备阶段 P0**。本片是验证协议草案，实测与待审生产方案见第 5 节；不是可开工产品设计。

## 1. 成熟方案扫描 / Research

[完整研究](../../plans/desktop-project-content-organization-research-2026-12-06.md#整体功能调研)区分官方行为、平台规范和解语适配，未做对照产品实机实验。

- [Zotero 集合](https://www.zotero.org/support/collections_and_tags/)和[Premiere Bin](https://helpx.adobe.com/premiere/desktop/organize-media/file-organization/organize-bins.html)提供项目内组织，不能据此推断其内部数据库。
- [Obsidian](https://obsidian.md/help/data-storage)／VS Code 的真实文件路线已比较，用户改选 A。[OneDrive ID](https://learn.microsoft.com/en-us/graph/onedrive-addressing-driveitems)的身份与位置分离仍有参考意义。
- [WAI Tree](https://www.w3.org/WAI/ARIA/apg/patterns/treeview/)／路径导航及[WCAG 拖动替代](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)适用目录交互；Windows 路径规则用于物理导出，不直接限制逻辑名称。
- 复用单库事务、回执、sessionHistory、项目快照和文件持有。A 无需新增文件移动原语或依赖。
- 避免把标签／多集合与单父移动混用、删除文件夹隐式清除内容、逻辑目录改名触发磁盘改名，或将目录导出冒充完整备份。

## 2. P0 评估方法

先逐项产品确认，再按已选归属模型设计临时合成 schema／事务探针，不固定 DDL。探针与生产库隔离，失败后核对事务回滚，关闭连接重开核目录和对象关系。

沿真实业务入口核对创建、导入、复用、删除恢复和历史作用域，沿导出→过滤→包插入→重开核 JYM/JYT。列新目录字段、索引、完整性和数据保留影响，字节位置／哈希去重不变。

候选落位为既有领域模块或职责明确的目录模块，最终按 P0 结果拆独立规格。controller 管浏览状态、页面只组装，领域写入走主进程事务。后续整套范围的独立 draft 规格与依赖见[交付总计划](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)，本 P0 不实施生产任务。

成果格式核查发现新桌面生产入口尚未接通普通文稿成果导出，旧网页转换器不能直接视为现成能力；需随后续切片 6／第二程独立评估 SQLite 读模型、转换和安全写出，不是当前 1d-6 前置，详见研究规划的源码核查。

## 3. UI 精稿对照

P0 无页面改动。本轮已读取 DESIGN.md、tokens 与 Pixso 文件 va44BZLBUSYRQ7KoiO3PJw，局部候选见第 5 节，采用与交互验收另计。

## 4. 决策与验证

保持 ADR-0085／0158 的单库及物理布局，目录新增合同起草新 ADR；整体范围已确认，ADR 仍待单独审阅生效。格式版本、迁移及 flag 留给获批交付片。

文档阶段跑 docs-governance、diff 检查和本任务文档范围 workflow verify。执行合成探针前审阅验证计划，留下可运行脚本及真实读回证据。生产实施规格另列 typecheck、定向 Vitest、架构门禁和中英 Electron／三平台 CI。

## 5. 2026-12-23 联合准备复核

审查与开发基线均为远端 main 的 `07ce58681`，开发格式 53。使用独立工作树和合成数据。实施未获批，未改生产 DDL、开关、格式或既有项目。原 a／f 前置探针不计入本轮。准备阶段结束时将本节证据转入对应生产规格，再按 ADR-0051 结束本目录。

- [b 文件命名设计](../desktop-fieldwork-identifiers/design.md)和[c 目录提案与调用链](../desktop-fieldwork-folders/design.md)的架构方向已登记 ADR-0205、0202。两片可分别开发，按实际 DDL 串行登记版本和集成。建议 b 先集成。c 只以稳定对象 ID 引用材料，不以编号作键。c 后接目录生命周期 d，b＋c 后接整目录导入 e，跨项目合并留 g。
- [交换与备份附件](../../plans/desktop-fieldwork-bc-exchange-2026-12-23.md)区分整库、普通选稿和视频分支。包内是否裁切由范围决定。单稿原始目录路径和未选资料不应外发，目标落当前目录或根，复用不移动。完整备份保留目录、计数和来源。
- [候选界面与状态](../../plans/desktop-fieldwork-bc-ui-2026-12-23.md)覆盖两片公共入口，依据现有项目内容区和双视图。不改变项目侧栏、文稿与资料分签，也不新增文件系统操作。

### 隔离验证记录

在包含基线提交的仓库根运行 `python3 scripts/probe-1d6bc.py`。Python 3.10+，SQLite 3.37+，本次 SQLite 3.54.1。取固定提交的 schema SQL，在内存分别建 b、c，在临时文件建联合候选库，使用真实表约束和回执表、模拟事务与历史操作。所有读写均限合成数据。使用 `node scripts/probe-1d6bc-exchange.cjs` 独立核对设计 SQL 和正式导出、载荷插入。两命令均通过。

| 范围 | 观测与可复核断言 | 仍需产品验证 |
| --- | --- | --- |
| B-P01–04 | 8 个连接同时提交 6 个独立请求和 2 次重复投递。唯一号为 1–6，重复读回原值。同操作不同内容被拒。回执前注入失败后 6 行不变，下一文稿为 7。图片从 1 开始 | 真实窗口身份、媒体暂存、未获回执时的核对界面及拒绝路径 |
| B-P05–08 | 改号、改类别、删除或调低计数、首号后清空对象再改码皆拒绝。删 7 后发 8，快照重插 8 不再递增。9999 后为 10000，安全整数上限拒绝。两份图片指向同一 file_id，各获独立号 | 生产撤重、回收和清除、格式识别与临时注册排除 |
| C-P01–06 | 真实外键拒绝断链、自指、删除被引用目录。根与子目录同级重名被拒。跨项目和后代环由事务逻辑阻止。第二连接先改末项，首项即使已写也整批回滚。目标消失或预览后新增后代成员时拒绝，未写成功回执 | 窗口绑定、并发名称规范化、生产保护和预览失效矩阵 |
| C-P07–09 | 父子多选仅移动父节点，后代仍可递归到达。两类对象跨表移入、移出、再移入后另改末项，旧反向操作整步失败。按子树查询只返回范围内稿件。重开重投移动回执不重复增修订 | 历史帧校准、实际界面检索和分页、目标祖先变化 |
| B-P09、BC-P01–04 | 关闭连接、重开原库与 SQLite 备份副本，核对原序号、目录、来源、外键和完整性，重试返回 10000，新请求 10001。合成文件摘要不变。另一个脚本复现旧投影失败并验证五条候选载荷重开 | 探针本身不调用文件移动。真实托管文件、打包安装、轮换、进程重开后继续编辑需正式实现 |
| 查询成本 | 同一内存库中 1 万节点十叉树、1 万节点单链各查询一次。递归 UNION 均返回 1 万行，一次样本分别 15.99 和 13.00 ms | 不含页面、排序、预览、磁盘或渲染。另测冷暖查询、内存及真实项目规模 |

该脚本只实现针对反例的最小操作，未替代完整生产合同。特别是探针用简化摘要和当前行检查，不能作为产品会话授权或历史引擎。以下仅说明未修改的基线测试状态，不验证 b 或 c 设计。主线另运行 15 文件 147 项 Vitest 通过，覆盖交换附件列出的 11 文件及 projectAssets、projectOverview、projectAssetImport、editReceipts。类型检查通过。桌面结果见界面记录。

### 集中评审结论

> 以下为旧方案记录。材料编号、短码及其交换规则由 [ADR-0205](../../../adr/0205-desktop-file-naming.md) 取代，旧批准不延续至新实现。

2026-12-23，D1 按第二轮 A 根据名称建议短码，无固定默认值。D2 正式证明统一发号，D3 采用 NFC、区分大小写及逻辑名称规则。D4 所有选稿保留原短码及五类上限，含视频，预览说明披露。D5 确认编号、目录和界面方向。见 [ADR-0201](../../../adr/0201-desktop-readable-numbers.md) 和 [ADR-0202](../../../adr/0202-desktop-logical-folders.md)。后续[大型产品调研及增量探针](../../plans/desktop-bc-practices-2026-12-23.md)中的实现建议仍待验证。该轮仅确认方向。开工前修订完成后另获 b 启动授权。

### 开工前修订

远端 main 核到 68c0be764，相对固定探针基线仅包依赖变动，ADR 0201、0202 无冲突。两类对象缺槽和越界均拒绝，合法重放可用旧号，derived 可指向同项目其他对象，imported 用于另一项目，直接自引用拒绝。详见[交换复验](../../plans/desktop-fieldwork-bc-exchange-2026-12-23.md)。分页采用键集与锚点刷新。c 暂无独立删除，d 负责目录批次回收与恢复。目录三次集合读取仅是探针约束，原有 Vitest 不作设计验证。
