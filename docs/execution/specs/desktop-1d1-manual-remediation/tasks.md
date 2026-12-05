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

## 首批验证记录
- 已落P1反馈、P2同名、P3正字法、P4窄窗切换；未完成矩阵的项目保持未勾，语言A与全局双视图／侧栏入口已接线，未完成的验证保持未勾。
- 2026-12-05：typecheck通过；check:changed定向8文件85项通过；额外输入分组回归通过。Electron用例manual remediation先红后绿，1项通过（7秒），覆盖纠正／重开补选／碰撞重试／800宽切换焦点。
- architecture-guard、docs-governance、desktop-selectors、dev-agent-workflow-verify、old-path-exit、agent-evals:smoke 7/7通过；CI及用户复测未跑。

- A批：项目创建／信息的语言紧凑行与152px对齐列、原生候选不挤表单。Vitest 17项通过；英文整改Electron与中文创建表单各1项通过，含960暗色、140%对齐与加载／关闭滚动稳定；smoke 7/7及相关检查通过。
- 用户澄清“按这版落地”仅指修改精稿，未批准整页代码。未提交接线另存后撤出；继续画卡片／列表、公共Modal与侧栏下半区最近项目，精稿未完。

- 最新实施：全局中心独立登记及锁内恢复，最近移除不丢登记、历史路径保留备份；定向Vitest 160项、相关Electron 4项、flagoff 4项、smoke 7/7通过。语言／窄窗／12px槽位／模态焦点已回归，自行复测19项原生桌面全过；模态槽位与最近错误残留已补先红后绿回归；人工及完整CI待测。

## 退出
- [x] npm run typecheck及各批触及域Vitest。
- [x] npm run check:changed、check:architecture-guard、check:desktop-selectors。
- [x] npm run check:docs-governance、check:dev-agent-workflow-verify、check:agent-evals:smoke、check:old-path-exit。
- [ ] 每批只跑相关隐藏Electron --grep；全desktop-flow及有效Chromium门CI通过，flagoff回归。
- [ ] 逐项问题卡复测I01–I15；I15按受控回归结果决定是否有代码修复。
- [ ] 创建进程SIGKILL自行复测已过；整机断电／磁盘断卷、跨平台打包及真实IME／粘贴仍待真实证据，不合并记通过。
- [ ] 提交附实际验证证据；全部关账后按ADR-0051删除本spec，长期决定回ADR／账本。

## 用户复测第二轮
- [x] 补项目行目录/留白点击与非空恢复拒绝回归；非空接口确认先红。
- [x] 侧栏已打开定位、同名路径、双向居中空态及统一打开行为。
- [x] 按198修订中心布局、真实备份时间、强恢复结果与非空纠正面板。
- [x] 统一范围内select弹层、语言候选底部按钮与Toast限宽居中。
- [x] 类型/定向Vitest/门禁；针对性隐藏Electron中英、明暗/140%、回收/副本读回与截图自检。

本轮自行验证：typecheck通过；check:changed 7文件53项、补充4文件19项（共72项）通过；针对性隐藏Electron 3项及flagoff中英创建2项（5个独立用例）通过。非空目标与select Esc先红后绿；复制结果按钮与全局Toast的避让另有断言。architecture/样式/选择器/文档/workflow/old-path检查通过；smoke 7/7。运行截图与完整日志保留本机round2-selftest，不进git。此记录不代表用户复测、完整CI或跨平台完成。

## 公共Toast位置纠正
- [x] 删除Modal与创建表单位置/宽度/动画覆盖，统一整窗底部64px。
- [x] 更新设计说明和过时12px测试；实际Electron先红后绿，验证遮罩层级、关闭按钮、错误触发与纠正清除。

验证：新断言先复现static而非fixed；修正后隐藏Electron新建项目中英与中文完整应用3项、嵌套关联选择器中英2项通过。公共队列、创建表单、信息表单和焦点相关73项Vitest通过；typecheck、check:changed、CSS基线与截图自检通过。嵌套用例显式关闭公共底部Toast后继续表单操作，不再假设提示占据面板布局。

## 第三轮复测修复
- [x] 侧栏分区文字统一、外层标题区分；切换先准备数据并保持侧栏和主区稳定。
- [x] 共享下拉符号居中；语言候选登记左、墨色加载右且保留内边距。
- [x] 快照明确产生时间与缺失时间；非空目标前置拒绝、纠正后可恢复、原文件不变。
- [x] 精稿与对照同步、定向单元/隐藏Electron、类型与触发门禁、截图自检。

本轮验证：41项定向Vitest通过；隐藏Electron中英2个独立用例通过（中文最终版另复跑1次），覆盖切换稳定节点/唯一选中态/无空白概览、快照时间标签、非空拒绝及纠正恢复。新增目录输入优先级用例在旧实现报backup identity changed，前置校验后通过。typecheck与smoke 7/7通过；精稿回读与实际截图核对完成。截图/日志保留本机round3-selftest及round3-final-selftest，不代表用户复测或跨平台验收。

## R53–R58增量复测修订
- [x] 固定选中底色、忙时图标不闪；操作仍禁止重复。
- [x] 语言候选16px侧边距，同步精稿与实际截图。
- [x] 新主进程隐藏自测读回时间及非空拒绝；说明并准备完整重启的手测入口，保留用户profile。

验证：隐藏Electron新增视觉断言在旧实现复现8px侧距、选中hover由226变238、图标忙时变淡；修正后中英2用例通过。39项相关Vitest、typecheck、check:changed、docs/workflow、smoke 7/7通过，按钮实际截图与精稿16px回读已核对。复测profile四份包manifest.created均有效；可见窗口尚待用户保存退出后完整重启核对，不将隐藏自测代替该确认。

## 已打开项目菜单统一
- [x] 移除旧工具入口，已打开项目统一三项，最近项目菜单保留四项。
- [x] 非当前项目信息先采用正确会话，失败不误开；定向单元/隐藏Electron/类型/门禁通过。

验证：24项相关Vitest通过，包含菜单目标与打开失败保护；隐藏Electron已验证当前三点/其他项目右键菜单一致、切换后信息名称正确，完整原中心流程通过。typecheck、check:changed、architecture、docs/workflow及smoke7/7通过。尚未用户手测验收。

## 项目入口清理（2026-12-05）

- [x] 先补侧栏编辑／菜单归属回归断言并复现失败。
- [x] 项目行编辑、精简最近菜单，移除创建记录界面与旧管理生产入口。
- [x] 保留旧组装的测试夹具，生产构建显式拒绝夹具。
- [x] 定向单元、隐藏桌面流程、构建与触发检查。
- [ ] 提交 PR 并跟进检查全绿，不合并。

本批验证：侧栏编辑断言先红后绿；67项定向测试及改动触发的261项相关测试通过。隐藏Electron通过中英创建、中英最近项目、跨项目中心、原生SIGKILL创建恢复、窄窗Dashboard焦点、旧保存关闭重开，共8个独立用例；窄窗关闭信息后焦点回编辑按钮已单独复跑。typecheck、零警告lint、knip、check:all、architecture、docs/workflow、生产构建和smoke7/7通过。新生产包禁止旧管理测试夹具；仅测试配置保留旧领域流程。截图已自检后更新CSS指纹。Impeccable仅报历史E2E样式夹具字号两项advisory，未改产品字号。CI与用户验收另记。
