---
title: Desktop shortcut settings design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-02
source_of_truth: desktop-shortcut-settings-spec
depends_on:
  - ./requirements.md
---

# Design

## 1. 成熟方案扫描 / Research

- [VS Code](https://code.visualstudio.com/docs/configure/keybindings)：操作搜索、按键查找、有效键位与冲突检索。
- [JetBrains](https://www.jetbrains.com/help/idea/configuring-keyboard-and-mouse-shortcuts.html)：录入后明确确认、冲突提示、恢复单项。
- [WAI-ARIA listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/)：单选列表与方向键/首尾键导航。
- 复用 `ModalPanel`、`SettingsTabBar`、`KeybindingService` 与 `keyEventToCombo`；不引入依赖或第二套存储。
- 拒绝直接照搬旧注册表全部29项：桌面只有10项实际读取有效键位。十项在选中有时间句段时可同时激活，按真实可达集合检查冲突。
- 不复制IDE的多套keymap、JSON编辑器和多段组合键；不承诺识别所有系统快捷键冲突。
- 风险：Esc/Tab在录入中的导航语义、IME、损坏覆盖值、存储失败、嵌套模态焦点，以及默认组合的多候选。

## 2. 架构

- 页面仅装配分类；列表组件持有UI状态，领域存储仍走现有服务。
- recorder仅持有未保存组合；保存成功才关闭，失败保留输入。特殊按键通过显式选择录入。
- 沿用localStorage覆盖表；旧mod键位保持兼容，新录入区分ctrl/meta并用plus/pipe表示分隔符字面键，不迁移数据库，不增加feature flag：局部低风险设置入口，十项行为本已存在。
- 不展示未接通的播放/AI/数据分类；桌面只显示已具备的外观、快捷键、语言。

## UI 精稿对照

- DESIGN.md §4–6；Pixso文件 `va44BZLBUSYRQ7KoiO3PJw`。
- 已在本会话通过MCP读图与截图：设置原例 `4:4276`；最新亮色 `175:35631`、暗色 `175:35755`、对照 `175:35932`。
- 720×680外壳、132px分类栏；复用无边框关闭、键帽和通用按钮，列表独立滚动。
- 用户已确认：移除逐项说明与整行表头，以及“全部操作 / 已修改2 / 恢复全部默认”行。
- 辅助录入/冲突/失败稿：`175:35486`、`175:35569`。只使用现有数据，不植入合成键位和数量。
- 2026-12-02 用户授权“先落地这版”，本规格记录该已授权实施范围。

## 3. 验证

- `npm run typecheck`；桌面快捷键面板测试、helpers测试及播放/边界键盘测试。
- `npm run test:e2e:desktop-project -- --grep "settings shortcuts"`：修改→重启读回→恢复，en-US/zh-CN亮暗截图。
- `npm run check:changed -- --base HEAD`、架构、字典选择器、docs及工作流守卫。
- 工作区原有未提交的阅读排版、tokens与视觉基线不回退；验证时区分原有问题。
