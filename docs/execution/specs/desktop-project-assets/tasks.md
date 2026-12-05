---
title: 1d-2 项目资料库 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-05
source_of_truth: desktop-project-assets-spec
---

# Tasks — 1d-2

实施批次与验证矩阵见[实施方案](../../plans/desktop-1d2-project-assets-implementation-2026-12-05.md)。用户已确认顺序／三层形状／历史复用；P0技术合同已见ADR-0158；2026-12-05用户已确认完整流程精稿与自适应高度修订，授权继续实施，不以规划销账。

## 规划与先决

- [x] 四类关联、托管hash、资料统一元数据、重复内容选择、零引用保留和90天＋提醒7天已由用户确认，见[ADR](../../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md)。
- [x] P0盘全消费者、操作及持有，技术合同见[ADR-0158](../../../adr/0158-project-assets-format-and-file-publication.md) §4；包含旧`src/components/project/ProjectFileBrowser.tsx`的录音原件／导入来源文件操作。文稿卡片／列表／标题搜索及导航已由1d-1交付，复用D01；先锁资料记录／关联／文件保护载荷和格式策略。
- [x] P0固定NULL未声明、基础＋追加限制、A同批退役旧名称真源、删除周期及项目共享历史／后改合同；精确DDL和载荷／拒绝矩阵见ADR-0158。
- [x] 用户已确认[86帧完整流程精稿](../../plans/desktop-1d2-project-assets-ui-flow-2026-12-05.md)；已按[双视图唯一合同](../../../../design/jieyu-paper/DESIGN.md#项目内容双视图)确认卡片／列表字段来源与布局，已补Pixso资料流程、异常状态及准确落位Plan，视觉确认已通过；近期侧栏不改卡片，不以规划销账。

- [x] 2026-12-05用户确认没有需保留的自用／试用数据，只有可重建合成项目；本次无migrator、旧目录原字节保留并拒绝、新目录重建。若事实变化，先定转换及备份恢复ADR。
- [x] P0精确DDL、候选38全量hash／48表与13条EXPLAIN QUERY PLAN已定；1万资料／4万关联与12组设计探针通过，旧partial损坏时序复现，独占临时文件＋link发布验证。A仍须实际切词条／保护与修产品代码，不以探针勾修复。
- [x] 2026-12-05用户“通过，继续推进”确认实施准入；三件套升active，从A开始，产品验收另记。

## 实施与业务证据

- [x] A文件发布子步：录音／来源／附件共用随机独占临时文件、完整hash与link不覆盖发布；失败不删除已发布内容。强制B半份复制时A发布仍完整，真实入口12路并发、源变化拒绝、链接路径拒绝及导入SQL失败后重试已有回归。格式及词条新真源等A其余任务仍未完成。

- [ ] 先统一真实引用枚举及清理准入，接旧词条／口译与新资料持有，事务重查和备份pin不留竞态。
- [ ] 资料记录／四类关联领域操作、patch回执、项目级基本undo／redo；后改与跨对象原子保护。
- [ ] 托管导入、同内容预览选项、显示信息及轻预览／缺失重连；A批修共用.partial并发发布损坏风险；C补已有复制后hash源变化检测测试。
- [ ] 软删保留、引用阻断、提醒与恢复；永久清除守卫及系统垃圾箱失败／未知保护。
- [ ] projectExchange／dailyBackup等全部载荷消费者同片接新记录／保留状态／字节；关项目搬动后读回。


## 每片退出门

- [ ] `npm run typecheck`及本片design指定的现有／新增定向Vitest，写入经真实业务入口重开读回。
- [ ] `npm run check:changed`、`check:architecture-guard`、`check:desktop-selectors`、`check:docs-governance`、`check:dev-agent-workflow-verify`、`check:agent-evals:smoke`。
- [ ] 本片中英、亮暗、窄窗、键盘、取消／失败／未知状态的隐藏Electron定向流程；CI完整desktop-flow与仍有效Chromium门。
- [ ] 新UI风险门默认false，开关两态验证；领域校验、数据保护和格式不随flag退回旧语义。
- [ ] 按[销账账本](../../governance/project-workspace-forwarded-scope.md)同次勾原路线图具名细项、台账和相关spec／issue，附实现提交及运行证据；部分完成保留剩余，不以规划销账。
- [ ] 提交附真实检查结果；自用及flag放量另核。全任务通过后按ADR-0051删除本目录，决策和证据留权威入口。
