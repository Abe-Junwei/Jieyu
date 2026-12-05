---
title: 1d-1 手测整改 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-05
source_of_truth: desktop-1d1-manual-remediation-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 1d-1 手测整改

## 规划与准入

- [x] 整理I01–I15、手测纠正及测试设置干扰，禁止把空项目记白屏、把两组撤销记完全失效。
- [x] 核代码、原Pixso与成熟模式；确认入口拆分；画语言A/B对比候选，未定稿。
- [x] 原有TextInputGroups测试1/1通过；明确>1000ms停顿边界。
- [ ] R0：干净原生800/960/1280双项目复现I12，记录session／当前项／浮层状态；受控时序校准I15。
- [x] 语言A/B对比后用户选A；选择位置按钮与正字法左侧对齐，Pixso坐标读回一致。
- [ ] R1a：完善A长名、多选、窄窗／暗色／140%、错误及加载状态稿。
- [ ] R1b：盘点旧manage能力逐项去向；确认居中空态与最近项目更多菜单稿。
- [ ] R1c：完成项目信息／回收站／备份恢复独立入口和全状态精稿，审阅确认。
- [x] R1d：用户“推进”确认本规格实施Plan，更新非draft UI对照；总体Plan已获“推进”确认；新整页界面仍须精稿确认后实施。

## 实施（每项不超过半天，超过则再拆）

- [ ] P1a：先补表单提示生命周期回归；复用队列key、只清本表单失效提示 → ToastContext/Presentation定向Vitest。
- [ ] P1b：冲突不落通用失败；放弃回最新只读投影，unknown查证清旧提示 → DesktopMetadataDialog定向Vitest及Electron。
- [ ] P1c：两路常规建段移除成功Toast；双语阻断文案与实际槽位测量 → UntimedCommands/Next及12px可视断言。
- [x] P2a：补同名与mkdir竞态／重放回归；核是否须新ADR，定拒绝语义及记录终态。
- [x] P2b：worker→host→UI接精确未提交同名拒绝，保草稿可改位置 → 文件hash、正式37事务与原生创建重试。
- [ ] P3a：补已存语言／目录正字法稳定映射与按选择登记测试 → metadata/catalog Vitest。
- [ ] P3b：接重开补选与角色独立保存 → 中英Electron保存／重开读回。
- [ ] P4：按R0复现修切换／反馈／窄窗成功收起，不加延迟或双击路径 → 双项目真实目标正文回归。
- [ ] P5a：按批准稿接居中空态、最近更多菜单及创建记录入口 → 首次／已有／失效最近项目中英流程。
- [ ] P5b：回收与恢复独立页接既有业务，目标确认与入口可发现 → 原ID恢复／重开及失败保护。
- [ ] P5c：备份恢复独立页接既有服务，取消／恢复新目录／显式打开及旧能力去向核对 → 备份定向Electron。
- [ ] P5d：按选定语言方案统一组件／稳定候选滚动 → 项目和稿件表单明暗窄窗／键盘／IME。
- [ ] P5e：补回收反馈、语言阻断提示和菜单文案精稿对照 → 中英选择器及焦点读回。

## 首批验证记录

- 已落P1反馈、P2同名、P3正字法、P4窄窗切换；未完成矩阵的项目保持未勾，P5语言A局部已实施，其余入口待接线。
- 2026-12-05：typecheck通过；check:changed定向8文件85项通过；额外输入分组回归通过。Electron用例manual remediation先红后绿，1项通过（7秒），覆盖纠正／重开补选／碰撞重试／800宽切换焦点。
- architecture-guard、docs-governance、desktop-selectors、dev-agent-workflow-verify、old-path-exit、agent-evals:smoke 7/7通过；CI及用户复测未跑。

- A批：项目创建／信息的语言紧凑行与152px对齐列、原生候选不挤表单。Vitest 17项通过；英文整改Electron与中文创建表单各1项通过，含960暗色、140%对齐与加载／关闭滚动稳定；smoke 7/7及相关检查通过。
- 新整页稿已展示，用户选择“按这版落地”；底部回收站文字入口作为本轮评估后的补充，其他能力通过菜单保留。

## 退出

- [ ] npm run typecheck及各批触及域Vitest。
- [ ] npm run check:changed、check:architecture-guard、check:desktop-selectors。
- [ ] npm run check:docs-governance、check:dev-agent-workflow-verify、check:agent-evals:smoke、check:old-path-exit。
- [ ] 每批只跑相关隐藏Electron --grep；全desktop-flow及有效Chromium门CI通过，flagoff回归。
- [ ] 逐项问题卡复测I01–I15；I15按受控回归结果决定是否有代码修复。
- [ ] 真SIGKILL、磁盘／断卷、跨平台打包及真实IME／粘贴另交真实证据；未测不勾。
- [ ] 提交附实际验证证据；全部关账后按ADR-0051删除本spec，长期决定回ADR／账本。
