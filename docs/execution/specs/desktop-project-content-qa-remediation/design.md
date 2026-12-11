---
title: desktop-project-content-qa-remediation design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-11
source_of_truth: desktop-project-content-qa-remediation-spec
---

# 项目内容 QA 修复设计

## 1. 成熟方案扫描 / Research

- 复用 Electron 已有 `mediaProbe`、`mediaVideo` 和动态视频轨判断。MP4 和 WebM 容器签名只代表容器，封面轨不构成动态视频。导入与预览复用现有媒体能力，目录读取禁止逐项启动 FFmpeg 或整文件校验。目录以有限次数的偏移读取 ISO BMFF 的 hdlr 和 WebM 的 TrackType，跳过媒体负载。WebM 的轨道结构参照 [RFC 9559](https://www.rfc-editor.org/rfc/rfc9559.html)。存储 kind 保留现有 CHECK 合同，视频作为展示及预览类别。WebM 本阶段走资料预览，Bundled FFmpeg 现有转写源资格范围保持原样。
- 源对齐复用整稿偏移手势和现有确认摘要。每次计算前核验文件和边界，将边界限定在同步领域操作内，备份等待后再次校验。保留操作回执和备份豁免合同。
- [Web Audio 规范](https://www.w3.org/TR/webaudio-1.0/#MediaElementAudioSourceNode) 规定媒体源节点会重定向声音。Signalsmith 1.3.2 的发布包约 232 KB，ESM 文件约 114 KB，使用 Blob 加载 Worklet。生产采用媒体元素原生保音高，实验单独核对 CSP 和可听回退。

2026-12-10 Signalsmith 1.3.2 隔离探针。Electron 44.11.6 使用桌面 CSP，默认 Blob Worklet 返回 AbortError，实验性放行 Blob 的对照组可以初始化。沿用原 CSP 并指定同源模块也可初始化，330／660 Hz 合成输入经对应反向移调后均测得 439.45 Hz。初始化失败时实验直连保持 440 Hz 级输出。Worklet 报告实时输入处理延迟为 120 ms。该证据仅涵盖合成音、加载与直通，真实语料质量、短句循环、音画同步和正式包仍需验证。生产维持原生保音高。参照 [Signalsmith Web API](https://github.com/Signalsmith-Audio/signalsmith-stretch/blob/main/web/release/README.md)。

### Signalsmith 后续验证（2026-12-11）

续接既有实验，不安装生产依赖，也不改产品音频图。可复跑入口是 `scripts/signalsmith-validation/run.mjs`，测试 PCM 捕获器与页面同目录。外部固定使用 npm `signalsmith-stretch@1.3.2`，模块 SHA-256 为 `97530b11d5bc01015af4cde40d6aa55ff10c40aa1294ca4c8c5762027d517a46`。该库为 MIT 许可，测试模块不进 git；若以后随产品分发，需保留许可证。Context7 未索引 1.3.2，本次同时核对了下载包的 README 和实际发布模块，不以新版 API 推断旧版行为。

- 对照三种方式：媒体元素原生保音高；关闭原生保音高、后接反向移调的实时节点；Signalsmith 自有缓冲播放。按上游 Web API，实时模式忽略 `input`、`rate` 和循环参数，缓冲模式才控制这些参数。复用库的调度与循环，不自研 DSP。
- 语料为用户指定的本地 `Grandma Muse's Story.wav`，取 5.85–13.05 秒，降采样为 48 kHz 单声道，原件不变。单句循环取切片的 0–3.2 秒。本次不代表双声道、完整长录音或其他语言的质量验收。
- 矩阵覆盖 0.5／0.75／1／1.5／2× 的合成脉冲和真实语音；200 ms 合成区间循环；真实语句循环；0.75／1.5× 音画标记；模块加载失败后的直通；40 ms block 对照。保存 WAV 和 JSON，包括运行时、模块与输入摘要、起点、循环证据、画面时间和停止后残留。
- PCM 输出接静音捕获节点，证明处理图有有效输出，不代表扬声器听感验收。探针先以静音源驱动音频图，等实际音频时钟前进后才开始媒体；固定墙钟等待不能证明设备已启动。音画检查短暂 `showInactive()`，保留不抢焦点；隐藏窗口可能不提交视频帧，不能把缺失帧判为同步通过。PCM 按音频时钟的绝对时间重建，缺块保留空白，禁止拼接压缩时间轴。
- 安装包探针通过 `--prepare` 临时放进 `dist/signalsmith-probe/`，沿用产品主进程、`jieyu-app:` 协议和 CSP，不放行 Blob Worklet。测试媒体先读为 Blob，避免把应用资源协议当成有 Range 支持的媒体协议；该实验没有覆盖生产 `jieyu-media:` 授权、流读取、WaveSurfer 操作或 UI 播放入口。实验页和语料仅留在本地未发布包，常规 `npm run build` 会清理它们。
- 自动运行显式使用 `--autoplay-policy=no-user-gesture-required` 和 `--disable-background-media-suspend`，只控制测试进程的自动播放与隐藏静音媒体行为；后一参数见 [Chromium 定义](https://chromium.googlesource.com/chromium/src/media/+/d283cf7efc27ff6660356b761a9bf1fbac1debd7/base/media_switches.cc)。未加后台控制的一轮原生媒体在结束前暂停，不能把这类中断算成 DSP 失败，也不能用受控实验声称产品后台播放策略已验证。

2026-12-11 最终证据：macOS arm64 本地未签名 DMG 只读挂载后启动，`app.isPackaged=true`、Electron 44.10.0，在原 CSP 下完成 45 组受控采集，全部探针断言通过。实际服务的 renderer 和捕获器与源码逐字核对；记录模块、语音、视频和探针摘要。语音切片 SHA-256 为 `f15b6048133d3fe2312d5d7e0bdb9491db721c62221e40b25b6e13f7e4d9ec12`。开发环境另以本机现有 Electron 44.11.5 做过对照，未将此当作干净锁依赖发布验收。

| 指标 | 最终 DMG 受控实验结果 |
| --- | --- |
| 1 kHz 合成脉冲主峰 | 五种倍率、三条路径均在 995–1000 Hz；这里只验证音高，不等同于真实语音保真度 |
| 200 ms 区间循环 | 三条路径在 0.5／1.5× 均捕获至少 3 次脉冲；真实语句 0.75× 均有至少 2 次回环证据 |
| 音频起点减视频白帧起点 | 原生 0.75／1.5×：−46／+25 ms；实时处理：+122／+125 ms。以软件时钟和帧回调观测，保留帧周期误差，不是物理输出测量 |
| 暂停 20 ms 后残留 RMS（归一化 PCM） | 原生短循环为 0；实时处理 0.5／1.5× 为 0.225／0.126；缓冲播放为 0.00628／0.000562。未据此声明任何主观可听阈值 |
| 失败回退与配置对照 | 模块加载失败后直通仍有有效 PCM 和 1 kHz 级主峰；40 ms block 报告延迟为 40 ms，真实语音听感未验 |

本轮还通过 typecheck、31 项播放器相关 Vitest、8/8 smoke agent evals、check:changed、文档治理和工作流检查。无生产源码改动，未新增生产依赖；没有运行真实产品播放入口的 Electron UI E2E，不能由实验页代替这项验收。

接入评估：实时节点的报告延迟为 120 ms；插入当前媒体时间驱动的播放链会使声音滞后，暂停后仍有残留。缓冲调度能预先补偿起点，但需要另行设计统一播放时钟、视频定位、暂停硬边界、分块解码与回收，以及失败后的可听回退。40 ms block 的延迟下降不证明真实语料音质不变。用户比较同一句 0.75× 的三种样本后反馈「差异不明显或暂时无法判断」，只记录为质量收益未确认，不记为质量验收通过。本轮维持原生保音高，不直接替换生产播放器；确认可重复的真实语料收益后才有依据启动生产接入设计。

复跑（原始语料、音视频产物与报告均不提交）：

```sh
mkdir -p .tmp/signalsmith-validation
# 在仓库外 npm pack signalsmith-stretch@1.3.2 并解包，下面传入模块绝对路径。
ffmpeg -ss 5.85 -t 7.2 -i "/path/Grandma Muse's Story.wav" -ar 48000 -ac 1 -map_metadata -1 .tmp/signalsmith-validation/grandma.wav
ffmpeg -f lavfi -i 'color=c=black:s=160x90:r=30:d=2' -f lavfi -i 'aevalsrc=if(between(t\,0.5\,0.52)\,0.8*sin(2*PI*1000*t)\,0):s=48000:d=2' -vf "drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='between(t,0.5,0.62)'" -c:v libx264 -pix_fmt yuv420p -c:a aac .tmp/signalsmith-validation/sync.mp4
node scripts/signalsmith-validation/run.mjs --module /path/SignalsmithStretch.mjs --speech .tmp/signalsmith-validation/grandma.wav --out .tmp/signalsmith-validation/dev
```

打包对照：先完成桌面 renderer、main、preload 与帮助文档的常规构建，再用相同参数加 `--prepare`，按 `electron-builder.yml` 制作本地包；最终命令加 `--executable /path/解语.app/Contents/MacOS/解语`。单独重测使用 `--cases '[{"mode":"live","rate":0.75,"video":true}]'`。正式签名、公证、Gatekeeper、Windows 和物理声卡／显示器的端到端同步不在本机实验结论内。

## 2. 架构选择

- 文件权限和完整媒体时长落在 Electron 和桌面 DB 边界。页面装配透传待对齐状态。展示分类、附件标记和使用分组在读模型及 UI 计算。
- 统一入口复用已确认的选择器，保留结果未知后的查证。以候选预览返回的文稿生命周期开始对齐，期间源发生变化时要求重新选择。已核验的同字节资料身份切换仍可直接关联，字节不同且有赋时内容时从零偏移进入待对齐。只有历史时间可恢复时保留普通换源保护。主进程、渲染进程和桌面测试共用开关解析，自 2026-12-10 起按用户确认默认开启。旧分类菜单及版本确认入口退役，历史重放和待对齐安全恢复保留。构建时显式关闭可停用待对齐交互，选择器仍为统一入口。

## UI 精稿对照

Pixso 文件 `va44BZLBUSYRQ7KoiO3PJw`。开工已读取以下结构，界面实施前继续核对相应画板及导出图。

| 画板 | 对照 |
| --- | --- |
| 公共模态 `11:29920`、新建项目 `179:926` | 已核对导出图。标题和正文直接相接，底部操作区前有 1px 分隔线 |
| 项目内容 `210:1` | 文稿网格 `210:5`、列表 `210:324`、资料类型筛选 `210:547` 和列表 `210:891`。已核对两帧导出图，视频复用现有类型下拉、项目资料卡片、列表行和预览面板。无音轨视频状态复用 `216:416` 和 `216:1288` 的现有资格提示，已入库旧资料读回轨道后显示正确状态。已核对文稿两帧的标题与类型行，按已确认决定在标题旁增加无数字的回形针 |
| 使用位置 `217:23748` | 已核对原始使用位置面板。保留打开稿件与查看附件的操作，把现有用途标签提升为组标题，加总数和组内计数，组间用间距分隔。 |
| 视频控件 V2 `221:8180` | 已核对导出图，0.75× 控件与深色视频控制条同色，保留焦点和前景对比。 |
| 关联新录音与工作区对齐 `223:12093` | 选择器、待对齐、预览过期、备份和范围复核沿用既有位置。已核对英文窄窗待对齐画板 `223:25030` 的波形、句段和正文区域，并读回关联前核验画板 `223:21132`，复用当前候选选择和失败反馈位置 |

2026-12-10 实读并截图核对 [现有顶栏与新变体](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=250%3A1)。[Audacity](https://www.audacityteam.org/manual/track-control-panel/) 把名称和对象操作放在同一区；[Premiere 的重新链接](https://helpx.adobe.com/ca/premiere/desktop/organize-media/ingest-proxy-workflow/relink-offline-clips.html) 用于补回脱机源。解语当前操作是更换转写媒体，保留名称旁的独立动作，用带向内箭头的文件图标表示选择另一份媒体。文件名采用现有工具栏的无衬线字号与行高、中等字重、次级文字色，搭配低对比度实底和小圆角，长名称省略并保留完整标题。按钮复用现有 28 px 控件、可访问名称和焦点交互。

回收站卡片键盘状态对照 [Pixso 卡片视图](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=198%3A239)。保留卡片操作区原位置及悬停、聚焦揭示行为，危险动作键盘焦点也使用既有悬停颜色。

实读待对齐窄窗画板 `223:25790`。待对齐时，只在正在编辑正文的定时卡片上暂时收起左右时间手柄，让输入框边缘也可用于拖选。卡片仍按定时布局呈现，退出编辑后恢复手柄。

实读资料网格精稿 `210:547`，分组标题和计数保持，移除分组容器上无 CSS 规则、无调用的类名。

默认启用沿用已实读的直接按钮、统一选择器与文件名样式（Pixso `223:12096`、`223:17916`、`250:1`）。

复核 Pixso「1d-1 · Dashboard 与创建流程 · 待审」画板 `179:706` 的「文稿」与「项目资料」集合标签，并对照 DESIGN「项目内容双视图」。按本轮提交的标签栏样式，将下划线选中态改为分段控件的实底选中态。保留方向键切换、选中语义及焦点指示。

## 3. 落位与验证

- `projectAssetFiles` 覆盖只读导入和重连，验证源文件不变。
- `mediaSourceDuration` 和 `sourceAlignmentCompletionFlow` 覆盖实测边界、确认摘要、备份和持久化读回。
- `DesktopTranscriptionWorkspacePage`、`DesktopTranscriptionLane` 和句段组件复用拖拽逻辑，回归单击、拖选、取消和边界保护。
- 资产目录与预览覆盖音频 MP4、视频 MP4、无声视频、封面轨、WebM、损坏及不支持编码。
- UI 检查运行相关 desktop-flow 用例及 CSS 门禁，核对中英文、深浅色和可访问名称。
