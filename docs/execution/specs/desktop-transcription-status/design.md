---
title: 桌面转写底部状态栏
status: active
owner: repo
last_reviewed: 2026-12-02
---

# Research 与取舍

适配 [VS Code Status Bar](https://code.visualstudio.com/api/ux-guidelines/status-bar)：全局状态左侧、上下文右侧、短标签。按 [WAI ARIA22](https://www.w3.org/WAI/WCAG21/Techniques/aria/ARIA22) 用非抢焦点的 status live region。复用既有 DraftGuard、textStore、selectionRow、字典和语义 token，无新依赖或存储格式。

## UI 精稿对照

已通过 Pixso MCP 读取文件 va44BZLBUSYRQ7KoiO3PJw，页 175:899 的 S1 近景 175:4882 / 175:4920 / 175:4963。S1 是旧探索稿，包含重复的播放头读数、缩放等。按用户刚确认的三分区方案追加并按用户“合并一行”修订为 R5 局部精稿：亮色 175:38587、暗色 175:38590，1280×32；仅局部替代底栏，沿用 DESIGN.md 与现行 token。布局不覆盖原 S1。

# 接线与边界

state/effect/actions：useDesktopTextSaveStatus 只观察现有正文 save 返回值并将调用拒绝报告为 unknown，重试先 inspect，避免臆断写入未提交。DraftGuard 继续独占操作 ID、inspect、重试与草稿，额外公开已有 held 推导的 pending。UI：DesktopTranscriptionStatusBar 展示状态，retry 绑定 draft.commit，不绑定离开页面的 retry 导航。正文状态明确标为“正文”，不谎称边界、录音等所有写入已保存。derived：selectionRow 给出当前选中对象所属层顺序，未选中则使用当前主层。多选数量按真实选择集，拖动限制提示随实时 reasonKey。

# 验证

定向组件/保存观察测试、DraftGuard 回归、Workspace 回归；Electron 真实项目保存、位置和亮暗/中英文；typecheck、architecture、CSS、字典与文档门禁。实运行截图不进 git。

正文离开/冲突对话框装配移入 DesktopTranscriptionFeedback，保持原事件绑定，避免工作区超过既有复杂度上限。片段序号只在新常驻底栏显示，原时间输入、边界反馈与冲突操作通过 React portal 挂入同一底栏中部；context 只传 DOM 宿主，不复制边界状态和写入逻辑。未选中时同一宿主保留原正文工具。小窗口中间区域横向滚动，不换成两行。

时间输入焦点遵守 DESIGN.md §2 / ADR-0110：复用通用输入框自身边加深与 3px 淡墨晕，移除旧局部 focus-visible 外轮廓；滚动宿主两侧留出 3px 晕边，不叠第二道外框。
