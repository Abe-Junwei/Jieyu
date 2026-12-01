---
title: 桌面切片1c：播放与视图 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-01
source_of_truth: desktop-4ws-slice1c-playback-views-spec
depends_on:
  - ./requirements.md
---

# Design — 1c 播放与视图

## 1. 成熟方案扫描 / Research

- **已读基线**：main `97335fd1`；1b分轨另在#701，本稿不视其已合并。现有代码盘点仅证明接线存在，不等于完整播放验收。
- `useDesktopTranscriptionMediaController`已有倍率/音量/循环状态、句段playRegion、波形/频谱/分屏；倍率初始1，未消费默认播放设置；峰值总览会强制回波形。
- `usePlaybackHotkeys`经playbackKeys只处理播放暂停/句段播放，已有输入/按钮等焦点排除。旧`useJKLShuttle`只在旧ReadyWorkspace接入，直接用负倍率，并包含固定25fps步进；不能原样搬到音频桌面。
- `SettingsPlaybackTab`已有默认倍率和本机偏好；应先审查并提取无旧依赖的偏好读写，不建立第二套key。
- 旧纵向组件及`transcriptionVerticalReadingGroups`存在，桌面工作区未接入；复用身份/宿主投影与可隔离组件，拒绝旧Dexie/整套ReadyWorkspace编排进入桌面依赖图。
- **标杆**：[ELAN播放选择](https://www.mpi.nl/corpus/html/elan/ch04s07s02.html)以选区为播放边界；[Audacity播放](https://manual.audacityteam.org/man/playback.html)区分播放与循环；适配同一播放器与明确范围，不另造播放时钟。
- **行业参照（非本次照搬目标）**：[Adobe播放控制](https://helpx.adobe.com/premiere/desktop/render-and-export/render-sequences-for-playback/play-active-sequence-in-program-monitor.html)使用J反向/K停止/L正向；只复用键位语义，不能由此推断Web媒体支持。
- **旧方案风险（倒放需求已撤销）**：[MDN playbackRate](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/playbackRate)说明负倍率支持有限、极端倍率可能静音；这些是撤销倒放方案的技术背景，当前回听方案不使用负倍率。
- **频谱**：优先复用仓库已装wavesurfer及其[官方Spectrogram插件](https://wavesurfer.xyz/docs/modules/plugins_spectrogram)，沿用现有视口/取消与卸载；不新增第二套FFT或解码依赖。
- **反模式/坑**：用seek定时器假装有声倒放；每视图维护独立选择/草稿；把临时倍率存成默认；重建播放器造成重播/旧异步回调写入新稿；频谱为长音频强制复制全量PCM。
- **结论（用户确认）**：适配既有播放核心、偏好与投影，无新增依赖；只做回退后正向回听，撤掉反向有声spike及反向缓冲选型，不新增倒放后端。

## 2. 架构与小片顺序

| 小片 | 本片交付 | 退出证据 |
| --- | --- | --- |
| 1c-1 播放控制与默认值 | 复核变速/句段循环，补连续选区循环及默认偏好接线；按下方已确认行为表实施 | 真实媒体速度/边界、取消换稿、设置重开、实际正文不变；用户逐项通过 |
| 1c-2 回听与JKL播放键 | J累计回退3秒并正向播放，K暂停，L正常播放；沿用当前倍率，回听退出本次循环；独立按钮 | 实际播放位置/倍率、循环退出、开头边界、输入IME不拦截、失焦清理、切稿不串 |
| 1c-3 已有频谱验收 | 波形/频谱/分屏及缩放横滚已实现并有Electron用例；只做现状验收与边界核对，发现实际缺陷再修，不重复造功能 | 既有模式切换回归与用户抽验；峰值总览限制如实记录，不把未验证风险直接变成新增开发 |
| 1c-4 纵向对读 | 新桌面装配适配现有unit/宿主投影；左原文右所选译文层 | 一对多/缺译/无时间/筛选、正文保存切换/撤销重开与选择同步 |

- `state/actions/effect`集中在播放controller；波形核心继续负责媒体播放时钟。页面仅组装，不新增成簇回调。
- 默认设置属本机偏好，句段/项目库不保存倍率；临时倍率切稿即恢复默认；保存默认倍率会立即覆盖当前临时倍率，并更新实际播放。
- 复用500ms/IME自动保存及离开守卫。切视图是显示操作，但不能卸载未保存/录音中的输入；先走现有guard，不加第二套草稿。
- 不移植旧JKL的负倍率、连续L加速、K+J/L变速、固定25fps步进；沿用现有倍率控件，明确“回听”语义。

### 2026-12-01 已确认行为表（grill-me逐项问答，用户最终确认A）

| 决策 | 最终合同 |
| --- | --- |
| 回听 | J每按一次从当前播放头退3秒，连续按累计；边界钳到0；自动正向播放，沿用当前倍率，不倒放 |
| 循环与回听 | 回听可跨原句/选区边界，退出本次循环；保留正式句段时间与正文 |
| K/L | K暂停；L开始/继续，不逐档加速；提供对应按钮，输入/IME/浮层守卫沿用统一键位入口 |
| 临时/默认倍率 | 临时只当前稿；切稿恢复默认；保存新的默认倍率立即应用到当前稿及正在播放的录音 |
| 循环准入 | 单句或连续时间范围；无范围/不连续多选不启动，分别提示先选择/改选有效范围；不兜底整条录音 |
| 更换/清空选择 | 循环中选新句立即从新句开头循环；清空选择暂停并结束本次循环 |
| 对读两列 | 左原文，右一个可切换译文层；两边可编辑，未译句保留可填写空格 |
| 无时间与跟随 | 无时间句段按文稿顺序显示、不提供句段播放；自动跟随播放，手动滚动/编辑时暂停，只点“回到当前播放句”恢复 |
| 频谱与状态 | 1c-3只验已有功能；1b/#567继续观察、默认feature flag不改；本次只更新规划 |

## 2.5 UI 精稿对照

- 本轮MCP已读取现有播放条`103:1080`和波形区`103:1126`；有PlayButton、倍率Select、音量与WaveformView组件。DESIGN.md §2–§4适用。
- 此次只规划，不改产品UI。1c-1先补同屏的播放/循环/无选区/失败状态局部精稿，入口不与1b新重叠箭头混淆。
- J回听/K暂停/L播放及等价按钮入口、频谱能力不足、纵向两列完整精稿须实施前读取/补齐并由用户确认；不能用现有标准波形画板冒充纵向对读精稿。
- 各片固定“稿件—时间位置—选中句—草稿”回到关系；窄窗、长译文、无音频和键盘焦点均纳入精稿，不只画常态。

## 3. 落位与复杂度

| 位置 | 责任/边界 |
| --- | --- |
| useDesktopTranscriptionMediaController | 已268行且接近阈值；新增前拆出播放动作/偏好，保留视口装配，不提高上限 |
| 新useDesktopPlaybackController候选 | 1c-1/2共用的倍率、循环范围、默认值和键位动作；<300行/<12 hooks，职责超出再拆 |
| desktop/playbackKeys与usePlaybackHotkeys | 同一快捷键入口，最新回调ref、defaultPrevented/IME/contenteditable/弹窗/失焦保护 |
| hooks/media/useWaveSurfer与媒体辅助模块 | 实际播放/范围/频谱生命周期；现有大文件需先查守卫，不向超限hook继续堆业务 |
| 新useDesktopPairedReadingController候选 | 1c-4的显示投影/当前译文层；正式写路径复用既有正文控制器 |
| DesktopTranscriptionWorkspacePage/WaveBand及对读组件 | 薄装配，标准共享控件与语义token；不导入旧网页controller |
| tests/e2e-desktop/playback-views.spec.ts候选 | 每小片独立grep、中英文合成录音/项目、重开读回与运行截图 |

## 4. ADR / flag / 兼容

- ADR-0134定范围；ADR-0100 E01/E02/E04/E06/E13/E14定保存/时间/快捷键/资源边界；ADR-0131守桌面隔离。
- 未涉及难逆转存储决定，不新建ADR；若实施确需新媒体协议/依赖须另行评审，不以本规划自动授权。
- 候选新flag `desktopPlaybackViewsV1Enabled`：默认false，只门控1c新增行为；已有变速/波形/频谱入口保持原合同。键名与分片范围开工时再核对注册表。
- 不变更1b/#567默认开关。不以本稿、旧测试通过或一周自然时间到达替代用户观察确认。

## 5. 验证矩阵

| 层 | 验证 |
| --- | --- |
| 纯函数/控制器 | 播放范围、倍率/默认区分、切稿旧回调、键位冲突、对读投影与缺译边界 |
| 媒体 | 实际HTML/播放器时间增长与速率、末端回跳、暂停、错误/取消；回听用已知时间标记的合成音频验证实际回退及正向时间推进，不能只mock seek调用 |
| Electron | 每片`npm run test:e2e:desktop-project -- --grep "1c-<n>"`；中英文、普通/暗色/窄窗，隐藏测试窗口；UI与数据读回都断言 |
| 回归 | `useDesktopTranscriptionMediaController.test.tsx`、`desktop/playbackKeys.test.ts`与相关WaveSurfer/选择/正文测试；1b-7无音频与#600分轨相关用例 |
| 门禁 | typecheck、check:changed、architecture-guard、desktop selectors、docs/workflow、smoke；平台/安装包范围单列，整套desktop-flow交CI |

2026-12-01 规划纠正：用户指出1c-3已有实现。复核DesktopTranscriptionWaveBand、useDesktopTranscriptionMediaController、useWaveSurfer和既有Electron用例“switching to spectrogram or split keeps zoom and wheel scrolling”，确认基础功能及缩放横滚回归已有。1c-3改为已有能力验收，不再作为整片待开发；仅记录真实缺陷与支持范围，不为规划完整性增加新频谱功能。

复验结果：main97335fd1的既有频谱/分屏Electron用例1/1通过（4.7s），包含播放可用、缩放宽度不丢、频谱区域滚轮驱动共享横滚、回到波形。DesktopTranscriptionWorkspaceControls明确在peakOverview时隐藏频谱入口、无音频时禁用；这属于当前支持范围，不据此新开长录音频谱开发。用户抽验及更广媒体边界仍与这条自动证据分开。
