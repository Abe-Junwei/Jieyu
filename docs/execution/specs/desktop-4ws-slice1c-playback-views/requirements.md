---
title: 桌面切片1c：播放与视图 requirements
doc_type: execution-spec-requirements
status: draft
owner: repo
last_reviewed: 2026-12-01
source_of_truth: desktop-4ws-slice1c-playback-views-spec
---

# Requirements — 1c 播放与视图

## 1. What & Why

- 完成桌面转写的播放控制、默认播放设置、JKL、频谱与纵向对读，按 ADR-0134 §2/§9 交付。
- 用户决定（2026-12-01）：1b/#567 先不关闭，继续一周自用观察；先规划1c。本规格不授权实施、不修改默认开关，不将观察未满解释为验收失败。
- 实施前置：#701 的分轨改动进入实施基线；1b旧页台账缺口单列。是否在#567观察期间开工，需用户明确决定，不静默改变主路线图顺序。
- 不做：1d元数据/项目面板、视频/主录音/#285完整声学面板、基频/共振峰、IGT/标注、快捷键自定义、媒体重采样或修改原音频。

## 2. 用户场景

1. 转写时以合适速度反复听一句或连续选区，暂停/定位/换稿时范围不串到别处。
2. 用JKL控制播放方向/速度，用明确的默认设置启动后续播放；输入正文/IME/弹窗时按键仍用于编辑。
3. 在波形/频谱/分屏与原文—译文左右两列的纵向对读间切换，保持当前稿件、选择、草稿与播放位置。

## 3. 验收标准

- [ ] 1c-1：先验收已有变速与句段循环，再补连续波形选区循环；UI倍率与实际媒体播放速度一致，改倍率不改句段毫秒/原音频。
- [ ] 1c-1：单句/选区循环和整条录音循环有明确范围；清空选择、暂停、跳出范围、换稿/换录音有确定结果；多段离散循环不默认扩成跨空隙的新功能。
- [ ] 1c-1：默认倍率等复用现有本机偏好，启动/重开读回；临时调整不暗改默认值；损坏偏好回退安全值，失败可继续手动播放。
- [ ] 1c-2：J反向、K暂停、L正向；反复加速、方向切换及恢复普通倍率有可执行合同；输入/IME/系统组合键/失焦不误触，不新增第二套全局监听；核心播放/穿梭操作提供非快捷键入口。
- [ ] 1c-2：真正反向有声播放先通过Electron能力spike；若不可行，明确回报并另行决定替代，不把静音后退定位冒充倒放，不直接设置负HTML播放倍率。
- [ ] 1c-3已有功能验收：波形/频谱/分屏已接入，不重复开发；核对切换保持时间尺、缩放、横滚与选区一致；峰值总览、超大/无音频材料不强制全量解码，降级原因可见。
- [ ] 1c-4：纵向对读按现有unit及宿主关系投影，原文左/译文右；缺译文、多个译文层、无时间句段与已筛选段有明确显示，不推测对齐/写入新语段。
- [ ] 1c-4：两视图使用同一正式正文、草稿、保存/离开守卫、选择与撤销；编辑后切视图、关闭重开读回一致。
- [ ] 每小片有中英文真实Electron证据与用户逐条验收；默认flag、安装包/平台范围和遗留项明确，不以静态精稿或组件存在代表交付。

## 4. 受影响代码地图

| 类别 | 位置与职责 |
| --- | --- |
| 页面装配 | DesktopTranscriptionWorkspacePage、DesktopTranscriptionWaveBand：只接线 |
| 播放 | useDesktopTranscriptionMediaController、useWaveSurfer、desktop/usePlaybackHotkeys、playbackKeys |
| 设置/偏好 | components/settings/settingsHelpers、settingsConstants；utils/waveformRuntimePreferenceSync |
| 对读投影 | utils/transcriptionVerticalReadingGroups、components/TranscriptionTimelineVerticalView（审查复用边界，不整体导入旧网页编排） |
| 新控制器候选 | pages/useDesktopPlaybackController、useDesktopPairedReadingController；按小片需要再创建 |
| 测试 | 既有MediaController/播放键测试、tests/e2e-desktop/project-flow.spec.ts；新1c定向spec |

## 5. 风险与依赖

- 反向音频与大文件内存是先行风险；旧JKL hook/旧对读组件不是桌面可用证据。
- 必须遵守ADR-0100 E01/E02/E04/E06/E13/E14与当前离开守卫；不新增schema、不越过旧网页隔离边界。
