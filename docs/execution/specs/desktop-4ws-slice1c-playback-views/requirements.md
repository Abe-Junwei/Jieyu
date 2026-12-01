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
- 不做：1d元数据/项目面板、视频/主录音/#285完整声学面板、基频/共振峰、IGT/标注、快捷键自定义、有声倒放、JKL逐档加速/视频逐帧、媒体重采样或修改原音频。

## 2. 用户场景

1. 转写时以合适速度反复听一句或连续选区，暂停/定位/换稿时范围不串到别处。
2. 用J回听、K暂停、L正向播放，用明确的默认倍率控制辨听速度；输入正文/IME/弹窗时按键仍用于编辑。
3. 在波形/频谱/分屏与原文—译文左右两列的纵向对读间切换，保持当前稿件、选择、草稿与播放位置。

2026-12-01 用户逐项选择并确认本节产品合同，仅授权写入规划；实现与精稿仍待确认。

## 3. 验收标准

- [ ] 1c-1：先验收已有变速与句段循环，再补连续波形选区循环；UI倍率与实际媒体播放速度一致，改倍率不改句段毫秒/原音频。
- [ ] 1c-1循环：必须有单句或连续时间范围；无范围不启动并提示先选择，不连续多选不启动并提示改选单句/连续范围；不自动循环整条录音。
- [ ] 1c-1循环：更换选择立即从新句开头循环；清空选择暂停并结束本次循环。
- [ ] 1c-1倍率：临时速度只作用当前稿，切稿恢复默认；保存新默认值立即应用到当前稿及正在播放的录音；复用本机偏好、损坏值安全回退，临时调速不写默认。
- [ ] 1c-2回听：J每按一次从当前播放位置回退3秒并自动正向播放，连续按累计回退；到开头停在0秒；保持当前倍率，允许跨句段/选区边界并退出本次循环。
- [ ] 1c-2播放：K暂停；L只开始/继续正向播放，不加速、不改倍率；提供等价按钮，界面称“回听”，不称“倒放”。
- [ ] 1c-2键位：输入/IME/系统组合键/失焦不误触，不新增第二套全局监听；无可用音频不发播放请求。
- [ ] 1c-3已有功能验收：波形/频谱/分屏已接入，不重复开发；核对切换保持时间尺、缩放、横滚与选区一致；峰值总览、超大/无音频材料不强制全量解码，降级原因可见。
- [ ] 1c-4：纵向对读按现有unit及宿主关系投影，固定左原文/右一个可切换的译文层，两边可直接编辑；未译句保留可填空白格；无时间句段按文稿顺序显示且不提供句段播放，不推测对齐/写入新语段。
- [ ] 1c-4跟随：播放时自动跟随当前句；手动滚动或编辑时暂停跟随，只由“回到当前播放句”入口主动恢复。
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

- 回听/循环范围与已有建段手势、草稿守卫需分清；旧JKL hook含倒放/加速，不能原样照搬；大文件频谱不扩大支持承诺。
- 必须遵守ADR-0100 E01/E02/E04/E06/E13/E14与当前离开守卫；不新增schema、不越过旧网页隔离边界。
