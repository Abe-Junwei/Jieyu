---
title: desktop-panel-controls design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-12
source_of_truth: desktop-panel-controls-spec
depends_on:
  - ./requirements.md
---

# 桌面面板的实现与验收

## 1. 成熟方案与复用

沿用仓库的 `scripts/check-changed.mjs`、桌面依赖图和 Playwright 入口。使用现有 TypeScript 和 css-tree 解析器比较变更前后的控件与样式。复用 [WAI-ARIA 对话框键盘模式](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)核对循环和关闭落点，原入口已移除时按实际操作流程进入父级或新页面。非模态工具条保留移出路径。

[Playwright 视觉对比](https://playwright.dev/docs/test-snapshots)受运行环境影响。这里保留两种主题的截图指纹与逐控件聚焦计数，具体排版仍查看原图。静态检查能识别直接 JSX、内联样式和常见控件选择器，动态拼接、运行时覆盖与业务错误需进入产品验证。

## UI 精稿对照

- 设计状态：现行
- 设计依据：[DESIGN.md §5](../../../../design/jieyu-paper/DESIGN.md#5-组件与通用状态) 与[设计台账](../../../../design/jieyu-paper/design-registry.json)。Pixso 公共表单 `289:1705`、公共弹窗间距 `289:8214`。仅涉及控件和公共布局。
- 运行证据：基线 `01eed0579` 加本地公共面板改动。47 个桌面入口有亮暗记录，其中续验 34 个入口有实际键盘与错误采样。用两项审查开关运行命令 `npm run test:e2e:desktop-project -- --grep "project creation form en-US|asset library UI import duplicate edit preview and reopen en-US"`，两项通过。截图位于 Playwright 输出的 `panel-<scope>-{light,dark}.png`，指纹、焦点数、用例路径及实测边界见[验收记录](../../../../design/jieyu-paper/panel-acceptance.json)。
- 变更与授权：用户确认采用公共表单外观、收紧顶部间距、错误就地反馈和控件级验收。保留已有业务交互，修复焦点丢失、重试与反馈遮挡。
- 组件与变量：输入、下拉、单选主件 `11:29544`、`11:29586`、`11:29701`，复用 FormField、PanelButton、ModalPanel、select-caret、--input-min-height 和 --focus-ring-soft。字段间 16px，标签至控件 8px，标题至首行和首行至下一组 12px。
- 清退与引用：公共主件已原位更新，沿用原实例引用。专用下拉、只读选区和紧凑行局部覆盖以指纹记录。当前未接入桌面的旧组件单列，不计入 Electron 通过数。
- 结案：公共设计已采用。初始记录来自分批验收，各场景按实际证据列明，未把程序聚焦推作完整 Tab 路径。后续按[落地流程](../../../../copilot-instructions.md#522-精稿先核实--定差异--出稿--采用与清退)复验并更新受影响的场景。

## 桌面操作区与菜单

沿用设计正文 §5 和波形滚动稿 `179:1`。操作菜单与上下文菜单共用 32px 行高、14px 字号、22px 行距和键盘内框。波形菜单保留图标与勾选列，播放速度展开时保证首项左边缘可点击。图标按钮复用公共提示，保留可访问名称。

在隔离 Electron 项目采集 13 组亮暗截图，覆盖播放工具栏与倍率、波形显示与滚动、层、备注、对读、录音列表、资料工具栏与卡片、稿件卡片、回收站和最近项目。验收记录中同一文件的其他场景见 `related`。逐项聚焦只证明焦点可见，实际按键、菜单关闭和命中范围以对应桌面用例的断言为准。

## 基础视觉复验

沿用设计正文 §5、ADR-0104 与 ADR-0110。独立按钮、图标按钮、复选和单选使用石墨细环，附件定位保持外框。首页标签、视频分隔条内缩，深色视频工具栏使用视频前景色。实测时按当前屏幕像素比例比对 1.5px 轮廓和颜色。普通外框偏移 2px，贴边内框偏移 −1.5px。输入类继续检查边色和淡墨晕。显式指定聚焦目标的截图仅记录该目标，不计作整组 Tab 遍历。

首页资料和稿件卡片核对悬停与无投影，视频布局弹层核对 8px 圆角及关闭返回。备注的分类和时间按 12/18 展示，阅读正文保持 14/24。时间轴层名下方沿用紧凑行 12/16。合并录音使用六条真实测试音频，分别检查普通与批量合并，确认同一行的复选、名称、时长和试听不相撞，超限禁用，勾选后可提交。点层菱形是专用标记，保留原有形状。

## 首页与资料展示状态

按设计正文 §5、§11 的首页双视图合同及 1d-1 复测记录，复核 Pixso `198:1`、`198:584` 和 `181:27907`。沿用已落地的入口与分栏，未将画板中的待审文案作为产品决定。首次进入和项目中心复用 `DesktopEmptyState`，项目内容区复用 `DesktopCollectionState`，卡片和列表复用 `DesktopDashboardEntry`。保留稿件的附件标记、资料常显更多操作及各自的元数据。旧版独立空态和结果计数样式已清退。

在 Electron 隔离项目检查首次空态、回收站清空后重启、稿件／资料／附件／词典已有资料的无匹配状态。资料读取测试仅在测试进程拦截一次 `assets.catalog`，分别验证首次读取失败、保留已有列表的刷新失败和重试成功。两种标题都验证空格不打开、Shift+F10 打开菜单与 Esc 还焦点。截图和逐项聚焦数见[验收记录](../../../../design/jieyu-paper/panel-acceptance.json)。

## 页面标题、工具栏、标签、状态和浮层

按设计正文 §5 和 §11，一级标题共用 DesktopPageHeader，沿用首页摘要、最近项目说明、项目中心返回按钮和原有路由焦点。稿件及资料用 DesktopDashboardToolbar，项目中心复用相同的视图切换。PanelButton 的 choice 样式区分当前稿件、所选片段和焦点，悬停不覆盖选择。分析与标注共用 DesktopProjectReadSelection，切换时由各页原有逻辑清理编辑状态。

DesktopTabs 保留首页分段与层属性下划线。检查左右回绕、Home／End、禁用跳过、选中项 Tab 停靠与面板关联。设置保留纵向导航。媒体状态文字和圆点都由 DesktopMediaQualification 输出，分别核对导入、建稿、卡片，文件缺失时不显示绿色可用。操作菜单沿用公共菜单，缩放、增益与迁层选项只共用 desktop-popover 外框，保留滑杆或列表框语义。

本批隔离项目通过 13 条不同 Electron 用例，抽取 21 组亮暗对照，含 218 次程序聚焦检查。键盘用例另验切换、选择和 Esc 返回，程序聚焦不计为完整 Tab 路径。缺失纯视频的组合状态用组件测试验证。入口、源码指纹和证据见 [验收清单](../../../../design/jieyu-paper/panel-acceptance.json)。新增桌面页面手写一级标题或标签列表由 check-panel-controls 检查，专用外观须记录理由并附亮暗证据。

## 已开放转写入口复验

按主路线图的 1b、1c 和 1d-1 至 1d-3 核实当前桌面范围。此前的标注、词典、分析壳页截图仅记录当时渲染结果，不代表对应阶段已交付。本轮排除这三处、语言和正字法独立路由、默认关闭的功能、旧网页版及未接入的组件。保留转写侧栏布局，时间轴手势、正文定位、视频播放和读屏语义继续归各自控件。

| 实际入口 | 验收动作 |
| --- | --- |
| 转写 → 开始转写 | 检查公共空态和导入、新建、帮助按钮，从新建进入建稿。 |
| 有录音、纯文本转写稿 → 层菜单 → 删除最后一层 | 隔离项目内分别验证有内容时确认、空层直接软删除，均从空态重新创建层。 |
| 句段 → 层选择、条件筛选 | 检查公共单选、复选、选中与清除按钮，Esc 返回各自触发器，再搜索和清除。 |
| 解除录音 → 保留的时间点 | 输入负数，核对错误文本、读屏描述、焦点与 Esc 恢复，进入标签编辑后取消。 |
| 待补时间列表 → 补时间 | 核对行内开始、结束、取消、保存的顶部差小于 2px，实际补时间并重开回读。 |

对应 `segment-search.spec.ts` 和 `untimed-alignment.spec.ts`。通用按钮直接使用 PanelButton，按钮独立出现时也检查旧 btn-primary 和 btn-secondary 写法。新增视觉证据归到本次实际入口，保留之前的独立功能记录。

### 桌面异常与窗口边界复验

- 回收站恢复、永久删除在 IPC 分派前各模拟一次失败。公共错误提示只出现一次，条目仍在，刷新后可重试。另验资料删除结果未确认时的操作保护。未模拟磁盘部分写入。
- 录音模拟设备缺失，恢复设备后重试并保存。快速入门缺失时在入口内提示，无重复 Toast。
- 桌面窗口未设最小尺寸。用 800×600 内容区、140% 字号、中英文长标题逐一建稿、切换网格与列表并重开。卡片默认两行，聚焦时检查全文展开。亮暗截图和焦点记录关联到各入口。

复跑上述异常与边界场景时，分两次启动 Electron。首页、回收站和快速入门使用首页配置，录音沿用默认转写入口。两组都记录亮暗截图与焦点，避免把启动入口不匹配的超时计为验收结果。

```sh
export JIEYU_PANEL_THEME_AUDIT=1 JIEYU_PANEL_FOCUS_AUDIT=1
VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 npm run test:e2e:desktop-project -- --grep 'desktop dashboard boundary|global project centers restore|manual purge through|recycle bin unresolved asset lock|manual: updates failed feature load'
VITE_DESKTOP_DASHBOARD_V1_ENABLED=0 npm run test:e2e:desktop-project -- --grep 'oral clip records'
```
