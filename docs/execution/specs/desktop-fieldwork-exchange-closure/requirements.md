---
title: 新增数据的交换与备份闭包 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-23
source_of_truth: desktop-fieldwork-exchange-closure-spec
---

# 新增数据的交换与备份闭包

## 目标与边界

唯一归属：**当前规划批次 1d-6g：新增数据交换与备份闭包整合**。执行顺序仅由[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)维护；本规格不另排队列。

本片属于[整体交付规划](../../plans/desktop-fieldwork-delivery-plan-2026-12-11.md)，承接[用户决策与来源研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)。仅拆规格，未授权产品实施；无旧项目迁移或历史兼容需求。

## 场景与验收

- [ ] 用户确认 1d-6g 承担跨项目单稿合并。现有打开包继续只安装到空目录。合并在目标项目内单独发起，不覆盖已有项目文件；取消无写入，失败不留半份文稿。

研究者在真实桌面项目完成本片操作，结果可重开读回或在输出目录独立验证。

- [ ] 目录、文件命名、基础元数据按各自落地片同步维护快照和插入依赖，不能等本片才修包合同。
- [ ] 全项目 JYM／备份保存完整可恢复状态；JYT 与单稿交换沿既有字节合同，不冒充完整备份。
- [ ] 按[使用边界](../desktop-fieldwork-metadata-model/requirements.md#继承与使用边界)分别验完整备份恢复与普通对外交换。后者检查正文关联、附件、清单无证明引用泄露，保留视频原件已有授权和绑定检查。
- [ ] 按[导入映射](../desktop-fieldwork-metadata-model/design.md#113-单稿导入映射)验 Glottocode 冲突选择、人物编号重分配与原号重试；同源口述证明原件不得进入普通外发包。单稿跨项目导入当前目录，无上下文根，不恢复来源文件夹祖先，保留必要语言祖先，按显式映射处理同名节点；映射对象 ID 并保留来源。
- [ ] 三馆准备配置落地时同样加入全项目备份；单稿应携带哪些公共事实／引用闭包须按已批准字段明确。

## 代码与依赖

前置：[folders](../desktop-fieldwork-folders/requirements.md)、[identifiers](../desktop-fieldwork-identifiers/requirements.md)、[metadata-model](../desktop-fieldwork-metadata-model/requirements.md)。

- 既有 `src/db/desktop/projectExchange.ts`。
- 既有 `src/db/desktop/projectExchangePayload.ts`。
- 既有 `src/db/desktop/dailyBackup.ts`。
- 既有 `src/db/desktop/foreignImport.ts`。

## 开工条件

规格成熟度：**归属占位**。须先补 design.md 的本片阻断项与 ADR，不能用模板／文档门禁通过作为开工证据。

- 本片设计／字段／失败合同及适用 ADR 获批；draft 不是实施批准。
- 新持久字段同片接入交换、备份及完整性，不依赖后片补救。
- 合并预览及冲突选择由本片另审精稿，当前未批准制作。
