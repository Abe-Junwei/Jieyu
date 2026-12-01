---
title: 1b-7 无录音文稿与逐段补时间 requirements
doc_type: execution-spec-requirements
status: active
owner: repo
last_reviewed: 2026-11-30
source_of_truth: desktop-4ws-slice1b7-untimed-alignment-spec
---

# Requirements — 1b-7

> P01–P14 行为已在访谈确认；本文件为正式规划，Pixso 精稿已在本聊天获用户确认，；本轮已按规划实施，本地逐项证据及独立交付门见 tasks。父规格见 [1b](../desktop-4ws-slice1b-transcription-editing/requirements.md)，细节与验证见 [design](./design.md)、[实施计划](../../plans/1b-7-无录音文稿与逐段补时间-实施规划-2026-11-29.md)。

## 1. 目标与边界

在既有转写工作区完整编辑没有录音／时间的文字，逐段赋时，不编造时间，不丢正文与引用。依赖已验收的 1b-6 完整作用域、草稿／回执恢复、N 段拆合和备注／确信／说话人菜单合同（[#566](https://github.com/Abe-Junwei/Jieyu/issues/566) 已关闭，收口 [PR #665](https://github.com/Abe-Junwei/Jieyu/pull/665) 已合并）；不加入 VAD、自动对齐、ASR、导出或全项目平台，#604/#567 保持独立。

## 2. 用户场景

- 古代文献：新建无录音文稿、建转写层、粘贴或连续起草，再按文字位置拆合与调整顺序。
- 部分对齐：待对齐文字与真实时间段共存，明确选择目标、预览范围后赋时，父段先于子段。
- 资料调整：关联／解除主录音，解除时间对齐及混合合并，完整影响可预览、会话内撤销／重做；已提交状态关闭重开后读回，不承诺跨会话撤销历史。

## 3. 可测合同

- [x] P01 独立粘贴入口按空行分段，段内换行保留、不按标点；预览后整批一次事务／撤销；正文普通粘贴只改当前段。
- [x] P02 插于当前选段后；无选择追加末尾；多选按完整结构顺序最后目标之后；不替换旧段。
- [x] P03 新建无录音文稿显示现有新建转写层空态，不自动建层或段。
- [x] P04 同层按 sort_order 保留结构顺序／按字数生成展示几何，真实时间不改；空间不足／锚点零空隙收为可展开待对齐组，展开可逐条编辑、选择、补时。
- [x] P05 无录音常态单行紧凑卡，复用淡出与全文提示；编辑才多行；已对齐卡外观不改。
- [x] P06 未赋时独立转写／细分段 Enter 提交并新建下一未赋时段，Shift+Enter 段内换行，空正文 Enter 留当前；关联层不新建宿主，已赋时键位不改；IME、Esc、草稿及保存节奏沿用。
- [x] P07 明确“补时间”进入临时模式，拖选仅预览，确认同时写两端，也可手输；成功或取消恢复普通拖建，选中／焦点留当前不自动推进；先父后子，父无时间时子可写字但不可赋时。
- [x] P08 “解除时间对齐”确认目标及全部子孙影响，级联清时间，正文及其他内容保留，一步撤销。
- [x] P09 无时间父段按文字位置拆；有子段必须预览并指定一条连续分界，可全左／全右，不猜、不切开子段；现有多层正文、备注、录音、确信、字段、分析生命周期沿用。
- [x] P10 混合合并结果无时间并解除子孙时间，预览列出全部时间损失，一步撤销；其余 N 段合并身份合同保留。
- [x] P11 未赋时调序仅同一对结构顺序前后已赋时锚点间（全层起点须同序，显示空隙不作为赋时合法性条件）；多选须连续、同层同父、全未赋时、同锚点区间；整体移动保持内部顺序。
- [x] P12 当前文稿菜单／无录音空态可关联主录音；超新录音范围则整次拒绝并列问题，不自动调时；解除录音保留所有时间与点，不删媒体。无录音既有点可列表查看／编辑／删除，不新建点层。
- [x] P13 创建含粘贴／Enter 前恢复全部；涉及隐藏对象的结构操作整次阻断完整 scope；undo 恢复原事务不裁剪；保留已确认备注／确信／说话人菜单外观。
- [x] P14 不加入 VAD、自动对齐、ASR、导出或全项目平台；#604／#567、安装包与真实模型验收独立。
- [x] V02 listUnits／语料分页／读视图／标注分析保留同层结构顺序；已有 .jyt/.jym 交换往返保留 null 时间、顺序与引用，不静默丢段。
- [x] V03 主录音绑定变更及其撤销／重做单调推进生命周期代际；有运行任务整次拒绝，旧候选失效；按 ADR-0116 分配反馈和常驻恢复入口。
- [x] V01 真实入口覆盖合法／拒绝边界、多选、失败／未知提交、过期预览／切稿迟到、关闭重开；隐藏 Electron、用户项目副本和合成项目、中英／亮暗／长文／窄窗；不 force、不新增 skip。

## 4. 代码地图与准入

页面 `DesktopTranscriptionWorkspacePage`／`DesktopTranscriptionLane` 只装配；拟建 untimed、alignment、manuscript media 控制器与纯布局函数；事务落 `src/db/desktop` 并接 operationContract／desktopCall／editReceipts／sessionEdit／unitViewScope；编辑复用 TimelineDraftEditorSurface 多行分支；字典复用 src/i18n。精确落位和热点处理见 design。

## 5. 风险与依赖

沿用 [ADR-0122](../../../adr/0122-integer-milliseconds-and-optional-media.md)、[ADR-0100](../../../adr/0100-desktop-engineering-contract.md)、[ADR-0149](../../../adr/0149-text-edits-preserve-transcriber-certainty.md)。拟新增默认 false 的 desktopTranscriptionUntimedEnabled；持久 payload／回执／exchange 先审计，需升版则同批 ADR／消费者／拒旧测试，不因列已存在而免审。Pixso 不通或未确认不实施；所有能力验收完成才关 #584，按 ADR-0051 删除完成规格。
