---
title: 桌面转写底部状态栏
status: active
owner: repo
last_reviewed: 2026-12-02
---

# Research 与取舍

适配 [VS Code Status Bar](https://code.visualstudio.com/api/ux-guidelines/status-bar)：全局状态左侧、上下文右侧、短标签。按 [WAI ARIA22](https://www.w3.org/WAI/WCAG21/Techniques/aria/ARIA22) 用非抢焦点的 status live region。复用既有 DraftGuard、textStore、selectionRow、字典和语义 token，无新依赖或存储格式。

## UI 精稿对照

「精稿 · 转写」页 R5 状态栏采用单行三分区，定稿保留墨色亮 175:38587，1280×32。仅局部替代底栏，沿用 DESIGN.md 与现行 token。重复展示播放头读数和缩放的 S1 探索已清退。

# 接线与边界

state/effect/actions：useDesktopTextSaveStatus 只观察现有正文 save 返回值并将调用拒绝报告为 unknown，重试先 inspect，避免臆断写入未提交。DraftGuard 继续独占操作 ID、inspect、重试与草稿，额外公开已有 held 推导的 pending。UI：DesktopTranscriptionStatusBar 展示状态，retry 绑定 draft.commit，不绑定离开页面的 retry 导航。正文状态明确标为“正文”，不谎称边界、录音等所有写入已保存。derived：selectionRow 给出当前选中对象所属层顺序，未选中则使用当前主层。多选数量按真实选择集，拖动限制提示随实时 reasonKey。

# 验证

定向组件/保存观察测试、DraftGuard 回归、Workspace 回归；Electron 真实项目保存、位置和亮暗/中英文；typecheck、architecture、CSS、字典与文档门禁。实运行截图不进 git。

正文离开/冲突对话框装配移入 DesktopTranscriptionFeedback，保持原事件绑定，避免工作区超过既有复杂度上限。片段序号只在新常驻底栏显示，原时间输入、边界反馈与冲突操作通过 React portal 挂入同一底栏中部；context 只传 DOM 宿主，不复制边界状态和写入逻辑。未选中时同一宿主保留原正文工具。小窗口中间区域横向滚动，不换成两行。

时间输入焦点遵守 DESIGN.md §2 / ADR-0110：复用通用输入框自身边加深与 3px 淡墨晕，移除旧局部 focus-visible 外轮廓；滚动宿主两侧留出 3px 晕边，不叠第二道外框。
