---
title: 1d-5 操作历史面板与跳回 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-03
source_of_truth: desktop-operation-history-spec
---

# Tasks — 1d-5

## 开工准入

- [x] 项目级／稿件独立历史、跨对象共享、回到操作后及只读摘要已确认，见[ADR](../../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md)。
- [ ] 核前四片所有领域步骤的稳定ID／分组／前后态／回执／后改与文件保护实际完成情况，缺口回所属片修。
- [ ] 锁跳回候选演算／提交发布、frame与stack revision、写者摘要投影和既有会话接口及准确落位Plan。
- [ ] 核ADR-0154的D11移交查询协调边界；新精稿批准前不接面板。

## 领域与面板

- [ ] 回归1d-1已交E04分组／稳定身份，领域缺口回所属片；禁止以面板片首次补基础。
- [ ] 原子跳回＋回执重放，DB／候选内存／所有历史与文件持有失败时均不变。
- [ ] 项目／稿件历史共享索引与摘要，初始状态、当前位置、stale定位与显式放弃。
- [ ] 写者历史摘要及修订投影；D11的observer和服务端写保护另在查询协调交付。
- [ ] 接精稿、键盘及多步进度／失败状态，运行跨对象与关闭重开／故障证据，不造持久分析历史。


## 每片退出门

- [ ] `npm run typecheck`及本片design指定的现有／新增定向Vitest，写入经真实业务入口重开读回。
- [ ] `npm run check:changed`、`check:architecture-guard`、`check:desktop-selectors`、`check:docs-governance`、`check:dev-agent-workflow-verify`、`check:agent-evals:smoke`。
- [ ] 本片中英、亮暗、窄窗、键盘、取消／失败／未知状态的隐藏Electron定向流程；CI完整desktop-flow与仍有效Chromium门。
- [ ] 新UI风险门默认false，开关两态验证；领域校验、数据保护和格式不随flag退回旧语义。
- [ ] 按[销账账本](../../governance/project-workspace-forwarded-scope.md)同次勾原路线图具名细项、台账和相关spec／issue，附实现提交及运行证据；部分完成保留剩余，不以规划销账。
- [ ] 提交附真实检查结果；自用及flag放量另核。全任务通过后按ADR-0051删除本目录，决策和证据留权威入口。

## 待确认的备注适配

- [ ] 评审[通用备注撤销与正文载体保护方案](../../plans/desktop-note-history-adaptation-2026-12-11.md)，确认后按现有历史机制实施；当前未改变通用备注清栈规则。
