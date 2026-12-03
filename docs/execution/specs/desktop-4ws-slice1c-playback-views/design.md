---
title: 桌面切片1c：播放与视图 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-02
source_of_truth: desktop-4ws-slice1c-playback-views-spec
depends_on:
  - ./requirements.md
---

# Design — 1c 播放与视图

## 1. 成熟方案扫描 / Research

- 实施基线main `cf253fda`（#701已全绿合并，本地/远端同步）；G1已核销，1c-2分轨验收仍保留。
- MediaController已有倍率/音量/循环、playRegion、三态视图；倍率初始1未读默认值；峰值总览强制波形。代码存在不等于完整验收。
- `settingsHelpers`/`settingsConstants`已有`jieyu:default-playback-rate`；复用key，隔离无旧依赖的读写，不造第二套偏好。
- `playbackKeys`只派发playPause/playSegment并排除输入/按钮；旧JKL经ReadyWorkspace接入，不能挂第二监听照搬。
- 旧VerticalView依赖TranscriptionEditorContext、useLayerSegments、writeChosenTimelineText等；实际有suite-a/b/c/d四个测试集。投影工具仍引用db类型/宿主工具，不能未经依赖审查就称独立纯模块。
- [ELAN选区播放](https://www.mpi.nl/corpus/html/elan/ch04s07s02.html)与[Audacity循环](https://manual.audacityteam.org/man/playback.html)：适配明确范围和同一播放时钟，见[全局/本段评估](../../plans/1c-playback-scope-research-2026-12-02.md)。
- [Adobe JKL](https://helpx.adobe.com/premiere/desktop/render-and-export/render-sequences-for-playback/play-active-sequence-in-program-monitor.html)供行业对照；用户已选择回听，不照搬倒放/加速。[MDN负倍率限制](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/playbackRate)仅为旧方案背景；倒放spike已撤销。
- 频谱复用已装wavesurfer的[官方插件](https://wavesurfer.xyz/docs/modules/plugins_spectrogram)与现有视口，拒绝第二FFT/播放器、全量复制长录音PCM、视图各存一份草稿。
- 结论：适配既有媒体/偏好/身份投影，无新增依赖/schema；既有频谱只验收。用户已授权实施；G1已核销/G2豁免，G3已批准播放精稿，4a/4b仍待独立确认；D0仍是4a独立关口。

## 2. 已确认行为与调用顺序

| 项目 | 合同 |
| --- | --- |
| 回听 | J每次从播放头退3秒，连续按累计，开头钳0，保倍率并自动正向播；不倒放 |
| 空格 / K / L | 用户明确更改“L快进3s，继续播放用空格”：L快进3秒并自动播放，与J共用整稿跳转、保倍率及退出区间逻辑；到末尾停住；K仅暂停快捷键。空格暂停当前播放并解除区间，再按从播放头继续整稿；J/L有按钮。 |
| 倍率 | 仅在工具栏调节，整稿/本段共用；临时只当前稿、切稿恢复默认；保存新默认立即覆盖当前临时倍率和实际播放 |
| 本段 | 波形/分屏选区旁提供试听/循环，纯频谱也在选区下缘提供同组操作；试听（含Shift+空格）从段首到段尾停住，保留文字选择。本段范围、状态与结束操作留在媒体区；关循环暂停并解除边界。循环仅单句/连续范围；无范围/不连续多选拒绝并说明；换句立即从头循环，清选暂停并结束 |
| 对读 | 左原文/右一个可切换译文层、双侧编辑；未译空格可填，无时间句保留但该行不播放 |
| 跟随 | 自动跟随，手动滚动/编辑暂停，仅点“回到当前播放句”恢复 |

### 回听与区间/分轨

- 桌面MediaController的输入是当前稿`audioUrl`，#701说话人行是同一录音的显示投影，不是多路混音。J始终操作活动主录音播放器；不根据鼠标/说话人行挑音源，不接管口译小播放器。
- 顺序：捕获活动媒体身份/播放头/当前倍率 → 清除本次循环与playRegion边界/seek guard → seek(max(0,t−3)) → 恢复捕获倍率 → 正向play。必要时从媒体hook提供明确解除区间API，不只改UI的loop布尔值。
- 现有`seekBySeconds`仅setTime不清segmentBounds；`stop`/全局toggle会清边界，不能把toggle误当幂等play。实际API落位以失败回归决定，不新增并行时钟。
- 回听允许越过原范围起点并播过其终点；保持语段/说话人选择及正式时间，不因3秒前遇另一条轨自动换句。媒体切换后取消旧命令，不能将迟到回调应用新稿。

### 键位注册与冲突（ADR-0100 E13）

- 在KeybindingService注册`replayBack`→j、`pausePlayback`→k、`seekForward`→l，category playback、scope waveform；label走dictKeys/字典，实际ID开工时再去重。
- 已核对DEFAULT_KEYBINDINGS：playPause=space、playSegment=shift+space，新增前无J/K/L默认动作；保留ID与用户override，无迁移，改绑留E13。统一playbackKeys/usePlaybackHotkeys派发到同一播放动作，桌面flag关闭时新动作不消费事件。
- 冲突测试覆盖已有用户override占用j/k/l、大小写/修饰键、同作用域及更高优先级动作；已有映射优先，新动作冲突键禁用并说明，按钮可用，不删除/改写旧override，不双重执行。
- 固定默认键可查，补输入/contenteditable/IME/defaultPrevented/普通按钮/浮层/失焦保护（播放按钮聚焦时允许JKL，空格仍激活按钮）；不新增改绑UI/编辑器。旧override只做兼容读取与冲突保护，改绑功能仍留切片7。

## 3. 切分与旧对读依赖关口

| 小片 | 工作与退出点 |
| --- | --- |
| 1c-1 | 现有倍率/句段循环复验，补范围与默认偏好；媒体级断言通过后用户验收 |
| 1c-2 | 回听/JKL注册与按钮；原区间播放及#701多轨下实际回退、越界播放、倍率/身份不变 |
| 1c-3 | 既有频谱验收；浅/深色×宽/窄窗截图及共享视口/播放核对，不重复开发 |
| 1c-4a 投影接入 | 先完成D0依赖报告，再做桌面DTO投影/读定位；无编辑能力宣称 |
| 1c-4b 双侧编辑 | 仅4a通过后接既有正文写入/guard/撤销、跟随与恢复；关闭重开读回 |

- **D0必须独立退出**：列VerticalView/GroupList/投影工具及传递import，区分type-only与运行时；标出Dexie、旧context/controller、写路径、草稿及事件订阅，每项给“复用/提纯/桌面重写”及理由。
- 同时把suite-a/b/c/d业务断言映射到桌面测试：一对多/缺译/多宿主/无时间/筛选、选择、双侧保存、失败/撤销。报告、依赖图和断言映射经审阅且无未定写路径，才允许4a代码开工；不能仅填文件名即过关。
- 4a输入限定桌面unit/层/宿主DTO；复用可隔离纯函数，否则提纯最小映射，禁止导入旧VerticalView/旧Dexie编排。4a是内部工程交付，不作为最终可编辑对读发布。
- 4b以layerId+unitId识别目标，复用当前正式正文/草稿/500ms/IME/离开守卫和撤销；切视图不可卸载未保存/录音状态，不按时间猜关联。

## UI 精稿对照

Pixso [C 版四态](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=178%3A1127) 已确认。波形左侧纵排显示模式、吸附和增益。三项共用方形图标热区的状态样式。展开为 32px 高并显示名称，折叠为 28px 高且只显示图标。波形图标用 Lucide AudioWaveform，显示模式在右侧横向展开。增益右侧显示竖向滑条，倍率在轨道右侧，点击轨道内的 1× 刻度可复原。折叠时调节增益临时让出 48px，波形和标尺使用相同的左侧宽度。纯语谱隐藏增益，吸附沿用当前拖拽目标与 Alt 临时绕过。

复核 Pixso 175:38596，沿用既有波形和时间尺指针外观。参考如是我闻同帧提交的做法，桌面时间尺读取同一个波形渲染器已经提交的播放头位置。

复核 Pixso 175:38596。波形沿用既有布局。参考 Praat LongSoundEditor 仅读取可见区附近的做法，从 80 px/s 开始在可见区读取 48 kHz 单声道采样。以屏幕像素分组并保留极值顺序，采样数据就绪后用短淡化将粗包络换为细节波形。沿用 Pixso 175:38596 的波形布局，粗细两层共用录音峰值标尺，进入过渡前提前读取采样。概览仍使用波峰包络。

复核 Pixso 175:38596 的顶栏视图区，沿用原位菜单和时间轴。桌面波形改用现有示波图式。长录音保留预计算波形，语谱与分屏按可见横轴请求 FFmpeg showspectrumpic 分块，使用现有滚动、缩放与播放坐标。切换录音、模式或可见块后取消过期请求。缩放后以可见时间和设备像素密度确定每块横向采样列数，并按区间和列数缓存。参考 Audacity 的水平时间缩放与独立的频率分辨率，保留频轴，横向重算。

- 对读沿用 Pixso `175:38593` 的单格焦点。关联译文格或主原文格选中共享句段后，删除快捷键均打开整段删除确认。关联译文格右键的清空仅清除本层正文。

- 对读分叉收口沿用 Pixso `175:38593` 的对读排版与 `175:3179` 的状态栏区。复用轨道状态栏语义，保留句段序号、保存反馈和待对齐统计，边界时间输入只留横向。复用既有段落续写、撤销栈及状态反馈。

- 双列正文交互对应 Pixso `175:38593` 中选中与单格焦点状态。普通点击先选中句段，已选中时再次点击对应格进入编辑；空译文可直接点击填写。

- 已确认 Pixso `175:38593`（亮色 `175:36085`、深色 `175:36918`、窄窗焦点 `175:37751`）。对读列头的列名用 12/18 次级墨色，层名与 16 px 箭头共用无边框触发器，悬停淡底、焦点中性描边。长层名在触发器中省略，菜单换行显示全名，层样式继续走右键。

- 对读原译列头沿用 Pixso `172:88`、`172:1953`、`172:4728` 的分列布局。排版随层头右键菜单提供，保留键盘菜单快捷键。

- 波形区在待对齐时也采用常规 224 px，对照 Pixso `169:1121` 与 `172:88`。待对齐列表继续独立滚动。

- 对读空译文格按用户确认留白，对照 Pixso `172:88`、`172:1953`、`172:4728` 的双列状态。空格保留可点击编辑范围和辅助技术名称。

- 已核对用户批准的 Pixso `169:1121`，整稿倍率菜单 `169:1123`、波形本段透明态 `169:5574/169:6105`（默认隐藏，进入波形或键盘聚焦显示，悬停浅底见 `169:7167`）、纯频谱本段 `169:2252`（同样在选区下缘，共用透明按钮样式，深底用亮色图标）；1c-1接倍率、本段与全局分工，1c-2沿用该稿双三角图标及悬停提示；对读另审。
- `useDesktopTranscriptionMediaController`盘点时268行：先按职责拆播放动作/偏好至`useDesktopPlaybackController`候选，保留视口装配；不得提阈值。
- `KeybindingService`/`desktop/playbackKeys`/`usePlaybackHotkeys`管注册与唯一键入口；媒体hook只提供幂等播放/解除范围等核心能力；页面只装配。
- `useDesktopPairedReadingController`候选管DTO投影/当前译文层，编辑仍复用既有正文controller；hook<300行/<12 hooks，依赖清单决定最终落位。

- 两列调整沿用 [W3C Window Splitter](https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/) 的竖向分隔线、方向键与范围语义。保留两列最小阅读宽度，两列共享滚动；双击恢复等宽。

## 5. 独立flag与兼容

| 拟定flag（均默认false） | 范围与关态 |
| --- | --- |
| desktopPlaybackControlsV1Enabled | 1c-1默认偏好立即应用/新循环规则；false保既有倍率/播放/循环入口与行为 |
| desktopReplayHotkeysV1Enabled | 1c-2新J/K/L及对应按钮；需controls flag同时true；单独true视为不启用，不截获键位 |
| desktopPairedReadingV1Enabled | 4a内部投影预览/4b最终可编辑对读；与播放flags独立，false不显示新视图入口 |

- 不设统包flag；1c-3不新增flag。测试00/10/11及无效01组合、对读独立开关和旧路径回归；不改1b/#567默认值，后续放量另行确认。
- ADR-0134定范围，ADR-0100 E01/E02/E04/E06/E13/E14及ADR-0131定保存/键位/资源/隔离；新协议/依赖须另审。本次只文档，不注册flag或动作。

## 6. 验证与证据

- 1c-1媒体级：有已知标记/时长的合成录音；观察实际HTMLMediaElement.playbackRate与currentTime增量/经过时间，在容差内核对0.75×/1×/2×；渲染UI倍率一致。循环跨端点回跳、暂停/清选后停止推进、换稿旧边界不残留；偏好重开读回，文件hash/units不变。不能只测mock seek/setRate。
- 1c-2媒体级：在playRegion内及#701的重叠说话人轨/关联层回听，验证t−3、累计/0秒、退出循环、播过旧终点、未换音源/选中句，按钮与键位同结果。
- `tests/e2e-desktop/playback-views.spec.ts`按`1c-1/2/3/4a/4b`命名；1c-3复跑既有`spectrogram or split keeps zoom`并补浅深×宽窄截图/滚动/播放，PNG留CI artifact、不入git。
- 纯函数/控制器测偏好、范围、迟到回调、KeybindingService有效keymap冲突、DTO与编辑目标；相关旧回归、精稿实图与用户抽验分开记账。
- 每片门禁见tasks；全量desktop-flow交CI，本机只grep。1c-3在cf253fda基线上3/3通过（21.9s）、16图已实看；复验修summary误收侧栏及暗色播放图标对比度，静音fixture不代表真实谱线质量/用户抽验完成。

## 7. D0盘点与迁移决定（2026-12-01；精稿待确认）
- 运行时依赖图：VerticalView → EditorContext/GroupList/verticalChrome/useLayerSegments → LayerSegmentQueryService/旧db；GroupList → TimelineLaneDraftEditorCell/TimelineTranslationAudioControls → 旧编辑与录音编排。整体不复用；React/Locale/DTO类型边单独保留，不能把混合import全算type-only。
- 投影依赖图：buildVerticalReadingGroups/verticalReadingHostFilter/helpers → db/types的树父函数/translationHostLinkQuery/宿主查询/LayerOrderingService；helpers还带TimelineBadges。其时间重叠猜关联和同文合组不适合桌面身份合同，桌面重写最小DTO投影，不导入这些运行时模块。
- 桌面读图：DesktopProjectRead.layers/links → 以hostLayerId/parentUnitId/unitId关联、sortOrder保序；symbolic-association按同unitId，独立译文段按parentUnitId，禁止时间猜测；缺译保空格，多宿主仅显式宿主，筛选沿现有viewModel，未标时间保留。
- 写图确定：两侧editor → textKey(layerId,unitId) → 既有draft.edit/commit/leave → layerTextStore → read.saveText → updateUnitText/同事务正文与撤销 → unit.textSaved → Query刷新 → 关闭重开读回。独立译文段写自身ID；空关联格写源unitId+译文textLayerId，不创建虚假时间段。
- 订阅/草稿：不复用旧useLayerSegments的订阅与旧context草稿；共享现有单一DesktopDraftGuard/IME/500ms/失败离开守卫，复用播放时钟订阅并清理；只卸载视图、不卸载媒体或draft宿主。
- 断言映射：suite-a选择/宿主/缺译/状态标记→投影+1c-4a；suite-b一对多/共享目标/源译双编/取消/失败→投影+1c-4b；suite-c多宿主/失配/外部选中/键盘→投影+1c-4a/4b；suite-d层菜单沿既有入口。录音/STT、布局分隔器等旧附带功能不整体移植，沿既有独立入口，未宣称迁完。
- 五项旧台账维持未关账：spectrogram→1c-3；playback-speed-loop/playback-defaults→1c-1；jkl-shuttle→回听替代倒放（已获用户确认）；vertical-paired-view→4a/4b。逐项实际证据后再标ported，不因本次盘点勾选。
- 精稿新增Pixso `168:1`，播放浅/深/窄、倍率/循环提示、两列对读及恢复跟随已实看；用户确认仍待回执。既有投影/宿主过滤/草稿守卫/分层正文/撤销5文件85测试通过；D0读写边界已记录，4a复核已完成：desktopPairedReadingProjection 仅 type-import 桌面DTO，定向 11/11；对读改稿 Pixso 172:86（宽窗跟随、编辑失败、译文层菜单、窄窗）共用原播放工具栏、波形/时间尺与播放头，下部双列共享滚动；切换采用已确认的 Pixso 172:4481 左轨 28px 按钮：同色连续底形右侧收窄，可见图标间距 18px、组内点击区间距 4px、组外 12px，仅转写页出现，复用旧版 Columns2/Rows3 及单按钮翻转；已确认。对读白／中性悬停／横向同款选中边框／单格焦点，紫色标识播放。顶栏波形视图右侧纯图标跟随按钮，回到播放句同时恢复跟随；译文菜单底色不透明，4b 保存失败用全局可重试 Toast。Pixso 172:88、172:1953、172:4728、175:52。对读正文右键沿横向桌面句段菜单，原文用句段作用域，译文按实际格的层和单元路由；对读菜单排除共用边界与拆分，右键选段不跳播放头；原译表头复用横向字体、字号、粗体、斜体控件，单格展示既有备注与确定度标记。原文下拉区分独立原文层和同宿主正字法层，独立换层同步波形与译文选项；两列表头右键复用横向层管理，分隔线支持拖动、键盘和记忆宽度。
