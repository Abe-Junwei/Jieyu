---
title: Desktop shortcut settings requirements
doc_type: execution-spec-requirements
status: active
owner: repo
last_reviewed: 2026-12-02
source_of_truth: desktop-shortcut-settings-spec
---

# Desktop shortcut settings

## 1. What & Why

- 将已确认的 Pixso R3 快捷键面板接入桌面设置；只暴露实际读取有效键位的十项操作。
- 不做命令面板、工具栏、句段检查器，不增加顶栏快捷键入口。

## 2. 验收标准

- 左侧分类、右侧即时生效；保留原外观和语言设置。
- 列表只显示名称、有效键位、自定义标记；没有按键说明、表头、全部操作/已修改/全部恢复行。
- 支持文本/按键查找、键盘选择、明确录入确认及单项恢复。
- 冲突/无效录入不可保存，取消/失败不改变原绑定。
- 录入和设置操作不触发底层播放或边界操作；改键重启读回并作用于真实键盘入口。

## 3. 代码地图

- `src/pages/DesktopSettingsDialog.tsx`：设置分类装配。
- `src/components/settings/DesktopShortcutSettings.tsx` / `DesktopShortcutRecorder.tsx`：列表、查找、录入与错误反馈。
- `src/components/settings/DesktopShortcutSettings.helpers.ts`：可用操作及冲突匹配。
- `src/services/KeybindingService.ts`：复用现有覆盖存储，过滤损坏值。
- `src/desktop/playbackKeys.ts` / `edgeKeys.ts`：模态与输入法隔离。
- `src/styles/panels/desktop-shortcut-settings.css`、双语字典及定向测试。
