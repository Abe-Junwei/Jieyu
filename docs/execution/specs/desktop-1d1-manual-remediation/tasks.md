---
title: 1d-1 手测整改 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-15
source_of_truth: desktop-1d1-manual-remediation-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 1d-1 手测整改

逐项记录与原始验证命令见提交 af0e6724d 中的本文件。

## 规划与准入

- [ ] R0：干净原生800/960/1280双项目复现I12，记录session／当前项／浮层状态；受控时序校准I15。
- [x] 语言A/B对比后用户选A；选择位置按钮与正字法左侧对齐，Pixso坐标读回一致。
- [ ] R1a：完善A长名、多选、窄窗／暗色／140%、错误及加载状态稿。
- [ ] R1b：盘点旧manage能力逐项去向；确认居中空态与最近项目更多菜单稿。
- [ ] R1c：完成项目信息／回收站／备份恢复独立入口和全状态精稿，审阅确认。
- [x] R1d：最新用户明确“开始执行，包括其他要修复的项目一起完成”；按全局精稿及ADR-0160实施，历史精稿限定不再阻止本轮代码。
## 实施（每项不超过半天，超过则再拆）
- [x] P1a：先补表单提示生命周期回归；复用队列key、只清本表单失效提示 → ToastContext/Presentation定向Vitest。
- [x] P1b：冲突不落通用失败；放弃回最新只读投影，unknown查证清旧提示 → DesktopMetadataDialog定向Vitest及Electron。
- [x] P1c：两路常规建段移除成功Toast；双语阻断文案与实际槽位测量 → UntimedCommands/Next及12px可视断言。
- [x] P2a：补同名与mkdir竞态／重放回归；核是否须新ADR，定拒绝语义及记录终态。
- [x] P2b：worker→host→UI接精确未提交同名拒绝，保草稿可改位置 → 文件hash、正式37事务与原生创建重试。
- [x] P3a：补已存语言／目录正字法稳定映射与按选择登记测试 → metadata/catalog Vitest。
- [x] P3b：接重开补选与角色独立保存 → 中英Electron保存／重开读回。
- [x] P4：按R0复现修切换／反馈／窄窗成功收起，不加延迟或双击路径 → 双项目真实目标正文回归。
- [x] P5a：按批准稿接居中空态、最近更多菜单及创建记录入口 → 首次／已有／失效最近项目中英流程。
- [x] P5b：全局回收站代码汇总所有已登记项目，恢复按条目projectId授权路由 → A打开时恢复B、A不变、B同ID重开读回及锁占保护。
- [x] P5c：全局备份中心代码汇总各项目快照；来源项目独立于当前session，恢复新目录并显式打开 → 多项目快照、取消／占用／原库不变Electron。
- [x] P5d：按选定语言方案统一组件／稳定候选滚动 → 项目和稿件表单明暗窄窗／键盘；真实IME另留人工项。
- [x] P5f：先定跨项目登记／授权／锁占读取合同；不能只换全局标题。验证无当前项目、最近移除不丢全局登记、失败不冒充空数据。
- [x] P5e：补回收反馈、语言阻断提示和菜单文案精稿对照 → 中英选择器及焦点读回。

## 退出
- [x] npm run typecheck及各批触及域Vitest。
- [x] npm run check:changed、check:architecture-guard、check:desktop-selectors。
- [x] npm run check:docs-governance、check:dev-agent-workflow-verify、check:agent-evals:smoke、check:old-path-exit。
- [ ] 每批只跑相关隐藏Electron --grep；全desktop-flow及有效Chromium门CI通过，flagoff回归。
- [ ] 逐项问题卡复测I01–I15；I15按受控回归结果决定是否有代码修复。
- [ ] 创建进程SIGKILL自行复测已过；整机断电／磁盘断卷、跨平台打包及真实IME／粘贴仍待真实证据，不合并记通过。
- [ ] 提交附实际验证证据；全部关账后按ADR-0051删除本spec，长期决定回ADR／账本。

## 项目入口清理（2026-12-05）

- [x] 先补侧栏编辑／菜单归属回归断言并复现失败。
- [x] 项目行编辑、精简最近菜单，移除创建记录界面与旧管理生产入口。
- [x] 保留旧组装的测试夹具，生产构建显式拒绝夹具。
- [x] 定向单元、隐藏桌面流程、构建与触发检查。
- [x] [PR #726](https://github.com/Abe-Junwei/Jieyu/pull/726) 已合入 f17f7398c。9a6b1cd9e 的 CI、Electron、Chromium、使用说明工作流均通过。

本批验证：侧栏编辑断言先红后绿；67项定向测试及改动触发的261项相关测试通过。隐藏Electron通过中英创建、中英最近项目、跨项目中心、原生SIGKILL创建恢复、窄窗Dashboard焦点、旧保存关闭重开，共8个独立用例；窄窗关闭信息后焦点回编辑按钮已单独复跑。typecheck、零警告lint、knip、check:all、architecture、docs/workflow、生产构建和smoke7/7通过。新生产包禁止旧管理测试夹具；仅测试配置保留旧领域流程。截图已自检后更新CSS指纹。Impeccable仅报历史E2E样式夹具字号两项advisory，未改产品字号。CI与用户验收另记。
