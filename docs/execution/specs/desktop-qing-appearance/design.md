---
title: 解语桌面双外观接入设计
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-21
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

保持 src/styles/tokens.css 为唯一产品取值来源。墨色保留原有配色，青绿亮色作用于根元素的青绿标记，组合暗色选择器放在后面。禁止用无作用域的公共选择器修改墨色。检查 CSS 别名求值层级、内联样式、弹层挂载点与画布重绘。

2026-12-20 只读核对 Pixso 颜色集 4:3 与 design/jieyu-paper/pixso-variables.json。前者 57 项，后者 48 项。44 项同名，其中 43 项墨色值一致。--context 暗色画布为 #161614，仓库为 #121210，沿用仓库值并单列差异，不覆盖墨色画板。

| 角色 | 处理方式 |
| --- | --- |
| 画布独有 13 项 | 先复用 tokens.css 已有的 --desktop-tx-speaker-bg、--chrome-rail-bg、--header-border、--surface-overlay。另核对不确定度填充和边缘、上下文背景与选中、菜单悬停、轨道图标与选中前景、轨道悬停、Toast 错误点这 9 项的实际消费者。 |
| 仓库导出独有 4 项 | 青绿下 --tx-selection-anchor 用深青，--tx-selection-member-bg 用中性灰，--tx-edit-border 用主操作色。--tx-edit-halo 可透明，但保留独立键盘外环。墨色四值照旧。 |
| 同一源多种用途 | 生成器把 meta 和 muted 都指向 text-tertiary，青绿需分开。text-selection 目前为固定值，需改为按外观求值。区分普通对象选中、文本选取和波形选区，核对 desktop-transcription-workspace.css 中 --selection 和 --text-selection 的实际计算值。 |
| D1 独立样式 | 8 个填充与描边样式归并为一级底、一级图标、共槽、二级底、二级描边 5 个角色。两套外观共用 D1 形状，单个子项为 44 × 86，两个子项为 44 × 122 的分组，保留 44 × 44、32 × 32 热区及原上下文开关，选中行保持 #E2E2E2 / #2C2B28。 |
| 导出 | scripts/build-od-design-tokens.mjs 当前只生成两种模式。增加四组合解析和哈希检查，保留旧字段与模式 ID，先生成差异报告。禁止全量覆盖 Pixso 或按 13 项差额直接新建变量。 |

DesktopWaveformSamples.tsx 在绘制时读 getComputedStyle，布局副作用未直接依赖外观。采用仅触发重绘的颜色变化信号，不能重新解码、暂停播放或改变视口。时间轴使用真实媒体时间和缩放，不写入精稿示例时间。

## UI 精稿对照

- 设计状态：现行
- 设计依据：[设计正文](../../../../design/jieyu-paper/DESIGN.md) 青绿外观设计合同章节，Pixso 07 双卡、36 导航 404:3486 和 37 编辑状态 404:4727。
- 运行证据：基线 708145ee 加本次变更，Electron 命令 npm run test:e2e:desktop-project -- --grep "desktop palette" 三项通过。设置入口验证新旧配置、默认重开、点击当前项、方向键切换与进程重启。转写验证 D1 焦点、切换对读和系统明暗。全工作区视觉回归未完成。
- 变更与授权：用户确认两套外观和直接开放。后续指定墨色复用青绿左轨形状，保留墨色配色。两套外观的二级导航按桌面动效规范展开和收起，高度使用 --duration-normal，淡入淡出使用 --duration-fast，均为 ease-out。减少动态时立即切换。旧网页与独立帮助不加配色入口。
- 组件与变量：复用 336:75932、340:5979、404:3486 和 336:85641 对应语义，颜色由 src/styles/tokens.css 单向导出。
- 清退与引用：墨色仍在使用，保持原有稿件与引用。未覆盖远程文件。
- 结案：主窗口已接入，余下视觉场景见[任务表](./tasks.md)。

### 青绿空状态插画定稿（2026-12-21）

- **范围**　用户已确认采用 09B–09E 西夏文版。由 DesktopApp 根据当前外观启用 QingEmpty，仅青绿明暗显示，墨色沿用原空态。16 个 SVG 从 Pixso 主件导出，文字转轮廓，配色跟随应用明暗选择。图中加号、恢复箭头等均不可点击，图像不进入焦点顺序，读屏由现有状态文字承担。
- **现状**　在本机 `136206e1d` 和 `819bedaa1` 附近的工作区核对，另有左轨与项目导航改动。本次只取内容区域。按 DesktopApp 路由、组件分支及空状态词条核查。中文 Electron 临时配置使用合成项目，先看首次进入与未打开项目，再建项目依次查看概览、资料、项目信息、全局中心、转写、标注、分析、语料、词典和目录路由。用 1420 × 900 和 740 × 770 核对参与者空名单及单栏。走查脚本与记录在本次本地工作目录 `2026-12-21/1d6/work/audit{,2,3}.spec.ts` 和同名日志，截图如 `latest-people.png`、`nomatch.png`、`narrow.png`。部分独立路由直接导航，未将其认定为常驻入口。
- **初稿**　参考[组件页 09](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=11:29132&node-id=336:85028)转写稿、空项目、录音、查找、文件缺失、首次使用。[09A](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=11:29132&node-id=412:1)补参与者、项目资料、回收站、备份中心、正字法、词典、句段、转写层，现保留供比对。
- **新版主件**　[09D 田野词卡](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=11:29132&node-id=412:1404)沿用手记、波形、照片和访谈证等构图。以「语言」为引词，每个场景一种语言，按场景固定，不读取或推断项目语言。语系与语言名仅供审稿。16 个主件均为 360 × 230，暗色复用实例。使用 4:3 青绿模式 336:72346 与 336:72347 的 surface、fg-2、muted、accent、brand-tint，未修改变量。
- **参与者**　[09B](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=11:29132&node-id=412:414)沿用 351:1194 的页签、搜索和新建操作，宽窗在详情区显示 184 px，单栏在搜索下方显示 160 px，保留原按钮。无匹配时使用查找并提示更换关键词，避免左右重复。只读不提示新建，草稿不覆盖。含英文大字局部样稿。
- **应用**　[09C](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=11:29132&node-id=412:668)展示 16 处图文节选。首次及空项目 200–240 px，页面 160–200 px，预览局部 96 px。项目已有其他资料但无稿件时用转写稿。无项目先提示打开，不同时显示空词典。无稿件与已有稿件无句段分开，标注和分析共用句段。正字法与桥接分别使用单词卡和双卡，独立路由不增加创建操作。语料须查询成功且无结果才用查找。回收站和备份按全局或单项目说明，保留取消筛选。文件缺失仅限原件已确认缺失，保留重新关联与错误提示。
- **书写和转换**　[09E 并排对照](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=11:29132&node-id=412:140793)左图为泰语 ภาษา，单张手写卡配铅笔和录音。正字法按当前语言判断空状态，沿用「新建正字法」。右图左侧为旁遮普语古木基文 ਬੋਲੀ，右侧为沙木基文 بولی。两张词卡共用一段波形，箭头表示[同一词](https://en.wiktionary.org/wiki/ਬੋਲੀ)在[两种书写系统间转换](https://learnpunjabi.org/pdf/COLING2012POSTERS062.pdf)。桥接目录按项目判断，展示转换用途，不暗示自动执行或双向无损转换。
- **引词与取材**　按 09C 编号排列。根据用户反馈改用各语言有文献依据的本族文字，保留本来的正字法拼写，不以音标代替。16 个场景包含 13 个语系和 1 种孤立语言。02 的拉丁语和 14 的旁遮普语同属印欧语系，01 的汉语和 16 的西夏语同属汉藏语系。02、03、05、16 选用有文字资料的历史语言，图中的波形仅表示资料类型。部分引词兼有「话语」或「舌头」等义项，统一取[语言义](https://en.wiktionary.org/wiki/language/translations)。词形未经母语者或文献专家审校。
  - 01–04　汉语甲骨文「言」、[拉丁语 lingua](https://dcc.dickinson.edu/sites/default/files/2Ovid-Amores1-Core-8.pdf#page=4)、[苏美尔语 𒅴](https://oracc.museum.upenn.edu/epsd2/cbd/sux/o0026868.html)、韩语 언어。01 手记右页用甲骨文「言」表示言语，依据[香港中文大学《汉语多功能字库》](https://humanum.arts.cuhk.edu.hk/Lexis/lexi-mf/oraclePiece.php?piece=%E8%A8%80&sub=1)的释义，参照[甲骨文字形](https://commons.wikimedia.org/wiki/File:%E8%A8%80-oracle.svg)绘制矢量笔画。未采用未经核实的「語」字形。02 [空项目文件夹](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=11:29132&node-id=412:41517)采用古罗马碑铭大写 [LINGVA](https://culturaclasica.com/lingualatina/textos/FamiliaRomanaCap2.pdf#page=6)，保留录音页与新建标记。03 胶片使用楔形文字，照片配[乌尔塔庙](https://smarthistory.org/ziggurat-of-ur/)的阶梯轮廓。
  - 05–08　[古突厥语 𐱅𐰃𐰠](https://turk-tili.com/lexicon/til)、[蒙古语 ᠬᠡᠯᠡ](https://en.wiktionary.org/wiki/ᠬᠡᠯᠡ)、[格鲁吉亚语 ენა](https://en.wiktionary.org/wiki/ენა)、阿姆哈拉语 ቋንቋ。备份卷标按[传统蒙古文](https://www.w3.org/International/mlreq/)从上到下排列。
  - 09–12　[爪哇语 ꦧꦱ](https://en.wiktionary.org/wiki/ꦧꦱ)、高棉语 ភាសា、[切罗基语 ᎦᏬᏂᎯᏍᏗ](https://en.wiktionary.org/wiki/ᎦᏬᏂᎯᏍᏗ)、[泰米尔语 மொழி](https://dictionary.cambridge.org/ta/dictionary/english-tamil/language)。麦克风上的四瓣纹参考[爪哇蜡染](https://www.indonesia.travel/id/id/destination/java/yogyakarta/batik-kawung)。句段图的波形置于整词下方。
  - 13–16　泰语 ภาษา、旁遮普语的两种写法、[富拉语 𞤯𞤫𞤥𞤽𞤺𞤢𞤤](https://en.wiktionary.org/wiki/ɗemŋgal)、[西夏语 𗟲](https://en.wiktionary.org/wiki/%F0%97%9F%B2)。受访者气泡用[阿德拉姆字母](https://guides.library.yale.edu/c.php?g=1530945&p=11469493)从右向左书写。图中文字不作为参与者姓名、项目内容或可点击控件。
  - [16 未打开项目](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=11:29132&node-id=412:54757)的手记右页用西夏文「𗟲」（U+177F2）表示言语，采用 Noto Serif Tangut 字形。保留左页波形、书签和纸飞机。
  - 02 采用 Cinzel 字形轮廓，03、05、06、07、09、11、14、15、16 采用 Noto 字形轮廓。上述主件在 Pixso 中保留隐藏的 Unicode 原文，避免导出缺字或连写断开。09D 标注语言、语系与文字名，不放入应用界面。
- **排除**　地图与地点空表、人口录入、自定义字段、时间轴空轨、对读首段、未配译文、分析建议和编辑表单不遮挡。侧栏、历史、附件列表、每日备份小面板、选择器、设置和帮助等保留短句或小图标。默认不为加载、错误、位置失效、权限和恢复过程增加空数据插画。短窗优先保留文字与操作。
- **证据**　回读 Pixso 09B–09E 共 76 个实例，全部关联主件。其中 40 个插画实例核对目标，16 个词卡主件共 695 处纯色填充与描边绑定变量。核对文字边界、缩放及导出，96 px 文件缺失图中的文字仅为装饰。静态导出含亮暗、窄窗及英文放大示例。原件缺失、单一录音入口、有录音无转写层等只核代码。以上为设计阶段证据。
- **桌面运行**　macOS Electron 合成项目验证首次使用、未打开项目、空项目、资料、词典、正字法和桥接、回收站与备份中心。切换墨色后插画退出，切回青绿暗色后插画变色。参与者在 1420 × 900 与 740 × 770 下分别提示左侧与上方新建，窄窗放大到 140% 后点击新建，草稿替代插画。创建合成档案 T08 后验证查询无匹配、清空搜索及重启读回。
- **验证入口**　[空态流程](../../../../tests/e2e-desktop/qing-empty.spec.ts)以中英文合成项目覆盖首次、全局中心、项目、原件缺失、档案与目录、词典、语料查询及无句段等状态。中文回退配置另测只读参与者与仅录音入口。[空层流程](../../../../tests/e2e-desktop/untimed-alignment.spec.ts)用合成夹具覆盖英文录音和纯文本的空层与创建操作。明暗截图与控件焦点记录见 [面板验收](../../../../design/jieyu-paper/panel-acceptance.json)。部分路由使用测试导航，未做读屏或跨平台验收。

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

## 时间轴键盘导航第五批

显式浏览在离开编辑保护通过后、移动选择前暂挂滚屏。播放器状态与实际引擎状态互补，覆盖刚开始播放的首帧。循环转为单次，不重启原段。返回由现有滚屏控制定位，键盘触发时按左闭右开的时间范围优先在当前层命中，再查可见层，只校正垂直位置。空白处、多选、循环及边界操作保留选择，焦点回滚屏菜单。鼠标返回和对读沿用原路径。试听复用现有播放动作绑定、连续选区校验和媒体范围保护，不增加时钟订阅、快捷键、偏好或持久化字段。
