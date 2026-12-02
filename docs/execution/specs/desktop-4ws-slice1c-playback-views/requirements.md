---
title: 桌面切片1c：播放与视图 requirements
doc_type: execution-spec-requirements
status: active
owner: repo
last_reviewed: 2026-12-02
source_of_truth: desktop-4ws-slice1c-playback-views-spec
---

# Requirements — 1c 播放与视图

## 1. 范围与状态

- 按ADR-0134 §2/§9完成播放控制、默认倍率、回听键位、已有频谱验收、纵向对读。
- 2026-12-01用户确认产品合同；12-02进一步要求#701修绿、合并并同步main后实施1c。1b/#567观察独立，不据此关闭或改默认开关。
- G1已以#701合并及main同步核销；G2沿用用户豁免。G3已确认播放精稿，本轮进入1c-1实施；对读精稿另审，记录见tasks。
- 不做：有声倒放、JKL逐档加速/视频逐帧、快捷键改绑UI（切片7）、1d、#285声学/视频/主录音、IGT、重采样或改原音频。

## 2. 用户场景

1. 以当前速度回听刚才三秒，或循环单句/连续选区，定位与倍率不改正式语段。
2. 明确区分临时倍率与默认倍率，按键/按钮等价，输入/IME/浮层不误触。
3. 左原文、右所选译文层，边听边改；切视图仍使用同一保存、草稿和选择。

## 3. 可测验收合同（产品行为已确认，运行验收尚未完成）

- [ ] 1c-1顶部管整稿与唯一倍率菜单，媒体区管试听/循环（含纯频谱）。循环必须有单句/连续范围；无范围或不连续多选不启动并提示改选，不兜底整条录音。
- [ ] 试听从段首播、段尾停止并保留播放头与文字选中；循环中换选新句立即从其开头循环；清选暂停并结束本次循环。
- [ ] 临时倍率只当前稿，切稿恢复默认；保存默认倍率立即作用当前稿/正在播放的录音，临时调速不改默认，本机偏好重开读回。
- [ ] 1c-1媒体级证据：已知时长合成录音上断言实际media.playbackRate与currentTime推进、循环端点回跳/暂停、设置重开与源文件/语段未改，不能只有mock调用。
- [ ] J每次从活动主录音播放头回退3秒并自动正向播放；连续按累计、开头钳到0、保当前倍率；K暂停；L快进3秒并自动播放、末尾停住；K仅快捷键，空格与工具栏播放／暂停等价。
- [ ] 回听先退出循环且解除playRegion区间边界，再定位/播放；可退过原句/选区起点并播过原终点，不重启旧范围。
- [ ] #701多说话人轨共用主录音时，J不按轨/说话人过滤，不自动换句、换说话人或换录音；主层/关联层入口均操作同一活动主录音，口译独立播放器不被接管。
- [ ] KeybindingService注册回听/暂停/快进动作，默认J/K/L；经统一键位入口处理，与既有Space/Shift+Space及旧覆盖冲突时不得重复派发；输入/IME/模态/组合键不误触，改绑仍留切片7。
- [ ] 1c-3已有三态不重做；核验缩放/横滚/选择/播放一致及浅深色/窄窗证据；峰值总览/无音频限制如实保留，不扩展长录音频谱承诺。
- [ ] 1c-4a仅完成旧依赖/断言映射、桌面投影接入及读定位；不能据此宣称双侧编辑完成。
- [ ] 1c-4b最终为左原文/右一个可切换译文层、两边可编辑；未译格可填，无时间句按文稿顺序保留但不提供句段播放。
- [ ] 播放时自动跟随；手动滚动/编辑暂停跟随，只由“回到当前播放句”主动恢复。
- [ ] 两视图共用正式正文、草稿、离开守卫、撤销；双侧写入→切视图→关/重开读回一致，不猜测宿主/对齐。
- [ ] 每小片中英文Electron与用户验收、flag开/关回归及平台范围明确；不得以精稿/组件/旧suite存在代替交付。

## 4. 代码地图

| 类别 | 位置/职责 |
| --- | --- |
| 装配 | DesktopTranscriptionWorkspacePage、WaveBand：薄接线 |
| 播放/键位 | useDesktopTranscriptionMediaController、useWaveSurfer、KeybindingService、desktop/playbackKeys与usePlaybackHotkeys |
| 偏好 | components/settings/settingsHelpers、settingsConstants；waveformRuntimePreferenceSync；复用原key |
| 对读审查 | TranscriptionTimelineVerticalView及suite-a/b/c/d、transcriptionVerticalReadingGroups；不整体导入旧编排 |
| 控制器候选 | pages/useDesktopPlaybackController、useDesktopPairedReadingController；按依赖报告再决定 |
| 测试 | 相关播放/键位/投影vitest，tests/e2e-desktop/playback-views.spec.ts（1c-1/2/3/4a/4b） |

## 5. 约束

- ADR-0100 E01/E02/E04/E06/E13/E14、ADR-0131隔离；不新增schema或依赖，不提高hotspot阈值。
- 新增行为按design三个独立flag默认false；已有倍率/频谱保持原路径，键位不得污染旧网页/其他工作区。

- 对读与横向共用稿件撤销和重做，关联译文与原文共享删段快捷键，右键清空仅影响当前层正文。对读保留文本稿续写、句段试听和阅读所需状态，横向保留轨道结构操作。
