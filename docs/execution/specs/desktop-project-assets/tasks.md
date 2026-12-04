---
title: 1d-2 项目资料库 tasks
doc_type: execution-spec-tasks
status: draft
owner: repo
last_reviewed: 2026-12-03
source_of_truth: desktop-project-assets-spec
---

# Tasks — 1d-2

## 规划与先决

- [x] 四类关联、托管hash、资料统一元数据、重复内容选择、零引用保留和90天＋提醒7天已由用户确认，见[ADR](../../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md)。
- [ ] 盘所有文件消费者／操作／持有与旧词条入口；包含旧`src/components/project/ProjectFileBrowser.tsx`的录音原件／导入来源文件操作。文稿卡片／列表／标题搜索及导航已由1d-1交付，复用D01；先锁资料记录／关联／文件保护载荷和格式策略。
- [ ] 锁来源／许可／限制未知值、统一显示名与旧link字段映射、删除／恢复与项目历史合同。
- [ ] 按[双视图唯一合同](../../../../design/jieyu-paper/DESIGN.md#项目内容双视图)确认卡片／列表字段来源与布局，再出Pixso资料流程、异常状态及准确落位Plan；近期侧栏不改卡片，不以规划销账。

## 实施与业务证据

- [ ] 先统一真实引用枚举及清理准入，接旧词条／口译与新资料持有，事务重查和备份pin不留竞态。
- [ ] 资料记录／四类关联领域操作、patch回执、项目级基本undo／redo；后改与跨对象原子保护。
- [ ] 托管导入、同内容预览选项、显示信息及轻预览／缺失重连；修并发.partial／源变化保护。
- [ ] 软删保留、引用阻断、提醒与恢复；永久清除守卫及系统垃圾箱失败／未知保护。
- [ ] projectExchange／dailyBackup等全部载荷消费者同片接新记录／保留状态／字节；关项目搬动后读回。


## 每片退出门

- [ ] `npm run typecheck`及本片design指定的现有／新增定向Vitest，写入经真实业务入口重开读回。
- [ ] `npm run check:changed`、`check:architecture-guard`、`check:desktop-selectors`、`check:docs-governance`、`check:dev-agent-workflow-verify`、`check:agent-evals:smoke`。
- [ ] 本片中英、亮暗、窄窗、键盘、取消／失败／未知状态的隐藏Electron定向流程；CI完整desktop-flow与仍有效Chromium门。
- [ ] 新UI风险门默认false，开关两态验证；领域校验、数据保护和格式不随flag退回旧语义。
- [ ] 按[销账账本](../../governance/project-workspace-forwarded-scope.md)同次勾原路线图具名细项、台账和相关spec／issue，附实现提交及运行证据；部分完成保留剩余，不以规划销账。
- [ ] 提交附真实检查结果；自用及flag放量另核。全任务通过后按ADR-0051删除本目录，决策和证据留权威入口。
