---
title: desktop-video-annotation tasks
doc_type: execution-spec-tasks
status: active
owner: repo
last_reviewed: 2026-12-10
source_of_truth: desktop-video-annotation-spec
---

# 完整视频与视觉材料标注实施与验收

三批在同一规格内推进，分批回归后在 Electron 开发运行态统一验收。安装包验收留到发布阶段。

## 2026-12-11 开发运行态手测记录

- 第一批已人工通过两条入口。磁盘有「无音轨直导」和「无音轨资料」两份稿件，来源资格均为 `ready-video-only`。
- 第二批已人工通过逐帧与按帧取时。「无音轨直导」读回正文「逐帧手测」，实际句段边界为 600–1000 毫秒。
- 第三批已人工通过 ProRes 双音轨副本生成、切换、编辑并重开。磁盘读回「副本重开测试」及 500–1750 毫秒边界，副本选用记录和两个文件摘要一致。该记录覆盖首个切片的既定手测范围。

## 第一批 · 无音轨视频开稿

- [ ] 先核定新格式、冻结记录及交换读写合同。用已知可播的无音轨样本验证 Electron 元数据、首尾呈现和完整视频时长。先复用 `tests/e2e-desktop/project-assets-ui.spec.ts` 的无音轨视频样本；补损坏、时长未知和缺失文件的定向用例。
- [ ] 打通新导入、当前项目中从资料库选择、取消、重试与文稿重开。验证项目写入后重开读回资料 ID、原件内容、来源、许可和关联，检查回滚、重复导入及新项目格式的读写。
- [ ] 验证视频沿用现有 WaveSurfer 控制与时间轴且跳过音频取峰和解码。对照 Pixso 精稿后接入视频工作区。手动验收两条开稿入口、视频全长赋时、保存重开、全长定位、撤销及既有有声视频和音频工作流。覆盖素材末尾及两条入口都无法开稿的异常文件。
- [ ] 本批运行 `npm run typecheck`、`npm run check:architecture-guard`、`npx vitest run electron/mediaProbe.test.ts src/db/desktop/projectAssetMediaImport.test.ts src/db/desktop/manuscriptSource.test.ts`。新增的定向桌面用例使用 `npm run test:e2e:desktop-project -- --grep "silent video transcript"`，以实际新增用例名匹配。新建、编辑和重开用例在 macOS 和 Windows 桌面验证。

### 第一批 macOS 桌面验证记录

- 以格式 46 的测试项目和 2 秒 VP8 无音轨原件验证直接导入、资料预览开稿。两份稿件各保存一个 1750–1990 毫秒的句段，退出 Electron 后重启，读回一致的文稿 ID、资料 ID、媒体 ID、句段边界和正文。重开后通过界面播放及拖动到片尾，保留标尺与句段。后续修订在 1440 × 900 和 800 × 568 桌面视口中验证波形控件栏可见、波形画布所有像素的透明度为零。
- 使用 `VITE_DESKTOP_VIDEO_ANNOTATION_ENABLED=true` 运行 `silent video transcript` 定向 desktop-flow，原生预览与中英文有音轨选源一并回归。用例已接入现有 desktop-flow 的功能开关测试步骤。
- 其他无音轨格式按样本矩阵补测。功能新增入口默认关闭。

## 第二批 · 逐帧定位与取时

- [ ] 准备每帧可辨识、附参考时间戳的恒定／可变帧率样本，覆盖非零首帧、稀疏关键帧和长视频。验证 Electron 开发运行态能否稳定显示预期前后帧，以及帧索引的性能。
- [ ] 精稿确认后接入前后逐帧、从当前画面对齐句段起止。测试首尾、连续正反步进、普通拖动后步进、换源中的在途定位、毫秒自由赋时和撤销。用可见帧与参考时间戳共同验收，检查按当前帧取时保存的是帧起点。另用无法验证帧索引的可播样本，确认逐帧和当前帧取时不可用，毫秒赋时及写后重开仍可用。
- [ ] 本批运行类型和架构检查，运行 `npm run test:e2e:desktop-project -- --grep "video frame stepping"`，并回归 `tests/e2e-desktop/video-sync.spec.ts` 的相关用例。

### 第二批 macOS 桌面验证记录

- 在 macOS ARM64 构建了随包配置的 FFmpeg 和 ffprobe，以原生 Electron 打开 VP8 无音轨 WebM。样本含 10 个间隔不等的帧，画面自带时间码。验证普通跳转后逐帧、双向连续操作、首尾禁用，以及 350 毫秒播放头对应 250 毫秒帧起点。
- 用顶部控件把句段改为 250–1250 毫秒，实际点按 Toast 撤销并重新赋时。退出应用后重启，读回相同句段、起止与正文。对照 1440 × 900 和 800 × 568 运行图中的视频顶部控件、底部 Toast 与空白波形画布。
- 定向 Electron 回归通过四例，覆盖 VFR、无音轨双入口和中英文有声视频同步。架构、CSS、文档和定向单测通过。
- 其他编码的精确帧定位、长视频索引耗时与格式矩阵仍待验证。

## 第三批 · 兼容播放副本

- [ ] 用合成样本和真实设备原件在开发环境验证工具链、兼容输出和允许的时间误差，记录原生解码、可用组件、换封装、转码四条路径的实测覆盖。验收帧映射、首尾、音画偏移与时长，记录实际平台覆盖与工具链选择，确认分发方案时再记录许可和包体影响。特别验证厂商组件缺失、版本不兼容、安装后可用及转换失败。
- [ ] 接入确认、进度、取消、重试、原子提交和保位置切换。验证后台制作时听写继续，切换后播放位置、选区、编辑状态保留，应用重开后能再次使用已验证副本。
- [ ] 验证原件丢失或损坏后的唯一可用副本保护和状态提示，覆盖清理、删除、恢复及制作途中失败。正式备份与交换均做真实写出、重新打开和读回；测试无权共享、已确认副本替代及仅文稿和标注。
- [ ] 本批运行类型、架构检查与 `npx vitest run src/db/desktop/projectExchange.test.ts src/db/desktop/projectExchangePayload.test.ts`。在 Electron 开发运行态补生成、副本恢复与交换的定向用例。

### 首个切片的保存与重开

- 已通过转写工作区实际点击确认、生成、切换、副本内编辑正文、退出再开、片尾定位。定向 `video-proxy-workspace.spec.ts` 覆盖 H.264、HEVC 和双音轨 ProRes。原可播视频切换时实测保留 1.21 秒播放位置，重开后重新读取选用状态、文稿正文和原句段边界。两条无音轨开稿路径、VFR 逐帧取时和失败片尾样本另行回归。
- iPhone 13 Pro、Sony α6700 和 Galaxy S23 Ultra 原件另走同一生成、切换、编辑与重开链路。Sony 和 Galaxy 的全帧校验约需一分钟以上，后台可继续使用原件。专业 RAW 单独验收。
- 当前手测只使用开发运行态和独立练习项目。清理和交换的开发态回归见下节。

### 原件异常接管

- macOS Electron 开发态定向运行 `video-proxy-workspace.spec.ts`，H.264、HEVC 和双音轨 ProRes 三例通过。H.264 原件丢失且无选用标记时，重开仍接管，未凭空生成选用标记。副本也损坏时拒绝播放。ProRes 原件字节损坏时仍可用副本跳到片尾，工作区实拍可见波形和 1.950 秒末帧。放回原件后，原先的手动选用状态仍可读回。
- 两种异常下重新核对资料身份、正文及 500–1750 毫秒句段边界。回归用独立临时目录，原件变动由测试造出。
- 现有清理按登记的原件对象遍历，副本单独存放。对外导出路径保护覆盖副本，防止保存文件时覆盖项目里的副本。主动清理再次验证原件摘要，且要求开发工具链仍可用。原件异常时拒绝移除唯一副本。

### 日备份与定位原件回读

- JYM 业务测试已验证原件健康时只收录原件。原件损坏时，私有日备份收录已验证副本，保留原件媒体 ID、SHA-256、异常原因及手动选用状态。副本摘要不符时，拒绝生成或恢复。文稿视频交换仅在原资料授权后允许加入原件或已验证副本，JYT 可交换文稿和标注。
- Electron 开发运行态用双音轨 ProRes 打开原件损坏的项目，调现有日备份恢复入口写入独立目录，再从启动页打开。恢复目录没有原件字节，视频面板仍提示原件损坏，副本可定位到 1.97 秒，正文及 500–1750 毫秒边界读回一致。
- 点击「定位原件」选择不同内容时，保持原损坏字节与接管状态。选择匹配文件后恢复原件，原损坏字节保存在 `.corrupt-*`，显式选用的副本继续播放。
- 现有 JYM 的 32 MiB 上限仍适用，超过上限按日备份失败处理。专业 RAW 和安装包在本次回归范围之外。

### 清理及交换读回

- HEVC 有完整原件和可用工具链时，通过视频面板的确认框移走副本，验证恢复原件播放，再重新生成副本。原件异常时，界面隐藏清理入口，直接调用清理也保留唯一可用副本。
- 格式 47 存储原资料的共享授权。单稿 JYT 往返只携带文稿及标注。获授权的完整原件按原媒体条目导出，未授权或撤销授权时媒体导出拒绝。
- 双音轨 ProRes 原件异常时，交换确认默认选中仅文稿及标注，授权前无副本选项。授权后显式选择副本导出，用启动页「打开交换包」写入独立目录并显示片尾。日备份恢复继续用同一回归覆盖。

### 第三批 macOS 工具链实测

在 macOS ARM64 用 FFmpeg 9.1 实验构建，额外启用 ProRes 解码、VideoToolbox H.264、AAC 和 MP4 输出。保留两种生成结果并在本地打包的 Electron 44.10.0 应用中走项目导入和资料预览。两个 MP4 均验证了浏览器时长、前段及末帧的合成器回调。转换工具与播放工具分别测量。这批素材为合成样本。同一打包应用还通过了原件预览、无音轨双入口保存重开和 VFR 逐帧取时三项回归。

| 路径       | 样本与结果                                                                                                                                                                                                        |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 换封装通过 | 恒定帧率 H.264 MKV，40 帧、无音轨。MP4 逐帧起点一致，片尾都是 2.000 秒，应用末帧为 1.950 秒。                                                                                                                     |
| 换封装拒绝 | VFR H.264/AAC MKV，非零时间原点、双音轨、画面长于音频。MP4 的 10 个帧起点一致，但呈现尾从 1.850 秒移到 2.000 秒，输出容器报 1.499833 秒。用于测试必须拒绝的输出，不把帧起点相同作为充分条件。                     |
| 转码通过   | VFR ProRes 422 MOV，带两条 48 kHz PCM 音轨。转为系统 H.264 和 AAC，补齐各轨前导静音后，10 个帧起点和 1.850 秒尾点一致，应用末帧为 1.800 秒。逐轨解码为 PCM 检查，两个有效信号区间仍为 200–1449 与 100–1499 毫秒。 |

换封装命令使用 `-copyts -start_at_zero -i INPUT -map 0:v:0 -map '0:a?' -c copy -movflags +faststart -avoid_negative_ts disabled OUTPUT.mp4`。转码将 `-c copy` 换成 `-c:v h264_videotoolbox -pix_fmt nv12 -b:v 1500k -fps_mode passthrough -af aresample=async=1:first_pts=0 -c:a aac`。用 ffprobe 的 `best_effort_timestamp_time` 对照每帧，末帧另比较 `duration_time`，Electron 用 `requestVideoFrameCallback` 核对呈现。

实验 FFmpeg 和 ffprobe 合计增加 1,088,512 字节，未引入 x264，新增配置仅在本地实验。上述结果暂不作为 Windows、真实设备、专业 RAW 或分发许可的验收。下一轮补真实设备与专业 RAW 样本，用开发环境验证工具链的可用路径并确定校验阈值。

### 本地工具链实验留档

- 独立验收工作树以主线为基线，使用现有 NSIS 安装步骤和 Windows Media Foundation `h264_mf`。Playwright 调用已安装应用内的 FFmpeg 与 ffprobe，分别验证恒定帧率无音轨换封装、有 B 帧和双错位音轨的 VFR 换封装反例，以及双 PCM 音轨 ProRes 422 转码。除全部帧起点和片尾，还逐轨解码并比较有效音频的起止；应用资料预览独立观察前、中、末帧呈现。
- 同一用例在 macOS 的本地实验包以 `h264_videotoolbox` 预跑通过。两路有效音频区间分别是 200–1449 与 100–1499 毫秒，与源一致。Windows 安装验收准备留在本地分支，移出本阶段。
- 现场样本补测候选有 [Sony VENICE/BURANO 原件](https://sony-cinematography.com/testfootage/)、[厂商 BRAW 原件](https://www.blackmagicdesign.com/event/blackmagicrawinstaller)和 [RED R3D 样本](https://www.reddigitalcinema.com/sample-r3d-files)。Nikon ZR 的 R3D NE 与 Nikon Z 9 的 N-RAW NEV 分别登记。Sony BURANO 的资料页有需登记的版本，保留该下载流程。Zoom、iPhone、安卓和 ProRes RAW 都按可溯源原件入矩阵。

### Electron 开发运行态复测

合成样本和真实原件两组定向流程通过。合成回归留在 `tests/e2e-desktop/video-proxy-development.spec.ts`。运行 `JIEYU_DESKTOP_PROXY_EXPERIMENT=1 bash scripts/build-desktop-ffmpeg.sh` 生成隔离的试验工具。测试用 `JIEYU_DESKTOP_TEST_FFMPEG_PATH` 指向 `.tmp/desktop-ffmpeg-proxy-experiment/ffmpeg`，以 `JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH` 指向带 libx264、ProRes 与 lavfi 的系统 FFmpeg，设置 `JIEYU_VIDEO_PROXY_TEST_ENCODER=h264_videotoolbox`、`VITE_DESKTOP_DASHBOARD_V1_ENABLED=1` 与 `VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED=1`，定向运行 `npm run test:e2e:desktop-project -- --grep "development video proxy timelines"`。

- 合成样本中，VFR 换封装有 10 个帧起点逐项相同，呈现终点却增加 150 毫秒。判为无效结果。
- ProRes 样本加入偏离 20 fps 网格的 253 毫秒帧。带原件时间基转码后，10 个帧起点和 1850 毫秒片尾一致，Electron 实际呈现 1800 毫秒末帧。两路有效音频区间分别仍为 200–1449 和 100–1499 毫秒。
- 真实样本原件仅保存在本地。以下结果是开发态工具链实验，副本生成、持久化与切换仍待开发。

| 原件                                                                                                                                                                         | 实测结果                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [iPhone 13 Pro FullHD30p](https://www.photographyblog.com/reviews/apple_iphone_13_pro_review)，MOV / HEVC Main 10 HLG + AAC                                                  | 原件和 MP4 都能在 Electron 看到 18.170 秒的末帧。546 个解码帧起点和解码音频摘要一致。Electron 时长由 18.201678 变为 18.203333 秒，相差 1.655 毫秒。属于播放器时长阈值的实测边界。                                                                                                                                                                                            |
| [Sony α6700 C0001](https://www.photographyblog.com/reviews/sony_a6700_review)，4K50 HEVC 10-bit + PCM                                                                        | 复制视频流、转 AAC，792 帧的时间一致。Electron 预览在 15.840 秒时长内呈现 15.820 秒的末帧。                                                                                                                                                                                                                                                                                  |
| [Galaxy S23 Ultra 20230302_094218](https://www.photographyblog.com/reviews/samsung_galaxy_s23_ultra_review)，8K HEVC + AAC，轻微变帧率                                       | 缺省编码时间基把帧起点量化到 30 fps 网格，文件仍有 317 帧，片尾却偏移 10.367 毫秒。显式用 `-enc_time_base:v demux` 后，317 个帧起点、10.589633 秒片尾和解码音频摘要一致。音轨从 0 开始，首帧在 23.5 毫秒，偏移保留。Electron 预览原件和 1080p H.264 候选都呈现 10.556300 秒的末帧。                                                                                          |
| [Blackmagic PYXIS 6K](https://www.motionpicturehardware.com/free-pyxis-6k-braw-download-files)，`PYXIS-6K_IM_2.braw`                                                         | 单帧相机素材。ffprobe 辨识 `brxq`、6064 × 4048 和 PCM。现有开发工具无法解码画面，原生选择器按通用资料处理。此样本只验证识别与失败路径。                                                                                                                                                                                                                                      |
| [RED R3D 样本库](https://samples.ffmpeg.org/r3d/)，`F099_C001_0317IH.R3D` 和 `build#16_sample.R3D`                                                                           | 前者的 RED2 封装在现有 FFmpeg 打不开，后者可读到 0.791667 秒及流信息，但图像解码报错。Electron 所选两份原件均按通用资料处理。还需厂商解码路径。                                                                                                                                                                                                                              |
| [iPhone 17 Pro ProRes RAW HQ](https://f005.backblazeb2.com/file/MotionCam-Public/2025/ProResRAW_vs_MotionCamRAW/ProResRAW_vs_MotionCamRAW.html)，`04_A001_09210311_C010.mov` | 对公开原件做远程定位及解码探测。ffprobe 识别 `aprh`、4224 × 2240、约 23.74 秒，FFmpeg 9.0.2 请求 10 秒处画面时因 Bayer pattern 3 未实现而失败，传 VideoToolbox 参数重试也未输出帧。随后用不重新编码的 7 帧短段验证 AVFoundation，可解码全部 7 帧并导出 H.264。导出的帧起点与原生解码回调一致，容器时长从 0.233333 秒变为 0.201667 秒。整段原件的呈现尾点与音画映射仍待验证。 |
| [Nikon N-RAW](https://www.nikonusa.com/content/z-8-raw-video-downloads)                                                                                                      | 厂商样本下载需要登记个人资料。当前缺可运行的原件实验，仍待验证。                                                                                                                                                                                                                                                                                                             |

### 专业 RAW 复测 · 2026-12-11（首次结果，续验见下）

平台为 macOS 27.0.1 / ARM64，Electron 44.11.5。开发工具为 FFmpeg/ffprobe 9.1 实验构建，另以系统 FFmpeg 9.0.2 交叉检查。**专业 RAW 验收未通过**；本轮验证现有能力及失败路径，没有接入厂商 SDK 或修改生产代码。

| 格式           | 实际入口与结果                                                                                                                                                                                                                                                                                                                           | 尚缺的验收证据                                                                                                                                                                                                                                                                                             |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blackmagic RAW | `PYXIS-6K_IM_2.braw` 的 `brxq` 6064 × 4048 和 PCM 元数据可读；开发 ffprobe 未输出解码帧，系统 FFmpeg 无画面解码器。Electron 文件选择、资料导入成功，资格为空，开稿以 `transcription asset is unavailable` 拒绝。                                                                                                                         | 当前样本只有单帧；缺厂商解码接入及连续视频的播放、转换、时间轴与片尾验证。                                                                                                                                                                                                                                 |
| RED R3D        | `F099_C001_0317IH.R3D` 在两路工具均打不开；`RED-build16-sample.R3D` 在开发工具打不开，系统工具可读元数据但 JPEG2000 解码报错。两份原件均可导入普通资料，开稿拒绝。                                                                                                                                                                       | 缺可用厂商解码路径；不能将普通资料导入成功视为视频支持。                                                                                                                                                                                                                                                   |
| ProRes RAW HQ  | `prores-raw-streamcopy-probe.mov` 是既有 7 帧、不重新编码短段。Electron 按音轨获得 `ready` 和 0.23 秒资格，可开稿；原件播放观察 4 秒，时长 0.233333 秒，画面宽高均为 0，无帧回调。副本 `status` 为 `unavailable`，实际请求 `generate` 返回 `failed`，项目内未发布副本文件、清单或选用标记。开发 ffprobe 无解码帧；系统 FFmpeg 解码失败。 | macOS AVFoundation 独立实验可解码并导出 7 帧，输出帧起点与原生解码回调逐项相符，但输出容器时长为 0.201667 秒，比输入短约 31.666 毫秒。尚无源呈现时间轴与音画偏移一致的证明，且该实验未接入解语。整段原件续传 240 秒后超时，本机仅有 1,988,609,651 / 2,808,529,980 字节，保持 `.part`，不纳入完整原件验收。 |
| Nikon N-RAW    | 用户确认没有本机原件。[Nikon 官方下载](https://nikon.tfaforms.net/652)要求提交姓名、邮箱和国家并订阅邮件，本轮未提交。                                                                                                                                                                                                                   | 无 `.NEV` 原件，未做运行验证，保持待验收。                                                                                                                                                                                                                                                                 |

四份已有测试文件均通过真实 Electron IPC 导入。退出并重新启动 Electron，重新打开独立测试项目后，`assets.get` 与导入结果逐项一致；源文件 SHA-256 与导入时一致，项目内实际文件字节摘要也逐份匹配。BRAW 与两份 R3D 的开稿失败没有产出文稿；ProRes RAW 的音轨资格不代表画面可用。

本地证据保存在 `.tmp/raw-validation-20261211/`：`check-entry.mjs` 是可重跑的导入、失败与进程重开检查，`electron-entry-results.json` / `electron-readback.json` / `file-integrity.json` 记录业务及磁盘结果，`probe-results.json` 与 `native-short-comparison.json` 记录工具链及原生实验。素材、实验项目和日志不进 git。安装包仍不在本轮范围。

### 专业 RAW 续验 · 完整 ProRes RAW 工具链

本轮补齐同一 iPhone 17 Pro 的完整原件 `04_A001_09210311_C010.mov`：2,808,529,980 字节，SHA-256 为 `1635a3cad3bcaef68b64e74d8230abdf39a32fd869e96640a0781add1b73f42f`。各续传分段的 HTTP Content-Range 和字节数逐项核对，全部实验后原件摘要未变。此前 `.part` 已完成并改回 `.mov`。

- **短段时长结论补正**：短段 FFprobe 容器时长为 0.233333 秒，但 AVFoundation 源视频轨道映射的实际范围是 0–0.201666667 秒，原生导出的范围与全部 7 个帧起点均相同。31.666 毫秒差值来自两套读取路径对该短段编辑列表的解释差异，不能据此认定原生导出截短了画面。
- **完整画面通过**：AVFoundation 解码完整原件的 712 帧，无解码错误。原件和最终 H.264 候选的全部帧起点逐项相同，最大误差为 0；两者实际视频终点均为 23.738333333 秒，末帧起点均为 23.705 秒。
- **发现并拒绝的音频路径**：默认 AVAssetExportSession 导出的音轨范围比源短 21.333 毫秒，现有 `sameProxyAudio` 仍返回通过，因此该检查不能单独作为 RAW 接受依据。直接复制原始 AAC 后音轨终点又比源长约 5.646 毫秒；调整时间戳虽能使轨道范围相同，原生解码 PCM 内容却未对齐。原生 composition passthrough 也未保留音轨终点。这些候选均未接受，未放宽检查阈值。
- **当前可行组合**：复用系统 AVFoundation 解码 RAW 画面、导出 H.264，并解码原件为 PCM；按源音轨的实际呈现范围取 PCM，再复用现有开发 FFmpeg 复制 H.264、编码 AAC。最终候选 `full-native-pcm.mp4` 的源／输出音轨起点均为 0，终点均为 23.6976875 秒。对原生解码 PCM 在第 3、11、21 秒取双声道窗口，6 个窗口的最佳偏移均为 0 个采样，零偏移相关度为 0.999689–0.999872。保留精确轨道边界与音频信号比对，避免仅检查时长。
- **Electron 实际播放**：最终候选通过真实资料选择、导入及预览入口，在 0、0.033333、0.066667、11.87、23.705 秒观察到对应画面帧回调，尺寸为 1920 × 1016，播放器时长 23.738333 秒；实际播放另观察到 18 个递增的呈现帧（0.1–0.933333 秒，回调有跳帧，不作为逐帧无丢帧证据）。这里验证的是工具链候选的播放；尚未接入解语的兼容副本生成按钮，不能算 RAW 生命周期或标注读回验收通过。

BRAW 原件额外尝试当前系统 AVFoundation，返回 `AVFoundationErrorDomain -11828`（格式不支持）。[Blackmagic 官方 SDK](https://www.blackmagicdesign.com/support/latest-download/braw-sdk/mac)当前要求登记个人资料并接受许可；[RED R3D SDK 9.2.1](https://www.reddigitalcinema.com/download/r3d-sdk)下载要求登录／密码。未提交个人资料、绕过下载条件或安装全局组件。N-RAW 仍缺原件。上述三类保持待验证。

实验源码、完整时间轴、PCM 校验、反例和 Electron 证据在 `.tmp/raw-validation-20261211/continuation/`。`compare-native.py` 对全部视频帧及逐轨起止做独立断言，能拒绝默认导出的 21.333 毫秒音轨截短；`check-pcm-alignment.py` 能拒绝轨道范围看似相同、实际信号错位的 AAC 换封装候选。生产代码与安装包未改动；色彩显示质量、其他设备／录制模式、原生 helper 的构建接入及 RAW 在应用内的完整生命周期仍待验收。

## 第二阶段整体验收 · 开发运行态样本矩阵

每个样本登记来源、容器、视频与音频编码、帧率或 VFR、色度采样、位深、HDR、时长、首尾时间戳和音轨数。记录实测平台、Electron 与依赖版本、原件播放或副本路径及结论。必过类别的可用路径需覆盖打开、播放和首尾跳转；验证可精确定位的样本补逐帧与取时。走副本的样本还须对照原件验证时间轴与选区、标注读回。缺真实样本或缺合格路径的必过类别保持待验收。

| 必过类别     | 代表性样本                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------- |
| Zoom 录制    | 会议本地录制、云端下载 MP4；实际使用 Zoom 录像机时纳入设备原始 MOV                                |
| 手机         | iPhone 和安卓的 H.264、HEVC 原件，覆盖可变帧率和 10-bit/HDR。实际使用的高帧率另取样               |
| 相机与摄像机 | 索尼 XAVC S、S-I、HS；AVCHD/MTS、XF-AVC/MXF、MOV/ProRes 422。实际使用的其他拍摄设备按录制模式补样 |
| OBS 录屏     | MKV/H.264 + AAC，另取 MKV/HEVC 或 AV1；分段与混合 MP4/MOV；至少一份多音轨实录                     |
| 剪辑交接     | DNxHD、DNxHR 文件，选实际交接的 MOV 或 MXF 封装，记录 PCM 音轨与选轨结果                          |
| 专业 RAW     | ProRes RAW、N-RAW、Blackmagic RAW、RED R3D 各有真实原件；记录对应厂商组件及各实测平台的端到端结果 |
| 时间轴边界   | 无音轨、VFR、非零起点、非关键帧双向定位、长于音轨的尾段、可播但无法验证帧索引的样本               |
| 副本生命周期 | 原件异常、重启、取消和重试、唯一副本保护、正式备份恢复、交换共享权限与只传标注                    |

### ProRes RAW 应用内接入

- [x] macOS 开发原生桥接、生成取消与时间轴／PCM 校验。
- [x] 真实原件从工作区生成、切换和进程重开，读回正文与 500–1750 毫秒句段边界。
- [x] 普通视频回归、类型与路径门禁；安装包继续暂缓。

本轮真实原件为上述 2.8 GB iPhone 17 Pro ProRes RAW HQ。`electron/native/proresRaw.swift` 由 macOS 开发构建编译到 `electron/dist/proresRawHelper`；仅非打包应用注册此路径，其他平台或缺少 helper 时不开放 RAW 生成。每轨 PCM 证据限制为 128 MiB，原件限制为 1 小时／180000 帧；超限或任一步校验失败不会发布副本。安装包和色彩质量验收仍未覆盖。

应用内验收从工作区「生成兼容播放副本」入口进行：先取消一轮并检查项目中没有副本文件／清单／选用标记，再重新生成；切换后读回原正文 `Stable transcript` 与 500–1750 毫秒边界，随后将正文编辑为 `Saved while using the copy`。关闭整个 Electron 进程，再用同一 profile 打开项目，确认自动选用副本、正文和边界均读回。播放器在末帧 23.705 秒有实际呈现回调，时长 23.738333 秒。原件摘要、项目内副本摘要与 `.active` 选用标记均核对一致。测试使用独立项目，不修改手测项目。

- `npm run typecheck`：通过。
- `vitest run electron/proresRaw.test.ts electron/mediaVideo.test.ts electron/mediaProbe.test.ts electron/desktopFfmpeg.test.ts --maxWorkers=1`：29 项通过；包含 VFR 起点、21.333 毫秒音轨截短与相同边界下 PCM 错位的拒绝反例。
- `npm run check:changed -- --base HEAD`：通过，触发的 21 个文件／211 项测试全部通过，CSS／选择器／基线检查通过，未重写基线。
- `npm run check:agent-evals:smoke`：8/8 通过。架构、文档、工作流和桌面选择器检查通过。
- `npm run test:e2e:desktop-project -- --grep 'video proxy workspace generates switches and reopens (prores_raw|prores|h264|hevc)$'`：4 项全部通过，RAW 用例 58.2 秒。须同时设置 `VITE_DESKTOP_VIDEO_SYNC_V1_ENABLED=true`、`VITE_DESKTOP_VIDEO_ANNOTATION_ENABLED=true`、`VITE_DESKTOP_DASHBOARD_V1_ENABLED=1`、`VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED=1`、`JIEYU_VIDEO_PROXY_TEST_ENCODER=h264_videotoolbox`，以 `JIEYU_DESKTOP_TEST_FFMPEG_PATH` 指向实验 FFmpeg，以 `JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH` 指向系统 FFmpeg，以 `JIEYU_PRORES_RAW_SAMPLE` 指向完整原件。前两轮参数不完整，分别载入旧首页与关闭有声视频同步入口；修正后上述 4 项通过，不作为产品故障或基建 flake 处理。

日志保存在 `.tmp/raw-validation-20261211/continuation/integration-*.log`，实拍位于 `test-results/video-proxy-workspace-vide-9f96d-ches-and-reopens-prores-raw/`，不进 git。生产数据格式和资料身份、正文、句段写接口均未变；复用既有默认关闭的视频功能开关。第三方运行时不属于此 ProRes RAW 路径的依赖。

### 第三方组件来源补查

用户提出第三方下载后，按 Gyroflow 公开源码中的链接取得 `Blackmagic_RAW_SDK_MacOS_6.0.0.tar.gz`（5,497,470 字节，SHA-256 `1489084130460883afac1018dbdcadeb2ecdbd25e31881d98120722392432b5a`）与 `RED_SDK_MacOS_9.2.1.tar.gz`（14,832,221 字节，SHA-256 `33441266bc93ee1ee616626a215acd6a7d48c931ba658fa89bc22278d4d681a6`）。来源分别见 [Gyroflow BRAW 下载代码](https://github.com/gyroflow/gyroflow/blob/master/src/external_sdk/braw.rs)与 [RED 下载代码](https://github.com/gyroflow/gyroflow/blob/master/src/external_sdk/r3d.rs)。

两包在 `.tmp/raw-third-party/` 隔离解包，未安装到系统。BRAW framework 及 REDR3D.dylib 通过 `codesign --verify`；签名主体均为 Gyroflow 维护者 Adrian Ross，TeamIdentifier `RR3ZC2L4DF`，不是原厂签名。包中实际只有运行时（BRAW framework、4 个 RED dylib），没有开发头文件或独立许可文本。此结果修正“官方注册入口阻塞即无法取得组件”的推断，但不证明原厂包字节一致、解码可用或可随解语分发；BRAW/RED 的实际接入仍单独验证。

## BRAW / RED 开发运行态续验（2026-12-11）

- [x] 补齐本机 BRAW 6 / RED 9.2.1 头文件并用同版本运行时实际解码首帧；RED 头文件按禁止再分发要求仅留 `.tmp`。
- [x] 真实连续 BRAW 原片：完整 SDK 解码、生成、切换、保存重开、正文和 500–1750 毫秒边界保留。
- [x] 真实连续 RED 原片：完整 SDK 解码、生成、切换、保存重开、正文和 500–1750 毫秒边界保留。
- [x] typecheck、触及域 Vitest、定向 Electron、架构和文档检查。
- [ ] 安装包验收（用户明确暂缓；不计入本轮完成条件）。

本机开发组件来源（不随安装包交付）：

- BRAW 6 头文件：[mdk-braw 的公开头文件](https://github.com/wang-bin/mdk-braw/blob/main/BlackmagicRawAPI.h)，72,213 字节，SHA-256 `ed6c77de5e2887f194fd150e55d929a2c5e983e6f0590c340fcb0b392e452253`。本地 `.tmp/raw-vendor-integration/BlackmagicRawAPI.h`。
- RED 9.2.1 开发包：[MDK 开发依赖镜像](https://sourceforge.net/projects/mdk-sdk/files/deps/r3d/R3DSDK9.2.1.7z/download)，1,948,095 字节，SHA-256 `51cad597d71610cc69f379a39b73e777db39c7db881b7eafa13c47f0f604a919`。本地 `.tmp/raw-vendor-integration/R3DSDK`；使用 Include 和 mac64 静态加载库，不复制厂商头文件／样例到仓库。
- 两个运行时沿上节 Gyroflow 第三方镜像的已记录版本和摘要使用，目录 `.tmp/raw-third-party`；签名是 Adrian Ross，不能记为原厂签名。构建会在本机头文件齐备时编译 `electron/dist/vendorRawHelper`；包配置显式排除此开发 helper，运行时也受 `app.isPackaged` 阻断。
- 定向真实解码检查：`JIEYU_VENDOR_RAW_DEV_TEST=1 npx vitest run electron/vendorRaw.integration.test.ts`；可用 `JIEYU_BRAW_SAMPLE` / `JIEYU_RED_SAMPLE` 指定更长的原片。桌面流程沿同名环境变量选择原片，执行 `video proxy workspace generates switches and reopens (braw|red)`。

- 2026-12-11 用户明确跳过浏览器原片 `A026_C003_06038U_001.R3D` 的追加复测，已停止等待下载。本项未执行、不计为通过；下列 BRAW 和完整 Adobe R3D 样本的已验证结果保留。

实测证据：

| 样本 | 原件与摘要                                                                                                                                                                                                                                                          | 解码和副本验证                                                                                                                                                                   | 应用内读回                                                                                                                                 |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| BRAW | [Filmplusgear 原片来源](https://filmplusgear.com/blackmagic-raw-braw-testfile-for-download/)，`Filmplusgear-skiers-Samnaun-2019-dci-Q5.braw`，514,609,660 字节，SHA-256 `60ce5082a6336ae506fcd894b45b4330006ad9fdf0a87a7229ad2d3acb12ceef`                          | 16.720 秒，418 帧／25 fps，1024×540 副本，双声道 48 kHz；完整 ZIP CRC、逐帧时间、音轨范围和零偏移 PCM 通过                                                                       | 17.2 秒的桌面用例通过生成、取消／重试、切换、正文修改、关闭整个进程后重开、500–1750 毫秒边界、尾帧 16.680 秒和原件／副本／选用标记摘要读回 |
| RED  | [Adobe 练习包](https://learndownload.adobe.com/pub/learn/premiere/import-files-with-media-browser.zip)中的 `My Project/A001_C004_1209IL.RDC/A001_C004_1209IL_001.R3D`，125,800,448 字节，SHA-256 `21afc8097a1cb49f32b6af3c71850e4722a4eb795ca5bd97480d360c983a65a0` | 2.043708 秒，49 帧／24000÷1001 fps，无音轨；HTTP Range 单独取出完整 ZIP 成员并核对 CRC，不剪辑原片。SDK 1/4 解码 1280×675，副本补一行黑边为 1280×676，保留每帧时长及全部画面像素 | 10.7 秒的桌面用例通过同一组生成、取消／重试、切换、正文修改、进程重开、500–1750 毫秒边界、尾帧 2.002 秒和摘要／标记读回                    |

- 无须等待最初约 2 GB 的 RED 原片：其下载因连接中断未完成，部分缓存留在 `.tmp`，未拿来计入验收。SDK 对不完整缓存的帧 CRC 校验失败；试验裁剪没有成功，最终验收使用上述完整 Adobe R3D 原片。
- RED 连续样本无音轨；额外用真实 `RED-build16-sample.R3D` 的 19 帧／双声道 48 kHz 跑完整转码和 PCM 零偏移检查。单帧 BRAW 也跑完整检查，发现默认尾帧时长反例后改为显式 CMSampleBuffer 帧时长；未放宽验收阈值。
- `JIEYU_VENDOR_RAW_DEV_TEST=1` 的真实原片往返 2/2 通过；定向单元和真实解码共 25 项通过。`check:changed` 22 文件／215 项通过，`typecheck` 通过，agent smoke 8/8 通过。普通 H.264／HEVC／ProRes／ProRes RAW 四条桌面回归通过；BRAW／RED 两条桌面验收通过，总计六条。
- 日志在 `.tmp/raw-vendor-integration/`：`long-roundtrip.log`、`native-final.log`、`check-changed.log`、`typecheck-final.log`、`e2e-vendor.log`、`e2e-regression.log`、`smoke.log`。截图为 `test-results/video-proxy-workspace-vide-61da6-s-switches-and-reopens-braw/proxy-active-braw.png` 和 `test-results/video-proxy-workspace-vide-70a4c-es-switches-and-reopens-red/proxy-active-red.png`，已实际查看画面、活动副本及 500–1750 毫秒边界。

## 收尾审查与首次交换包失败追查（2026-12-11）

### 首次从桌面打开交换包

- **根因仍未确认，未记为修复**。本机保留的是重新导出后通过的 `.tmp/video-proxy-manual/format47/交换手测复核.jym`，尚未取得首次失败的桌面原包及错误提示。已向用户询问原文件路径和提示。
- 留存包经过真实 `openDesktopManuscriptPackage` 文件入口导入，再由 `openProject`、`getUnit` 与副本清单／选用标记读取。关闭并重开数据库，正文、500–1750 毫秒边界与选用标记一致；原包摘要不变。在临时路径下名为 `Desktop` 和中文名称的目录分别导入，结果一致。这只是路径名称检查，不冒充受 macOS 保护的真实桌面目录复测。
- 当前工具读取 `/Users/junwei/Desktop` 返回 `Operation not permitted`。当日系统 TCC 日志在 16:41:48 记录的是 `/usr/bin/find`、责任应用 `com.openai.codex` 的桌面访问拒绝；没有取得 Electron 读取首次包被拒绝的证据，不能将这条工具权限记录认定为首例根因。16:30–17:20 的相关桌面文件拒绝查询没有命中 Electron 记录。
- 入口另有包大小／类型／载荷校验、非空目标目录保护及会话切换取消检查；缺少首例原包、原错误和当时目标目录时，无法区分这些分支。没有为不确定原因放宽保护或调整产品行为。
- 可重跑留存包核查：`npx vitest run .tmp/raw-vendor-integration/exchange-open-diagnostic.test.ts`，1/1 通过。现场脚本和日志不入库；日志为 `exchange-open-diagnostic.log`、`exchange-tcc.log`、`exchange-tcc-window.log`、`exchange-desktop-denials.log`。

### RAW 审查发现与修正

- 资料目录读回把已通过 SDK 资格的 `.braw` / `.r3d` 还原成 `application/octet-stream`，界面据既有 `audio` 分类将其归入音频组。新建两条导入→目录读取→会话重开→读回用例，修复前两条均失败。复用候选导入的 MIME 映射，并在共享 BMFF 识别处排除 SDK 专有格式，保留视频分类，同时不为 RAW 授予浏览器原生预览资格。真实 BRAW/RED Electron 用例增加目录元数据的进程重开断言。
- 缺失 helper／SDK 原先与损坏原片合并为 `unsupported-or-damaged`；现先检查开发 helper 和 CPU 运行时，缺失／不可访问返回既有 `unavailable` 状态。用户取消后晚到的成功结果被丢弃。三个反例在修复前失败；补充打包状态仍不可用、有效解码与实际解码失败的检查，共六项探测测试。
- 继续审查了 IPC 可信来源和会话边界、原件摘要与文件状态复核、取消后的临时文件清理、原子发布、副本选用和重开路径，以及 Swift／BRAW／RED 时间线、PCM 和尾帧校验。未新增 SDK 头文件、运行时或依赖进入仓库；安装包与 N-RAW 范围不变。
- 修正后的 ProRes、完整 ProRes RAW、BRAW、RED 四条 Electron 流程均通过（14.8 秒、47.2 秒、16.7 秒、10.7 秒），包含 ProRes 交换包读回和 BRAW/RED 目录分类读回。入口仍为实际启动页、资料选择和工作区生成／切换按钮；持久化验证关闭整个 Electron 进程再重开。
- `npm run typecheck` 通过；定向单元及交换包回归 69 项通过（之后新增的打包状态断言由下列检查覆盖）；`npm run check:changed -- --base HEAD` 的 3 文件／42 项通过；架构、桌面选择器、工作流检查通过，agent smoke 8/8 通过。日志前缀为 `.tmp/raw-vendor-integration/review-`。
