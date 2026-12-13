---
title: 元数据显示编辑面板 tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-13
source_of_truth: desktop-fieldwork-metadata-panels-spec
depends_on:
  - ./requirements.md
---

# f1／f2 面板任务

> 项目信息页与四组单项面板均已确认采用。VITE_DESKTOP_FIELDWORK_PANELS_ENABLED=1 启用 f1，默认关闭。库格式 49、JYT／JYM 格式 3 的校验始终生效。f2 暂不实施。

唯一归属：当前规划批次 1d-6f，顺序仅见[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md)。f1／f2 分别随 a1／a2，编号区域依赖 b；不因集合未交付阻塞单项面板设计。2026-12-13 恢复准备与联合设计，用户先确认项目信息独立页，随后确认其余四组一起落地。

## 准备与 f1 开工前

- [x] 已确认文稿／资料信息弹窗、直接编辑、单页分组、固定保存取消及原文显示；拆成 f1 单项和 f2 集合／批量，源只读与 P11 边界保留。
- [x] 复核既有入口与组件，亮暗展开、受限视口及操作区见 design §4.1。
- [x] 用户确认来源跳转沿离开保护，保存或放弃后前往，留在文稿保留草稿，返回重读。
- [x] 与 a1 审阅附件 §5.7／§5.8 真实接口、错误路径及字段范围，确认关闭范围、隐藏字段保留和草稿基线表现。
- [x] 已补验长说明、140% 字号、无来源、加载／失败／在途状态。采用节点、组件与复验命令见 [PR #781](https://github.com/Abe-Junwei/Jieyu/pull/781) UI1–UI3。
- [x] f1 精稿、采用范围与实施已获确认，已接入默认关闭的开关。

- [x] 2026-12-13 用户确认项目信息独立页面，新建项目只填必要信息。新建弹窗、详情页和页脚结构已出候选，依据见 design §2.1。
- [x] 核准精简创建稿。实施后从首页创建、项目行进入、补充信息、取消离开、切项目和重开，验证语言角色、在用保护、路径和一次保存。

- [x] 新建转写稿单语言沿用、多语言勾选已确认，建稿候选与现有入口复核见 design §2.2。
- [x] 审阅建稿字段顺序与后补范围，实施后验证两角色 1×1、1×多、多×1、多×多，含已选数降到一项及原号查证不重复建稿。

## 项目信息页运行证据

- 2026-12-13 基线 97e64bbf4。开启 VITE_DESKTOP_DASHBOARD_V1_ENABLED，VITE_DESKTOP_PROJECT_INFO_TABS_ENABLED 分别设 1 和 0，定向 desktop-project 运行 Dashboard browse、project creation form、project language varieties 两态各 5 项通过。页签开启态保存多行说明并核对重开原文。未运行整套 desktop-flow。
- 中文建项目用例另开 JIEYU_PANEL_THEME_AUDIT 与 JIEYU_PANEL_FOCUS_AUDIT，检查侧栏、基本信息和项目语言亮暗各 8、7、11 个焦点，详见 panel-acceptance.json。验证名称为空时焦点、Tab 往返、方向键切换；无定义隐藏自定义页签。
- 回收恢复后，右键按下触发侧栏收起，菜单命中相邻文稿。usePanelAutoCollapse 保持右键及 Control 点按时的布局。中英文用例均先核对打开的稿名，再改名并核对原 ID。

## f1 单项面板运行证据

- 2026-12-13，main 97e64bbf4 工作区。开启 Dashboard 与 f1，定向 Electron 项目浏览、中英文创建表单及语言变体重开共 5 项通过。1×1 只读沿用，多×1 取消到一项仍保留勾选。关闭 f1 与独立页后同组 5 项也通过。DesktopMetadataDialog.test.tsx 以 1×多和多×多创建文本稿，模拟提交成功后丢失响应，按原号查证后从 SQLite 读回语言与空来源，核对仅一稿。
- 亮暗各核对新建项目、新建转写稿、转写稿信息、资料信息的固定页脚分隔线与 8、7、12、17 个焦点，截图指纹见 panel-acceptance.json。最后调整页脚按钮分组，复跑中英文建项目 2 项，转写稿与资料信息在 140% 字号下验证时间与按钮不相交、两按钮同排、页脚在视口内，并检查 1px 分隔线。
- 修改说明后依次验证留在文稿、保存后前往、放弃后前往，重读说明与创建时间，核对返回焦点。资料日期倒序及缺经度定位首错，补齐后重开核对年月和经度。媒体展示原文件名，未记录原名的附件不以存储摘要代替文件名。

### 2026-12-13 异常路径补验

- 在 97e64bbf4 上的本地 macOS 工作区开启 VITE_DESKTOP_DASHBOARD_V1_ENABLED 和 VITE_DESKTOP_FIELDWORK_PANELS_ENABLED。定向 desktop-project 运行 1d-6 fieldwork、1d-1 project creation form、project language varieties stay aligned、1d-1 Dashboard browse 共 7 项通过。已在 desktop-flow 单列同组命令，未取得远端 CI 结果。
- fieldwork-metadata.spec.ts 在独立合成项目上拦截桌面 IPC 回应。Esc 及「留在文稿」均保留草稿并回到来源按钮。阻断首次写入和重试后，文稿显示错误，原快照不变。真实写入后丢弃回应及首次查证结果，再次修改后查原号，返回文稿读取后改内容，修订不增加。并发冲突保留草稿直至手动载入最新值。
- 延迟资料读取后分别取消和换源，验证旧响应不会覆盖草稿或打开旧资料。重选新来源并保存闰日和地点。关闭 Electron 进程，用另一界面语言重开同一项目，按稿件 ID 核对含组合字符、空格与换行的 60 行说明、创建时间、新来源、日期与地点。中转英、英转中均通过。
- a386e333e 上以临时扩展的 project-creation-form 用例补验 en-US 和 zh-CN，各通过一次。必填错误定位首项，可选字段建稿后补录并从库读回。无来源稿显示创建时间，隐藏来源和采集字段。切项目时 Esc 保留草稿，选择保存后切换，再从项目行返回读回说明。在用语言移除保护由 projectMetadata.test.ts 验证。
- 教学范围：默认关闭的面板暂不写入公开操作步骤。开放时补充项目详情页签、按角色沿用语言、查看来源前处理草稿、资料采集和保存查证。已生效的项目格式与包版本见快速开始、导出与保存恢复。

## f1 实施与验证

- [x] 项目信息页外观定稿，复用 DesktopTabs 与原单项草稿，开关和采用范围见 design §2.1。
- [x] 项目信息随 a1 接入说明的写入、重读和撤销，见 projectMetadata.test.ts。

- [x] 复用现有 metadata／asset controller 的草稿和可靠性，最小提取可复用纯字段动作；页面只装配，不先建通用表单框架。
- [x] 单项字段控件与所有调用方适配原文标题、文稿只读创建时间、资料采集值及 lifecycle 基线；保留语言／custom／来源许可访问。
- [x] 来源区按 session／target／assetId 丢弃迟到响应，换源不改自有草稿，源跳转沿未保存离开保护。
- [x] 保存冻结请求／operationId；失败保留草稿，unknown 查原号，committed 后读当前值；不以旧回执覆盖后改。
- [x] 默认关闭 flag 时原表单也能保存新合同，开启时显示新分组；格式检查与校验不随 flag 关闭。
- [x] controller／组件定向回归断言业务读回及冲突／丢包结果，不只 mock 调用；与 a1 验真实历史与重开。
- [x] 命名 f1 desktop-flow 验单项、取消离开、换源／迟到响应、unknown、冲突、键盘及 en-US／zh-CN；本机只跑获准相关用例。
- [x] `npm run typecheck`、`check:changed`、`check:desktop-selectors` 和适用 architecture／字典门禁；docs／workflow／diff 检查通过。
- [ ] 记录精稿节点／截图、真实运行 checkout／head、CI 与实际桌面结果；f1 和 a1 联合退出。

## f2 后续门

- [ ] 随 a2 定稿参与者／角色／词项／敏感类别及混合批量字段与精稿，单独审阅后才实施。
- [ ] 验草稿新增身份取消零落库、集合动作／摘要、批量共享历史及后改保护。
- [ ] 验独立词项管理成功／unknown／取消与父草稿返回、父取消不回滚管理提交、失效选项不重建。
- [ ] f2 命名桌面用例与 a2 联合验收，产品实现后补真实证据，全部完成按 ADR-0051 清理规格。
