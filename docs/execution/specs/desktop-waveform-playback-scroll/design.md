---
title: 桌面波形播放滚屏 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-03
source_of_truth: desktop-waveform-playback-scroll-spec
depends_on:
  - ./requirements.md
---

# Design — 桌面波形播放滚屏

## 1. 成熟方案扫描 / Research

- [Audition官方](https://helpx.adobe.com/audition/desktop/workspace-and-setup/viewing-zooming-navigating-audio.html)：翻页／居中、自动滚屏开关、手动移动播放头会关闭自动滚屏；[Audacity官方](https://www.audacityteam.org/manual/timeline/)将跟随显示与固定播放头分开。说明这些是成熟产品模式，不是统一强制规范。
- [Logic Pro官方](https://support.apple.com/en-in/guide/logicpro/lgcp5cbf1727/mac)：Catch控制跟随、Scroll in Play控制居中，恢复可由播放等事件触发；本方案为长时间校对选择显式恢复，放弃自动重播恢复与定时恢复。
- 如是我闻 `apps/desktop/src/utils/waveformPlaybackScrollFollow.ts` 已有翻页／居中几何、工具栏和偏好双入口，默认居中；无用户关闭模式，不能直接照搬enabled门闩或seek暂时抑制窗口。
- 解语既有 `applyTimelineViewportScroll` 负责WS主／tier主／纯文本写入；`useTimelineViewport` 是视口装配边界；`DesktopPairedReading` 已有独立正文跟随状态。
- 反模式：WS内置居中与自定义翻页竞争、把所有scroll事件当手动、定时抢回视口、在React每帧setState或每帧叠加smooth动画；会导致抖动、误暂挂或不可控浏览。并非宣称业内所有产品禁止这些策略。
- 决定：适配成熟三模式与显式恢复，复用现有写入口、时钟与偏好同步；只补最小几何与状态转换，不移植如是我闻的整套亚像素渲染系统，不新增依赖。风险是seek、重建、输入来源和旧路径兼容，分别测试。

## 2. 模式与暂挂状态（2026-12-03问题卡已确认）

- `mode = off | page | center`：本机用户偏好；缺省／非法值为center。新增 `jieyu:waveform-playback-scroll-mode`，不复用workspace-auto-scroll-enabled；写失败本次仍生效，记录日志，不宣称已保存。
- `suspended: boolean`：当前媒体会话的瞬态；不落库、不持久化。派生状态为关闭、跟随中、已暂挂，不能把off编码为暂挂。
- 有效自动跟随条件：媒体就绪、有横向溢出、mode非off、未暂挂、正在播放。仅显式定位动作可在暂停时做一次视口定位。
- 中线目标 `clamp(t×pxPerSec−W/2)`；翻页可见带[15%W,85%W]，超过右阈值放到15%，低于左阈值放到85%；阈值处不滚动。显式选择翻页时按15%锚定位一次；“回到播放头”统一置中一次。
- 所有目标钳到[0,maxScroll]；整段适配不制造空白尾部。暂停、自然结束不因时钟变化写跟随，也不清暂挂。

## 3. 事件转换合同

| 事件 | mode／暂挂 | 视口行为 |
| --- | --- | --- |
| 手动水平浏览、尺平移、缩放、适配选区／整段、语段／搜索结果定位 | mode不变；非off进入暂挂 | 在首次视口变换前停跟随；保用户锚点；纯平移在边界无位移不触发，缩放／适配按查看意图暂挂，无定时恢复 |
| 纯纵向正文滚动、编辑输入、选中但无视口定位 | 保持 | 不影响波形；对读正文沿既有独立暂挂规则 |
| 播放／暂停、UI seek／JKL、循环回跳 | 保持 | 跟随中依mode跟随（暂停seek做一次定位）；关闭／暂挂不自动定位；波形点击本身移动播放头而非浏览，不解除暂挂 |
| 回到播放头 | 非off清暂挂；off仍off | 置中一次；不改变播放器状态、选择或对读正文跟随；无当前播放句仍可按时间定位 |
| 主动选off | off、清暂挂 | 不移动视口 |
| 主动选page／center，含重选当前项 | 设置mode、清暂挂 | 就绪时按所选模式定位一次，保持播放／暂停状态 |
| 本窗口设置页主动选模式 | 同工具区选择规则；立即存为本机默认 | 当前就绪视口响应一次；不可用时只保存；不自动开始播放 |
| 其他窗口偏好同步 | 同步mode，保留本窗suspended（含同步off时的原暂挂标记） | 不立即定位；已暂挂继续停留，主动恢复后使用新模式；未暂挂则后续播放帧用新模式，off停止跟随 |
| 切稿／换媒体／重开 | 读保留mode、清暂挂 | 就绪后只在播放或显式定位时应用；旧媒体迟到事件不能写新视口 |
| 切显示模式／横向与对读视图、窗口大小变化 | 保留mode与暂挂 | 重建只同步和钳位，不解除暂挂；跟随中按新尺寸继续 |

- 用户滚动条拖动／键盘滚动须覆盖WS Shadow DOM与tier入口；原生scroll观察只确认结果，通过手势来源与期望程序写入区分，不用isTrusted单独判断；跟随、seek、重建写入不再触发手动暂挂。
- 模式在本机持久化并同步，暂挂只属当前媒体会话；其他窗口不得借偏好通知解除它。同一窗口主动选择和被动同步必须有明确来源，避免通知回环误恢复。
- 不提供几秒后恢复或“播放开始自动恢复”的额外设置。重新选模式与“回到播放头”是仅有的会话内恢复入口。

## 4. 单一控制与落位

- `state`：useTimelinePlaybackFollow持mode与瞬态暂挂，桌面媒体控制器接线；`derived`：有效状态／几何；`effect`：唯一时钟订阅／视口提交；`actions/routing`：手动接管、恢复、模式选择和生命周期。
- 新路径在useWaveSurfer的timeupdate同帧提交播放时钟，避免再排一帧；标尺与层共用已提交视口，旧滚动事件提交时读实时位置，避免旧rAF写回旧视口。回归在真实播放中连续比较WS／标尺游标。
- 偏好独立落waveformPlaybackScrollPreference：原通用事件无法区分本窗主动选择与跨窗被动同步；保留本机存储／备份协议，不接管其他波形偏好。
- 从useZoom移出既有播放跟随effect，落到新增 `src/hooks/transcription/useTimelinePlaybackFollow.ts`（目标<200行/<8 hooks）；由useTimelineViewport组装，useZoom只负责缩放／平移，避免向超长hook继续加分支。
- 格式化后媒体控制器触及300行上限，将既有播放类型、时间格式化与区域映射归入现有desktopPlaybackPreferences，保留原导出兼容；未增加模块。
- 几何／转换纯函数落 `src/utils/timelinePlaybackFollow.ts`；所有跟随及显式定位只调用applyTimelineViewportScroll，继续使用现有逻辑视口读回／ruler同步，不新增页面直写scrollLeft。
- 桌面新flag开启后显式传 `autoScrollDuringPlayback:false`；useWaveSurfer创建与选项更新已能同时关闭autoScroll／autoCenter，重建也必须沿用false。单一控制指播放滚屏只有一个决策者，不删除正常手动滚动与既有同步镜像。
- 共享hook保留未传新策略时的旧85%→15%行为，不顺手给旧网页启用新模式；桌面flag关闭仍走原WS配置及旧自定义行为，以保回退基线。

| 文件 | 计划职责／边界 |
| --- | --- |
| useDesktopTranscriptionMediaController.ts | 偏好／会话动作与新flag接线；现有播放控制不改语义 |
| useTimelineViewport.ts、useZoom.ts | 迁移跟随effect与透传策略；页面仍只经viewport入口 |
| useTimelinePlaybackFollow.ts、timelinePlaybackFollow.ts | 唯一订阅、几何、暂挂／恢复；写后读回，卸载清理 |
| DesktopTranscriptionWaveBand.tsx、DesktopTranscriptionWorkspaceControls.tsx | 左侧模式图标／画布返回按钮和手势透传；不持第二份mode、不重做布局 |
| src/components/transcription/DesktopTranscriptionStatusBar.tsx、src/styles/panels/desktop-transcription-status.css | 既有单行底栏补波形模式／暂挂展示；保留保存提示与位置，不持控制状态 |
| DesktopSettingsDialog.tsx、waveformPlaybackScrollPreference.ts、userPreferencesBackup.ts | 同源偏好读写／通知／备份名单；真实重开读回 |
| dictKeys.ts、各语言字典、ZoomControls.tsx | 新控件文案；旧AS按钮改为“开启／关闭选中语段跟随”，不改绑定 |

## UI 精稿对照

- 2026-12-03 用户确认 R2 图标／位置精稿 `179:1` 并授权落地，已由 Pixso MCP 重读六态 `179:38`／`179:171`／`179:277`／`179:383`／`179:495`／`179:589`。本条替代早期滚屏外观与返回落位：模式入口沿用 DesktopWaveLeftControls 的32px行／28px槽／16px Lucide／1.75线宽，展开带名称、折叠只图标，菜单同显示模式用中性选中与右侧展开轴。关闭CircleOff、翻页ArrowRightToLine、居中FoldHorizontal同源切换；暂挂不替换模式图标。返回改LocateFixed，固定波形画布右上（右12px／上8px／28px命中），保留原有一次定位／恢复语义；不改变同工作区另行进行的缩放迁移。
- R2 图标调研：[Logic Catch](https://support.apple.com/en-us/guide/logicpro/lgcp5cbf1727/mac)为向播放头聚拢，[Ableton Follow](https://www.ableton.com/en/live-manual/12/arrangement-view/)为向右箭头，[Audacity](https://manual.audacityteam.org/man/timeline.html)通过时间尺菜单区分连续滚动；没有通用三模式图标标准。适配方向语义，复用已有Lucide，避免停止播放／回到起点等误解，不新增依赖。验证模式切换、折叠、键盘焦点、宽窄／明暗／三显示模式，以及返回点击不改变播放时间。


- 采用DESIGN.md §5选择控件／提示、§6键盘焦点、§7播放与时间轴；语义token，沿现有组件，不增加第三层容器边框。
- 2026-12-03 Pixso MCP已确认文件 `va44BZLBUSYRQ7KoiO3PJw`，读组件 `140:634`（缩放62:3831、视图62:3861）、`77:4`（图标按钮11:29515、选择11:29586），规范 `140:610`／`140:616`。
- 已读取并导出实看 `175:546`（对读播放工具栏，既有文稿恢复按钮175:872）；该按钮不作为波形模式开关。已读≠新控件精稿已确认，不采用已取消的工具栏重设计。
- 用户2026-12-03更正落位：波形左侧既有图标区新增“播放滚屏”图标键；“回到播放头”按用户追加要求移到波形画布右下角、现有缩放控件左侧，同一水平线并留12px间隔；沿用既有显示／吸附／增益的尺寸、间距、选中浅底和向右展开风格。模式入口展开关闭／翻页／居中三枚图标选项，各有名称提示与可访问语义；右侧缩放不动，返回按钮不跟随播放头移动、不遮挡时间尺；窄窗保留相同相对位置，设置页仍用同名三选一。
- 按上述更正修订局部精稿 `178:1914`（已获用户确认）：居中178:1918、暂挂178:1970、翻页178:2026、关闭178:2078、菜单178:2130、不可用178:2192、窄窗178:2242、暗色178:2272；另含设置三选一；左侧参考178:1063／178:1127。已重新导出实看并核对节点；静态状态稿已于2026-12-03获用户确认，不声称运行或原型可点击。
- 模式与“已暂挂”等必要状态合入现有单行工作区底栏；不在波形上常驻文字／浮条，不新增第二条状态栏。保存错误／恢复提示与句段位置保留原位和优先级；窄窗保留暂挂状态，完整模式通过图标提示读取，禁止覆盖关键保存状态。
- 对读原按钮保持仅控制文稿并明确“文稿跟随播放／回到当前播放句”；旧设置“自动跟随选中语段”仍属于旧路径，不接桌面波形。所有用户文案走dictKeys／字典，暂无新快捷键。

- 重放到主线 #706 时已用 Pixso MCP 重读 `178:1914`／`178:1918`／`178:1063`；模式入口作为既有 `DesktopWaveLeftControls` 的子控件接入，保留主线显示／吸附／增益与采样／频谱实现。

- 2026-12-03 用户追加并确认局部迁移：缩放入口与完整缩放功能移到波形左侧，采用当前图标键外观，折叠只显图标，向右展开滑条／百分比／适应全稿与选区。复用 `DesktopWorkspaceZoom` 和既有 viewport 动作；替代上文“右侧缩放不动”的局部落位。“回到播放头”继续作为独立画布入口，具体位置沿用并行进行的滚屏控件修订。已通过 Pixso MCP 读取 `178:496`、`178:1914`，以左侧控件尺寸与展开规则对照，设计来源为 DESIGN.md §7 播放与时间轴；实现验证单独记录。

## #711 同媒体重建的浏览位置恢复

- 新滚屏接管视口（`autoScrollDuringPlayback: false`）时，随既有播放快照保存 WaveSurfer 的水平滚动值；只在同媒体重建沿用，换媒体按原规则清空。
- 恢复在 ready 后既有两帧布局缩放结束时进行，经 WaveSurfer 公共 `setScroll` 写入，由原生滚动容器钳位到新范围。已销毁或被替换实例的回调不得写回；不修改 mode、暂挂、播放时间或倍速语义。
- 回归补在 `useWaveSurfer.displayModeRestore.test.tsx`（播放／暂停、旧原生滚屏、换媒体）与 `waveform-playback-scroll.spec.ts`（暂挂中连续切三显示模式，断言水平位置及播放时间推进），并登记 `waveform-display-mode-viewport-restore` smoke/full eval。原用例只验证播放恢复，桌面原先在恢复跟随后才切显示模式，遗漏了暂挂浏览位置。

## 6. 兼容、放量与验证

- 已注册flag `desktopWaveformPlaybackScrollV1Enabled`，默认false；开启后的用户模式默认center。关态保留现有行为，自用至少一周后再授权放量；稳定一个release cycle后清理flag。本轮保留默认关闭。
- 不改schema、不新增持久技术／对外协议，暂不新增ADR；遵守ADR-0131桌面隔离、ADR-0133波形语义、ADR-0100工程合同。新flag与时间轴入口接线触发SDD，本草案与最终局部精稿已确认并授权实施。
- 验证以requirements A01–A13为合同：真实UI→媒体时钟→视口→同步层→读回；mock只能补单元边界，不能代替Electron。目标命令和分片见tasks。
- 至少覆盖适配全段／约600%／高倍率、两种播放速度、首尾／跨页seek、三显示模式、横向／对读、flag开关；Mac本地定向，Windows由CI验证，不用Mac证据声称Windows完成。
- 文档长于音频的底层分支仅用合成单元测试验证tier主写入；只有正常桌面流程能造出时才加真实E2E，不绕过校验，不据底层测试宣称桌面场景验收。

- 2026-12-03 PR CI 修正：已由 Pixso MCP 重读 `179:1`。仅移除无样式定义的 view/zoom 标记类，并将增益测试标记改为 data-testid；不改变精稿外观。桌面验收通过真实浏览手势展示条件返回入口，验证暂挂可见与恢复后隐藏；本机滚屏开态中英2/2、关态2/2、长录音语谱2/2及check:all通过，CI另核。

- PR #710须在正文列UI1–UI3：精稿179:1、DESIGN.md §5–7与实际截图命令；本地用UI_DRAFT_BODY及UI_DRAFT_ENFORCE=1验证，不以无正文时SKIP当CI通过。
