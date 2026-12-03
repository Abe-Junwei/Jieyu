---
title: 桌面波形播放滚屏 requirements
doc_type: execution-spec-requirements
status: active
owner: repo
last_reviewed: 2026-12-03
source_of_truth: desktop-waveform-playback-scroll-spec
---

# Requirements — 桌面波形播放滚屏

## 1. 范围与状态

- 2026-12-03用户确认最终精稿并授权实施、定向测试与桌面验收。用户已指定默认居中、关闭／翻页／居中三态、单一滚屏控制与明确的暂挂／恢复规则；2026-12-03问题卡已确认行为细则；最终局部精稿与实施已授权。
- 服务田野转写校对：听当前音频，同时能停留在别处查看时间轴，随时回到播放头。
- 范围：桌面波形、语谱、分屏共用时间视口及滚屏偏好；旧网页只纠正选中行跟随按钮文案，不迁移滚屏行为。
- 不增加总览条、阈值配置、快捷键、音频引擎、依赖或项目数据库字段；不重做工具栏或对读正文跟随。

## 2. 改动前运行证据与边界

- 2026-12-03，提交 `aff4cd76490d54343829fed380873630f2eb6027`，macOS 27.0.1 / Electron 44.10.2 / WaveSurfer 8.0.5，真实隐藏窗口 E2E；30 秒静音合成录音、1600×1000、1063%缩放，878帧，1 passed（18.1s）。
- 正常播放：到达中线后连续居中；大幅滚出播放头约下一显示帧拉回；小幅后滚渐进追回、小幅前滚等播放头到中线再跟随。暂停保留手动位置，重新播放重新跟随；后退10秒和全局循环均向左回到播放头。
- 桌面未传 `autoScrollDuringPlayback`，WaveSurfer自动滚屏开启，同时 `useZoom` 仍有85%→15%逻辑；不能把局部翻页算法当桌面整体表现。
- 未覆盖：预览开关下的选区循环、其他缩放、Windows／发行包；正常业务接口拒绝超媒体语段，未绕过校验制造“文档长于音频”。
- 本机原始证据：`/Users/junwei/.codex/visualizations/2026/12/03/01a23a0c-66fc-7b91-b9c0-ca377e85a602/waveform-baseline/`；含 frames.json、capture.spec.ts、provenance.json、verify.py、截图及日志。文件不入git，不是跨机器依赖。

## 3. 验收标准（本轮结果与未覆盖边界见tasks）

| ID | 可观测结果与验证证据 |
| --- | --- |
| A01 默认与读回 | 无有效新偏好时居中；三模式在工具区和设置页共用同一值；工具区选择立即成为本机默认，切稿、重开应用读回一致。其他窗口同步模式不得解除本窗暂挂或立即定位。旧选中行跟随key不迁为滚屏key；无效值回退居中。真实设置→关闭→重开→读取控件与行为。 |
| A02 关闭 | 连续播放、UI seek、整稿／选区循环、暂停再播放均不因播放头改变水平视口；不阻止显式缩放／定位。固定尺寸连续采样至少2秒，排除用户写入后滚动差≤1 CSS px。 |
| A03 居中 | 非边界中段连续采样至少2秒，播放头在中线±max(2 CSS px,一帧播放位移)；每次更新直接使用当前播放时间，不叠加smooth动画。开头／结尾正确钳位。 |
| A04 翻页 | 播放头处于15%～85%时不连续滚屏；超过右85%后落回15%，低于左15%后落回85%，均受边界钳位；跨越多页直接定位，不逐页追赶。纯函数精确断言，Electron在下一次视口提交后按一帧位移容差复核。 |
| A05 手动接管 | 有效水平滚轮／触控板、滚动条拖动／键盘、时间尺平移、手动缩放、适配选区／整段、点击语段／搜索结果导致定位，在首次视口变换前暂挂；之后播放头即使离屏也不拉回；大小位移、左右方向均验证。 |
| A06 暂挂不超时 | 暂挂至少持续5秒，并跨暂停→播放、向后seek、循环回跳及波形／语谱／分屏切换保持；播放时间继续推进，视口不因时钟更新变化。 |
| A07 显式恢复 | 点击“回到播放头”立即把当前播放时间置中，不seek、不改暂停／倍率／循环／选中；翻页／居中清暂挂并按所选方式继续，关闭只定位一次并保持关闭。暂停时操作只定位不播放。 |
| A08 模式与生命周期 | 主动选翻页／居中（含重选当前项）清暂挂并立即按该模式定位一次；选关闭保留视口。切稿／换媒体／重开应用清暂挂，保留模式；横向／对读切换保留波形暂挂。 |
| A09 回跳与输入隔离 | 活跃跟随时UI后退／JKL（相应flag开启）、整稿／选区循环均按当前模式向左／右定位；关闭／暂挂不恢复。点击波形跳播保留原跟随／暂挂状态；点击语段／搜索结果引起定位则按A05暂挂。文字输入／纵向正文滚动不误触波形状态，程序滚动不误判手动。 |
| A10 单一写入与同步 | 新功能开启时WS的autoScroll与autoCenter在创建、选项更新、显示重建后均false；仅一条播放跟随订阅，经applyTimelineViewportScroll提交；波形／时间尺／标注层同时间坐标，误差≤2 CSS px，无交替跳动；卸载后旧订阅不再写。 |
| A11 边界 | 整段适配无溢出不滚动；无音频／加载中／失败禁用操作但保留偏好；窗口缩放不主动解除暂挂，必要钳位不算播放跟随；音频自然结束不清暂挂。 |
| A12 界面与兼容 | 左侧滚屏模式图标沿既有波形左区风格，返回图标位于波形右下角的缩放左侧，模式与必要状态进入现有单行底栏；关闭／跟随中／已暂挂可识别；保存错误／恢复提示不被状态挤掉；中英、浅深、1600与1000宽窗可键盘操作／Esc关闭菜单／焦点返回，当前项语义可读；波形、对读文稿、旧网页选中行跟随不混用状态或名称；flag关态保留基线。 |
| A13 数据不变 | 模式、暂挂与恢复不改变音源、语段正文／时间／选择、撤销栈或项目脏状态；操作前后查询、关闭重开读回一致，音频字节不变。 |

## 4. 代码地图与依赖

- 播放／装配：`src/pages/useDesktopTranscriptionMediaController.ts`、`DesktopTranscriptionWaveBand.tsx`、`DesktopTranscriptionWorkspaceControls.tsx`、`src/hooks/media/useWaveSurfer.ts`。
- 视口：`src/hooks/transcription/useTimelineViewport.ts`、`src/hooks/ui/useZoom.ts`、`src/utils/applyTimelineViewportScroll.ts`；具体拆分见design。
- 偏好／文案：`src/pages/DesktopSettingsDialog.tsx`、`src/utils/waveformPlaybackScrollPreference.ts`、`src/services/userPreferencesBackup.ts`、`src/i18n/dictKeys.ts`与字典；底栏复用 `src/components/transcription/DesktopTranscriptionStatusBar.tsx`。
- 测试：新增 `tests/e2e-desktop/waveform-playback-scroll.spec.ts`；保留旧路径与对读跟随回归。约束：不扩大hotspot上限，精稿核对后方可实施，SDD因新flag／时间轴入口接线触发。
