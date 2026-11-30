---
title: 1b-7 无录音文稿与逐段补时间 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-11-30
source_of_truth: desktop-4ws-slice1b7-untimed-alignment-spec
depends_on:
  - ./requirements.md
---

# Design — 1b-7

> P01–P14 行为已确认；Pixso 的 19 张状态稿已在本聊天获用户确认；本轮逐项实施与本地验收见 tasks 文末，CI／用户抽验／观察期仍单列。详细状态机、可独立交付的小片与 E2E 拒绝矩阵见[实施计划](../../plans/1b-7-无录音文稿与逐段补时间-实施规划-2026-11-29.md)。不把 active 文档状态解释为精稿批准或功能已完成。

## 1. 成熟方案扫描 / Research

- **复用**：现有 desktopCall 业务事务／编辑回执／sessionEdit、6b 完整作用域、正文草稿与 ModalPanel／PanelButton／输入原语。TimelineDraftEditorSurface 已有 textarea 分支；当前 TimelineAnnotationItem 未传 multiline，仍是 input，需适配 ref／事件／光标而非另造编辑器。
- **适配 ELAN 明确赋时**：[修改已有注释时间](https://www.mpi.nl/tools/elan/docs/manual/Sec_Changing_the_boundaries_of_an_existing_selection.html) 是先选目标、再选范围、执行修改；新建是独立动作。解语用临时“补时间”模式和显式确认，避免普通拖建悄悄改义。
- **可借阅读分离，不能照搬模型**：[Text Viewer](https://www.mpi.nl/tools/elan/docs/manual/Sec_The_Text_Viewer.html) 以连续文字承载阅读；[Timeline/Interlinear Viewer](https://www.mpi.nl/tools/elan/docs/manual/Sec_The_Timeline_Viewer_and_the_Interlinear_Viewer.html) 的时间卡受真实区间限制，过长显示截断。它们不能证明零空隙中大量无时间根段已有直接可用方案。
- **反例**：[ELAN Toolbox 导入](https://www.mpi.nl/tools/elan/docs/manual/Sec_Importing_a_document_from_Toolbox.html) 对未对齐记录插值，无时间时分配固定间隔，并使用 Bulldozer 推动其他记录。解语不生成这些临时时间，也不移动已对齐锚点；无空间时采用用户确认的可展开待对齐组。
- **适配 TranscriberAG**：[官方手册](https://transag.sourceforge.net/index.php?content=manual) 将文字与音频视图区分、可开关游标同步，分段与中间时间戳命令分开。只借明确对象／范围，不沿用其身份或分段规则；未查到其为真正无时间根段提供同等混排合同。
- **平台事实**：[WHATWG Text input](https://html.spec.whatwg.org/multipage/input.html#text-(type=text)-state-and-search-state-(type=search)) 会剥离换行；本机只读原语验证 input 的 line A\nline B 变为 line Aline B，textarea 保留。库端／草稿不去换行，不能因此宣称现有单行控件不会损失换行；必须测多行进入编辑后修改再保存重开。
- **局部自研**：字数布局／待对齐组纯几何和既有领域的原子批量操作；不引通用时间平台、伪时间、自动对齐或新依赖。字数几何、组展开不持久化为时间或导出；许可／体积无新增依赖成本。
- 风险：父子赋时包含关系、sort_order 与实际时间一致、关联层复用 unit、未提交草稿、隐藏对象、录音引用、Unicode 分段与 textarea 光标、异步切稿／预览过期；分别由完整数据基准、事务、显示坐标与业务坐标分离和真实入口矩阵控制。

## 2. 架构与状态机

- `derived`：完整结构序列优先 sort_order；播放只接 timed 投影，但编辑／选区／插入／调序不能以 playbackUnits 为全集。布局纯函数输出 timed 卡／untimed 卡／待对齐组及索引，不写回毫秒。
- `state`：粘贴预览、完整目标 id、插入锚点、待对齐组展开、补时目标／两端预览、子段分界；按 session/manuscript/layer/revision 归属，模式不跨稿残留。
- `effect`：已有草稿 flush／IME、焦点还原、最小滚动、取消监听；所有迟到响应检查编辑版本与会话。真实未知提交不可因退出模式而当作取消，应进入现有 inspectEdit／恢复链。
- `actions`：批量建段、双端赋时、子孙清时、无时间拆分／混合合并、连续多段调序、主录音关联／解除，均走注册业务操作，一次事务／一步 undo；不让页面循环多个单段写操作。
- `routing`：当前文稿／结构层／父 id／当前文本层显式传递，关联译文不能因 Enter 新建宿主。多选采用完整同层结构集合，插入在其最后目标后；隐藏依赖与跨稿目标拒绝。
- 补时状态为 idle → choosing → preview → committing → idle；选择仅预览，确认同时写两端，成功／明确取消后恢复普通拖建，不自动推进。失败保预览，未知提交冻结目标等待查明；切稿取消未提交意图但不抹掉已提交未知状态。
- 解除时间与混合合并先预览完整子孙，确认后级联清时间；点不属于结构子段，不随此操作清时。解除主录音保留所有时间和点，与解除时间、media.delete、recordings.detach 分别区分。
- 无时间拆分通过连续子段分界决定改挂，允许 0／全部；不根据文字比例猜子段，不自动切子段。现有正文行身份／备注／录音／确信／字段／分析快照合同由既有领域叶函数承接。
- time-subdivision 的未赋时创建需同片适配当前强制父子有时间的创建校验：保留宿主／同父／说话人规则，允许未赋时文字子段；子段赋时仍先验证父已赋时，不能让 UI 开放而库端一律拒绝。
- P01 空行分段规则、P06 空正文 Enter 的输入分类要共用纯解析／判空函数，保留段内换行与普通正文粘贴语义；具体 Unicode／CRLF 归一化须在合同测试固定，不能先 trim 全文损失内容。

## 2.1 null 消费者、锚点与反馈合同

- 完整消费者清单及测试见实施计划 §4「消费者影响清单」；listUnits 同层按 sort_order，跨层分组；corpusQuery 排序与游标统一为文稿／层／sort_order／id，不能只改 ORDER BY。关联层沿宿主顺序，音频范围与播放仍只取 timed；不将 null 变成 0。
- 结构锚点是同一完整层序列中最近的前／后 timed unit（含各说话人），不是按 end_ms 重排；无前／后锚点用首／尾边界身份。调序还须同父；显示可用宽度取前结束到后开始，零或负空隙收组，不改锚点或制造时间。
- 赋时分别验证全层 start_ms 随 sort_order 非递减（允许相等）、同说话人不重叠（含均未指派）、不同说话人可合法重叠、父子／媒体范围；不能用显示空隙否决合法重叠。领域层给可读原因，DB 触发器兜底；说话人变更后重算合法性，泳道锁按既有布局合同保留，不将锁当时间顺序或自动改锁。
- 细分段 null/null 创建是有意扩展领域能力，flag=false 不封锁合法 API；旧 timed 调用与非法父／层拒绝保持。批量排序不盲用固定 1000000 偏移，先审计共享 shift／park，动态暂存区、整数与唯一性边界和失败零写入须测。
- 反馈按 [ADR-0116](../../../adr/0116-page-notices-as-toasts-with-durable-carriers.md) 及实施计划 §4 表：输入／范围错误就近内联，结果用短提示条，未知提交以常驻状态承接；确认／阻断用既有对话框，不加页顶横幅或重复弹。Pixso 现有预览／拒绝稿承接位置，反馈状态在实施前按现有提示条组件补稿并评审，未据此声称精稿全部覆盖。

## UI 精稿对照

Pixso 文件 `va44BZLBUSYRQ7KoiO3PJw`，页面「精稿」`19:6184`，分组「11 转写 · 1b-7 无录音与逐段补时 · 待评审」`148:1`。19 张状态稿已通过 MCP 读回并逐张截图检查；**用户已在本聊天确认精稿；画板名称保留原待评审字样，不能据此宣称各能力已经实现。**

| 状态 | Pixso 节点 |
| --- | --- |
| 01 建层空态／02 单行正文与既有点列表 | `148:4`／`148:701` |
| 03 多行编辑／04 粘贴预览 | `148:1430`／`148:2146` |
| 05 零空隙待对齐组／06 补时范围及手输 | `148:2927`／`148:3708` |
| 07 无时间拆分与子段分界／08 级联清时预览 | `148:4483`／`148:5239` |
| 09 混合合并时间损失／10 关联录音越界阻断 | `148:11886`／`148:12793` |
| 11 连续多选调序／12 暗色正文 | `148:13545`／`148:14414` |
| 13 文稿菜单／14 窄窗长段淡出 | `148:15761`／`148:16495` |
| 15 解除主录音确认／16 完整时间损失明细 | `148:16759`／`148:17666` |
| 17 跨锚点调序禁用／18 组收起／19 父未赋时限制 | `148:18573`／`148:19463`／`148:20335` |

- 复用组件：紧凑卡 `67:2749`／`67:2751`，按钮 `11:29237`，输入 `11:29516`、textarea `11:29545`、Modal `11:29920`、菜单 `11:29840`、Disclosure `11:29983`；混合合并沿用已确认面板 `129:66`，播放栏 `134:193`，范围预览 `81:492`。不改组件母版与原画板。
- 对照 DESIGN.md §2 颜色／§3 字体／§4 间距及现有输入按钮；颜色绑定语义变量，暗色使用既有颜色模式。常态单行紧凑卡，编辑才多行，已对齐卡不改外观。
- 保留 1b-6 备注／确信／说话人菜单调整；主录音入口位于文稿菜单及无录音空态。补时退出回普通态、组展开／收起、完整损失明细、跨锚点禁用与解除主录音确认均按状态稿及行为合同连接；静态稿不能证明悬停、键盘、取消恢复或真实事务已通过。
- 实施前 MCP 重读并按最终用户评审补稿；不通则停下。界面最多两层可见容器边框；实现截图留测试 artifact，不含真实语料入 Git。全文悬停、键盘焦点、亮暗与窄窗以真实入口 E2E 再验。

## 3. 具体落位与热点

| 文件（现有或拟建） | 职责与类别 | 规模约束 |
| --- | --- | --- |
| `src/pages/DesktopTranscriptionWorkspacePage.tsx`、`DesktopTranscriptionLane.tsx` | 现有页面／卡片壳只装配新控制器与显示数据，不加事务、批量循环和重状态机 | 本次只读各 792 行，接近 800；先提取已有纯组装／渲染职责，再接线 |
| `src/pages/desktopTranscriptionUntimedLayout.ts`（拟建） | derived：结构排序、字数几何、锚点区间、组收纳与显示映射 | 纯函数，目标 <250 行 |
| `src/pages/useDesktopUntimedDraftController.ts`（拟建） | state/actions/routing：粘贴预览、插入集合、Enter 连续建段与调序意图；实际写走业务操作 | <250 行／<10 hooks；超过按粘贴／顺序职责拆 |
| `src/pages/useDesktopAlignmentController.ts`（拟建） | state/actions/effect：补时临时模式、两端预览、解除子孙时间与会话失效 | <250 行／<10 hooks |
| `src/pages/useDesktopManuscriptMediaController.ts`（拟建） | actions/effect：主录音范围预览、关联／解除确认、异步读回 | <200 行／<8 hooks |
| `src/pages/DesktopUntimedSegmentGroup.tsx`、`DesktopUntimedPasteDialog.tsx`（拟建） | 纯渲染待对齐组／粘贴预览，复用现有控件，不持有写库流程 | 每组件 <250 行 |
| `src/components/TimelineAnnotationItem.tsx`、`transcription/TimelineDraftEditorSurface.tsx` | P05/P06 未赋时编辑多行、ref／光标／事件适配；已对齐路径不改 | 原组件复用，无新编辑平台 |
| `src/db/desktop/unitUntimed.ts`、`unitAlignment.ts`、`manuscriptMedia.ts`（拟建） | actions：批量创建／排序、赋时／子孙清时、主媒体绑定的领域校验／事务／快照 | 各目标 <300 行，按已存在领域叶函数复用 |
| `src/db/desktop/unitSplit.ts`、`unitMerge.ts`、`unitSplitTextPlan.ts` | 扩展无时间与连续子段分界；复用既有身份／依赖搬移；新增路径前提取共用叶函数 | 当前 954／691 行；不得继续堆大函数；行为不变拆分须旧回归 |
| `src/db/desktop/operationContract.ts`、`desktopCall.ts`、`editReceipts.ts`、`sessionEdit.ts`、`unitViewScope.ts` | 命名业务操作、持久回执／重放、会话内撤销帧与全影响准入；列名不暴露 UI | 先完整登记，再开放入口 |
| `src/pages/desktopTranscriptionViewHost.ts`、`src/desktop/transcriptionViewMethods.ts`、`src/pages/useDesktopProjectReadQueries.ts` | 6b 客户端冻结 payload／修订与方法分类；编辑全集保留 null 时间与顺序；读回刷新 | 新方法不能作为 unknown 方法绕过保护 |
| `src/pages/useDesktopTranscriptionSplitController.tsx`、`useDesktopTranscriptionMergeController.tsx`、`src/desktop/useDesktopDraftGuard.ts` | 接新预览及复用草稿／未知结果链，先按职责释放空间 | 当前 291／298／297 行；<300／≤12 hooks，不提高阈值、不压行 |
| `src/i18n/dictKeys.ts`、`dictionaries/en-US.ts`、`zh-CN.ts`、桌面 CSS | 新文案／语义 token；仅已确认界面局部 | 与新稿对照，复核所有旧标签 E2E |

## 4. 持久化与兼容性

nullable 列存在不等于新操作免费兼容。实施前审计 UnitCreate/预览／回执摘要／编辑帧／来源映射／exchange／格式拒旧；已提交数据及结果回执必须可持久读回；sessionEdit 撤销帧仍只在内存，不新增持久 undo 表。新增 receipt kind 按实际操作枚举（含 Enter 保存并建段）审计，不预定六种；类型扩展本身不是 schema 变更。需要格式变更时先新 ADR，schema、所有消费者、独立合同与受控副本同时交付，不写推测性迁移。
回执冻结 id 集合、目标层／父、sort_order 插入锚点、两端／分界、完整受影响后代、来源正文草稿、录音／备注版本、视图 scope 和基准；丢响应查询原 operationId，不重新创建；undo/redo 核对完整后态，不覆盖后改内容。
文稿解除媒体保留媒体行与文件、全部语段时间／点；录音关联先验证完整当前文稿（含隐藏层、子孙与点）是否越界，列问题后整次拒绝，不自动整体调时。主录音策略固定为：当前文稿存在 running 任务时整次拒绝，不中断共享媒体的其他文稿；绑定实际变化及其 undo/redo 每次递增 lifecycle_generation，绝不恢复旧代际。事务内再查任务／基准，旧候选接受凭据失效；普通正文编辑不推进代际。媒体允许列表、会话绑定和草稿守卫同片审计。

## 5. 决定、flag 与验证

沿用 [ADR-0122](../../../adr/0122-integer-milliseconds-and-optional-media.md)、[ADR-0100](../../../adr/0100-desktop-engineering-contract.md)、[ADR-0149](../../../adr/0149-text-edits-preserve-transcriber-certainty.md) 及父规格的拆合／notes／recordings 合同；新增不可逆数据语义另写 ADR，不改旧结论。拟建 desktopTranscriptionUntimedEnabled，默认 false，合并后至少自用一周另决放量，稳定一 cycle 后清理；旧 flag=false 路径必须回归。
验证按实施计划矩阵，实际入口→事务→重查；会话内 undo/redo 单独验证，最终提交状态正常关闭→重开后读回（不期待 redo 历史恢复）；全部不变量及整次拒绝后状态不变都需断言。首轮即包含完整多选、子孙、关联层和失败路径，不把“以后补 E2E”当完成。本轮已执行领域、组件、Electron 与用户项目只读副本验证；逐项结果见 tasks，不以静态设计替代运行证据。

### 2026-11-30 完整实施续接的 UI 精稿对照

本聊天用户已明确批准在独立工作树按整片规划继续实施。再次通过 Pixso MCP 读取 `148:4`（文字稿／建层空态）、`148:1430`（多行与 Enter）、`148:2146`（空行分段预览）、`148:3708`（拖选只预览）、`148:4483`（连续子段分界）、`148:5239`（整树解除时间）、`148:12793`（关联录音越界阻断）、`148:13545`（同锚点调序）的完整文字子树。页面装配将波形宿主与主文本卡按真实职责拆出，不提高 page/lane/controller 阈值。独立粘贴使用原生 textarea，正文的普通粘贴不接管；子段分界、完整损失明细、点列表与关联录音确认继续复用既有领域操作与 ModalPanel。这里记录精稿映射与正在接入的代码，实际行为和视觉验收以 tasks 的当次运行证据为准。


### 本轮实际落位与反馈

`unitUntimedCreate`／`unitNext`／`unitReorder`／`unitAlignment`／`manuscriptMedia` 各持有一个业务事务；共用 `unitOrder` 的动态安全排序暂存、`unitTimeTree` 的完整子树。页壳仅装配；波形宿主提为 `DesktopTranscriptionWaveBand`，主卡提为 `DesktopTranscriptionMainCards`；菜单、待对齐组与粘贴预览独立渲染。拆分确认的冻结回执恢复提为 `useDesktopSplitConfirmation`，避免继续挤入原 controller。

未知提交冻结原目标、子段分界和 operationId；原始回包与 inspect 都丢失时保留常驻重试入口，切稿后仍核实旧操作但不刷新或抢当前稿焦点。成功显示现有 Toast，范围错误在原表单，刷新失败明确说明已保存；无页顶横幅。真实 Electron 截图复核修正了波形预览定位，并用坐标断言兜底；CSS whitelist 只迁移原波形高度绑定的所有权，新增一处跟随时间／缩放／滚动的预览几何，不扩宽债务基线。

UI 精稿对照续核（连续子段分界 `148:4483`，本轮拆分调用链）：工作区向拆分控制器提供主层及独立文字细分层的完整编辑集合；波形仍仅用 timed 主层投影。关联正文中的光标明确携带 textLayerId、UTF-16 偏移和完整当前正文，无时间路径也遵循它，不能拿主层正文长度判断关联层光标。实际拆分仍走同一完整预览和子段分界确认，没有新增界面或改变已批准身份合同。补充事件测试及中英文细分段真实拆分／重开证据。

UI 精稿对照续核（待对齐组 `148:2927`）：有媒体但尚无已赋时锚点的层，同样可能没有足够宽度逐条显示，沿用同一个展开组。纯文字轴仍保持独立紧凑卡；分组条件显式区分是否受媒体范围限制，不将“没有锚点”误认为“没有录音”。只改变显示收纳，不写入段时间。

UI 精稿对照续核（调序拒绝 `148:18573`）：MCP 再读到「前方为已赋时语段，不能跨越锚点」。调序拒绝在原表单就近解释跨锚点／同层同父连续未赋时条件；过期预览要求取消后重新预览。沿用已有内联错误位置，不增加横幅或新弹窗，未知结果仍保持原回执核实，不用通用“请重试”掩盖不可直接重试的原因。

UI 精稿对照续核（录音挂件 `145:1`）：MCP 复核已确认的卡外操作条与键盘可达合同。完整 CI 发现窄窗口重开后「更多」菜单越界，沿用既有 ContextMenu 的 8px 视口夹取算法，提取共用几何函数；保留录音菜单原外观、操作和字典。布局阶段定位并防止聚焦滚动，窗口缩放重新定位，Escape 返回按钮。组件覆盖窄窗与缩放，真实 Electron 保留原录音全流程并断言菜单可点击。

UI 精稿对照续核（`148:1430` 多行起草）：用户手测发现编辑整行强制 200px 与 textarea 吞掉横向滚轮；保留已确认的按字数横排与文字缩放，取消固定 200px，尊重层行高，长文在原生 textarea 内纵向滚动。无录音主文字轴显示原生横向滚动条；共用滚轮判断区分横向平移与实际有溢出的纵向编辑滚动，不以 textarea 身份无条件截断。真实 Electron 断言正常行高、缩放后的横向滚动、长文纵向滚动不移轴及最后一段进入编辑。

### 无录音起步空态续核

依据用户本轮明确要求，空态同时提供导入录音与新建文字稿，沿用 `148:4` 的建稿后零层状态、既有标题确认及按钮样式。新建不是打开文件夹：无会话时先确认标题，再在默认 Documents/解语 目录分配不覆盖已有目录的新项目；已有会话直接新增文稿。原生启动接口按 operationId 冻结会话与标题，丢回包重试复用同一项目；文稿仍走已有 createText 注册事务和持久回执。取消标题不落盘，不造媒体／层／语段。成功后采用新会话并选稿，迟到结果不覆盖新 scope；默认关闭路径仍保留原导入空态。

UI 精稿对照续核（148:4）：建层完成但零语段的文稿沿用「还没有语段」语义，入口为添加第一段／粘贴多段文字，调用既有 add／paste 命令。仅尚未建层显示建层按钮；尚无文稿才显示导入／新建文字稿起步状态。本轮用户截图复现误回起步空态，修正仅改变空态分支与字典，无新增存储操作。

### 共享焦点样式补齐

2026-11-30 用户批准修复审查发现的四类遗漏。Pixso MCP 复核 `140:558`、输入组件 `11:29516` 与按钮组件集 `11:29237`，按 DESIGN.md「焦点」及 ADR-0110：原生按钮、滑条和文件选择框补 1.5px 石墨细环；文字稿／拆合等共用表单及层重命名输入补聚焦次墨边。共享规则保持低优先级，时间轴正文编辑器继续使用自身纸面外观；强制配色使用系统前景色。回归在真实 Electron 加载生产样式，覆盖亮暗、原生按钮、音量／缩放／字号滑条、附件文件选择、专用表单、层重命名与强制配色：`npm run test:e2e:desktop-project -- --grep "text and independent controls use neutral focus cues"`。

用户对第 2 项进一步明确：建层后必须展示真实空层与轨道，不用整页零语段空态代替。已移除层是否显示对录音／语段数量的依赖；存在层就展示层头和轨道，零语段提示位于轨道内，添加／粘贴沿用上方既有入口。同层首段写入后自然替换提示，不重建层身份。

### 语段内加号与统一 Header 精稿（待用户确认）

用户在逐项手测中要求将添加语段改为语段内部加号，并明确顶部保留录音语段模式 Header、放入当前批量操作。本轮只出精稿，不实施此交互。Pixso 页面 19:6184，新组 155:6198，空层 155:6202、已有语段 155:6548、交互细节 155:6903、评审近景 155:6932。原已确认稿不覆盖。

复用 19:6326 的录音 Header，右侧合入文稿／粘贴文字／调整语段顺序。空层加号位于真实轨道内，已有语段加号按用户最新要求放在文本框右侧外，间距 8px，悬停／键盘聚焦显现，28px 点击区；在语段组内预留操作位，不遮正文、不推移相邻语段。加号仍沿用当前新增确认，在当前段之后插入；空层新增第一段。未新增自动创建或其他领域语义。三个状态的截图已复核，精稿待用户确认后再实施。

精稿反馈续改：用户明确已有语段的按钮放在文本框外。155:6548／155:6903／155:6932 已同步调整：文本框右侧 8px 间距，28px 点击区，悬停与键盘聚焦均有框外状态；空层加号与统一 Header 保持。三图已复核，仍为待确认精稿，未实施。

### 已确认框外加号与统一 Header 实施

用户已明确指示落地 155:6932。顶部复用 DesktopPlaybackControls，批量操作并入原 Header，文字缩放移入底部状态区；无选段时仍显示可操作缩放。空层在真实轨道内提供常驻加号；主层与独立文字细分层采用同一个加号组件，关联文字／音频行不重复新增入口。框外点击区 28px，文本框与加号间距 8px；原始显示 span 及说话人 frame 由外壳保留，正文框内让出动作位，相邻段位置不移动，已赋时拖边仍指向原始边界。窄未赋时段进入既有展开编辑态后展示加号。

新增请求显式冻结被点击语段的 layerId／unitId，保留既有草稿离开守卫、完整视图恢复、预览基准、operationId、确认／取消／未知结果恢复。按钮 Space 沿用原生激活，不再被全局播放快捷键截走。现阶段仅有本地验证结论，不以此代替用户继续逐项手测。
