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
- [x] P0精确DDL、候选38全量hash／48表与13条EXPLAIN QUERY PLAN已定；1万资料／4万关联与12组设计探针通过，旧partial损坏时序复现，独占临时文件＋link发布验证。A已由真实领域测试接替；产品证据见design §8，不以探针勾修复。
- [x] 2026-12-05用户“通过，继续推进”确认实施准入；三件套升active，从A开始，产品验收另记。

## 实施与业务证据

- [x] A文件发布子步：录音／来源／附件共用随机独占临时文件、完整hash与link不覆盖发布；失败不删除已发布内容。强制B半份复制时A发布仍完整，真实入口12路并发、源变化拒绝、链接路径拒绝及导入SQL失败后重试已有回归。格式及词条新真源等A其余任务仍未完成。

- [x] A统一真实引用及清理准入，接旧词条／口译、新资料与三类文件历史持有；事务重查、同步备份pin及在途／unknown拒绝已接通。
- [x] B公开资料get/list/patch及四类关联link/linkPatch/unlink；复用回执、共享项目／稿件undo/redo，后改／双版本／ABA与跨对象原子保护，真实IPC及关闭重开读回。
- [ ] 托管导入、同内容预览选项、显示信息及轻预览／缺失重连；A批修共用.partial并发发布损坏风险；C补已有复制后hash源变化检测测试。
- [ ] 软删保留、引用阻断、提醒与恢复；永久清除守卫及系统垃圾箱失败／未知保护。
- [x] A的projectExchange／dailyBackup载荷接新记录／保留状态／三类字节；资料独立名称、零关联保留、来源原件、提醒重置、备份分组及关项目搬动后读回已验证。


## A批实现与验证（2026-12-05）

- [x] 按ADR-0158启用精确冻结格式；旧格式／未来版本／错DDL拒绝并保原字节，旧格式备份组不覆盖或轮换。
- [x] 旧词条四条路径同步切资料投影，名称单一真源；导入／解除回执与项目历史原子提交，版本单调、稳定frame、后改及ABA拒绝，解除后留资料。
- [x] 录音／导入原件同事务建资料，保留原文件名；普通口译不自动建资料。资料、来源、口译、历史及备份hold保护；拆分／合并／删除遇资料关联先阻断，显式分配留B/U，不静默选边。
- [x] 生产测试已接替P0探针，删除实验脚本。实际验证明细见design §8；本机Windows与完整CI desktop-flow未验，不将A当整片1d-2退出。
- [ ] C–E：完整导入候选／重复选择、删除保留交互、资料库UI及整片验收；结构关联显式分配仍待B/U后续接替守卫。

## 每片退出门

- [ ] `npm run typecheck`及本片design指定的现有／新增定向Vitest，写入经真实业务入口重开读回。
- [ ] `npm run check:changed`、`check:architecture-guard`、`check:desktop-selectors`、`check:docs-governance`、`check:dev-agent-workflow-verify`、`check:agent-evals:smoke`。
- [ ] 本片中英、亮暗、窄窗、键盘、取消／失败／未知状态的隐藏Electron定向流程；CI完整desktop-flow与仍有效Chromium门。
- [ ] 新UI风险门默认false，开关两态验证；领域校验、数据保护和格式不随flag退回旧语义。
- [ ] 按[销账账本](../../governance/project-workspace-forwarded-scope.md)同次勾原路线图具名细项、台账和相关spec／issue，附实现提交及运行证据；部分完成保留剩余，不以规划销账。
- [ ] 提交附真实检查结果；自用及flag放量另核。全任务通过后按ADR-0051删除本目录，决策和证据留权威入口。

## B批实现与验证（2026-12-05）

- [x] 封闭资料信息／关联字段与目标校验，NULL未声明，不改文件身份；关系变更只推进父版本／关系时间，不改资料信息时间。
- [x] 同号原结果、异载荷拒绝、no-op回执但零历史；SQL／回执失败与共享历史一起回滚，未知回复查原号。
- [x] 项目／多稿共享frame，稳定ID及单调版本；后改、跨项目、resource词条、不可用宿主与旧版本拒绝；原有关联保留，恢复新关联重新校验。
- [x] 来源／许可／基础限制与追加限制分别读回；完整包及所选稿闭包恢复；当前公开接口从真实Electron桥接完成写→查→解除→重开，中英文通过。证据见design §9；未做U资料库界面或整片退出。
