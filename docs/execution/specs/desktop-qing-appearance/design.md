---
title: 解语桌面双外观接入设计
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-20
source_of_truth: desktop-qing-appearance-spec
depends_on:
  - ./requirements.md
---

# 桌面双外观接入设计

## 1. 成熟方案扫描 / Research

- 复用现有 CSS 自定义属性、根节点明暗标记、React 设置页、系统监听与本机偏好存储。两套皮肤共用组件、语言和状态模型。无新依赖。
- 在 52768cdd8 核对。桌面入口 src/main.desktop.tsx 和旧网页 src/main.tsx 都调用 src/utils/theme.ts 的 initTheme。它清除旧属性和 jieyu-appearance、jieyu-theme-accent 两个键。不能把新值写回旧键。
- DesktopApp → useDesktopShellPreferences → DesktopSettingsDialog → SettingsAppearanceTab 是桌面路径。旧 App.tsx 和 SettingsModal 也使用通用逻辑。仅由桌面显式传入外观能力，旧网页不显示新入口。
- 现有 hook 挂载后写入 jieyu-theme，再由 syncDocumentDataTheme 重读存储。用该键是否存在判断新用户会误判。写入异常后重读也会把会话选择覆盖掉。现有 storage 监听只同步语言。
- 备份经 userPreferencesBackup.ts 白名单收集，JybService.ts 仅在整库恢复且显式勾选时应用偏好，overwriteSnapshotRestoreService.ts 负责快照还原。新偏好不进入业务表。

## 2. 决策边界

[ADR-0192](../../../adr/0192-desktop-color-palettes.md) 确认桌面支持两套外观，替代 ADR-0103 第 1、2、4 条中排斥第二套外观的部分。墨色沿用现行主操作、字体和焦点规则。青绿的实线焦点及状态色例外需明确与 ADR-0110、ADR-0109 的关系。保留 ADR-0118 的单向发布路径。

### 启动与切换

| 条件 | 有效外观 | 是否写外观键 |
| --- | --- | --- |
| 旧网页 | 墨色 | 否，保留任何新键 |
| 桌面有合法显式值 | 遵从 ink 或 qing | 否 |
| 未选择，已有或无法辨别的配置 | 墨色 | 否 |
| 可证实的新配置 | 青绿 | 建立独立的首次默认记录，避免下次启动变回墨色 |
| 无效值或读取异常 | 墨色 | 不把回退结果自动写回 |
| 用户明确选择 | 当次选择优先 | 仅写外观，失败显示会话提示并支持重试 |

1. 使用新键 jieyu-desktop-appearance-v1，枚举 ink / qing。明暗沿用 jieyu-theme 的 light / dark / system。新默认必须有可靠的用户配置初始化证据和可重开的记录。没有证据时仅允许手动选择，不能按空项目、缺键或窗口第一次挂载推断新用户。
2. 启动和 React 首次渲染共用同一份解析快照。首次绘制前设置根节点，墨色不设 data-appearance，青绿设 data-appearance="qing"。亮色省略 data-theme，暗色沿用 data-theme="dark"。旧键清理不删除新键。验证 Electron 显窗前和 React 接管时都无错误主题帧。
3. 初始化、用户动作、系统变化和外部恢复分离。显式点击才写选择。先按内存状态同步 DOM，再持久化并处理失败。即使点击已显示的默认墨色，也能记录显式偏好。系统变化只更新派生明暗；退出 system、卸载和重复挂载时清理监听。
4. 同源其他窗口监听两个键及清空事件，不回写。当前窗口恢复偏好后通过已有重开路径或显式通知重新读取，不能等待本窗口的 storage 事件。直接开放，用户可随时切回墨色。

### 偏好备份与帮助窗口

沿用已存在的整库偏好合同。新键加入 USER_PREFERENCE_KEYS，打包和预检限定合法枚举。旧包缺键时保持本机状态，非法项列为忽略。用户未选择恢复偏好时不得写入。覆盖前记录旧值含 null，快照恢复时 null 表示撤销本次写入的键。恢复验证需覆盖写入失败和当前窗口重读。首次默认的本机识别信息不随备份迁移。

useDesktopHelpController 通过 electron/preload.ts、electron/main.ts 和 electron/helpView.ts 传递实际亮暗。首批保持帮助窗口原有配色，仅沿用亮暗；若要求完整跟随外观，需另扩 IPC 校验和独立文档样式，不能宣称根节点级联已经覆盖帮助窗口。

### 颜色与组件

保持 src/styles/tokens.css 为唯一产品取值来源。墨色原规则不动，青绿亮色作用于根元素的青绿标记，组合暗色选择器放在后面。禁止用无作用域的公共选择器修改墨色。检查 CSS 别名求值层级、内联样式、弹层挂载点与画布重绘。

2026-12-20 只读核对 Pixso 颜色集 4:3 与 design/jieyu-paper/pixso-variables.json。前者 57 项，后者 48 项。44 项同名，其中 43 项墨色值一致。--context 暗色画布为 #161614，仓库为 #121210，沿用仓库值并单列差异，不覆盖墨色画板。

| 角色 | 处理方式 |
| --- | --- |
| 画布独有 13 项 | 先复用 tokens.css 已有的 --desktop-tx-speaker-bg、--chrome-rail-bg、--header-border、--surface-overlay。另核对不确定度填充和边缘、上下文背景与选中、菜单悬停、轨道图标与选中前景、轨道悬停、Toast 错误点这 9 项的实际消费者。 |
| 仓库导出独有 4 项 | 青绿下 --tx-selection-anchor 用深青，--tx-selection-member-bg 用中性灰，--tx-edit-border 用主操作色。--tx-edit-halo 可透明，但保留独立键盘外环。墨色四值照旧。 |
| 同一源多种用途 | 生成器把 meta 和 muted 都指向 text-tertiary，青绿需分开。text-selection 目前为固定值，需改为按外观求值。区分普通对象选中、文本选取和波形选区，核对 desktop-transcription-workspace.css 中 --selection 和 --text-selection 的实际计算值。 |
| D1 独立样式 | 8 个填充与描边样式归并为一级底、一级图标、共槽、二级底、二级描边 5 个角色。青绿专属 44 × 122 分组，保留 44 × 44、32 × 32 热区及原上下文开关，选中行保持 #E2E2E2 / #2C2B28。 |
| 导出 | scripts/build-od-design-tokens.mjs 当前只生成两种模式。增加四组合解析和哈希检查，保留旧字段与模式 ID，先生成差异报告。禁止全量覆盖 Pixso 或按 13 项差额直接新建变量。 |

DesktopWaveformSamples.tsx 在绘制时读 getComputedStyle，布局副作用未直接依赖外观。采用仅触发重绘的颜色变化信号，不能重新解码、暂停播放或改变视口。时间轴使用真实媒体时间和缩放，不写入精稿示例时间。

## UI 精稿对照

- 设计状态：现行
- 设计依据：[设计正文](../../../../design/jieyu-paper/DESIGN.md) 青绿外观设计合同章节，Pixso 07 双卡、36 导航 404:3486 和 37 编辑状态 404:4727。
- 运行证据：基线 708145ee 加本次变更，Electron 命令 npm run test:e2e:desktop-project -- --grep "desktop palette" 三项通过。设置入口验证新旧配置、默认重开、点击当前项、方向键切换与进程重启。转写验证 D1 焦点、切换对读和系统明暗。全工作区视觉回归未完成。
- 变更与授权：用户确认两套外观和直接开放。旧网页与独立帮助不加配色入口。
- 组件与变量：复用 336:75932、340:5979、404:3486 和 336:85641 对应语义，颜色由 src/styles/tokens.css 单向导出。
- 清退与引用：墨色仍在使用，保持原有稿件与引用。未覆盖远程文件。
- 结案：主窗口已接入，余下视觉场景见[任务表](./tasks.md)。

## 3. 模块落位

| 模块 | 责任与边界 |
| --- | --- |
| src/utils/theme.ts、src/main.desktop.tsx | 共享纯解析、桌面首帧与 DOM 应用，存储读写隔离。 |
| src/pages/useDesktopShellPreferences.ts、src/DesktopApp.tsx | 状态、监听、写入反馈；壳层仅装配。复杂逻辑拆独立 hook，遵守 300 行及 12 hooks 限制。 |
| src/pages/DesktopSettingsDialog.tsx、src/components/settings/SettingsAppearanceTab.tsx | 独立单选组、即时应用、错误提示与键盘导航。 |
| src/styles/pages/app-shell-layout.css、desktop-transcription-workspace.css | D1、灰度上下文、编辑与焦点分层。避免面板双边框。 |
| src/services/userPreferencesBackup.ts、JybService.ts | 接入既有偏好白名单和整库恢复边界，快照回滚复用现有服务。 |

## 时间轴键盘导航第一批

- 依据已确认的交互原型和桌面时间轴运行态。按实际展开的层树和可见单位集生成顺序，复用时间轴卡片的焦点环。单一 Tab 入口随当前选中移动，层头和已有操作按钮保留各自的顺序。空层、折叠层、点层和音频卡片跳过。
- 左右和 Home / End 在本层移动。上下先按相同单位、父子关联，再按覆盖原时间锚点或距离最近选段。连续纵向移动保留出发段中点。选择调用现有控制器并关闭 seek，离屏时滚动层区或通过波形视口定位，长段优先显示起点。
- 文字输入、输入法、快捷键覆盖和边界模式分开处理。F2 / Enter 经原有正文准备入口，提交走原草稿离开保护，取消沿用恢复正文逻辑。已有时间边界时方向键留给边界控制器，Esc 清除边界状态，不撤回时间变更。两批导航均由时间轴视图启用，与外观选择无关。焦点环沿用各自主题变量。对读继续使用原键盘处理。

## 时间轴键盘导航第二批

延续第一批单一入口。复用选择控制器的锚点，以范围活动端作为焦点。点层按时间定位，独立调用点控制器且浏览不跳播。混合段落保留文稿顺序，无时间可比时按序号匹配。纯文稿的远端目标在挂载后再聚焦，编辑退出沿用原提交与取消路径。用可访问描述补充上下文，保留现有可访问名称。

实录 3 小时 40 分 30 秒在原最高倍率下需要约 2646 万像素，实测波形和轨道均被截在 16,777,216 像素。桌面媒体时间轴按可见宽度计算最大百分比并向下取整，使全长不超过 1600 万像素，沿用原有较低上限。窗口变宽时同步限制实际倍率与显示值。纯文稿继续使用原有文字布局。

## 时间轴键盘导航第三批

从当前项起点加减一屏距离，在该方向取最近项。等距时选更远的一项。超宽句段及大间隙仍可前进，到达首尾不循环。计时段和点层使用轨道可见宽度与当前每秒像素。纯文稿复用布局坐标，含尚未挂载的段落。待对齐段使用所在列表的行位置与高度。计时翻页跳过无时间段，当前方向没有其他计时段时可进入相邻待对齐段。扩选沿用同层文稿顺序和已有锚点。

## 时间轴键盘导航第四批

沿用单一 Tab 入口和不跳播的选择路径。仅在当前会话、文稿和主层内记住层与句段，对照相邻两次可见行投影。拆分按原边界和相接时间识别左右段，合并识别覆盖原段的结果。临时记录消失的 ID 和操作前的焦点，用于撤销重做。筛选变化独立处理，计时段比较中点，未计时段比较原顺序。等待弹窗归还焦点和选择清理后复查目标。用户已转到其他控件时不夺回焦点。无新增快捷键、外观变量或持久化字段。
