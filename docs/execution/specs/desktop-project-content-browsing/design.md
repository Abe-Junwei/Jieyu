---
title: 项目内容浏览设计
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-06
source_of_truth: desktop-project-content-browsing-spec
---

# 项目内容浏览设计

## 1. 成熟方案扫描 / Research

[第一手资料及比较](../../plans/desktop-project-content-organization-research-2026-12-06.md#业界依据)：Finder 的基于宽度的图标视图与列信息、Premiere 的共享排序与项目面板导入、Zotero 集合窗格左侧写入口。采用现有 ContextMenu 的单选态与键盘处理、原生选择控件和 CSS Grid。名称按 ECMA-402 的数字感知本地排序并以稳定 ID 断平，同一批次先排序后限制渲染。保留 cards/list 的本机偏好载荷。既有资料与文稿读模型已提供这些字段，接线范围是已有 Dashboard 的浏览和展示，复用资料功能开关。

## 2. 架构与落位

排序会话状态放 useDesktopDashboardController；两条集合按已有读模型分别派生。desktopDashboardDisplay 与 desktopAssetDisplay 负责比较和日期，资料类型筛选限 Dashboard，现有对象选择器继续使用原查询。DesktopDashboardSort 复用 ContextMenu，DesktopDashboardBrowseControls 复用标题搜索及视图切换的稳定 ID 定位行为。DesktopDashboardManuscripts、DesktopDashboardContent、DesktopProjectAssets 与 DesktopAssetCollection 组装工具栏、网格、列表和现有回收动作；DesktopProjectAssets 在集合标签旁显示独立回收入口。两个桌面样式维护密度及窄窗。现有导入、创建、删除、恢复、保留及重连操作不改动。

## UI 精稿对照

Pixso 文件 va44BZLBUSYRQ7KoiO3PJw 的评审组 210:1 已通过 MCP 读取并导出预览；入口见[调研文档的画板对照](../../plans/desktop-project-content-organization-research-2026-12-06.md#ui-精稿对照待用户确认)。210:5／324 对照文稿网格和列表，210:547／891 对照资料混排及字段，210:1152／2587 对照窄窗，210:1443 对照英文暗色，210:1989 对照排序菜单，210:2286 对照回收与返回，210:2947 对照空文稿。主操作 28 px 实底图文，图标 Plus／FolderOpen；标题行使用已有类型图标；容器按可读宽度自动排列。列表列名提供阅读参照，排序由统一菜单执行。

用户确认的排版修订。界面字体按 Apple HIG、Windows Typography 与 Ant Design 的系统字体模式，Pixso 文稿列表 210:324 及转写行 187:10 已经 MCP 复读。画板继续使用可用替身，运行时优先系统字体，转写读写正文继续沿用 Noto Sans。文稿列表去除重复的对象语言标签，当年活动日期简写且时间与 AM/PM 同行，进度简写为百分比与段数；完整活动日期及进度句保留在提示里。

项目页头采用 Pixso 精稿 210:3315（1440 中文转写稿）、210:3577（1440 中文项目资料）、210:3830（960 英文 140%）。标题保持 20/28、600，附件紧跟标题。对象语言和工作语言分组，标签次墨、值主墨，长值在组内折行。数量、时长与已有语段统计同排，页签前留 12 px；空间不足时语段统计整组换行，分隔线只在同行可见。数量按全项目读模型；只有可统计的已有语段进入比例，部分可统计时显示文稿覆盖范围和正文数量。已知时长大于零且小于一分钟时显示「不足 1 分钟」，全部未知时显示「录音时长待确认」，部分未知时同时显示已知小计和待确认提示。验收使用 Electron 实际截图，覆盖 1440／960、中英文、100%／140%、未建段、部分可统计和时长未知。
