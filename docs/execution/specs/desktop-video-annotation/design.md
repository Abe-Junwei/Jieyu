---
title: desktop-video-annotation design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-10
source_of_truth: desktop-video-annotation-spec
depends_on:
  - ./requirements.md
---

# 完整视频与视觉材料标注设计

## 1. Research

- [ELAN 手册](https://www.mpi.nl/corpus/html/elan/ch04s04s28.html)采用共用时间轴和前后逐帧。其[维护者讨论](https://archive.mpi.nl/forums/t/video-processing-time/3282)记录了整数毫秒寻址和双向定位的差异。沿用视频与标注共轴的交互，从实际帧时间索引取相邻帧。
- [MDN 的帧回调](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback)报告提交给合成器的帧和 `mediaTime`，可能错过帧。用原生定位请求和帧回调验证目标画面。平均帧率和 `seeked` 无法独立确认帧身份。
- [FFprobe](https://ffmpeg.org/ffprobe.html)的 `-show_frames` 可作为本地对照。单靠排序包时间戳无法证明呈现帧顺序或映射，窗口索引须验证定位覆盖。沿用已有 FFmpeg 构建与许可证，随 `scripts/build-desktop-ffmpeg.sh` 构建同版本 ffprobe，新增 Matroska/WebM 读取能力和 H.264、HEVC、VP8、VP9、AV1 解码路径，视频编码能力维持原范围。参考 [FFmpeg 时间戳选项](https://ffmpeg.org/ffmpeg.html)及[许可说明](https://ffmpeg.org/legal.html)核定交付方式。
- [Premiere 输入格式](https://helpx.adobe.com/premiere/desktop/organize-media/import-files/supported-file-formats.html)、[Resolve 编解码矩阵](https://documents.blackmagicdesign.com/SupportNotes/DaVinci_Resolve_21_Supported_Codec_List.pdf)、[Final Cut Pro 格式手册](https://help.apple.com/pdf/final-cut-pro/en_US/final-cut-pro-user-guide.pdf#page=51)和 [Avid 的 AMA](https://www.avid.com/plugins/ama-plugins)支持按封装、编码、平台和扩展能力描述输入。[OBS 录制说明](https://obsproject.com/kb/audio-video-formats-guide)补充多种封装和编解码组合。验收按实际样本记录能力，扩展名只用于初筛。
- [Premiere](https://helpx.adobe.com/premiere/desktop/organize-media/ingest-proxy-workflow/create-proxies.html)和 [Final Cut Pro](https://support.apple.com/en-sg/guide/final-cut-pro/verb8e5f6fd/mac)都将原件与可切换副本关联保存。解语沿用同一来源身份并验证时间线，以保证既有句段仍对应正确画面。
- [Final Cut Pro 的定位原件](https://support.apple.com/en-us/guide/final-cut-pro/ver26f5c8c9/mac)在重新关联前核对媒体属性。解语复用资料库的同内容接回操作，核对原件 SHA-256，并保留被替换的损坏字节。[美国国会图书馆的完整性管理](https://www.loc.gov/programs/digital-collections-management/inventory-and-custody/data-integrity-management/)用摘要清单核验存档文件。日备份沿用 JYM 的摘要校验和原子发布，将必须保留的副本存入独立条目，避免把转换后字节写到原件路径。

## 2. 架构选择

### 第一批 · 无音轨视频开稿

- 采用显式持久状态 `ready-video-only` 表示已验证画面、无音轨、正时长、已关联 `media_id`。现有 `no-audio` 继续表示尚未达到可开稿条件的无音轨资料。保留原资料 ID、文件身份、来源、许可和关联，晋升沿用已有资料与媒体登记事务。新项目格式统一更新 SQLite 状态约束、文稿源触发器、备份与交换的读写规则及冻结记录，格式号按基线核定。既有开发格式数据无需转换。
- 两个入口共用资格判断。直接导入或从当前项目资料库选择时，同一业务操作验证素材可读且仍是当前版本。来源变更、取消或失败时，不得写入半成品文稿、重复媒体或提前清理原件。
- 以**经验证的视频呈现时间轴终点**为标注上限。第一批对 Electron 原生可播源读取有限、正值的 `HTMLVideoElement.duration`，并验证首尾实际可呈现及终点语义。探测时长仅作交叉检查；时长不明确或与实际呈现范围冲突时须核查，禁止用音轨末尾或容器估值截断。后续帧索引验证最后一帧的呈现区间与时间轴终点，区分容器声明、画面终点及播放器尾部行为。保存边界沿用统一的整数毫秒转换。
- 继续由 WaveSurfer 管理同一个原生 `<video>` 与共用的播放头、标尺、跳转和范围播放。无音轨分支绕过桌面波形取峰与音频解码，保留需要的播放器宿主。先验证使用实测时长和最小平直峰值进入现有预计算入口的可行性；占位数据只供播放器初始化。无音轨时沿用波形控件栏和可操作时间轴，波形渲染回调留空，跳过样本和频谱绘制。保留视频、标尺、句段和标注层。媒体事件随来源清理，忽略旧来源迟到事件。

### 第二批 · 逐帧定位

- 可靠的实际呈现帧索引是精确逐帧的前提，Electron 主进程使用与 FFmpeg 同目录的 ffprobe 索引解码后帧起点，按容器起点换算到播放时间轴。索引保存在当前打开的播放器中，限制为 30 秒、16 MiB 和 180000 帧。非单调或缺失的帧时间直接使索引不可用。可在目标帧呈现区间内取中点寻址，用呈现回调验证结果；毫秒级自由赋时保持原有入口。按当前帧取时记录该帧起点，并在写入句段时转为毫秒。
- 「设为句段起点」「设为句段终点」以单一已选定时句段和当前已验证画面为前提。桌面存储复用单边提交事务，以回滚预检判断各自是否会产生合法变更，覆盖 10 毫秒下限、媒体、相邻段和上下级句段约束。帧、选区、媒体或项目读回发生变化时重新核对，等待校验和写入期间禁用相应操作。
- 缺索引或无法验证呈现时，继续播放、跳转和毫秒赋时，关闭精确逐帧与当前帧取时。首尾停在边界，连续动作保持顺序，换源撤销在途定位。帧索引是绑定原件或副本内容版本的可重建数据。

### 第三批 · 兼容播放副本

- 按需经用户确认生成。先在 Electron 开发运行态验证解码和输出能力；能通过换封装保留时间轴时优先换封装，其余采用验证通过的转换。允许用户安装明确支持的厂商解码组件，检测版本并区分缺失、版本不兼容与原件异常。组件就绪后由解语执行，依赖、授权、分发和平台支持写入 ADR。本规格不预选输出编码器或宣布尚待实测的格式已支持。
- 首轮候选使用同一 FFmpeg 9.1 构建。先尝试 H.264/AAC 换封装为 MP4。换封装未通过端点或音画校验时才尝试转码。macOS 验证了 VideoToolbox H.264、AAC 和 MP4 的组合。Windows 候选为 Media Foundation `h264_mf`，待 Windows 开发环境实测后决定。FFmpeg 的 `copyts` 和 `fps_mode passthrough` 仍可能受封装器的时间戳处理影响，接受副本前须比对按同一原点换算的全部帧起点、末帧呈现终点和每条音轨的音画偏移。只检查帧数、起点或容器时长会漏判。参考 [FFmpeg 时间戳说明](https://ffmpeg.org/ffmpeg.html)、[微软 H.264 编码器文档](https://learn.microsoft.com/en-us/windows/win32/medfound/h-264-video-encoder)及[随包分发许可说明](https://ffmpeg.org/legal.html)。
- VFR 转码同时使用 `-fps_mode passthrough` 和源流时间基（实验命令为 `-enc_time_base:v demux`）。Galaxy 原件证明仅用 passthrough 仍会量化时间。分别核对解码帧起点、末帧呈现终点、Electron 时长、每轨音频偏移，保留实测的差值。iPhone 样本出现解码帧起点完全相同、播放器时长相差 1.655 毫秒的情况，记录该差值供确定播放器时长阈值。
- 厂商组件分开验证。BRAW 有 [Blackmagic SDK](https://www.blackmagicdesign.com/in/developer/products/braw/sdk-and-software) 和[官方原件样本](https://www.blackmagicdesign.com/fi/event/blackmagicrawinstaller)。N-RAW 可沿 [Nikon 确认的 RED R3D SDK 路径](https://nij.nikon.com/news/products/2025/0403_01.html)与 R3D 一起验证，但分别保留样本及兼容结果。ProRes RAW 在 macOS 可从 [AVFoundation / VideoToolbox](https://developer.apple.com/videos/play/wwdc2020/10090/)验证。Apple 的 [Windows ProRes RAW 插件](https://support.apple.com/en-ca/106401)列出特定兼容应用，不能以已安装作为解语可调用的证据。每条路径先确认运行时解码和授权，再进入 SDK 集成设计。
- 2026-12-11 完整 ProRes RAW 实验支持优先适配 macOS 已有 AVFoundation 解码路径，避免重复实现 RAW 解码器。系统导出的视频与原生 PCM 可复用现有 FFmpeg 制作 H.264/AAC；源呈现帧和音轨范围以原生读取为对照，再独立验证输出。默认原生导出、原始 AAC 直接换封装及仅修正容器时间戳均有音频反例，不能直接上线。实验方法与边界见 tasks 的「专业 RAW 续验」；后续接入已实现原生 helper、开发构建与现有按钮接线，完整原件的应用内读回见 tasks；打包分发与其他平台仍待后续验收。参考 [Apple 的原生解码说明](https://developer.apple.com/videos/play/wwdc2020/10090/)和 [AVAssetTrack 的轨道映射](https://developer.apple.com/documentation/avfoundation/avassettrack/segments)。
- 按原件内容版本绑定副本。先写项目临时路径，经完整解码、Electron 实际播放和帧时间、首尾、音画偏移验证后原子提交。取消、异常或来源变更时清理候选。可用音轨听写可与副本制作并行；切换副本保留来源身份、播放位置、选区和编辑状态。
- 原件缺失或损坏时持续提示并保护唯一已验证可用的副本。正式备份默认排除可重建副本，必要时自动纳入唯一可用副本，恢复时保留原件身份和异常。交换继承原件共享权限，原件异常时经明确确认才可用允许共享的副本，支持仅传文稿及标注。清理、备份和交换提交前重新校验来源身份、可用文件及当前权限。

### 首个可手测切片

- 入口为转写工作区视频面板。仅对同一项目文稿已绑定的普通 H.264、HEVC 与 ProRes 422 做验证。支持复制视频流、必要时转 AAC，以及实测可用的 macOS VideoToolbox 转码路径。HDR 优先验证换封装，拒绝未验证的色彩转换。专业 RAW 使用单独的验证记录。
- 主进程在系统临时目录制作候选，验证全部解码帧、末帧、逐轨音频和 Electron 原生载入，再通过现有项目文件暂存和原子发布。副本与选用状态以文稿、媒体 ID 和原件内容摘要绑定，项目读回需核对原件和副本摘要。首轮复用现有项目目录和文件写入接口。接管走文稿现有媒体读取入口。原件丢失或摘要不一致时，在同一文稿、媒体 ID 和内容版本下重新验证副本摘要。同一文件戳的重复读取复用校验结果。紧急接管不写显式选用标记。日备份仅在原件缺失或损坏时收录已验证副本，JYM 的 `video-proxies/` 保存副本和摘要清单。恢复按原文稿、媒体 ID 和原件摘要推导项目内路径并重新核对内容。原件记录、异常原因及手动选用状态一同读回。此扩展沿用当前 JYM 的 32 MiB 包上限。共享权限由原资料明确记录，未勾选时关闭媒体交换。文稿视频交换默认选完整且授权的原件，异常时默认选仅文稿和标注，经明确选择且保存前再次校验才收录副本。用户从打开交换包入口将 JYT 或 JYM 安装到单独的空目录。视频面板的移除操作复用确认弹窗，提交前按原件身份和文件戳再次校验，只将可重建副本送入系统废纸篓。
- 渲染层以同一原件身份接入现有 WaveSurfer 播放恢复路径。选区、编辑状态与文稿继续使用原有身份，播放 URL 切换到验证过的副本。项目重开读回已选用的副本。

## ProRes RAW 接入切片（开发运行态已验证）

- 用户在完整原件工具链验证后明确授权接入现有生成、切换、保存重开流程。复用 AVFoundation 原生解码与既有 FFmpeg；不新增运行库依赖，不改数据库格式和界面。既有视频功能开关继续控制入口。
- `electron/native/proresRaw.swift` 负责有界解码、实际呈现帧／逐轨范围、流式 PCM WAV 和原生视频导出；`electron/proresRaw.ts` 负责子进程取消／超时、FFmpeg 组合、严格读回校验。`electron/videoProxyIpc.ts` 仅路由生成并复用摘要、原子发布、选用标记和播放确认。开发构建由 `electron/vite.config.ts` 编译 helper，`electron/main.ts` 仅在非打包 macOS 注册。
- 不采用直接原生音频导出或 AAC 时间戳补丁，二者已有反例。接受前须逐项核对全部原生帧、2 毫秒内的逐轨边界和固定零偏移的 PCM 信号窗口；不能仅靠较宽的既有音频边缘容差。PCM 单轨证据限制为 128 MiB，超限失败而非截断。
- 验证：`npm run typecheck`、定向 `vitest`，以及完整真实 ProRes RAW 的桌面流程，断言生成／取消／重试、切换、进程重开、正文和 500–1750 毫秒边界、原件摘要与选用标记。相关普通视频副本流程回归。执行架构、文档、工作流与桌面选择器检查。真实原件和实拍不进 git；安装包仍不在本轮验收内。

## UI 精稿对照

三批精稿集中在 Pixso 的[三批评审画板](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=251%3A584)。第一批复用[视频控件 V2](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=221%3A5617)和既有新建文稿表单。第二、三批以当前分支 Electron 实拍为底图，新控件、提示和对话框保留为可编辑图层，待确认。

| 批次                                                                                                           | 精稿范围                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [第一批 · 三帧](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=251%3A586)        | 从本机导入与从项目资料开稿各有预选状态，显示可标注和无音轨。重开状态保留视频、波形控件栏、标尺和标注轨，波形画布为空。                                                                                                                                                                                       |
| [第二批 · 七帧](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=251%3A587)        | 暂停时在视频面板标题下、画面上方放置前后逐帧和取时控件。帧起点单独可见，原播放进度条留在底部。 底部操作组按内容宽度自然换行，能容纳时保持同排。首尾分别禁用跨界操作，未选句段时仍可逐帧，精确定位不可用时保留播放、跳转和手输毫秒。取时成功反馈带撤销。另用 800 × 568 的英文无音轨重开面板对照窄窗双行控件。 |
| [第三批 · 九帧](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=251%3A588)        | 不兼容入口、生成确认、后台进度与取消、校验完成与切换、失败重试、组件缺失与重新检测、原件异常时继续使用唯一副本、正式备份保护与交换确认。                                                                                                                                                                     |
| [第三批 · 原件找不到](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=251%3A7760) | 在视频标题下使用现有内联状态区，首行提示异常，次行显示正在使用副本。定位原件使用系统文件选择器，校验失败经公共 Toast 提示，保留视频面板的原件异常状态。日备份说明位于状态区次行。                                                                                                                            |
| [第三批 · 交换内容](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=251%3A8349)   | 复用公共确认面板和选项。原件异常时选中仅文稿和标注，获得授权时可改选兼容播放副本。                                                                                                                                                                                                                           |
| [项目资料信息](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=216%3A1288)        | 在许可与访问说明下的现有字段组追加普通复选框，保存于原资料。                                                                                                                                                                                                                                                 |

逐帧图标参考 [Premiere 的单帧步进](https://helpx.adobe.com/archive/en/premiere-pro/cc/2015/premiere_pro_reference.pdf#page=217)的单三角加竖线。解语沿用自己的 IconButton 与 skip-back、skip-forward 图形，用可见的「逐帧」分组、独立焦点和「前一帧／后一帧」提示与无障碍名区别于秒级快退快进。[After Effects](https://helpx.adobe.com/after-effects/desktop/view-and-preview/preview-video-and-audio/previewing.html)分开单帧与首尾动作，[ELAN](https://www.mpi.nl/corpus/manuals/manual-elan.pdf#page=121)用 F 区分逐帧与按秒跳转；本稿保留名称区分和首尾禁用状态。窄窗将两项取时动作放到顶部栏的第二行。

底图来自本次 macOS Electron 回归。有声视频采用 `video-sync.spec.ts` 的 zh-CN 1440 × 900 实拍，第一批的无音轨工作区与第二批无音轨窄窗均采用 `project-assets-ui.spec.ts` 的保存重开实拍，已对照波形控件、空白画布和标尺。底图中的素材是测试样本，逐帧与副本状态为设计图层。

浮层精稿以现行公共组件和运行态为基准。取时反馈使用 Pixso 公共 Toast 的成功实例，整窗底部居中，距底 64 px 加安全区，保留状态点、撤销和关闭。第三批的确认、重试、组件缺失、备份和交换使用公共 Modal 的标题、正文和操作区，按内容自适应，沿现行遮罩、关闭控件和右对齐操作栏，标题下无分隔线。生成进度、可切换和原件异常是视频面板内联状态。 定位原件失败、移除副本失败、导出结果及全屏请求失败使用同一公共 Toast；全屏期间将公共 Toast 宿主挂在全屏容器内。播放器载入、画面不可用及逐帧可用性在各自控件旁持续显示。

首个实现对照第三批画板的 `251:4797` 生成确认、`251:5391` 内联进度与取消、`251:5983` 就绪切换、`251:6572` 失败重试。精稿验收需要单独核对新增图层。先确认公共组件主件或定制槽的依据，再分别检查宿主位置、布局与内容高度、遮罩和操作区。运行态截图只验证底图。至少对照一张运行态 Toast、一张运行态弹窗及各类新增图层的截图，核对后再将该批标为可实施。

第二批取时操作使用实际呈现的帧起点。第三批先校验副本再开放切换，保留播放位置、选区和编辑状态。有可用音轨时可以继续听写。原件异常时备份自动收录受保护副本，交换默认仅文稿和标注，权限允许时由用户显式选择兼容副本。中英文、窄窗、键盘和状态反馈随实施实测。

## 3. 落位

| 类别                 | 复用入口与职责                                                                                                                                                                                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 状态与业务操作       | `src/db/desktop/schema.ts`、`projectAssetCandidates.ts`、`projectAssetImport.ts`、`manuscriptSource.ts`、`manuscriptMedia.ts` 承载数据结构、准入和同事务晋升。                                                                                                                                                      |
| 派生与路由           | `src/pages/desktopAssetDisplay.ts`、`DesktopMediaPicker.tsx`、`useDesktopAssetImportPicker.ts` 共用资格与说明。ReadyWorkspace 保留现有装配边界。                                                                                                                                                                    |
| 副作用与操作         | `electron/projectAssetIpc.ts`、`mediaProbe.ts`、`mediaVideo.ts` 承接探测与取消；`src/pages/useDesktopVideoController.ts`、`DesktopVideoWorkspace.tsx`、`src/hooks/media/useWaveSurfer.ts` 承接共用播放、呈现验证和取时。                                                                                            |
| 持久化与文件生命周期 | 沿 `src/db/desktop/projectAssetFiles.ts` 复用项目内路径检查、内容摘要与暂存；从 `projectExchange.ts` 的 `exportDesktopJym` 和日备份入口验证文件边界，交换沿 `exportDesktopManuscriptJyt` 与 `projectExchangePayload.ts`。在清理路径复用 `projectAssetPurge.ts` 的文件持有判断，并验证备份、交换与清理竞争时的读回。 |

## BRAW / RED 接入切片（开发验证）

- Research：沿 Blackmagic RAW 6 公开头文件及 RED R3D SDK 9.2.1 的 CPU 解码接口，使用 SDK 提供的帧数、播放帧率及 PCM 采样数建立时间线；原生 AVAssetWriter 编码 H.264，再复用 ProRes RAW 已有的 FFmpeg 音频封装、原生读回及逐帧／零偏移 PCM 校验。参考 [Blackmagic SDK](https://www.blackmagicdesign.com/developer/products/braw)、[RED SDK](https://www.red.com/developers) 与本地 SDK 的音频缓冲区对齐、大小端和播放帧率说明。不自行实现 RAW 编解码器。
- 入口：资料选择沿现有 `prepareAssetCandidate`、`projectAssetIpc` 资格回调识别 `.braw` / `.r3d`。扩展名只用于选择解码器，实际解码首帧、确认音频和时长后才能开稿。工作区视频检测也调用同一 SDK 探测；生成、取消、切换、摘要校验、原子发布、选用标记和重开复用现有入口，不改 UI 或项目格式。
- 落位：`electron/native/vendorRaw.mm` 承载 SDK 解码及原生编码；`electron/vendorRaw.ts` 承载开发运行态调用；`proresRaw.ts` 仅增加准备阶段回调，保留共同的验证。构建只在本机 SDK 头文件和库可用时生成 helper，安装包关闭这条路径。运行时和禁止再分发的 RED 头文件不入库。
- 边界：先支持单文件、单视频轨、可明确还原的 CFR（整数或标准 NTSC）、最多 8 声道；拒绝分卷、外置音频／LUT、有效 sidecar、多轨、异常帧率及越界时长。视频分辨率由 SDK 的 1/4 或 1/8 解码缩至 1920×1080 内；奇数尺寸最多补一行／列黑边满足 H.264 偶数尺寸，不裁掉画面；每音轨 PCM 证据不超过 128 MiB。不是调色母版或 HDR 色彩验收。
- 验证：两种真实连续原片分别运行 SDK 解码、完整副本验证，以及应用内生成／取消重试、切换、进程重开、正文和 500–1750 毫秒边界、原件摘要及选用标记检查。短单帧素材只算解码冒烟，不代替应用内完整验收。安装包继续暂缓。

## 4. ADR 引用

- 沿 [ADR-0086](../../../adr/0086-desktop-release-scope-and-format-freeze.md) 的冻结原则及 [ADR-0174](../../../adr/0174-source-alignment-format-and-backup-contract.md) 的新格式、读回与备份先例。第一批格式与读回合同见 [ADR-0178](../../../adr/0178-silent-video-source-format.md)。兼容副本备份、定位和交换使用 [ADR-0179](../../../adr/0179-video-proxy-backup-and-sharing.md) 的项目格式 47。
- 在作出难以撤销的分发决定前写 ADR，记录编解码组合、允许的组件与分发方式、许可、包体、性能、可用平台及时间线验收阈值。格式与副本持久契约同时纳入评审。

## 5. Feature flag

无音轨建稿与逐帧分别默认开启，构建时可将 `VITE_DESKTOP_SILENT_VIDEO_ENABLED` 或 `VITE_DESKTOP_VIDEO_FRAMES_ENABLED` 设为 0 关闭。未指定分项时沿用显式的 `VITE_DESKTOP_VIDEO_ANNOTATION_ENABLED`，该旧开关同时控制兼容副本和交换，未配置时这两项仍关闭。现有 `desktopVideoSyncV1Enabled` 继续控制有音轨视频同步界面。曾写入有效无音轨文稿的项目即使关掉新入口，仍须可打开并完整读回；不以开关回退磁盘格式。同摘要复用保留已绑定的无音轨资格，历史恢复验证文件摘要并沿用视频时长。稿件或待对齐来源引用期间禁止撤销为普通附件。

## 6. 失败模式与反馈

- 当素材损坏、无法读取、只含封面或未能验证时长时，保留资料记录并给出可辨识的状态，禁止开稿。原生不可解码但属于必过范围的文件，进入已确认的副本生成路径。
- 无精确定位能力时继续开放毫秒赋时；无可用解码组件时标明检测结果和可用版本。组件退出失败、进度取消或校验失败时允许重试，原件及现用副本保持可读。
- 新格式验收覆盖创建、写入、应用重开、恢复和交换回读。备份失败沿用现行确认流程；原件异常且只有一个可用副本时，应用恢复与清理均验证保护规则。

## 7. 验证矩阵

| 检查               | 执行位置                                                | 通过条件                                                     |
| ------------------ | ------------------------------------------------------- | ------------------------------------------------------------ |
| 类型与边界         | `npm run typecheck`、`npm run check:architecture-guard` | 数据、播放控制与装配规则通过                                 |
| 来源、标注与持久化 | tasks 里的定向 Vitest 和桌面流程                        | 两条开稿路径、视频全长、取消、撤销、重开、读回及有声回归通过 |
| 双平台格式         | tasks 的开发运行态样本矩阵                              | 每个必过类别均有实际样本、实测时钟和可用路径                 |
| 副本生命周期       | tasks 的开发运行态流程、正式备份及交换回读              | 校验后切换、唯一副本保护、权限判定和恢复通过                 |
