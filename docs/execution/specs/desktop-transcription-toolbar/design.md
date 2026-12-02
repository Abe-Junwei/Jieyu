---
title: 转写工具栏收敛与句段详情续稿
status: active
owner: repo
last_reviewed: 2026-12-02
---

# Research 与取舍

采用 [WAI Toolbar Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/) 的有意义分组原则；当前工具栏包含滑杆及 details 菜单，保留原生 Tab / 菜单行为，使用命名 group，不声明尚未实现的 toolbar 方向键导航。复用 IconTip、既有播放/视图控件、KeybindingService 与 playbackKeys，不新增依赖或键位。IconTipButton 的可选 tipLabel 只丰富提示和 aria-description，保持 action accessible name，兼容既有测试与控制入口。

## UI 精稿对照

MCP 已读取 Pixso va44BZLBUSYRQ7KoiO3PJw 页 175:899：R1 亮暗 175:31234 / 175:31863、状态对照 175:32492、窄窗口 175:33967。旧稿含未接线操作，本次不照搬。追加局部分组对照：175:38596（1154）、175:38601（994），以当前可用动作代替虚构命令；视觉复用 DESIGN.md 的 IconTip、分隔线与 semantic token。长组仅在自身宽度不够时内部换行，不新增工具栏按钮。

详情续稿现已取消，仅作历史结构稿：175:38607 empty、175:38612 single、175:38618 multi、175:38624 conflict。宽 336，实际面板宽度的阅读层级；与旧 680 宽对照稿分开。代码不挂接详情面板，不宣称其流程已实现。

# 落位与边界

DesktopTranscriptionWorkspaceControls 仅分组渲染与轻 UI state，hover / focus 时从 playbackKeyLabel 读取有效绑定。playbackKeys 与运行时共用 KeybindingService；不复制默认快捷键。IconTipButton 新提示参数保留原动作标签，禁用原因可供辅助技术读取。独立 desktop-transcription-toolbar.css，避免改动既有未提交页面样式。

# 验证

IconTip 与 playbackKeys 定向单测；工作区/选择回归。Electron 检查分组、真实播放、设置修改后提示和键位一致；宽窄窗口中英文亮暗截图、按钮不溢出；typecheck、changed、architecture、smoke、文档门禁。句段详情仅校验设计结构与截图，不用模拟交互冒充实现。

# 功能入口回查与修正

主线 cf253fda 已存在 peakOverview 时隐藏 DesktopViewControls 的条件，不是此次分组引入。mediaUrl.ts 仅在有 decoder 且录音超过 120 秒时标记 precomputed-waveform；useWaveSurfer 加载峰值数组而非原始 PCM，MediaController 强制 waveform。保留此能力边界；仅修复静默隐藏入口：显示模式菜单常驻，waveformOnly 时语谱/分屏禁用，文字与 aria-description 说明限制，加载失败提示仍保留。普通录音切换仍由原 setWaveformDisplayMode 到 useWaveSurfer 插件链负责。

用户已取消句段详情，175:38606 四状态结构稿改为历史归档，不再待审/实施。UI 仍对照工具栏 175:38596 / 175:38601；显示模式沿用既有菜单和禁用样式，补一段简短限制说明。

## 其余工具栏入口核对

相对 main cf253fda，用 TypeScript AST 对照 DesktopZoomControls / DesktopAutoSegmentButton / DesktopPlaybackControls 的 IconTipButton：2 + 1 + 5 个操作的 label、onClick、disabled/aria-disabled、aria-pressed 保持相同。未修改 desktopUntimedCommandView、DocumentMenu 的动作映射。额外禁用判断只防止无音频或 waveformOnly 模式下误执行显示模式选择。

| 入口 | 可达链与副作用 | 本次证据 |
| --- | --- | --- |
| 播放、前后 10 秒 | MediaController → useWaveSurfer → HTMLMediaElement 播放/seek | Electron 实际播放与边界 seek；不是只验按钮存在 |
| 倍速、音量 | 局部 UI state → effect → player.setPlaybackRate/setVolume → media | Electron 读取 audio.playbackRate/volume |
| 全局循环 | setLoop → waveformOptions.globalLoop → useWaveSurfer 结束后循环 | Electron 播放越过结尾，确认时间回到开头且仍播放 |
| 紧凑 | toggleCompact → class 与本机 localStorage | Electron class/存储读回；LayerView 单测卸载重建验证偏好 |
| 自动切段 | 原 controller → VAD backend → units.autoSegment → refresh | 入口可见；controller 定向回归。本轮未重跑真实 VAD 模型验收 |
| 新文稿、粘贴、关联/解除录音 | 原 untimed commands / recording attach / timing controller，保留原事务与 refresh | 新建/粘贴/解除对话框打开及取消；更换录音入口可用，未对用户录音做写操作 |
| 缩放与显示模式 | 原 viewport 与 MediaController → useWaveSurfer 插件 | 普通录音语谱/分屏切换、缩放保持与滚轮同步 Electron 通过 |

这次入口核对不等同于整套应用或模型质量验收。句段详情不进入后续队列。

菜单的限制说明按 256px 宽度排版，基于工作区可用边界选择向左/向右展开；打开期间观察工作区/顶栏尺寸变化并清理 observer/listener，避免侧栏或换行后裁切。
