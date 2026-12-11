---
title: 逻辑文件夹 P0 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-project-file-tree-spec
depends_on:
  - ./requirements.md
---

# 逻辑文件夹 P0 设计

唯一归属：**当前规划批次 1d-6 准备阶段 P0**。本片是验证协议草案，实际探针与生产技术方案仍待审阅；不是可开工产品设计。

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

P0 无页面改动。待组织模型和交互确认后，读取 DESIGN.md、tokens 与 Pixso 文件 va44BZLBUSYRQ7KoiO3PJw，独立完成第二批精稿，不能拿第一批排序稿代替。

## 4. 决策与验证

保持 ADR-0085／0158 的单库及物理布局，目录新增合同起草新 ADR；整体范围已确认，ADR 仍待单独审阅生效。格式版本、迁移及 flag 留给获批交付片。

文档阶段跑 docs-governance、diff 检查和本任务文档范围 workflow verify。执行合成探针前审阅验证计划，留下可运行脚本及真实读回证据。生产实施规格另列 typecheck、定向 Vitest、架构门禁和中英 Electron／三平台 CI。
