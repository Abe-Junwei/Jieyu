---
title: 基础元数据字段与保存合同 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-fieldwork-metadata-model-spec
depends_on:
  - ./requirements.md
---

# a1／a2 字段与保存合同任务

唯一归属：当前规划批次 1d-6a，拆分顺序依[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)。a1 与 f1 联合验收，再进入 a2／f2；本页不另排队列，产品实施尚未授权。

## 已完成的准备证据

- [x] 用户确认拆两步、原文标题、无旧项目兼容及 P11 会话内撤销边界；a2 独立词项维护决定保留。
- [x] a1 真实 schema 隔离 33 项、补充 25 项通过；既有回归 57 项另计，临时原型／库均清理，详见[附件 §9／§10](../../plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md)。
- [x] 补齐单项请求、触发器修订、历史快照及新库恢复模型；均为待审设计，不是产品实现。

- [x] 补文稿回收态 SQL 守卫并隔离验证 17 项；ADR-0178 记录已接受技术决定及版本／旧项目后果，产品实施未批准。

## a1 开工前（未批准）

- [ ] 审阅 design 与附件 §3.1／§5.7／§5.8／§11，冻结单项字段／错误／生命周期合同，确认真实落点及负例。
- [x] a1 技术决定按条件接受为 ADR-0178；生产 DDL／freeze record 在实施时核定，不为 a2 建表。
- [ ] 完成三平台 P04 实际记录（本机 Node 22／24 各 39 项子集通过，仍不算三平台，见附件 §13）；如需远端执行另走已授权工作流，不擅自推送／改 CI。
- [ ] 与 f1 联合审阅字段及适用精稿，补正式 UI 对照；另获产品实施批准。

## a1 实施与退出（尚未开始）

- [ ] 按 ADR-0178 同步库 45→46、JYT／JYM 共用包格式 2→3 与完整 freeze 摘要；如基线先变，重核串行冻结号。

- [ ] 契约／client／controller／创建导入统一适配单文本及 lifecycle；语言／层名合同保持。证据：真实入口坏请求与原文读回。
- [ ] 新列／单表／触发器及 C/I 校验落地；测试直接辅助变化→旧保存冲突、修订上限及回滚，三个宿主边界准确。
- [ ] metadata／资产单项纯写和读快照支持新字段；语言／custom 保持一个事务，无变化只留一次回执、不造空行。
- [ ] 现有两类历史载荷／fingerprint／replay／retarget 同片适配；真实保存→undo→redo，后改／回收恢复冲突及首次行创建撤销均验证。
- [ ] 单表 snapshot／单稿过滤／精确列集／完整性与阶段化 payload 插入同片交付；JYM／JYT 独立恢复含普通／上限修订、回收宿主及失败原包不变。
- [ ] 真实入口测丢响应查证／重复请求／回执失败回滚；隔离 P11 不代替生产接线回归。
- [ ] 与 f1 验保存／取消／只读来源、关闭重开、flag 两态及 en-US／zh-CN，元数据端到端完成后才认 a1／f1 交付。
- [ ] 定向 vitest：projectMetadata、projectAssetOperations、schema、projectExchangePayload 及新增同名业务测试；`npm run typecheck`／`check:changed`／`check:architecture-guard`。
- [ ] 文档治理、范围 workflow、`git diff --check`；CI 记录真实 head 和结果，提交附业务／重开证据。

## a2 后续门（不是 a1 开工条件）

- [ ] 单独定稿四关系表／类别列、所有关系触发器及共享词项／人物维护；探针另获批后执行集合负例。
- [ ] 单独设计并接通批量 fieldworkBatch、scope／file hold／retarget／清除及新增身份撤销保护，不循环公共单项 RPC。
- [ ] a2 交换闭包同片扩到五表，再与 f2 验批量／独立管理及失效父草稿，不依赖 g 补保护。
- [ ] 全部退出后按 ADR-0051 清理规格；适用 flag 默认切换仍走仓库自用／审批流程。
