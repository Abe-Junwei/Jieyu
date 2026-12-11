---
title: desktop-4ws-slice1b-transcription-editing tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-4ws-slice1b-transcription-editing-spec
depends_on:
  - ./requirements.md
  - ./design.md
---

# Tasks — 转写切片 1b

> 每片单独 PR：开工前在本文件补该片落位与测试并经用户确认，再实现。每片附 Electron 合成证据。2026-11-17 用户确认「v29 单独升级」。2026-11-19 重排：先毫秒和只读语段，再层与分轨，再边界与正文；同一子轨不能重叠。当前已确认的旧版行为恢复范围见 design §1／§2 与新增的 1b-2R；两个拖建入口在完整验收前保持关闭。

## 设计治理移交的实现核对（2026-11-29）

- [x] 层拖动的两处已复现视觉差异：活动侧栏行隐藏 `context__kind` 并移除占位；拖动语段复用 ADR-0139 的纸色、浅边和轻投影。只改 `desktop-transcription-workspace.css` 的拖动态规则，不改普通层列表、拖动命中或写库逻辑。
  - 实际路径：`DesktopTranscriptionWorkspacePage` → `DesktopTranscriptionSidePane` → `DesktopTranscriptionContextColumn` → `DesktopTranscriptionLayerList`；时间轴由 `timelineDragProps` 给源层组加 `is-drag-*`，共享卡片规则覆盖全部四种拖动标记。
  - Electron 用例 `layer drag reparents a transcription layer only on release` 已在修复前捕捉类型标签仍占宽、品牌浅底和 3px 输入晕；修复后同一用例通过。新增断言覆盖亮暗主题、侧栏与时间轴真实长按、普通标签保留、取消后恢复；原有松手前无写入、Esc／失焦取消与关闭重开后归属检查继续通过。截图使用合成项目，保留在测试输出，不进 git。
  - 公共 Toast（2026-11-29 用户澄清，以代码反向同步设计，不改代码）：桌面入口加载 `app-foundation.css` → `global-toast.css`，桌面壳与转写工作区使用 `ToastProvider` / `ToastStack`；当前公共规则仍为 360–480px、最低 52px、正文 15px。前景已使用 `--toast-fg`，不能把已修正的 Pixso 黑字问题直接宣称为产品同样故障。Pixso 主组件与使用稿、DESIGN.md 已按代码同步尺寸、正文层级、关闭按钮和位置；不列为代码修复项。本轮未修改公共 Toast 产品源码或重建 CSS 基线。

## 每片开工清单（动产品代码前，逐项写进该片 issue 或本文件）

0. 规范：读 design §4「必须遵守的既有规范」中本片对应条款原文，逐条写「怎么遵守」；与条款冲突的设计回用户定，不自行改规则。
1. 盘点：本片涉及的现有代码，列文件与行号（单库、宿主、页面、可复用组件）。
2. 审查：对照 ADR-0100 E06、EF-018 与本规格逐项核对现有行为；发现的问题先写成会失败的测试。
3. 结论：每项写「直接用 / 改着用 / 自己写」与理由；只有引入新做法时才补业内调研（design §1 格式）。
4. 用户确认后才实现。

## 前置（[#559](https://github.com/Abe-Junwei/Jieyu/issues/559)）

- [x] 1a 合入（[#556](https://github.com/Abe-Junwei/Jieyu/issues/556)）→ 验证：1a 退出条件
- [x] `useDesktopProjectReadController` 拆到 300 行内，删除 `rules.desktop.mjs` 中的例外 → 验证：`npm run check:architecture-guard`
- [x] 主路线图 1b 行改为指向本规格，去掉「检查器」；北极星 user_version 与代码一致 → 验证：`npm run check:docs-governance`

## 小片

- [x] 1b-0（[#560](https://github.com/Abe-Junwei/Jieyu/issues/560)）格式 v29（1b-2 又升到 v30，见 ADR-0128），按 [ADR-0122](../../../adr/0122-integer-milliseconds-and-optional-media.md) 及 2026-11-19 全量建齐决定：`startMs`／`endMs`、点的 `timeMs`、转写范围 `rangeStartMs`／`rangeEndMs`；`timeMs.ts` 唯一换算（恰半毫秒向时间轴正方向取整）；删逻辑时长和文稿映射；`media_id` 可空、`sort_order`、时间可空且开始早于结束；点必须有时刻；拆合映射不设外键；`units` 补 `skip_processing`、`confidence`、`self_certainty`；`layers` 补软删三列（`deleted_at`／`retain_until`／`reminder_shown_at`）、`modality`、轨高与显示字体列；新增 `layer_lane_locks(layer_id, speaker_id, lane_index)` 子表；`unit_texts` 关联 `attachment_files(id)` 存口译短录音；`settings.ts` 放行合并分隔符键。桌面读路径改走毫秒并读整稿多层与句段链接。格式冻结记录与旧库拒绝 → 验证：`npx vitest run src/db/desktop`（写→关→重开读回、半毫秒取整）
- [x] 1b-1 收口（[#561](https://github.com/Abe-Junwei/Jieyu/issues/561)）只读语段换成 `TimelineAnnotationItem`（文本与选中；64px 层名；不显示拖柄、不开行内输入、不挂旧层头）。波形／播放／缩放／视图菜单已在页上，本片不扩 → 验证：页面 vitest + `test:e2e:desktop-project`
- [x] 播放与选区（[#602](https://github.com/Abe-Junwei/Jieyu/issues/602)）波形空白处右键从点击处播放；点击空白处清除已选语段（离开守卫）。放大缩小仍走现有缩放条；循环选区留 1c。→ 验证：`npx vitest run src/pages/DesktopTranscriptionWorkspacePage.waveMenu.test.tsx src/pages/desktopTranscriptionEdgePointer.test.ts`
- [x] 语段样态（[#596](https://github.com/Abe-Junwei/Jieyu/issues/596)）机器转写置信度用正文颜色（ADR-0136）、跳过处理斜纹、标记为跳过处理／取消跳过（写→关→重开读回）、紧凑密度只记在本机 → 验证：`npx vitest run src/utils/segmentConfidence.test.ts src/db/desktop/unitTextLayers.test.ts src/db/desktop/modelRuns.test.ts src/pages/useDesktopLayerView.test.tsx`
- [x] 多层视图（[#598](https://github.com/Abe-Junwei/Jieyu/issues/598)）时间轴第二层、折叠轨道、层级连接线（有链接才画；开关在层列表或视图菜单）。精稿补收起的层和两层之间的连线。收口按精稿：连线只来自 `layer_links`，不另设隐藏开关；宿主折叠钮收起整组从属层（`+N`），层名菜单收成窄条，折叠只存本机 → 验证：页面 vitest（`DesktopTranscriptionWorkspacePage.selection.test.tsx`「draws a tree line only for a linked layer…」）+ 桌面流程「a linked layer sits under its host…」
- [x] 层结构（[#597](https://github.com/Abe-Junwei/Jieyu/issues/597)）上下文栏层列表与单库层写操作：新建转写层、新建翻译层、编辑层信息、按 E06 删除当前层（迁移至兼容层或 90 天软删依赖子树并进统一已删除列表）、排序、拖动层高（落 `layers` 表）。不挂旧层头。落位：`layers.ts` 读出 `lane_height` 并滤掉已删层；写操作在 `layerStructure.ts`（改名、排序、层高、迁移或软删、恢复），经 `layers.rename` / `layers.move` / `layers.setHeight` / `layers.delete` / `layers.listDeleted` / `layers.restore`。页面用 `useDesktopTranscriptionLayerController.ts`，上下文栏只渲染；不进句段撤销栈。→ 验证：`npx vitest run src/db/desktop/layerStructure.test.ts src/pages/DesktopTranscriptionWorkspacePage.selection.test.tsx`，再 `npm run test:e2e:desktop-project -- --grep "layer structure"`
  - 调研（2026-11-21）：ELAN 删层立即删标注与子层，层高只有全局偏好（[Deleting tiers](https://www.mpi.nl/tools/elan/docs/manual/Sec_Deleting_tiers.html)、[Editing preferences](https://www.mpi.nl/tools/elan/docs/manual/Sec_Editing_preferences.html)）。本仓库按 E06 更严。结论：适配。删除沿用文稿软删，层高按层写 `lane_height`，新建沿用 `layers.create`。不挂旧层头、不加依赖、不改表。
  - 落位：写操作在 `src/db/desktop/layers.ts`，经 `operationContract` 与 `desktopCall` 露出。页面由 `useDesktopTranscriptionLayerController.ts` 发调用，上下文栏只渲染。层树只认 `layer_links`，`layers.parent_id` 不动。不进 `edit_receipts` 撤销栈。
  - 列表：`listLayers`／`getLayer`／`listLayerLinks` 过滤已删层（链接任一端已删即隐去），读模型带 `laneHeight`。上下文栏按层树列出真实层名并标当前层。
  - 新建：转写层 `time-aligned`＋`transcription`，不挂宿主。翻译层 `symbolic-association`＋`translation`，首选宿主为当前转写层。名称必填；`key` 在稿内唯一，含已删层（`UNIQUE(manuscript_id, key)`）。
  - 编辑：只改名称，一次写入。类型、正字法、字体、父子关系留 #599 及以后。
  - 排序：上移／下移。根层改 `layers.sort_order`，同宿主从属层改 `layer_links.sort_order`，一次事务。
  - 层高：时间轴层行下缘拖动，松手写入正整数像素；空值用现有行高；拖动中不写库。
  - 删除：无标注无从属层则直接软删。否则确认框预览影响后二选一，一次事务。① 迁到兼容层（同 `content_type`、未删）：`unit_texts`／`unit_text_drafts` 改层；拥有 unit 的层同时改 `units.layer_id` 与 `points.layer_id`；目标层同一 unit 已有正文、或同说话人时间重叠，整次拒绝不覆盖。② 整棵从属子树一起软删：拥有的 unit、点和从属层正文随层隐去，不物理删除。`layer_lane_locks` 与 `target_type='layer'` 备注保留，随层恢复。
  - 保留与恢复：`retain_until` 为 90 天，提醒后至少 7 天（复用 `reminder_shown_at`）。软删层进现有已删除列表，可恢复；稿件已删或首选宿主仍在删除状态则拒绝恢复。单层到期清除延后，软删层随稿件清除。
  - 验证：`npx vitest run src/db/desktop/layers.test.ts`（新建、改名、排序、层高、迁移冲突拒绝、软删子树、恢复拒绝，关库重开读回）；页面 vitest（上下文栏两层、新建翻译层后时间轴多一行、删除后行消失）；`npm run typecheck`、`npm run check:architecture-guard`；`npm run test:e2e:desktop-project -- --grep "<用例名>"`（新建翻译层、拖高、删除后从已删除列表恢复）。正字法、字体、口译录音、分轨不在本片。
- [x] 口译轨（[#603](https://github.com/Abe-Junwei/Jieyu/issues/603)）口译录音、播放、删除、语音转文字。审查（2026-11-21）：短录音不挂在翻译层正文上，确认后的文字也不写入译文正文或主转写。录音放在只放录音的层，文字放在它的子文本层；#597 已有的纯文本翻译层不动，也不在那里加 `modality`。三步，仍记在 #603，不另开议题：
  - 2026-11-24 审查修复：重复异步停止幂等并释放保存锁；失败重试复用操作编号，同文件重放返回原录音；模型前后核对正文与草稿，冲突不覆盖；来源记录具体 audioFileId/audioId/audioLayerId；暂停／继续接同一录音器，累计毫秒避免反复暂停丢用时。验证包括定向 vitest 与可见 Electron 假麦克风、原生录音器、协议模拟模型的丢响应重试及并发文字场景，不作为真实 Whisper／安装包验收。
  - 现状缺口：`unit_texts.audio_file_id` 有列但无写入路径；`publishAttachment` 只挂词条（要求 `lexemeId`）；桌面页没有麦克风入口；旧 `TimelineTranslationAudioControls` 认旧版媒体对象（`MediaItemDocType`），只能参照外观，数据来源重写；`modelRuns` 接受后会新建句段，不能写已有子层，语音转文字不走它。
  - 步骤 1 Electron 麦克风验证（2026-11-21，Electron 44.10.2）：开发壳录到 `audio/webm;codecs=opus`（约 400ms、5460 字节）。`MediaRecorder.isTypeSupported`：opus、webm、mp4 为真，wav 为假，所以短录音不用 wav。未装权限回调时 `getUserMedia` 仍成功，因为本机已授权给开发用的 Electron。打包配置 `electron-builder.yml` 还没有 `NSMicrophoneUsageDescription`，步骤 2 要给解语包补上，否则安装包弹不出麦克风。桌面 Whisper 只收 wav-pcm16、16kHz、单声道，转码留在步骤 3。
  - 步骤 2 录音存取：只登记文件的发布（不挂词条）、`attachAudio`／`detachAudio`、播放、删除。一次只建一对：语音转写是 `content_type=transcription`、`modality=audio` 的录音层，加上它自己的子文本层（`content_type=transcription`、`modality=text`）；口译另一次再建 `content_type=translation`、`modality=audio` 的录音层，加上它自己的子文本层（`content_type=translation`、`modality=text`）。同一个语段转写层下每类只建一次。新增页面控制器 `useDesktopTranscriptionOralController.ts`（计划见 design.md）。验证：单库 vitest（写→关→重开读回；删除后文件引用清理，见 ADR-0095）、页面 vitest、`npm run typecheck`、`npm run check:architecture-guard`、`npm run test:e2e:desktop-project -- --grep "<用例名>"`。
  - 步骤 3 语音转文字：子层草稿、确认后才写入子层正文并记下模型，不走 `modelRuns`。模型来源写在草稿行上（user_version 33，ADR-0137），关掉再开后保存仍写入；之后再手改正文则清掉来源。本机 Whisper；没有已授权的本机模型就停止，不改走云端。切项目或关闭时取消未完成的转写，不把结果写入。确认沿用已有正文草稿，不另做候选界面。验证：单库 vitest（草稿、拒绝已有草稿、保存后带来源、放弃后不带来源、无模型不写、重启后保存仍带来源、手改后来源消失）+ `oralClipWav` + `npm run typecheck`。
  - 精稿：Pixso 已有 `OralAudio`（`67:2782`）、`OralAudioPlaying`（`69:11999`）、`OralRecord`（`69:12016`），只覆盖录音控件。确认候选不新做界面，转写结果进已有正文草稿。
  - 开工前：步骤 1 结果出来后，在本条补落位与测试并经用户确认。
  - 证据（2026-11-22）：`npm run test:e2e:desktop-project -- --grep "oral clip records"` 1 passed。假麦克风录音、播放、本机模型转写成子层草稿；关掉重开后草稿还在；删除后 `unit_texts.audio_file_id` 与 `attachment_files` 都是 0。
  - #603点击收尾（2026-11-22）：窄卡片按钮保持24px，按钮高于拖柄、控件空白不遮邻卡；`oral clip records` 已改用正常鼠标点击覆盖开始/停止/播放/转写/删除并通过，重开读回草稿、删除清理通过。使用假麦克风与本机协议模拟模型，不作为真实Whisper准确率或安装包验收；配置记忆/长录音归5a，下载/随包/服务与云归第二程#285。
  - 导入录音只建稿件。没有层时，时间轴说明原因并只提供「新建转写层」（DESIGN.md「反馈与阻断」）。
- [x] 层依附关系（[#634](https://github.com/Abe-Junwei/Jieyu/issues/634)）给已有的关联层改宿主：宿主组、首选宿主、链接类型。补 #597 盘点漏掉的旧版「编辑元信息」宿主部分。不改层类型、不改 `layers.parent_id`、不挂旧 popover。证据（2026-11-21）：`npx vitest run src/db/desktop/layerHosts.test.ts src/db/desktop/layerStructure.test.ts src/db/desktop/operationContract.test.ts` 通过（含一种链接类型写到全部宿主链接）；页面 `DesktopTranscriptionLayerHostsDialog.test.tsx`、`DesktopTranscriptionContextColumn.test.tsx` 通过；`npm run typecheck`、`check:architecture-guard`、`check:docs-governance` 通过；`npm run test:e2e:desktop-project -- --grep "layer hosts"` 1 passed。精稿 `88:471` 已对照，帧名已去掉「（待审）」。类型名沿用已有枚举（直译／意译／逐字／教学），不用方案草稿里的「直接／直译」。
  - 旧代码审查（2026-11-21）：入口是 `LayerActionPopoverEditMetadataTranslationStructureSection.tsx`，校验在 `useLayerActionPopoverHandleSaveMetadata.ts`，写入在 `useTranscriptionLayerMetadataController.ts`，环检测在 `LayerConstraintService.detectParentCycle`。写入时宿主整组替换：去重，只收转写层；首选宿主不在组里时回落到第一个；整层用一种链接类型，缺省沿用原首选链接的类型。层、链接与 tier 在一个事务里写入。旧版改宿主不检查已有正文，拆掉宿主后正文会失联。
  - 落位：沿用上面的规则，重写成 SQLite 写操作，不引入旧版 Dexie 类型。新文件 `src/db/desktop/layerHosts.ts`，因为 `layerStructure.ts` 已有 604 行。`createLayer` 里的 `insertHostLinks` 移到这个文件共用。操作有两个：`layers.previewHosts`（只读）和 `layers.setHosts`（一个事务），都经 `operationContract`／`desktopCall`／`client` 露出。页面由 `useDesktopTranscriptionLayerController.ts` 发调用。上下文栏层菜单加「依附关系…」，弹出 `ModalPanel`，含宿主多选、首选宿主、链接类型和影响预览。不进 `edit_receipts` 撤销栈。
  - 范围：只处理 `symbolic-association` 层（翻译层，以及符号关联的转写层）。`time-subdivision` 层的句段必须落在宿主句段内，改宿主会破坏这个约束，本片不放开。
  - 校验：宿主至少 1 个。宿主必须是同稿、未删的转写层，且不是本层或本层的后代：沿 `layer_links` 查环，库里没有防环触发器。首选宿主必须在组内。链接类型取 `direct`／`free`／`literal`／`pedagogical` 之一。指向已删宿主的旧链接保持不动。
  - 有损拒绝（E06）：要拆掉的宿主上如果还有本层的正文（`unit_texts`）或草稿（`unit_text_drafts`），整次拒绝。预览列出各宿主的条数，并提示先清空，或另建新层迁移。库里的正文触发器只挡写入，不挡拆链接，所以这条检查必须在 `setHosts` 里做。新增宿主和只换首选宿主是无损的，直接提交。
  - 排序：首选宿主变了，本层追加到新宿主的从属层末尾（`MAX(sort_order)+1`）。首选宿主不变，保留原 `sort_order`。
  - 验证：`npx vitest run src/db/desktop/layerHosts.test.ts`，覆盖以下情况，每项都关库重开读回：
    - 加宿主后新宿主的句段出现在本层；
    - 换首选宿主后时间轴改挂到新宿主下；
    - 拆有正文的宿主被拒，库里不变；
    - 成环被拒；
    - 非转写层不能当宿主。
      页面 vitest：改首选宿主后层树换位。再跑 `npm run typecheck`、`npm run check:architecture-guard`，以及 `npm run test:e2e:desktop-project -- --grep "layer hosts"`。开工前先用 Pixso 读精稿，在 design 里补「UI 精稿对照」。
- [x] 拖层改归属（issue 待开，不进 #599，不改 #603）侧栏层头和时间轴层头拖拽改宿主；波形轨道仍是语段时间。上下按钮留着。落到转写层头：一条首选宿主链接，排在该宿主最后，不改 `layers.parent_id`。这条链接只改层树位置，不借用宿主的语段。落到翻译层头：仅同一宿主时，上半排到该行之前、下半排到之后，否则拒绝。菜单「回到顶层」和顶部接收区都排到根列表最前。只有一个宿主的翻译层落到转写层头，换成这一个。已有多个宿主的翻译层落到转写层头拒绝，不弹确认，改走宿主弹窗。根缝和 `layers.clearHosts` 只给 `time-aligned` 转写层。翻译层落根缝拒绝，菜单没有「回到顶层」。被拿掉的宿主仍有该层正文或草稿则整次拒绝。类型不弹选择，已有类型带走，没有则 `direct`。宿主弹窗仍只给 `symbolic-association`，且仍要求至少一个宿主。`time-subdivision` 仍拒绝。自己、后代、别的稿、已删层沿用现有拒绝。不进 `edit_receipts`，与 `layers.setHosts` 一样清空句段撤销栈。拖动中不写库；失败、Esc 或指针取消时行回到原位，库不变。
  - 调研：见 design §1「拖层改归属」。结论：适配。指针手势沿用本页，不引入拖拽库，不做 `role="application"` 键盘拖拽。
  - 落位：纯函数 `src/pages/desktopTranscriptionLayerDrop.ts`。写操作仍在 `src/db/desktop/layerHosts.ts`：`setHosts` 的从属层放宽到 `time-aligned`＋`transcription`；`layers.clearHosts` 只接受这类转写层（正文检查相同，根上的 `sort_order` 按缝插入），翻译层调用直接拒绝。同宿主改顺序一次事务改 `layer_links.sort_order` 或根上的 `layers.sort_order`，不连按 `layers.move`。页面用新的 `useDesktopTranscriptionLayerDragController.ts`，`DesktopTranscriptionWorkspacePage.tsx` 只装配。侧栏与时间轴层头起拖，轨道上的 `onPointerDown` 不动。两个面不跨面落下。视觉按 design「拖层改归属视觉」。文案走 `dictKeys` 与 zh-CN、en-US。
  - 验证：`npx vitest run src/db/desktop/layerHosts.test.ts src/pages/desktopTranscriptionLayerDrop.test.ts`。库端关库重开：转写层挂上后仍在目标下，且该层 unit 的 id 与时间与挂之前相同；向该层保存正文仍落在自己的 unit，宿主 unit 的正文条数不变（若路径会误写，则该写入被拒且库不变）；有正文则拒绝且库不变；只有转写层能清空宿主并回到根；翻译层清空或落根缝被拒且链接还在；多个宿主的翻译层落到转写层头被拒且链接还在；细分层仍拒绝。页面：拖动过程中不调用写接口；失败、Esc、指针取消后行回到原位且库不变；菜单「挂到当前转写层」后层树换位；「回到顶层」只对转写层出现。再跑 `npm run typecheck`、`npm run check:architecture-guard`、`npm run check:docs-governance`，以及 `npm run test:e2e:desktop-project -- --grep "layer drag"`。精稿 `90:1` / `91:141` 已审，帧名已去掉「（待审）」。页面已按该稿接上拖层。
  - 进度（2026-11-21）：写路径、投放函数和页面手势已落地。`npx vitest run src/db/desktop/layerHosts.test.ts src/pages/desktopTranscriptionLayerDrop.test.ts src/pages/useDesktopTranscriptionLayerDragController.test.tsx src/pages/DesktopTranscriptionLayerList.test.tsx src/db/desktop/operationContract.test.ts` 通过；`npm run typecheck`、`npm run check:architecture-guard` 通过。`npm run test:e2e:desktop-project -- --grep "layer drag"` 1 passed：松手前不写库，松手后转写层挂到目标宿主，关掉再开链接还在；翻译层菜单没有「回到顶层」，转写层可以回到顶层且翻译层的宿主链接不动。
- [x] 层显示样式（[#599](https://github.com/Abe-Junwei/Jieyu/issues/599)）时间轴层头用「1 · 层头悬停与行缝」（精稿 `101:7498`）：纸面，层名列右缘的分界线在导入音频后通到舞台底，没导入音频和层头折叠时不画；选中层名 14px 半粗，其余 13px 中黑；悬停、按下只铺浅墨；同一组的层之间不画底缝。不挂旧名牌。不挂 `TimelineLaneHeader`。字体族（预设、本地字体搜索与覆盖）、字号、粗体、斜体、重置，以及层高与字号互算。不把 `ProjectOrthography` 断言成 `OrthographyDocType`，无语言层与指定书写体系按 design 的回退。正字法写入 `layers.orthography_id`，且必须属于该层语言，否则整次拒绝、原值不变。不提供、不保存字体颜色。字号、粗体、斜体需要新列并升 `user_version`，另写 ADR，不改 ADR-0126 正文。→ 验证：单库 vitest（写→关→重开读回；错配正字法被拒且原值未变；无语言层；拖层高改字号；改字号改层高；重置；颜色不落库）与页面 vitest
- [x] 分轨与单段指派（[#600](https://github.com/Abe-Junwei/Jieyu/issues/600)）见 design §1「分轨与指派」与 2026-11-22 用户决定。布局 `single`／`auto`／`one-per-speaker` 按稿加层存本机，切换布局不写锁。锁进 `layer_lane_locks`，一次事务先删后写；重复行号或 `speakers` 中无此人则整次拒绝，不查稿件归属。单轨默认一行，重叠时轮换并在层头计数；用户可手动临时展开一组重叠句，收起保留当前前景正文；自动分轨只在重叠处拆行；一人一轨每人固定一行，派生行号不入库。冲突用提示条说明，不写在层上；解开时只删这些说话人的锁。折叠临时展开不持久化。句段右键只指派这一张卡或清除，最近 3 人按本稿句段的最晚 `updated_at`（含正文更新）排序，其余按名字；复用 session edit `assign` 的撤销链路并支持清除。卡片显示名字，`speakerId` 从现有读模型补传到层行。去掉只读页「指派给列出的全部句段」。新建、批量、目录筛选与上下文栏指派留 #566。同层同说话人重叠仍由触发器整次拒绝。不挂 `TimelineLaneHeader`，不接 `useTrackDisplayController`。层控制器已 286 行，锁与布局用 `useDesktopTranscriptionLaneController.ts`，写锁用 `layerLaneLocks.ts`。精稿已在精稿页：自动分轨 `103:1`、一人一轨 `103:469`、单轨重叠 `103:937`、分轨冲突 `103:1405`、说话人菜单 `103:1873`。对照见 design「#600 分轨与说话人」。→ 验证：单库 vitest（锁写→关→重开；重复行号与不存在的说话人拒绝且原表不变；清除后重开；指派与清除可撤销；指派造成重叠则整次拒绝）+ 页面 vitest（三档布局、轮换、冲突标记、菜单最近 3 人、卡片名字）+ `npm run test:e2e:desktop-project -- --grep "speaker lanes"`
  - 进度（2026-11-22）：锁、清除、三档布局、冲突提示条、单卡指派和卡片名字已接上。`npx vitest run src/db/desktop/layerLaneLocks.test.ts src/db/desktop/speakerAssign.test.ts src/pages/desktopSpeakerLanes.test.ts src/pages/DesktopTranscriptionLayerRows.lanes.test.tsx src/utils/speakerLayerLayout.test.ts src/db/desktop/operationContract.test.ts` 通过；`npm run typecheck`、`npm run check:architecture-guard` 通过。`npm run test:e2e:desktop-project -- --grep "speaker lanes"` 1 passed：自动分轨后两张卡分行并显示名字，关掉再开锁还在。
- [x] 1b-2（[#562](https://github.com/Abe-Junwei/Jieyu/issues/562)）边界：默认单边、Shift 联动、吸附、键盘微调、拖动预览、非法回退、同层同说话人（同一子轨）重叠／媒体范围拦截、撤销重做；新建与删除单段（复用 `createUnit`／`deleteUnitTree`）；时间码框半成品按 E02 存草稿、不回退。选中拖柄精稿已有，不另补。写入已落：`unitEdges.ts`、`unit_time_drafts`（user_version 30，ADR-0128）、按稿件撤销和重做。页面已接：选中拖柄、拖动预览、吸附提示、时间码草稿、共用边界、删除确认。→ 验证：页面 vitest 已过。收口补齐（[ADR-0129](../../../adr/0129-edit-receipts-and-undo-guard.md)，user_version 31）：编辑回执 `edit_receipts`（E01，回复丢失先查再按同一 id 重发一次）、撤销遇后续修改留栈并可显式放弃（E04）、时间码草稿基准冲突并排显示与按新时间重验（E02）、改时间不失效任何对象的守护测试（E03）、`E` 切换当前边界、波形上拖动新建、库端删除预览与 `ModalPanel` 确认。`modelRuns.test.ts` 里越出 8 秒媒体的新建段已改到 2–3 秒，`npx vitest run src/db/desktop/modelRuns.test.ts` 9 passed。`npm run test:e2e:desktop-project` 15 passed、3 skipped；其中 `transcription edge writes survive close and reopen` 经 Electron 写入共用边界、单边、新建、时间码草稿、删除并查询新建回执，关闭后重开读回，删除回执重开后仍为已提交。选段加空格播放不作为本项写入证据。现已整合到 `feat/desktop-shell-rail`，以集成构建验证结果为准；#562 已于 2026-11-20 关闭。E03 决定（2026-11-20）：库里没有依赖语段时间的对象，改时间不标待复核，保留 ADR-0129 第 6 条与 `schema.test.ts` 守护，将来出现此类对象时同一次改动接失效。#614 补测：细分卡方向键与时间码框、拖父段边界时的子段跟随提示均有 e2e，删除预览的关联层文本数有库端测试。波形区拖语段边界已补（#614）：主行选中卡的波形段左右缘出把手（单边，Shift 联动共用边界，Alt 关吸附）、顶部抓条整段平移并带走子段（`units.moveUnit`，一次事务、一步撤销，越出媒体、父段或同说话人相邻段被拒）；e2e `waveform handles resize…` 通过。调研结论：ELAN／Audacity 均以边缘把手加整体拖动，wavesurfer RegionsPlugin 的交互在桌面端关闭（`regionsInteractive: false`），故沿用旧版把手外观、自绘覆盖层复用现有边界控制器。平移时子段不做实时预览，松手后随动。选中段的整个波形区也可拖动平移；在已选中的段内再点一下，播放头落到点击位置；框选多个段时全部高亮（首段为主段，边界与键盘仍只作用于主段）
- [x] 行内正文（[#601](https://github.com/Abe-Junwei/Jieyu/issues/601)）选中后再点进入正文：光标、失焦保存、Esc 还原并退出；空正文留草稿。确信度不在本片改。→ 验证：页面 vitest 14 passed（2026-11-19 补输入法组字结束保存用例后）；`npm run test:e2e:desktop-project` 14 passed、3 skipped（转写页选段并空格播放通过）
- [x] 1b-2R（恢复旧版跨层拖建与正文投影；新开工切片；PR [#609](https://github.com/Abe-Junwei/Jieyu/pull/609)）：
  - 格式：user_version 31 → 32；`unit_texts` 按 `(unit_id, layer_id)` 唯一，显式 `layer_links` 支持一个文本层链接多个宿主层及 preferred host；`unit_text_drafts`、编辑回执和撤销身份按 `(unit_id, layer_id)` 隔离。严格拒绝非 v32 格式、不迁移。
  - 读写：一个时间 unit 共享时间／说话人；关联文本层读取同一 unit，只读自身 layer 的正文；缺正文行显示空白并可编辑，首次非空保存才建记录；保存、flush、离开守卫、retry 与 undo 全链路不得跨层覆盖。读取、导入导出和清理路径覆盖层身份。
  - 路由：适配 `useLasso`、`createUnitFromSelectionRouted`、`resolveSegmentTimelineSourceLayer` 与旧版投影匹配；波形以活动文本层为目标、无指定时默认转写层；符号层按旧宿主路由，时间细分完整包含于父段并继承 speaker，独立边界层只在自身为目标时建段；文本轨按光标所在 speaker lane 创建。
  - 手势：空白处开始，拖过已有语段进入选择；只有无命中空白拖动创建；最短 50ms，不影响既有 10ms 边界编辑；同 speaker 不重叠，异 speaker 可重叠；波形与文本轨共用一套路由和库端校验。删除仍列出下级并确认。
  - 视图：多层卡片共用 unit 时间／speaker，正文按层显示；空白可编辑但不落空记录；折叠层保留名称与段数；连接线只根据显式 layer link 显示。按 Pixso `19:6187`、`67:2846`、`19:12433` 对齐标准态、收起与连线、多选态。
  - 落位：v32 schema、`layers.ts`／`units.ts`／`textSave.ts` 与 project read/exchange/purge；纯路由和创建 controller 分离；页面只装配，`useDesktopDraftGuard.ts` 不超过 300 行；不得改其他会话的 token、设计资产或转写工作区 CSS。
  - 验证：定向单元测试覆盖多宿主 preferred/fallback、时间细分越界拒绝、拖过已有段转选择、按 speaker overlap、空投影首次保存、同 unit 双 layer 草稿／正文／回执互不覆盖；数据库写入后关闭重开读回。再跑 `npm run typecheck`、相关 `vitest`、`npm run check:architecture-guard`、`npm run check:docs-governance`、`npm run test:e2e:desktop-project`；若改共享旧组件 props，再跑 `npm run test:e2e:chromium`。
  - 安全门禁：波形和文本轨创建入口仅在上述单库读回与 Electron 流程均通过后一起开放；未完成时保持关闭，其他编辑不受影响。
  - 进度（2026-11-20）：格式、读写、路由、手势与多层行已落地，两个拖建入口已开放。证据：`npm run typecheck` 通过；相关 vitest 458 通过／1 跳过；`check:architecture-guard`、`check:docs-governance`、`check:desktop-format-freeze` 通过；`npm run test:e2e:desktop-project` 17 通过（含「波形与关联层行拖建、正文按层保存」真实手势用例）。层树落地（2026-11-20）：层名列 148px 的缩进（三级）／连线／圆点、非首选宿主虚线侧轨与节点悬停提示、宿主组收起、单层收起为窄条、层头折叠（`desktopTranscriptionLayerTree.ts`、`useDesktopLayerView.ts`；本机视图偏好），页面与 hook vitest 覆盖。移出本片（2026-11-20）：关联层行卡边缘拖动与菜单 → [#611](https://github.com/Abe-Junwei/Jieyu/issues/611)（2026-11-21 已在 #611 分支落地：把手、右键菜单、子段随动及实时提示、细分卡右键菜单与方向键／时间码框）；多选态（`19:12433`）→ #566；speaker lane → #600；拆分／合并时关联层正文 → #563／#564。
- [x] 1b-3（[#563](https://github.com/Abe-Junwei/Jieyu/issues/563)）拆分：时间切点 + 文字位置、双新 id 与映射、跨切点分析待复核、回执与整步撤销。调研（2026-11-22）：Praat 按文本光标分正文，ELAN 在指定时刻拆开；身份、引用和撤销只按 ADR-0122 第 10 条与 E06，不沿用二者的左段旧 id，也不把 ELAN 正中拆的「两边同一原文」写进来。结论：适配。不新增依赖，不升 `user_version`。不调用 `deleteUnitTree`（它会清掉候选、批次、采纳、草稿和文本回执，也不处理没有外键的 `parent_unit_id`）。
  - 写入顺序：先把旧行 `start_ms`／`end_ms` 同时置空（两端皆空符合 CHECK；`units_same_speaker_no_overlap_insert` 与 `units_aligned_order_insert` 在起点为空时不检查）。旧行还占着 `UNIQUE(layer_id, sort_order)`，先把它的 `sort_order` 挪到层尾，再插入新左、新右。然后搬依赖，最后删旧行。撤销反过来：先把两条新段的时间置空并挪开 `sort_order`，插回旧行，依赖指回旧 id，再删新段。
  - 新行的列：`layer_id`、`speaker_id`、`parent_unit_id`、`skip_processing`、`self_certainty` 两侧都复制。`confidence` 两侧清空（它是原区间的模型分，切开后两侧都不是被打分的那段）。`analysis_generation` 与 `graph_fingerprint` 跟着图：图留在左段时只写左段，右段是 `0` 和空指纹；图卸下时两侧都是 `0` 和空指纹，原值在快照里。
  - 正文：只有发起拆分的那一层按切点切开。该层左段沿用原 `unit_texts.id`，只改 `unit_id` 和正文；右段用新 id。切点在 0、左段正文为空时不留空行，原正文行 id 改挂新右段。切点在末尾时右段不建行。录音条目全部完整留在左段、顺序不变、不裁切不复制；切点在 0 时另建左侧空载体，原正文行及其备注仍去右段。拆分后仅有录音时提示条数。撤销校验条目、归属、文件与顺序，后续录音变化则拒绝。其它层（含翻译层）整段留在左段。
  - 备注：锚在整段上的改到新左段。锚在正文行上的跟着该 `unit_texts.id`（因此切点在 0 时跟去右段）。锚在词或语素上的：图保留时保持 `active` 并改到新左段；图卸下时标 `detached`，id 保留，`unit_id` 改到新左段。锚在分析节点上的同样：图保留则跟着图走，图卸下则标 `detached`。
  - 图：能不能留，看本段自己那层 `role = 'transcription'` 的正文（`analysisCandidates.ts` 的 `MATERIAL`），不看发起拆分的层。从翻译层拆时转写正文整段在左，图可以留。拆完后该转写正文等于 `graph.text`，且这一层没有分到右段，整图、词、语素、结构边改挂新左段，id 不变。否则不把旧图写入左段的 `analysis_graph_json`（`validateAnalysisGraphPayload` 要求 `graph.text` 等于段正文）。新左段插入后，用拆前捕获的材料写 `review-snapshot`，再按改正文的现成路径卸下投影。没有图就不写快照。词没有句内字符位置，不按 `token_index` 猜到右段。按位置保留分析不补进本片，挂在切片 2（[#622](https://github.com/Abe-Junwei/Jieyu/issues/622)，[调研](../../../execution/plans/标注分析图位置与投影-业内调研-2026-11-23.md)）。
  - 子段：终点 `<=` 切点的归左，起点 `>=` 切点的归右，只改 `parent_unit_id`。跨切点的按本片递归成双新 id，没有光标，正文整段留在它自己的新左段；切点离它任一端不足 10 毫秒则整次拒绝。子树里有无时间的段也整次拒绝。
  - 草稿与回执：预览字符串依次取未提交缓冲、该层草稿、正式正文。确认时重读；基准变了就冲突，不写。发起层草稿被消费。其它层草稿整行到左段。`base_body` 已和正式正文不一致，或时间草稿的 `base_ms` 对不上要去的那一端，整次拒绝。对得上的起点草稿到新左段，终点草稿到新右段。`text_save_receipts` 只把 `unit_id` 改到新左段。`units.split` 增加 `operationId` 与切点载荷，走 `withEditReceipt`；`EditReceiptKind` 与 `EDIT_METHODS` 同时加上 `split`。同一 id、同一摘要返回已存的左右 id。
  - 撤销与重做：撤销载荷记下左右 id 和拆前行。重做沿用这对 id，映射仍用原来那次的 `operation_id`，不再 `randomUUID`。过期判断沿用 `splitStillAfter` 的集合比对，范围是两条新段加上它们的依赖（正文、说话人、时间、草稿、备注、分析、录音条目，以及以它们为父的子段）。多了或少了都拒绝。
  - 落位：`src/db/desktop/unitSplit.ts`（从 `unitSpan.ts` 拆出；合并留到 1b-4）。页面用 `useDesktopTranscriptionSplitController.ts`，只装配。入口是句段菜单和已有的 `splitSegment`。时间用段内播放头，距边不足 10 毫秒只提示。能拆则直接写，不弹预览。正文为空时同样提示距边不足 10 毫秒。未保存的正文先写入该层草稿再拆。
  - 验证：`npx vitest run src/db/desktop/unitSplit.test.ts`（现有「右边正文等于整段」的断言改成按切点切开；关库重开）。覆盖触发器顺序、切点在 0 时正文行 id 跟去右段、翻译层发起时图仍在、回执丢失重试不产生第二对 id、草稿冲突不写、跨切点子段递归、重做沿用原 id、新段上加了备注或改了说话人则撤销拒绝。再跑 `npm run typecheck`、`npm run check:architecture-guard`，以及 `npm run test:e2e:desktop-project -- --grep "split unit"`。
- [x] 1b-4（[#564](https://github.com/Abe-Junwei/Jieyu/issues/564)）合并（2026-11-23 约定）：同稿同层同说话人、时间上紧邻的两段（中间可有空隙，也可夹着别的说话人，不能夹着同层同说话人的第三段）。均未指定说话人视作同说话人。新段新 id，两段旧 id 删除，旧→新记在这次编辑回执里，一步撤销。多段合并留 #566，一有一无或两段都没有时间留 #584。不升表以外的行为不改 `user_version`。录音多条升到 35 并另写 ADR，不迁移。34 版项目打不开，也不能先导出再导入。只读页 `DesktopProjectReadPage` 的合并这片删掉。
  - 入口：选中一段时，句段菜单和 ⌘M 都跟后一个相邻段合并。没有后一个就不可用。确认框始终出现。有空隙才显示长度，有备注才显示条数，录音超过 5 条才显示丢弃勾选；都没有时只留标题和操作。正文固定以一个空格连接，不提供分隔符输入。确认时固定提交这个空格，不读取已存的 `mergeSeparator`。取消不写库。
  - 下级：只改 `parent_unit_id`，时间和正文不动，不编造时间。没时间的下级保留，不因此拒绝。改挂后同层同说话人重叠，或有时间的下级落到新区间之外，整次拒绝。两侧 `parent_unit_id` 不同也拒绝。下级自己的时间草稿不动。新段占较早那段的 `sort_order`，同层后面的序号减一，不留空号。
  - 正文：每一层按时间先左后右。两侧都有正文才插入一个空格（不提供分隔符输入）。只有一侧有就原样带走。拼接用打开确认框时冻结的可见正文：未提交输入优先，否则草稿，否则正式正文。两侧正文都空时不写正文内容；这一层还留着录音，或有备注锚在任一侧的 `unit_texts.id` 上，就保留载体行，正文为空。没有任何载体需求才不建行。`units.ts` 把正文存成空串、`analysisRestore.ts` 撤销分析要删正文行时，同样遵守：行上还有录音就留行，只把正文写成空。新行沿用仍要留下的那一行的 id；两侧都要留下时沿用较早那段的行 id，较晚那段的行 id 只记在映射里。拼出来的正文清掉来源；原样带走的保留来源。写完后这些层的正文草稿被消费，新段不留正文草稿。
  - 时间草稿：被合并的这两段有未提交时间草稿就整次拒绝。区间只用已保存的起止，结果盖住空隙。
  - 分析：只有一侧有图，且合并后的转写正文仍等于 `graph.text`，整图留在新段、id 不变。不能留成有效分析的活动图，先用现有 `readAnalysisMaterial` 捕获原文、图、投影、词典链接和备注，再各自写成复核快照挂到新段，然后才 `clearAnalysisProjection`。已有复核快照只改挂，不删。不拼图，不因此拒绝。待确认建议全部改挂后标为已拒绝。两侧都有活动图、且都没有历史快照时，合并后必须有两份新快照，活动投影里不再留这两份图的词和语素。
  - 自定义字段：JSON 相同留一份，只有一侧有就带走，不同则整次拒绝。新段过不了必填校验也整次回滚。
  - 备注：锚在句段或正文上的改挂，内容不拼接。锚在词、语素或分析节点上的，图留下仍有效，图卸下标脱离。有备注时确认框只显示条数，没有则不显示。不因此拒绝。
  - 标记：模型置信度清空。跳过处理任一侧跳过则新段跳过。自我确信度两侧相同才留下，否则清空。都不因此拒绝。
  - 确认基准：打开确认框时固定两段 id 和每条录音的条目 id，并冻结当时的未提交编辑器文字。之后再打字，框失效，页面先刷新预览，不得把过期文字提交。事务内重算数据库基准，不把文稿 `generation` 当作基准。基准覆盖说话人、起止、父段、邻接、下级的 id 与时间与正文、各层正式正文与草稿、字段、分析指纹、录音条目 id 与顺序、丢弃勾选。任一项变了就整次拒绝并刷新预览。
  - 录音格式：`user_version` 35 的新库用 `unit_text_audios`。归属键是 `unit_text_id`，外键 `ON DELETE CASCADE`。每条有稳定 `id`，`file_id` 指向 `attachment_files`，`position` 从 1 到 5，同一行的 `position` 唯一，同一行同一文件不重复。超过 5 条由写入拒绝，不靠界面单独守。删掉一条后先把剩下的 `position` 写成临时序号，再重排成连续的 1..n。两侧引用同一个 `file_id` 时只留较早那段的那一条，算 1 条。`unit_texts` 不再有 `audio_file_id`。不写迁移器。ADR 写明 34 版项目打不开，也不能靠导出再导入过渡。同一改动必须改完这些消费者，不能只改合并写入：`recordingClips.ts` 的写入、删除、列表、播放和转写读取；`attachments.ts` 的引用计数；`unitSpan.ts` 的语段删除与恢复（层删除走这里）；`unitSplit.ts` 拆分时录音跟着原正文行，撤销快照改记录音条目，恢复时按原 id 插回再 `retainReferencedAttachment`；`RemovedUnit` 同样改记录音条目；`units.ts` 与 `analysisRestore.ts` 的留行；`manuscriptPurge.ts` 真删正文行之前先记下 `file_id`；`projectExchange.ts` 的单稿过滤按 `unit_text_id` 留下属于导出正文行的录音。分析复核快照不保存录音。
  - 录音清理：从行上拿掉的录音可以标 `cleanup_pending`，但会话撤销或重做账本里还出现的 `file_id` 仍算引用。`finishAttachmentCleanup` 在账本还握着该文件时不得把它送进回收站。删掉带录音的句段后，在另一行卸下同一个文件，也不得把这份文件送进回收站；撤销删除后仍能读到它。统一扫描 `cleanup_pending` 的时机只有三处：`expireSessionEdit` 之后、打开项目时、清空重做栈之后。账本还握着的跳过。撤销账本仍只在内存里；崩溃后账本消失，下次打开项目时扫描清理，不为此把撤销写入项目库。顺序是较早那段的原顺序，然后才是后一段。不超过 5 条全留，超过 5 条先勾选丢掉哪些。只有一条时不显示条数和播放列表。两条及以上显示「第 i 条，还剩 n 条」，列表只换当前条，播放按钮只播当前条。列表里可以只删当前条；删掉后当前改为下一条，没有下一条就改为上一条。删光回到没有录音。删整段口译清掉这一行全部，仍受上面的账本约束。录音按钮仍只在这一行没有录音时录一条。
  - 撤销与重做：快照记下两个旧身份的整行、各层正文行 id 与正文、草稿、下级、分析、备注、字段、录音条目与文件、排序，以及新段 id。恢复次序：后态对不上就拒绝且不写；对得上则先挪开新段的时间与 `sort_order`，按原 id 插回两段旧行，依赖指回旧 id，再删新段。重做沿用同一个新段 id 和同一次 `operation_id`，不再 `randomUUID`。同一回执、同一摘要只返回已存结果，不第二次压栈。后态指纹覆盖撤销会删掉的内容：正文、录音条目与顺序、下级内容和关联层草稿，以及备注、自定义字段、分析、复核快照、词、语素、关联、批次和保存回执。这些在合并后又变了，撤销必须拒绝且不写。
  - 实施顺序：四步，前一步的验证通过才做下一步。① 格式 35：ADR、`schema.ts`、`formatFreeze.record.json` 与录音格式列出的消费者同一次改完，包括空正文留行、拆分与 `RemovedUnit` 的录音条目、永久删除前先记下 `file_id`。不含撤销账本的持有。录音按钮仍只写一条，位置是 1。此步不改合并语义。验证：`npx vitest run src/db/desktop/formatFreeze.test.ts src/db/desktop/recordingClips.test.ts src/db/desktop/unitSplit.test.ts src/db/desktop/attachments.test.ts src/db/desktop/projectExchange.test.ts`。② 清理让路：`sessionEdit` 导出撤销和重做账本里的 `file_id`。统一扫描在会话结束、打开项目、清空重做栈之后各跑一次，三处各有测试。删句段后再在另一行卸下同一个文件，文件不得进回收站。③ 合并写入：新文件 `unitMerge.ts` 替换 `unitSpan.mergeUnits` 的调用，不把新逻辑放回 `unitSpan.ts`。`sessionEdit` 的旧 merge 换成新快照。只读页去掉 `onMerge`。回执、撤销、重做、基准拒绝都在这一步。验证：tasks 里 `unitMerge.test.ts` 那一组。④ 界面：`useDesktopTranscriptionMergeController.ts` 只装配。确认框、句段菜单、⌘M。播放列表动样式前先读 Pixso，没有画板就停下。页面 vitest、`npm run test:e2e:desktop-project -- --grep "merge unit"`，以及桌面流程里按一次 ⌘M、窗口不最小化，都在这一步跑。
  - 落位：`src/db/desktop/unitMerge.ts`（不放回 `unitSpan.ts`）。`units.merge` 走 `operationContract`／`desktopCall`／`client` 和 `withEditReceipt`，`EditReceiptKind` 增加 `merge`。格式 35 的 ADR 与 schema 同一次改动写完，上面的录音生命周期、基准和撤销规则写进该 ADR，不另做一份只描述界面的说明。页面用 `useDesktopTranscriptionMergeController.ts`，只装配。确认框用 `ModalPanel`。播放列表接现有口译控件；动桌面样式前先读 Pixso，没有对应画板就先补精稿再写界面。
  - 验证：`npx vitest run src/db/desktop/unitMerge.test.ts src/db/desktop/recordingClips.test.ts src/db/desktop/unitSplit.test.ts src/db/desktop/attachments.test.ts`（关库重开）。覆盖空隙被盖住、分隔符只在两侧都有字时插入、空正文但仍有录音或行级备注时载体行还在且旧行 id 映射可撤销、下级改挂且时间不变、重叠下级整次拒绝、没时间的下级仍在、字段不一致不写、时间草稿拒绝、确认期间录音或下级变化则整次拒绝、唯一分析保留、两侧都有活动图且没有历史快照时先留下两份复核快照再清投影、录音 6 条未勾选不写、留下 5 条后执行清理再撤销则原 6 条都能读回、合并后改录音或下级则撤销拒绝、完整撤销与重做以及回执重发不产生第二个新 id 也不重复压栈、拆分和删除恢复仍能读到录音、删句段后在另一行卸下同一个文件不得进回收站、会话结束／打开项目／清空重做栈三处扫描各有一条。再跑页面 vitest（确认框取消不写、打开后继续打字则框失效、⌘M 没有后一个则不可用）、`npm run typecheck`、`npm run check:architecture-guard`，以及 `npm run test:e2e:desktop-project -- --grep "merge unit"`。桌面流程里按一次 ⌘M，窗口不最小化。
  - 收口复审（2026-11-25）：沿句段菜单／⌘M → controller → IPC → 合并事务 → 回执／会话撤销 → 关闭重开读回核对。发现并补上两处：界面绕过 `createDesktopClient`，丢回复后不核实回执；预览沿用旧 `mergeSeparator`，与固定空格提交不一致。三条失败回归先复现，再改为复用客户端的同编号核实／重试、预览固定空格；不改格式、不改确认框外观。
  - 本地合成验收：`merge unit|1b4 runtime|正字法转写` 定向 Electron 8 项通过，覆盖菜单取消、⌘M 不最小化、正式正文与草稿、六条录音显式丢弃／播放列表／删除／拆分保留、撤销重做、关闭重开，以及请求丢失／提交后回复丢失。故障例实际注入主进程 IPC；只生成一个新身份，未提交时复用同一 operationId 重试，已提交时只查回执，一步撤销可恢复原两段。
  - 最新多层合同以正字法规格与 ADR-0141 为准：确认框单列各层正式正文和未保存草稿，取消保留草稿，确认后才合入；录音不再拥有文本子层。沿用原测试中的保存来源、映射、字段冲突、分析快照、录音引用持有与重开证据。本项只关闭 1b-4，不关闭 #567 或首发 V06 总门；多段合并、无时间合并、Windows 安装包与真实材料抽验不在本次范围。
- [ ] 1b-5（[#565](https://github.com/Abe-Junwei/Jieyu/issues/565)）点层：增删改移、同层同毫秒唯一。功能已实现；本地证据见下，待 PR CI 后关账。
  - 开工边界：沿用现有 `points` 表，不升数据库版本，不把点伪装成零长 unit，不挂说话人、父子或符号宿主。单独 PR；实施前确认本条计划。界面必须先恢复 Pixso 文件读取并补齐 design 的「UI 精稿对照」。
  - 第一步，写入与回读：新增 `src/db/desktop/points.ts`，提供按文稿／层列点以及新增、改标签、移动、删除；通过现有 `operationContract`、操作注册与 desktop client 暴露，不让页面直连 SQL。一次操作一次事务。校验项目会话、文稿与层归属、层未删除且为 point、非负整数毫秒；关联媒体时校验时长范围，无媒体时保留既有点且不查媒体范围。同层同毫秒由既有唯一约束兜底，冲突整次拒绝，绝不覆盖另一点。
  - 第二步，撤销与重试：接入现有 `sessionEdit`／`editReceipts`，不另建账本。增点重试沿用同一 id；标签／移动／删除记录前后态，撤销恢复原 id、时刻和标签，重做复用身份。后态改变或恢复位置被占用时整次拒绝；写入结果未知先查回执，不能盲目再增一点。验证通过再接 UI。
  - 第三步，页面接线：计划新增 `useDesktopTranscriptionPointController.ts` 与点轨道展示组件，页面只装配；复用现有媒体、视口、层头、层菜单与树关系线 v2。点的选择与 unit 选择明确区分，不进入拆分／合并／说话人动作。点坐标统一使用已有毫秒与视口换算；拖动只预览，松手提交一次，取消与失败恢复已保存位置。创建入口、标签编辑状态、删除入口及键盘替代须以可读精稿核对后确定，不凭旧语段交互直接套用。
  - 第四步，集成验收：检查层软删／恢复、永久删除、项目包导出／导入、整体调时与已有点的读回，不为已有消费者重写第二套逻辑。Electron 合成流程从真实入口建点层、增点、改标签、移动、删除、撤销／重做，再关库重开核对 id／层／毫秒／标签。另测重复时刻拒绝后原两点均未变、切文稿无串写、点操作不改语段正文和时间。
  - 测试落位：新增 `src/db/desktop/points.test.ts`（真实 SQLite + 关库重开）、`src/pages/useDesktopTranscriptionPointController.test.ts`（取消／冲突／过期结果／单次提交），相关点轨道页面测试，以及 `tests/e2e-desktop` 的独立 point flow。DB 测试经注册入口调用；覆盖同层重复拒绝、异层同刻允许、负数／小数拒绝、非点层／已删层／跨稿拒绝、媒体上下限、无媒体既有点、撤销冲突不写与回执重发。
  - 门禁：`npm run typecheck`、上述定向 Vitest、`npm run check:architecture-guard`、`npm run check:docs-governance`；界面改动跑 `npm run check:changed -- --base <本片基线>`，以及 `npm run test:e2e:desktop-project -- --grep "point"` 和 `npm run test:e2e:chromium`。全量 desktop-flow 交 CI；证据齐全才勾选本条。
  - 本地验收（2026-11-25）：`typecheck`、`check:desktop-selectors`、`check:architecture-guard`、CSS 三件套、`check:docs-governance`、`check:dev-agent-workflow-verify` 与 `git diff --check` 通过。14 个定向 Vitest 文件共 106 项通过，覆盖点操作／回执／撤销／层恢复／调时／项目读回／导出与页面。Electron `--grep "point layer"` 1 项通过：真实鼠标建点与拖移、标签、Esc 取消、右键删除、⌘Z／⌘⇧Z、关库重开；pointercancel 由 controller 定向测试覆盖。PR CI 全量 desktop-flow 尚待通过。
  - 2026-11-25 A1 审查回归：补充单击时间不变、菱形/引导线中心一致、标签再次点击编辑、Esc 分层退出、输入控件不误删点、读数不裁切和松手移除的 Electron 断言；异步切稿与交错标签保存由 `desktopTranscriptionPointRegression.test.tsx` 覆盖。验证结果见本次任务报告，不据此关闭 PR CI 关账项。
- [x] 1b-6（[#566](https://github.com/Abe-Junwei/Jieyu/issues/566)）其余入口：多选（批量改说话人、批量删除、多段一次合并）、说话人与备注、修改确信程度、说话人目录筛选（FR-032）、部分转写（FR-066/068）、馆藏音频手动定位（FR-082）。单段指派与清除已改到 #600。本片仍做批量改说话人、新建说话人、说话人与备注、目录筛选；上下文栏的指派留在本片 → 验证：同上
  - 2026-11-25 调研规划已起草：[详细计划](../../plans/1b-6-转写批量编辑-实施规划-2026-11-25.md)、[外部一手证据](../../plans/1b-6-转写批量编辑-调研-2026-11-25.md)。依赖修订为 6r 现有备注缺陷独立处理、6p 行为不变拆分 → 6c 格式/领域 → 6d；另有 6a 选择 → 6b 说话人/筛选，6c UI 集成依赖 6a/6b，最终 6e 汇总验收；产品语义已于 2026-11-25 逐项确认；格式 ADR 与精稿待补，未实施。
- [x] 1b-7（[#584](https://github.com/Abe-Junwei/Jieyu/issues/584)）无录音文稿与逐段补时间：按顺序和字数排版、只按文字位置拆分、部分对齐夹在前后已对齐段之间；合并一有一无则结果无时间并在确认框说明；两段都没有时间的相邻合并也留在本片；解除录音关联保留已有时间和点。表结构不在本片 → 验证：同上
  - [x] 2026-11-30 六项审查修复：完整段列表校验右键目标；无录音文字视口缩放；关联层跟随宿主显示坐标；补时间失败保留输入／已保存但刷新失败单独提示；UTF-16 光标及代理对边界；窄空隙各段最小显示宽度。显示坐标仍不入库，侧栏只传递动作，写入统一使用回执客户端。
  - 本地证据：`npm run check:changed` 的 16 个定向 Vitest 文件共 136 项，加页面选择与多层排版回归 35 项通过；`npm run typecheck`、`npm run check:architecture-guard`、CSS architecture/a11y/源码哈希、`check:desktop-selectors`、`check:docs-governance`、`check:dev-agent-workflow-verify`、smoke evals 4/4 通过。CSS 哈希与原有内联几何白名单仅在核对 Electron 截图后更新，未增加豁免或改动门槛。
  - Electron：`npm run test:e2e:desktop-project -- --grep "1b-7 untimed"` 中英文 2 项通过；真实右键补时拒绝后重试、混合合并并一步撤销、解除录音后缩放与关联行等宽、扩展字符内部光标拆分／撤销、恢复录音、关闭重开各层和录音读回。截图在测试产物，未入 git。精稿随后已获用户确认；本条仍待剩余功能落地与完整验收，见独立 1b-7 tasks 的实施审计，不以六项修复替代整片验收。

- [x] 自动分段（[#604](https://github.com/Abe-Junwei/Jieyu/issues/604)）沿用现有 VAD（FR-072）：仅在当前转写层空白区间生成新段（严格 0 ms 不重叠、不改已有段），整批一次事务提交并作为同一步可撤销，失败有提示。依赖 1b-0 毫秒与 1b-2 新建／撤销 → 验证：单库与页面 vitest + 桌面流程（写→关→重开读回）
  - 2026-11-30 按 macOS arm64 本地签名试用范围收口。中英文短录音桌面用例通过，覆盖实际 Silero、没有长录音解码器时的 121 秒保护、回执丢失恢复、一步撤销／重做与重开。类型检查、安装目标检查和 共享工作区的 209 项变更测试通过。
  - [x] 长录音波形：显式配置本机解码器的实际 macOS Electron 转写页，10 分钟 WAV、60 分钟 MP3 均通过预计算波形和 Range 跳转。
  - [x] 长录音连续 Silero（本地 FFmpeg 试用）：工作线程消费确认、检测中取消、整批上限 2048。macOS Electron 开发壳和拦截渲染器 HTTP 请求的 arm64 本地签名包均以 60 分钟 MP3 实测取消零写入、整批新增 1108 段、一次撤销后重开恢复原 2 段。
  - [x] macOS 随包解码器原型：官方签名 FFmpeg 9.1 精简 arm64 CLI 已放入临时包，本地签名校验通过。11 组解码比较、一小时 VBR MP3 和半小时 M4A AAC 桌面事务验收均过。原型阶段通过显式配置指向包内 CLI。
  - [x] 延迟音轨长 MP4：主进程按媒体时间戳补齐 PCM 起点，波形和 Silero 共用。150 秒 MP4 音轨约晚 12 秒，实际桌面保存 6 段，安装版播放器输出取样校验 12 个首尾边界，样本的最大偏差为 27 ms。
  - [x] macOS arm64 DMG 包内发现：挂载镜像、复制到隔离目录后运行，不设 FFmpeg 路径变量。一小时 VBR MP3 与一小时 PCM WAV 均通过取消零写入、一次提交 1108 段、一次撤销及重开后恢复原 2 段。
  - 本轮范围排除 Windows 原生安装、macOS 公证、真实田野录音质量抽验，以及更多异常媒体时间戳的兼容性验证。Windows 交叉编译与验收入口只作为已留存的技术准备。入口默认关闭和正式发布按 1b 整体流程处理。
- [x] 旧页台账分项关账（[S7 对照](../desktop-legacy-isolation/tasks.md#s7-台账关账对照)）：只将 1b 已交且有桌面业务断言的子项标 ported；home／transcription 的后续子项保留原归属，语言／正字法／桥完整编辑归 3b，不作为 1b 已迁移。已核对本轮 20 个 1b／1c 子项及其业务断言；整体旧页后续归属保留 → 验证：`npm run check:old-path-exit`
- [x] 收尾（[#567](https://github.com/Abe-Junwei/Jieyu/issues/567)）：flag 开路径完整桌面流程；自用一周后决定默认值；用户本人抽验 → 验证：主路线图 1b 退出条件

## 1b-6 当前收口状态（2026-11-30 核对）

历史计划里的“未实施”不代表当前状态。实际交付按本表及下方逐轮实机记录核对；最终 CI、PR 与用户抽验已登记在文末「最终收口状态」。

| 切片 | 当前状态 | 验证与剩余门 |
| --- | --- | --- |
| 6p 合并模块边界 | 已拆纯计算、预览/写入与快照；公开两段入口保留 | 定向领域/控制器回归与两段实机；最终主线 CI 已通过，见文末 |
| 6a 多选与目标 | 波形/文本/子层/快捷键共用明确集合，跨结构行不混选 | 子层完整批量、选择清理及主稿副本实机已验证 |
| 6s 跳过处理 | 单段/批量 set、混合状态恢复、no-op 与一步撤销/重做 | 中英文完整流程及回执故障实机已验证；false 路径另验 |
| 6b 目录与筛选 | 目录搜索、多选/未标注/全部、全层投影、写入保护、原子指派 | 用户已明确手测通过；隔离副本复验含迟到预览与提交丢回复 |
| 6c 按层确信和备注 | 格式 36、空载体、按层判断与批量备注已接通 | 领域/交换/关闭重开与中英文完整流程；正文编辑保留判断以 ADR-0149 为准 |
| 6d N 段合并 | 一次提交/一个最终身份/一步撤销，完整来源映射 | 用户项目副本边界矩阵含尾段排序、故障、子段、草稿、录音上限与重开 |
| 6r 载体安全 | 清空正文保备注/录音/确信；最后录音删除与文本撤销保留空备注载体 | 注册入口回归、两次重开和项目副本 UI 删除最后录音已验证 |
| 6e 部分转写/无原文译释/手动定位 | 既有能力完整接通，已补连续实机链 | 中英文用户项目副本与模拟麦克风录音；新增三条用户最终抽验全部通过 |

- [x] 用户已授权完整实施与本轮收口，复用现有组件和 Pixso 精稿，不新增完成率等能力。
- [x] 原生鼠标录音 More 失败有红绿证据：pointerdown 与 pointerup 之间外部操作条收起，已修共享按压和焦点保持；无 force/DOM click 绕过业务入口。
- [x] 正文编辑保留确信的已确认修订落入正式 ADR-0149；旧 ADR-0147 保留为 superseded 历史。
- [x] 格式化后按既有模块职责拆分键盘/光标与菜单展示，未提高行数/钩子阈值或压行绕过。
- [x] 独立主线提交与 [PR #665](https://github.com/Abe-Junwei/Jieyu/pull/665) 已登记；各轮 CI 结果见下方，最终状态以 PR 当前提交检查为准。
- [x] 本轮新增 6e 三条路径用户最终抽验全部通过，#566 已关闭，见文末证据。

实现与本机回归不替代最终 CI、用户抽验或 #567 的自用一周/默认值决定。安装包和真实 Whisper 验收按首发总门管理。本轮使用真实麦克风 API 的模拟设备与模拟 STT，明确不声称真实模型验收。

## 既往切片 Pre-merge 记录（历史结果，当前收口见上表）

- [x] `npm run typecheck`
- [x] `npx vitest run src/db/desktop src/pages/DesktopTranscriptionWorkspacePage.test.tsx`（加本片新测试）
- [x] `npm run test:e2e:desktop-project`
- [x] 改旧组件 props 时：`npm run test:e2e:chromium`（122 通过，1 条 flaky 重试后通过）
- [x] `npm run check:architecture-guard`
- [x] `npm run check:docs-governance`
- [x] 不适用：不触及 `src/ai/**`
- [x] Flag `desktopTranscriptionWorkspaceEnabled` 默认开。`false` 才回到旧读页

## Post-merge

- [ ] 全部勾完后删除本目录与 `desktop-4ws-slice1-transcription-shell/`（ADR-0051）


## 2026-11-29：多段合并、按层确信与备注的实机复验

本轮按用户要求补齐这三项，不以此勾选整个 1b-6 或全部桌面验收。设计依据及 Pixso 实读见 design 的「UI 精稿对照」；存储合同转入 ADR-0147，开发格式 36，原格式文件不迁移、不改写。

| 能力 | 真实入口及落库核对 | 结果 |
| --- | --- | --- |
| 多段合并 | 时间轴多选三段右键、⌘M；逐层正式正文/草稿/结果预览；取消保留草稿；确认一次提交、一步撤销/重做；保留所有来源映射 | 中英文实机通过 |
| 确信程度 | 右键二级菜单设置、清除、混合态；同一句转写和空译文独立标记；正文修改清除本层、退出编辑后撤销恢复 | 中英文实机通过 |
| 备注 | 文本卡批量各建独立备注、取消不写；空译文添加、逐条编辑/删除、点击 16px 徽标进入；波形备注使用整段锚点 | 中英文实机通过 |
| 失败与恢复 | 注入主进程备注写失败，确认输入和项目记录保持；恢复写入后从同一表单重试，单批记录且一步撤销 | 中英文实机通过 |
| 数据读回 | 保存后退出 Electron、重新打开同一独立项目，逐层比对全部 units、notes 与录音列表 | 通过 |
| 录音边界 | 两段与三段来源共六条录音，确认按钮先禁用，显式舍弃后合并五条；试听、播放清单、拆分与撤销保留文件 | 实机通过 |
| 既定菜单与选择 | Command/Shift、波形框选、单一跳过/恢复动作、无已选数量标题、说话人一/二级菜单、译文不显示人物名、子段只删自身 | 中英文及小窗口实机通过 |

定向命令：`VITE_DESKTOP_TRANSCRIPTION_BATCH_EDITING_ENABLED=true npm run test:e2e:desktop-project -- --grep "transcription complete batch flow|transcription batch merge draft|transcription editor merge cancel|transcription batch editing: three mixed|1b4 runtime .*six recordings|1b4 runtime menu cancel|a subdivision card becomes"`，11 条通过。另以显式 false 运行子段菜单与旧两段合并，2 条通过。E2E 脚本默认开启此测试开关，生产默认仍为 false，显式 false 环境仍可回归旧路径。

存储回归：`npx vitest run src/db/desktop --exclude src/db/desktop/corpusQuery.test.ts`，70 文件 488 项通过；无环境输出目标的 projectFlowSeed 一项条件跳过，已在每次桌面 E2E 运行中单独执行通过。未重复无关的整库 corpusQuery 大样本基准。受影响工作树回归 34 文件 302 项通过；typecheck、定向 ESLint、架构、CSS 架构与无障碍检查通过。未跑整套本机桌面 E2E，完整 CI 仍另验。

本轮实机检查确认并修正了备注缓存随撤销刷新、徽标点击区被拖边遮挡、备注面板状态重建，以及打开合并框时失焦提前保存正文的问题。菜单 264px/14px 常规/32px 行高、备注框 440px/12px 圆角、多段合并框 560px/0 圆角及各自内边距均有运行时断言。仅更新菜单与转写页两项 CSS 哈希；工作树内其他页面的并行 CSS 基线差异保留，不能据此宣称全工作树合并门禁全绿。

最终 `check:changed`：34 文件 302 项测试通过，但命令仍以 1 退出；仅剩 `src/styles/pages/app-shell-layout.css` 与 `src/styles/pages/desktop-help-updates.css` 两个并行页面 CSS 哈希未对齐。没有更新这两项基线，也未运行或宣称完整 CI 通过。

2026-11-29 手测补漏：确认提交时 `shiftSortOrders` 的固定临时偏移与 `parkUnits` 共用 1000000 区间；合并三段且后面存在未选段时，第二次移动尾段会撞上暂存源段，触发 `(layer_id, sort_order)` 唯一约束。此前 N 段实机用例只在层末尾合并，未覆盖该情形。共享排序移动现在从当前最大排序号计算临时区间，避免与暂存源段冲突。新增存储回归先复现同一异常，再验证尾段排序、撤销及重做；合并/拆分 38 项通过。中英文 complete batch flow 加入未选尾段，两条实际 Electron 流程通过，含撤销/重做/重开读回。用户当前项目只读快照副本的三段合并及撤销检查通过，原项目未作测试写入。typecheck、architecture guard 通过；完整工作树检查结果另按当次日志记录。

2026-11-29 多段合并边界补查（进行中）：新增独立 `tests/e2e-desktop/transcription-merge-boundaries.spec.ts`，复用真实 Electron / IPC / 项目库业务接口，UI 以实际卡片/鼠标/键盘完成选择、预览、确认和撤销重做。`JIEYU_MERGE_BOUNDARY_FOLDER` 可指定真实项目的只读 SQLite backup 及媒体副本；未指定时使用 CI 合成项目。每条测试再复制到独立项目和用户目录，重启后比较全部文本层、备注和录音。真实语料截图、数据库和 JSON 结果仅放本机 `test-results`，不入 git。此处先记录执行范围，不代表矩阵已通过；逐项结果待实际运行后填写。

2026-11-29 多段合并边界实机结果：真实项目只读 SQLite backup 加媒体副本，逐例新建隔离项目和 Electron 用户目录；33 个边界用例中 32 通过、1 失败。通过项覆盖开头/中间/末尾/全选、两段兼容、逆序多选、波形/时间轴/快捷键、同说话人/夹其他说话人、漏选和跨说话人禁用、空正文/全空正文/草稿、多层确信与备注、取消、过期正文/备注/时间、失败重试、回执丢失、重复确认、连续合并、子段改挂、字段冲突回滚、录音超限、相邻零间隔及时间草稿拒绝；各用例再关窗重开比较全部文本层/备注/录音。未通过项 `merge boundaries child-layer-disabled` 在子层范围多选断言失败：现有子层只维护单段焦点，未接入多选，尚未进入合并禁用断言。保留失败回归、不 skip；整片仍未完成，不勾 6a/6d/6e。

本次额外修正已提交但结果未知的恢复：首次合并已提交、提交响应和第一次 inspect 均失败后，旧实现人工重试仍先请求旧段预览，导致持续失败。controller 保存首次提交载荷，重试先 inspect 原 operationId；committed 则刷新读取，不重复执行。真实副本故障场景先失败后通过。排序位置补充 2–5 段连续集合共 10 个存储回归，连同既有合并/拆分/controller 共 64 项通过；check:changed 的 34 文件 314 项通过，但整条命令仍被 app-shell-layout、desktop-help-updates 两项并行 CSS 哈希差异阻断。逐项本机证据：`/tmp/jieyu-merge-boundaries-20261129/acceptance.md`，真实内容截图/库不入 git。

1b-6 当前交付缺口核对：说话人目录名称搜索、多说话人/未指派/全部筛选、筛选下隐藏点和段及完整写入保护未接线；子层多选未接线；部分转写/无原文译释/馆藏音频手动定位未完成全流程实机验收。现有多选跳过/指派、确信/备注和 N 段合并仅是已接入部分，不能等同 #566 完成。以上按当次代码与实机结果记录，历史计划清单不作为当前行为证明。

补充收尾：英文 CI 合成项目覆盖 9 个不同边界场景；其中故障提示选择器修正为现有字典 `Could not merge` 后，4 个错误/重试用例重跑全部通过。不是整套 CI 通过。typecheck、architecture guard、desktop selectors、docs governance、workflow verify、agent-evals smoke 4/4 均通过；真实项目矩阵的子层多选失败仍保留。

2026-11-29 后台运行纠正：桌面测试中强制 `JIEYU_DESKTOP_HIDE_WINDOW=0` 的局部覆盖导致本机测试窗口抢焦点，已从 project-flow 与 merge-boundaries 移除；统一遵循本机默认隐藏、CI 默认显示及启动命令的显式环境值。两个启动器均在隐藏模式逐次断言 `isVisible()=false`、`isFocused()=false`，包含重开。相关旧合并菜单和新三段合并用例在默认后台设置下 2 passed；未关闭或重启手测窗口。

2026-11-29 备注面板精简：用户要求调研并出改进稿，尚未授权替换新布局。成熟来源、取舍及 Pixso `143:349` 待确认稿见 design「备注面板操作精简」。用户明确授权的徽标去底色已实施，当前手测窗口 computed background 为 transparent；常态及 hover 透明、点击打开列表的 en-US / zh-CN 后台 E2E 2 passed。typecheck、CSS architecture 与组件回归通过；check:changed 中 34 文件 314 项通过，整命令仍受另外两页 CSS 哈希差异阻断，仅更新经实机核对的转写页 CSS 哈希。没有更换当前备注面板布局。

2026-11-29 波形备注入口补漏：整段备注此前只有波形右键写入路径，覆盖层没有可见徽标。复用 metadata.paint 的 unit 锚点读取，DesktopWaveformEdges 增加透明原生按钮（16px 文档图形、24px 命中区），点击/Enter 打开本段备注；上右侧避开拖柄和段内播放控件，pointerdown/click 不向拖动层传播。文字卡与波形备注图标悬停使用 mark-secondary，透明底不变；原生 title 提示数量，键盘焦点有环。Pixso 局部记录见 design。

验证：新增组件回归先失败后通过；中英文 complete batch flow 后台 E2E 2 passed，实际验证波形徽标显示、hover 变色且透明、点击及 Enter 打开正确整段备注（不混译文备注）、撤销后消失/重做后恢复，再关窗重开读回。当前手测窗口也读到 `1 条备注` 的透明按钮。typecheck、定向 ESLint、architecture guard 通过；check:changed 中 35 文件 315 项通过，整命令仍被另两页 CSS 哈希差异阻断。只更新已核对的转写页 CSS 哈希，未接受其他页面基线。

2026-11-29 备注面板外观正式落地（用户明确授权）：按 Pixso `143:353 / 143:390 / 143:445` 实施。列表去掉底部关闭区；右上 ×；编辑/删除进无描边 ⋯ 菜单；添加为无描边入口；正文下显示创建或更新时间，编辑态显示创建时间，悬停/聚焦可读完整创建/修改时间（含年份、秒和时区）。复用已有字段与字典，不改 schema。菜单使用 native popover top layer，保留模态内 DOM/焦点管理；键盘方向键/Home/End/Enter/Esc、外部点击、滚动定位、保存失败和未保存输入保护均接入。

运行发现并修正：普通 icon-btn 的默认边框须在备注 ⋯ 上清除；隐藏窗口不能依赖 rAF 恢复删除后焦点，改为提交后的 UI effect；长列表须禁止标题区收缩，菜单随滚动重定位。组件测试先失败后通过，当前 2 项通过。后台 Electron 的 en-US / zh-CN 完整备注及批量编辑流程、12 条长备注滚动列表共 3 passed，包含编辑/删除、取消、失败重试、关闭保护、菜单 Esc 焦点恢复、删除后焦点、时间更新和完整时间提示、184px 菜单/440px 面板/12px 圆角、撤销重做及关窗重开读回；实机截图已对照。typecheck、ESLint、architecture guard、CSS architecture、docs governance 和 agent-evals smoke 4/4 通过。check:changed 的 36 文件 317 项通过，整命令仍受另外两页 CSS 哈希差异阻断。仅更新已实机核对的转写页 CSS 哈希，不宣称整片门禁全绿。开发窗口走 HMR，无需重启；测试窗口未显示、未抢焦点。


### 剩余整改推进：子层多选闭环（2026-11-29）

- 原因：共享选择范围仅有主层 unit；从属细分行只保留单一 focus/childId，修饰键透传后没有进入集合。已复用 SelectionController，当前稿件行中的 timed units 可参与选择；各结构行提供自己的顺序，跨行 Command/Shift 清掉前一结构行目标。Lane 取消孤立 childId，子层高亮、菜单和写入共享集合。子层仍不能合并，但显示禁用入口及原因。
- 先失败证据：用户项目备份副本的 `merge boundaries child-layer-disabled` 在第一段 selected class 断言失败；跨行选择新增单测先失败（宿主 id 混入子层），修复后通过。
- 本机后台逐项：用户项目副本 zh-CN 的子层 Command 增减、Shift 范围、普通点击回单选、批量 skip、按层确信、批量备注、批删、各自一步撤销、宿主不变、跨回宿主后不混选、备注保留到关闭重开，1 用例通过。英文合成项目同一子层流程与 prefix-three / reverse-command-selection / waveform-entry / keyboard-entry / noncontiguous-disabled / children / layer-metadata 共 8 用例通过；另中英文 complete batch flow 2 用例通过。实际界面截图已核对，原项目未写入，手测窗口未重启。
- 结构落位：为维持页面上限，播放栏与读数移至既有 WorkspaceControls，层行纯投影移至 LayerRows，边界提示组合移至 EdgeView；展示与业务行为不变，不新增 controller、依赖或数据格式。
- 本轮 `check:changed` 的 44 文件 387 项通过，整体仍受 context-menu.css、app-shell-layout.css、desktop-help-updates.css 三项 CSS 哈希差异阻挡；未接受并行页面基线。子层缺口关闭不等于 1b-6 完成，目录搜索/多说话人筛选、隐藏目标写入保护、部分转写/无原文译释/馆藏手动定位完整验收仍未闭环。


### 6b 前置：筛选写入保护接口（2026-11-29）

已实现 `units.previewViewEdit` 与客户端方法，公共 operation check 保留严格校验的 `viewScope / expectedAffectedUnitIds / viewBasis`。注册分发器对携带 scope 的受支持写入，在同一事务内复核完整影响集合、稿件归属、筛选可见性与业务基准；复用 unitSpan 快照，包含正文草稿、备注、录音等，不以可见列表推导拆合邻接或依赖。完整结构查询包含软删除层的子段；整段移动查到孙级，单边仅包含实际裁切子段。创建、点修改与整稿调时在筛选期间拒绝。回执先识别已提交重放；同编号改 scope 冲突；正文新增 viewText 回执覆盖相同语义。附件清扫延后至外层事务结束。undo/redo 不按当前筛选裁剪。

这只是接口前置，不是筛选功能交付：未携带 scope 的既有调用继续全量语义；前端目录搜索、多选/未指派/全部状态、关联投影、隐藏点/段与选中清理、禁止拖建、filterRevision 和所有写入入口接线均尚未完成，筛选 UI 未开放。不得将本记录写成“所有工作区写入已受保护”。

验证：12 项新增注册入口用例覆盖隐藏目标、共享两端、拆合依赖、隐藏子/孙段、软删层、可见单边、草稿/备注更新后的过期基准、点操作、全稿调时、回执重放/改 scope、失败保历史、undo/redo 与重开。相关领域首轮最终 9 文件 107 项通过（随后补孙级用例单独通过）；typecheck、architecture guard、agent-evals smoke 4/4、docs governance 与 desktop selectors 通过。check:changed 的 46 文件 406 项通过，整命令仍被 app-shell-layout.css / desktop-help-updates.css 两项 CSS 哈希差异阻挡，本轮无样式改动，未接受其他页面基线。

后台 Electron：中英文 complete batch flow、用户项目副本的子层完整操作 3 passed；项目副本 prefix-three 又通过新预览/防护 API 的真实 IPC、重放、冲突、隐藏写入拒绝与撤销，再完成真实三段合并、撤销/重做及重开，1 passed。子层右键按当前已确认上下文合同隐藏不适用的合并入口，已将该用例改为断言无入口，其余子层批量写入断言保留；不把历史“灰色合并”断言凌驾当前菜单合同。原项目和手测窗口未改写/重启。

## 语段挂件缩放（2026-11-29）

- [x] 用户 grilling 确认范围、倍率、命中区、预览及容量优先级；原生 CSS Research 与 Pixso `145:1` 实施稿。
- [x] 接线全部挂件、可见尺寸/命中区/正文避让及卡外关键操作。
- [x] 拖动预览、Esc/指针取消和已存字号回读；分轨定向回归通过，倍率只从正文计算，不读水平缩放或总轨高。
- [x] 定向检查、桌面几何/交互与亮暗截图证据，记录实际门禁结果。

本轮证据：`check:changed` 定向 Vitest 53 文件 / 427 测试通过；架构、docs governance、agent smoke 4/4 通过。最终三个 `segment widgets` Electron 用例通过，覆盖倍率上下限、单卡高度、容量退让、备注四角命中、拖动预览/取消/提交与存值、视口边缘轮换、真实模拟麦克风录音停止及保存重开。实际命中检查发现层底 14px 拖动带覆盖备注下沿，收至 6px 并使备注底距至少 6px 后重验通过。截图 `/tmp/jieyu-segment-widgets-light.png`、`/tmp/jieyu-segment-widgets-dark.png`、`/tmp/jieyu-segment-widget-edge.png`、`/tmp/jieyu-segment-widget-stop.png`。全量 check:changed 未全绿：并行确信图标 2.25 描边与 1.75 守卫冲突，以及其他并行样式的 7 项 CSS 基线差异；未覆盖这些改动。另一个既有口译完整流程在新建口译菜单查找阶段失败，录音本轮直达真实操作已通过；不以此声称全套桌面验收。


## 6b 目录搜索与多选筛选前端（2026-11-29）

用户验收：2026-11-29，用户在本轮手测清单后明确回复“通过”，本轮说话人目录搜索与多选筛选前端记为用户手测通过。验收范围为本节交付及对应手测清单；其他 1b-6 项目、完整 CI 和打包验收继续按各自记录管理。

- [x] 目录名称搜索只筛目录，原生复选框支持多选、未指派和键盘空格；全不选代表全部，清除按钮恢复全部。沿用 Pixso `124:448` / `124:1577` 的 232px 侧栏、36px 行、名称/计数/底部图标，以及现有 panel-input、IconTipButton。
- [x] 所有独立时间层按各自说话人投影；关联译文随结构宿主，保留时间位置和层。筛选隐藏点、清除隐藏选择，保留可见选择；撤销重新显示的目标不重新选中。点层恢复全部提示与创建禁用同步。
- [x] 工作区统一受保护 desktopCall：核心编辑准备完整目标/版本，取消未发送的旧筛选操作；冻结已发送的回执参数，跨筛选丢回复仍检查同一提交。隐藏依赖影响整次拒绝，合法单边可提交；正文离开先保存。
- [x] 新建并指派接入目录底部图标；目录长姓名省略/完整 title、无结果、名称检索后的已选状态保持。切稿/重开复位全部与空名称查询。
- [x] 真实 Electron 后台验证，中英文各一条连续业务流程，使用 `/tmp/jieyu-merge-boundaries-20261129/source` 的独立项目副本和独立 profile；始终断言窗口 invisible/unfocused，不操作原项目或手测窗口。

当次实际结果：`/tmp/jieyu-speaker-filter-final.log` 为 **2 passed (24.5s)**。逐项包括目录搜索不改变时间轴、复选 A/B/未指派与空格、时间位置/宽度不变、关联译文/独立层/点投影、保留可见选择、正文保存后切换、确信与备注写入/读回/不改隐藏目标、改派隐藏与撤销/重做、隐藏子段阻止父段删除且完整数据不变、合法单边且子段不变、波形拖建拒绝/点层不创建、目录新建并指派及撤销、长姓名/无结果、重开全量数据等值、切稿再返回不恢复旧筛选。还通过真实 IPC 暂停准备后切换筛选验证取消未提交，以及真实提交后注入丢回复并切换筛选验证回执恢复。故障注入只改变测试进程的 IPC 回复，不替代业务存储。浅/暗目录和长姓名截图已实际查看，截图在 `/tmp/jieyu-speaker-filter-final/`。

本轮发现并修正：选择 scope key 错把 filterRevision 当成换稿导致可见选择也清空；壳层把语段点击当成空白点击自动收起目录；缓存预览失败后的重试遗漏本地可见目标校验；准备端拒绝被泛化为普通失败。新增 7 项适配器、2 项控制器与2项目录/投影回归已进入 check:changed。

手测入口：转写 → 展开功能面板 → 说话人。输入姓名验证只缩目录；勾选两人及未指派，观察原时间位置、译文和独立层；点击底部 X 恢复全部。选一段后底部 + 可新建并指派。筛选中可改正文、确信和备注；会改变隐藏依赖的结构操作提示先恢复全部。切到另一份有音频的稿件或重开项目，应恢复全部。沿用 batchEditing flag，默认 false；手测开发版使用 VITE_DESKTOP_TRANSCRIPTION_BATCH_EDITING_ENABLED=true。

2026-11-29 手测续修：确信与备注按可见框中心对齐；正文 mask-origin/clip 使用 content-box，短卡多行正文限制在单卡高度内。正文编辑保留人工确信，编辑器删空时保留带确信的文本载体；显式改档/清除仍走用户操作。18 项定向 Vitest、typecheck、CSS 架构与架构门禁通过；Electron 追加真实输入保存后徽标仍可见、四档字号的徽标中心对齐和内容遮罩检查。


交付检查补记：typecheck、architecture guard、docs governance、desktop selectors、CSS architecture/a11y、agent-evals smoke 4/4 与 workflow verify 通过；`check:changed -- --base HEAD` 中 47 文件 **359 项 Vitest 全通过**，整体命令仍因 `app-shell-layout.css` / `desktop-help-updates.css` 两项既有页面 CSS 哈希差异返回 1。仅接受已查看运行截图的转写页样式哈希，没有刷新其他页面基线。原有中英文 complete batch flow 另 **2 passed (18.4s)**，合成项目回归；将旧的“正文改变清空确信”断言改为现行已确认“保留人工判断”，同时核对真实存储值；备注徽标交互窗口加宽到 2240px，使段宽超过现行 160px 紧凑隐藏阈值，保留 24px 命中区与透明背景断言。用户项目副本验证仍为 1600px，未用大窗口代替该验收。手测 Vite 5201 的 batchEditing 环境开关实读为 true；不擅自切默认值，不宣称完整 CI / 打包验收全绿。


## 1b-6 独立主线收口证据（2026-11-29）

分支 `codex/1b6-closeout` 从主线 `a02d3eae` 建立，工作树 `/tmp/jieyu-1b6-closeout-worktree`；不包含当前帮助页分支未合入的提交。保留原工作区与原项目数据。本机 Electron 始终隐藏并断言未抢焦点。

- 真实项目副本首轮 45 条相关用例：41 passed，4 条失败均保留并诊断。两条批量流程在编辑器尚展开时查找被按现行合同隐藏的徽标；一条夹具把“命名说话人跨过他人”误配成“未指派跨过命名说话人”；一条仍断言泛化错误而现有提示已明确指出待处理时间草稿。未删除或 skip 断言：改为存储值与退出编辑后的徽标双检，拆开命名允许/未指派拒绝两种边界，核对精确失败原因并保留完整数据不变断言。
- 修正后 10 条定向实机全部通过（1.4m），涵盖上述四条、增加的未指派拒绝、快捷键、双语筛选与双语 6e。与首轮通过项合并覆盖 46 条不同相关场景；不是声称单次 46/46。
- flag=false：旧子段操作、两段合并/取消/快捷键/撤销重做，以及完整口译录音/STT/删除/重开，共 3 passed（14.3s）。STT 使用模拟引擎，麦克风为 Chromium 模拟设备。
- 最终 6e 真实项目副本：2 passed（24.5s），除无原文译文/口译、部分转写、时间边界、备注空载体与最后录音 UI 删除外，补实际波形拖建新段、一步撤销/重做及再次关窗重开读回。原音频空白区间不补齐、不添加“完成率”。
- CI 短音频合成项目另验：目录筛选 2 条、口译完整链 1 条已通过；6e 曾暴露宽卡直接删除与窄卡 More 的响应式入口差异，已走各自实际入口并重验 2 passed（21.3s）。最后增加波形拖建后的同组复验另登记结果。
- 单库载体注册入口：unitTextLayers 14 项通过，其中新增最后录音删除→空备注载体→文本编辑撤销→重开，保留相同 textId 与 active note；相关首次 focused 6 文件 88 项通过。
- 独立版本 `check:changed -- --base HEAD`：49 文件 413 项通过；`check:all`、构建、严格 ESLint、Knip、typecheck 与 agent smoke 4/4 通过。格式化后把光标/快捷键与菜单选项展示放入已有 helpers/MenuFlyout；不放宽架构阈值。接受的 CSS 哈希仅为本分支十项实际界面已核对的转写/公共组件改动，未接纳帮助页基线。

CI、独立提交和 PR 结果随后登记；新增 6e 三条行为的用户最终抽验保持未勾，#566 此时仍开放。

最终补记：新增实际波形拖建后的 CI 短音频项目双语收口用例 **2 passed（21.7s）**，与真实项目副本双语 **2 passed（24.5s）** 对照。因注册 flag 位于 src/ai/config，本轮另跑完整 agent-evals，**20/20 通过**（包含桌面时间边界与清空撤销回归），不只依赖 smoke。对真实项目只读备份执行 notes/unit_texts/units 关联诊断：active 文本备注缺载体 0、active 整段备注缺 unit 0、foreign_key_check 违规 0；未猜测归属修复或删除任何既有备注。


### 独立 PR 与首次完整 CI

独立主线提交 `7f03603d` 已推送至 `codex/1b6-closeout`，草稿 [PR #665](https://github.com/Abe-Junwei/Jieyu/pull/665)；未携入帮助页在途 PR #664。首次 CI 三平台桌面 smoke、docs、agent smoke、Chromium（121 passed / 3 skipped，另 F4 2 passed）通过。整仓 Vitest 为 8368 passed / 62 skipped / 1 failed：旧 useTimelineAnnotationHelpers 测试仍要求编辑输入弹句段菜单，与已批准的 desktop-context-menus 合同冲突；生产组件和真实 Electron 回归已要求输入保留原生文字菜单。更新旧测试同时验证输入 contextmenu 未 preventDefault、句段菜单不触发，以及卡片背景仍打开同目标菜单；定向 2 文件 / 17 项通过。此为断言合同同步，不撤销现行输入隔离。完整桌面与修订后的最终 CI 尚待记录；未标全绿。


首次完整 desktop-flow：102 passed / 3 skipped / 11 failed（18.3m），未以本机相关矩阵代替此结果。失败逐项复现后同步测试合同：带宿主菜单名称；两级菜单逐级 Esc；编辑框显式聚焦退出后右键卡片；非法时间草稿先恢复再拖；父段按实际卡宽拖动避免越过子段最短长度；清空后重新选段显示拖柄；重复录音层入口断言 disabled 和原因而非强行点击；0.5px outline 用浏览器原生参考元素取得平台舍入值，保持实际颜色/描边/图形断言。合成音频 1ms 中间段扩大至可点击合法间隔；全空正文含备注场景强制预览并验证备注重挂，另有独立无备注空合并不预览用例。首轮定向 5 passed / 6 failed，后续 6 passed / 3 failed，再次 3 passed（16.2s）；并集覆盖全部 11 条失败项，另复验原生编辑双语与无内容直接合并。以上均为测试合同/夹具同步，没有改产品来迎合旧断言，没有 force 点击或 skip 失败用例。最终完整 CI 重跑另记。

修订后的中段三选与全空正文含备注两条边界，用户项目隔离副本再次 **2 passed（13.2s）**；验证实际点击、预览提交、备注重挂 active、撤销/重做及关闭重开。


第二轮完整 CI：quality（整仓 Vitest）、Chromium、三平台 smoke、docs、agent smoke 通过；desktop-flow 110 passed / 3 skipped / 3 failed（11.1m）。漏同步的菜单内部 0.5px outline 也改为原生舍入对照；说话人轨道用例先等待目标 speaker/card 已读回后打开层菜单，避免工作区首屏异步布局重排吞掉旧坐标的右键。期间主线合入 #664（ce7988cd），已同步并保留其全部帮助页实现；主线已携入本批生产功能，#665 净差异收敛为测试修订和验证记录，移除额外格式化/生成报告差异。合并后 typecheck、check:all 通过；7 条隐藏 Electron 关键流程全部通过，含双语确信、说话人分轨、两条合并边界、双语 6e（46.7s）。本地首次因为新合入 user-guide 未装依赖而在启动测试前中止，补 npm ci --prefix user-guide 后重新执行；未记作产品失败或绕过新门禁。最终 CI 以 #665 最新提交检查为准，新增 6e 用户抽验仍未勾完。


最新主线同步后的推送门禁发现 check-local-gates 测试夹具继承 Git hook 的仓库环境（GIT_DIR 等），导致 fixture git init/config 操作当前仓库并失败。已恢复本地用户身份与 .husky/_ 配置，工作区和 HEAD 未丢失；测试生命周期按 Git --local-env-vars 清除并恢复隔离 worker 环境。显式携带当前 worktree GIT_DIR 的定向 Vitest **15/15 通过**，运行后仓库 hooksPath/身份保持不变；后续实际 pre-push 再验，不以跳过 hook 交付。


最新主线 CI 启动阶段另暴露 Vite 彩色监听提示将 URL 用 ANSI 分段、旧 text.includes 无法匹配的脚本问题；改用 Node stripVTControlCharacters 规范化累积输出，兼顾跨 chunk 分割。捕获 CI banner 证明旧匹配 false、规范化 true；本机 FORCE_COLOR=1 的双语 6e 完整流程 **2 passed（23.5s）**，窗口隐藏。此前 NuGet onnxruntime 安装 ETIMEDOUT 单独重跑，不作为产品测试失败；完整最新提交 CI 继续跟踪。


最新主线完整 desktop-flow 已实际跑完：127 passed / 3 skipped / 3 failed（11.5m）。1b-6 project-flow/边界矩阵通过；新合入手册流程的重开断言仍依赖可能因正文溢出而移除的 title，改为核对实际 .timeline-annotation-text，再进入输入框核对值。练习项目测试硬编码 homedir/Documents，Linux 的 Electron documents 目录并不保证该位置；现为测试隔离 Documents 目录，创建、关闭、按该实际目录重开并清理，仅人工合成数据。四条恢复/练习流程定向 **4 passed（26.9s）**，独立 Documents 的练习完整链再验 **1 passed（6.0s）**，FORCE_COLOR=1 且窗口隐藏。该提交 source/格式合同未改。整仓 quality 与最新 Chromium（120 passed / 3 skipped，F4 2 passed）本轮均通过；最终完整桌面重跑继续记录于 PR Checks。


### 最终收口状态（2026-11-30 核对）

[#566](https://github.com/Abe-Junwei/Jieyu/issues/566) 的完成验收记录：2026-11-29 用户对部分转写继续、无原文译文／口译、波形手动定位最终手测明确回复“全部通过”；此前 6b 搜索与多选筛选已通过。收口 [PR #665](https://github.com/Abe-Junwei/Jieyu/pull/665) 已合并，#566 已按 completed 关闭；上文各轮未完成／失败／待抽验均是历史阶段记录，不再表示当前状态。本次只核对记录，没有重跑产品测试。
最终验证提交 31defd6b 的证据：[desktop-flow 130 passed／3 既有跳过及三平台 smoke](https://github.com/Abe-Junwei/Jieyu/actions/runs/46266485649)、[quality：Vitest 8387 passed／62 既有跳过](https://github.com/Abe-Junwei/Jieyu/actions/runs/46266485659)、[Chromium 121 passed／3 skipped，F4 2 passed](https://github.com/Abe-Junwei/Jieyu/actions/runs/46266507442)。没有新增 skip；本机用隐藏 Electron 和项目副本／合成项目。
1b-7 依赖已验收的完整作用域、草稿／回执恢复、N 段拆合及备注／确信／说话人菜单合同；#567 自用观察期与默认开关、安装包及真实 Whisper 验收仍独立，不因 #566 关闭视为完成。父规格其他未完成切片继续保留，不整体勾完或删除。


### 1b-6 后续缺陷修复（2026-11-30，独立于原完成验收）

用户确认时间细分子孙始终继承父段。首次新增回归 5 项失败，复现父段单改／子段可独改／scope 漏后代／结构变更可撤销及旧视图重试卡住；实现整树事务、完整 scope 和历史结构基准，保留最近已确认回执绑定并释放明确未提交的旧绑定。实机另发现客户端会自动跨新筛选重试，补 definitive 未提交标记与客户端回归，取消不再隐式提交到新视图。未知／已提交仍核实原载荷。
最终定向 Vitest 5 文件／44 项通过；隐藏 Electron 中英文父子菜单指派→筛选→撤销重做→清除→重开，以及既有目录筛选完整链，共 4 passed（33.7s）。旧夹具通过单改子段制造不一致，改为显式历史数据注入，隐藏依赖拒绝断言保留；错误夹具漏 operationId 与中文精确拒绝文案已修正，不删除断言或新增 skip。新增 full eval 案例 desktop-speaker-tree-and-view-retry。完整 CI 尚待本修复 PR 验证，不能沿用 #665 的全绿代替。

补充退出证据：旧拆分／合并／文本撤销／泳道锁 4 文件 58 项通过；typecheck、architecture guard、check:changed、desktop selectors、docs governance、workflow verify、严格定向 ESLint 与 diff 检查通过。agent smoke 4/4，完整 agent evals（含新增案例）21/21。没有新增 skip，原用户项目未写入。


### 1b-7 整片续接状态（2026-11-30）

在独立工作树按已确认 P01–P14 实施 A0–F2，完整逐项矩阵及本轮运行证据见[独立 tasks](../desktop-4ws-slice1b7-untimed-alignment/tasks.md#本轮逐项验收2026-11-30)。已包含独立粘贴、多行／Enter、零空隙组、临时补时、整树清时、明确子段分界、N 混合合并、同锚点调序、录音关联及点列表；不再以历史六项修复或 2 条局部 Electron 作为整片证据。父条仍保留未勾，等待 CI、用户最终抽验与观察期；不自动关闭 #584。

### #600 分轨续核与修复（2026-12-01）

- 用户确认执行分轨拖建缺口修复与真实桌面回归。旧勾选撤回：主体已落地不等于 #600 全部验收通过。
- 主层及关联层的空白轨道从实际绘制行解析唯一说话人，经既有 routeCreate / units.create 写入；多人共用自动行不猜测，单轨和波形保持原路由。起点检查与吸附仅消费目标说话人的段，允许其他说话人重叠。
- 新增“在其他说话人时间段内部起拖”的共享入口失败回归，修复前确定失败。锁定菜单按实际绘制行核对，避免假定模式切换后仍保持同一派生行号。
- 仍未完成：桌面折叠层的重叠窗口临时展开。当前只是普通整层展开并持久保存折叠偏好；旧网页的 8 秒局部临时展开没有接入桌面，不能记为通过。#600 保持开放，最终分轨人工验收待执行。
- 本轮独立工作树 `600-lane-closeout`：typecheck、8 文件 48 项定向单测、check:changed（18 项及 CSS architecture/a11y/视觉哈希/桌面选择器）、architecture guard、严格 ESLint（src 范围）、docs governance、workflow verify 与 smoke evals 4/4 通过。没有提高架构阈值、增加 CSS 白名单或更新视觉哈希。
- 中英文 Electron 菜单锁定、一人一轨、主层/关联层拖建、重开身份与毫秒读回、冲突提示与实际菜单解锁 2/2 通过；截图已查看。测试曾因菜单未完全关闭、可访问名带当前值、固定行号假设及窄卡片身份隐藏而失败，修正测试后通过，不 force、不 skip。最终追加“从另一说话人时间段内部起拖”后，中英文完整定向轮次仍为 2/2 通过（13.6s），同轮包含全部三次拖建、菜单锁定、冲突解锁和关闭重开读回。
- 使用说明影响已核对：本轮恢复既有轨道拖建合同，没有新增入口；离线手册构建及 guide:check 通过。

### 1b-7 人工验收确认（2026-12-01）

用户在获知剩余人工矩阵后确认“我验收完了”，人工验收已核销；该确认不替代 #600 的分轨验收，#567 自用观察与默认开关继续独立跟踪。此前本地核销记录因其他工作重置未提交修改，本节恢复该确认。

### #600 手测第 2 项：字号与分轨高度（2026-12-01）

- 第 1 项自动分轨用户通过；第 2 项一人一轨可选中，但用户反馈字号与高度互动不完整，保持未通过。
- 当前窗口复现：已存 layerHeight=119、fontSize=29，三个卡片仍固定 38px／42px 行距，正文行高 40.6px 超出卡片。层高单测修复前 expected=357、actual=134。
- 复用单轨层高/字号合同作为每行高度；总显示高度为单行高度乘行数。卡片位置和高度消费同一实时 CSS 高度，拖动预览及提交按行数折算，Esc 恢复；指针所在说话人行也使用实际轨道高度，不继续按固定 42px 命中。
- 用户窗口热更新后原 29px 字号对应每行 119px、卡片 111px，三行 357px；最终自动证据随后追加。该变化不修改真实时间、正文或说话人，不新增存储列。

- 最终自动验证：中英文 Electron 单轮 2/2（15.8s），主/关联层均检查实时卡片高、Esc 零提交、保存层高与字号、实际拖建身份、关闭重开层样式和语段读回；19 项相关单测、typecheck、check:changed（13 项及 CSS/a11y/视觉/选择器）、architecture guard、严格 ESLint、docs/workflow、smoke 4/4 通过。已查看实运行截图；本轮不更新 CSS 哈希。
- 测试过程：首次关联层字号断言早于读模型刷新，改为等待已保存字号实际呈现；一次重开后层菜单过早定位，改为等待读回样式；中途全局动画等待无法结束，主动中断并移除该等待。失败/中断轮次不计入最终 2/2，无 force/skip。
- 当前手测窗口已热更新，字号/层高第 2 项仍等待用户复验，不以自动化结果代替人工确认。

### 层头折叠与展开控件落地（2026-12-01）

- 用户确认 Pixso `164:1` 后实施。右侧常驻28px动作槽，距文字8px，箭头对齐层名首行；从属层折叠/展开保持槽位和位置，叶子层无箭头。长层名提前省略；压缩本层的28px行仍显示名称及完整可访问名称，隐藏辅助文字。
- 复用 IconTipButton、既有字典和现有选择/拖动/层菜单，不增加依赖、存储或新入口。辅助数目共用紧凑行，修复默认矮层名字被顶进时间尺、压缩行按钮超出28px的实测问题。
- 46项相关单测、类型/严格ESLint/stylelint、架构、路径CSS/a11y/选择器、smoke4/4通过。浅/深色及压缩层截图已查看，CSS基线仅在实运行核对后更新。最终中英文长层名 Electron 单轮2/2通过（16.7s），包括8px隔离、28px点击区、Enter/Space折叠展开位置不跳动、叶子无按钮、深色和压缩态、原分轨拖建与重开回归。初轮复现矮层标题被时间尺挡住和压缩态按钮越界，均修正后复验，无force/skip。
- 当前用户窗口已热更新；用户最终外观验收待确认，不推进下一条分轨验收。

### 层头控件用户验收通过（2026-12-01）

- [x] 用户在当前窗口复验层头右侧按钮收起/展开后明确反馈“通过”，核销本轮层头不压字、不跳动及文字正常显示。对应修复 c5e3bed7。
- 不扩大为 #600 整体通过：一人一轨的层高/字号联动仍待用户单独确认；锁定、分轨拖建等剩余手测继续逐条进行，临时展开缺口保留。

### 分轨手测第 2 项通过（2026-12-01）

- [x] 用户保持一人一轨，将 Transcription 层拖高再压低后明确反馈“通过”：三行高度与正文缩放联动、无裁切、松手不跳回。核销本项，含此前可正常选中的结果；修复对应 68ebc47e。
- 下一项为显式锁定到所选说话人当前绘制行，尚未人工核销。

### 锁定成功反馈（2026-12-01）

- 用户反馈“没有任何提示”后，读回确认白玛已锁定到第1行；用户随后要求成功提示。复用Toast与中英字典，写入、读回及刷新成功后显示“已锁定到第 {row} 行”；失败及切稿不弹成功。当前窗口已热更新，人工反馈验收待继续。
- 定向controller两项用例通过，覆盖提交前无成功、提交后正确行号、失败及切稿不误报。真实Electron同时断言锁记录与成功文案，再用实际关闭按钮关闭提示后继续层高及拖建回归。此前鼠标直接坐标拖动遇到关闭过渡，改为等待把手可交互后再拖，无force/skip。
- 初次单测mock每次返回新Toast对象导致worker异常退出；改为稳定mock后用例通过。生产也消费稳定showToast函数，避免Toast队列变化重新初始化分轨状态。

- 最终中英文Electron单轮2/2通过（18.0s），含成功文案、实际锁记录、提示关闭后层高与分轨拖建、重开读回；controller2项、typecheck、路径检查、架构、严格ESLint、docs/workflow及smoke4/4通过。未新增skip或更新CSS基线。

### 分轨手测第 3 项通过（2026-12-01）

- [x] 显式锁定：此前读回白玛已锁定第1行。补齐 efda04c4 成功提示后，用户要求重新拉起窗口并明确反馈“通过”，核销“锁定到这一行”及成功提示的本轮人工验收。
- 下一项为单轨重叠轮换，尚未人工核销；不据本项关闭 #600。

### 分轨手测第 4 项：单轨重叠轮换修复（2026-12-01）

- 用户反馈标记变化但前景与波形未切换，本项未通过。已按同一重叠组共享轮换，并通过既有正文离开保护更新当前句选择。定向用例覆盖保护确认前不切换、确认后前景及秒单位选择正确，以及关联投影同步、其他重叠组不变。
- 中英文真实 Electron 单轮2/2通过（18.5s），从关联层及主层分别点击计数，检查前景句、选中句和波形 data-wave-unit 同步；原锁定、层高、拖建、关闭重开回归仍通过。17项定向单测、路径检查18项通过。
- 纠正前两轮路径门禁记录：当时串行 shell 的最后命令成功掩盖了两处旧层高样式白名单指纹失效，不能据此称当时 check:changed 全通过。本轮已复核既有运行时几何样式并仅更新两处指纹，未增白名单/债务额度；完整 check:changed 本轮退出0。
- 手册影响核对：恢复既有轮换合同，无新增入口或操作，不需修改教程步骤。第4项等待用户同窗口复验，#600及临时展开缺口仍未收口。

- 最终类型检查、严格 ESLint、完整架构门禁、docs/workflow 及 smoke4/4通过；新增保护测试的 rerender 初始类型推断曾使 typecheck 失败，显式声明初始props类型后复验通过。

### 分轨手测第 4 项通过（2026-12-01）

- [x] 用户复验后明确反馈“通过”，核销单轨重叠计数、前景句、当前句选择与波形高亮同步；对应修复8a1af551。
- 下一项继续人工验收说话人轨道拖建身份；折叠层重叠窗口临时展开仍未实现，不据本项关闭#600。

### 分轨手测第 5 项通过（2026-12-01）

- [x] 用户按“一人一轨，在阿达行空白处拖建，新句段自动归属阿达”步骤反馈“通过”，核销主层轨道拖建身份。
- 下一项为关联译文层的说话人轨道拖建身份，尚未人工核销；临时展开缺口仍保留。

### 分轨手测第 6 项通过（2026-12-01）

- [x] 用户按“关联译文层切到一人一轨，在阿达行空白处拖建并自动归属阿达”步骤反馈“通过”，核销关联层轨道拖建身份。
- 下一项为从另一说话人已有句段覆盖的时间范围内起拖，检查目标说话人行可创建重叠句段；尚未人工核销。#600及临时展开缺口继续保留。

### 分轨手测第 7 项通过（2026-12-01）

- [x] 用户按“在阿达行空白处，从白玛已有句段对应时间范围内起拖，创建重叠句段且仍归属阿达”步骤反馈“通过”，核销跨说话人重叠时间起拖。
- 下一项为关闭并重开项目后的句段、说话人身份与显式锁定读回，尚未人工核销；#600及临时展开缺口继续保留。

### 分轨手测第 8 项通过（2026-12-01）

- 已实际退出验收Electron进程，以同一profile重启并重新打开同一项目文件夹；首页重新读回5个句段，含3个新增阿达句段。用户明确反馈“通过，继续”，核销本轮重开保存结果验收。
- 已返回转写工作区。下一项为切换自动分轨后的锁定冲突提示与解锁，尚未人工核销；不据重开验收关闭#600。

### 锁定冲突手测前置核对（2026-12-01）

- 用户切自动分轨后反馈无提示。只读SQLite核对主层锁定：白玛laneIndex=0、阿达laneIndex=1；两人锁定行互相避开，当前数据未形成预期冲突。此前仅按白玛单独锁第1行推定冲突的验收指引不适用当前数据，不将无提示记为产品缺陷或冲突验收通过。
- 保留用户两条锁定；尝试恢复自动分轨时菜单定位超时，未确认最终模式，不记为恢复成功。冲突提示与解锁人工验收待独立构造冲突前置。折叠层重叠窗口临时展开仍未实现。

### 锁定冲突场景准备（2026-12-01）

- 用户要求继续。原两条锁定备份至`/tmp/jieyu-600-pre-conflict-locks.json`，经既有layers.replaceLaneLocks仅暂时解除阿达锁定，读回确认保留白玛第1行；未改句段或正文。
- 主层从一人一轨切到自动分轨，真实窗口出现“白玛 的锁定行已被占用”，菜单出现“解除这几人的锁定”。这是自动观察证据，提示及解锁人工验收待用户确认。验收后可按备份恢复原锁定。

### 锁定冲突提示与解锁人工通过（2026-12-01）

- [x] 用户确认“能看到”，核销真实冲突提示；随后点击“解除这几人的锁定”并确认“消失，显示”，核销提示消失、句段仍显示。验收项目目前两人均未锁定，原两条锁定备份仍在。
- 用户要求继续补临时展开，并明确选择手动收起，替代旧实现8秒自动收起；不把旧定时行为继续作为桌面验收合同。

### 单行重叠窗口实施（2026-12-01，人工待验）

- 用户确认164:290并要求落地；按最终合同，收起态保留正文，计数轮换与箭头独立，展开仅将这一组分行；其他句段原位保留。当前前景句留在第0行，避免阅读句及入口移动，手动收起保持选择/波形高亮。临时窗口按层在内存保存，切稿/会话或模式变化清理，不写项目库或本机折叠/模式偏好。
- 将既有布局/模式/轮换从249行controller职责内拆至113行UI视图hook，并加入同类临时窗口状态；锁写入及读回仍由原controller处理。未新增依赖/schema/flag或提高架构阈值。
- 失败回归先证明旧布局展开后仍只有1行；实现后25项相关单测通过，含独立组、投影、保护延迟、切稿与重开、60秒不自动收起；check:changed21项及CSS/无障碍/选择器通过。类型检查、严格ESLint、完整架构、docs/workflow及smoke4/4通过；手册补充该入口，离线构建及guide:check通过。
- 最终中英Electron单轮2/2（19.8s）：主/关联层Enter展开与Space收起、焦点保留、句段数量/真实数据/选择/波形及本机偏好不变；开着窗口关闭项目，再启动恢复单行；原锁定/层高/拖建/读回仍通过。浅深色控件截图已查看，仅更新本文件CSS视觉指纹，不增任何白名单或债务额度。
- 首轮失败：新控件占据窄卡片中部，原测试点击卡片中心实际触发轮换，改在实际正文区域点击并立即断言选中；另有图标名大小写、字典参数类型、Map类型推断、测试act返回值和无障碍焦点peer写法均修正。补充重开用例曾写错英文Single row标签，修正后最终轮次通过；不force、不skip。
- 新版验收窗口已打开同一项目并切回主层单轨，等待用户逐条验收；旧实例占用文件夹已关闭。此处不把自动化证据记为#600人工通过。

- 最终用户项目实图发现后台正文透出，补充speakerCardFrame对非前景卡visibility:hidden；展开则全部可见，单测和Electron明确断言后台隐藏/前景可见。补丁后25项单测、check:changed21项、smoke4/4再次通过，最后中英文Electron单轮2/2（19.5s）。当前1440×900真实窗口收起态已复核正文清晰；实际三句链式重叠窗口已开/关复验，恢复单行供用户操作。

### 主层局部重叠窗口人工通过（2026-12-01）

- [x] 用户按“点击1/3旁下箭头展开三句，再点上箭头回到单行且前景句不变”步骤反馈“通过”，核销主层局部展开/手动收起；对应01ada815。
- 下一项为关联译文层的局部展开/收起及主层选择、波形保持，尚未人工核销；#600暂不据此收口。

### 关联层局部重叠窗口人工通过（2026-12-01）

- [x] 用户按“关联译文切单轨，箭头展开/收起，主层当前句与波形高亮不变”步骤反馈“通过”，核销关联层局部窗口及选择/波形保持。
- 最后一项为临时窗口展开时退出并重开项目，确认恢复单行且句段仍在；自动化已覆盖，人工尚未核销。#600保持待最终验收。

### #600 本轮分轨收口（2026-12-01）

- [x] 用户最后确认“通过”，核销临时窗口保持展开时退出并重开项目后恢复单行、句段仍保留。
- 本轮逐项人工验收已全部通过：三档分轨、字号/行高、层头折叠展开、显式锁定及成功反馈、重叠轮换与波形同步、主/关联层拖建身份、跨说话人重叠时间起拖、重开保存、锁定冲突及解锁、主/关联层临时展开与手动收起、临时窗口不持久化。原临时展开缺口已由01ada815补齐，#600本地实现及本轮人工验收收口；前文“尚未实现/待验”是当时记录，以本节最终状态为准。
- 自动证据沿用01ada815提交记录：中英Electron2/2（19.5s）、25项相关单测、类型/路径/架构/严格ESLint/docs/workflow/smoke4/4及手册构建检查。此后仅补验收文档，未改产品代码。
- 本地代码提交未推送或合并，GitHub议题尚未操作；本次收口不替代PR/CI及发布流程，也不扩大为#567观察与默认开关验收。


### 转写行视觉整理（2026-12-04）

- [x] 用户确认范围；专用token、导出、DESIGN与Pixso组件／亮暗局部容量矩阵同步；保留既有交互与文字布局规则。
- [x] 标准13/18、紧凑12/16、完整姓名容量让位、读写字体／行高／padding与徽标占位实现；不加色点，不变更人工确信度数据。
- [x] 本机定向Vitest16/16；真实Electron分批通过：新行视觉／保存回读2例、状态栏2例、失败／未知恢复2例、分轨重开2例、挂件缩放1例、窄重叠1例、文字布局500段／时间标记2例。明暗截图已审阅，候选图不入git。
- [x] typecheck、production build、architecture／changed／CSS a11y与哈希、docs／workflow、smoke6/6、pre-commit通过。smoke使用NODE_OPTIONS=--no-experimental-webstorage隔离宿主Node26实验全局。未推送／合并，Windows／打包版不在本机证据内。


### 1b-7 原始最终人工确认恢复（2026-12-11）

回查原始会话 01a23189-c820-7d31-bac3-13508ce57c0d：用户在助手 L64 已明确列出不同说话人合并及 T01–T10 剩余矩阵后，于 L75 回复“我验收完了”；L87 实际执行过核销，L93 已回复无需重复手测。独立规格已恢复最终人工完成门和 T01–T10，当前无人工补测项。此前“尚未反馈／待人工验收”的历史文字不能继续作为现状。CI 实际结果见独立 tasks 2026-12-11 核查；#584 远端关账、#567 和旧页总账保持各自边界，本次不关闭 issue、不改代码。


### #584 远端关账与下一项（2026-12-11）

用户明确要求关账后，GitHub #584 已更新为 CLOSED／completed，关账正文保留原始人工最终确认、合并 PR 及 main a80c6e0b 实际 CI 证据；父项同步勾选。当前转旧页台账分项核查和 #567 收尾，不再阻塞于 #584 人工验收，也不推进 1d-6。

#567 原始用户回复（会话 01a23189-c820-7d31-bac3-13508ce57c0d，L3265）为“尚未满一周／继续观察”；L3827 的“G1 和G2都跳过”只授权观察期内推进 1c，不等于观察已经完成。当前工作区开关默认已按后续决定开放，但从经过天数不能推断连续自用及无阻断；该事实须用户最新确认，不新增重复功能手测。


### #567 观察与 1b 收尾已核销（2026-12-11）

用户本轮明确回复“已满一周，且无未处理的阻断问题”，核销实际自用观察，不用提交日期代替事实。desktopTranscriptionWorkspaceEnabled 默认 true 已有既定决定，本次不改开关。GitHub #565／#566／#600 已关闭，#584 本轮关闭，#567 随本次确认关闭为 completed（closed_at=2026-12-11T09:01:58Z）。

本轮完成旧页 1b／1c 子项对账及测试映射，台账守卫通过；home／transcription 的后续归属、3b 完整语言正字法、#329 Chromium 迁移及 S8 退场不冒充完成、不再错误作为本片实现缺口。1b 功能／观察收尾完成；安装包、真实模型与首发总验收保持独立。
