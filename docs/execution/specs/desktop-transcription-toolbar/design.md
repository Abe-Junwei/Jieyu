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

详情续稿为待审结构稿：175:38607 empty、175:38612 single、175:38618 multi、175:38624 conflict。宽 336，实际面板宽度的阅读层级；与旧 680 宽对照稿分开。代码不挂接详情面板，不宣称其流程已实现。

# 落位与边界

DesktopTranscriptionWorkspaceControls 仅分组渲染与轻 UI state，hover / focus 时从 playbackKeyLabel 读取有效绑定。playbackKeys 与运行时共用 KeybindingService；不复制默认快捷键。IconTipButton 新提示参数保留原动作标签，禁用原因可供辅助技术读取。独立 desktop-transcription-toolbar.css，避免改动既有未提交页面样式。

# 验证

IconTip 与 playbackKeys 定向单测；工作区/选择回归。Electron 检查分组、真实播放、设置修改后提示和键位一致；宽窄窗口中英文亮暗截图、按钮不溢出；typecheck、changed、architecture、smoke、文档门禁。句段详情仅校验设计结构与截图，不用模拟交互冒充实现。
