---
title: ADR 0173 - 对齐取消恢复原身份的格式边界
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-07
source_of_truth: decision-record
depends_on:
  - ./0174-source-alignment-format-and-backup-contract.md
---

# ADR 0173：对齐取消恢复原身份的格式边界

P1 审查复现：原资料资格为 unavailable 时可以关联新源，但取消恢复原身份被普通来源资格 trigger 拒绝。用户要求修复全部审查问题。本篇落实 ADR-0173／0174 已确认的“取消可回原失效状态”，不放宽普通选源准入。

`manuscripts_source_update` 只为仍存在的 pending 行记录的 original_asset_id 放行一次来源切换；普通新建／换源仍要求 ready。取消事务恢复原身份后删除 pending，原文件失效不被伪装成已修复；原资料 FK 和已有关系不移除。其他失效资料、同字节另一资料身份均不能借此放行。无 pending 时不允许该例外。业务入口与历史仍须各自守卫，SQL 例外不替代它们。

本次核定时，分支格式 45 尚未提交发布；修订连同该 trigger 一起重新核定 `schema.ts` 与 `formatFreeze.record.json` 的完整摘要，不增加迁移器。旧版、未来版及同号异构均拒绝打开且不改原文件；此决定不是对已经发布格式原地热补约束的先例。

其余修复维持原合同：完成／重做使用受验证实际音轨端点、边界相等允许；历史按来源和坐标切换分段，detach 不改变标注时钟；连续撤销重做重定向生命周期但仍核对象基线；定时写入使用固定参数 prepared statement，不以大 IN 列表限定稿件规模。结构守卫须早于清栈，并保护直接业务调用；关闭开关时待对齐稿禁止旧正文写入和新播放授权，取消继续可用。开关统一读取构建期 import.meta.env，默认关闭。

证据入口：`manuscriptSourceAlignment.test.ts`、`sourceAlignmentBuild.test.ts`、`manuscriptSource.test.ts` 及中英文 `source-alignment-p1.spec.ts`。32769 句段验证仅证明参数上限修复，不代表 ADR-0100 的 10 万句段／8GB 机器容量性能目标已整体验收。P2 拖动与 P3 裁剪／复核／完整操作前备份仍未实施，词条继续后移。
