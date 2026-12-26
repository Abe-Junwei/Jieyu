---
title: 解语项目资料与转写稿组织方式调研
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-12-11
source_of_truth: execution-plan
---

# 解语项目资料与转写稿组织方式调研

调研日 2026-12-06。本文记录官方规范、同类产品实践和解语候选方案，供方案确认使用。外部证据来自厂商文档和 W3C，未对同类应用做实机测试，也没有针对解语语料的可用性实验。

## 结论

1. 先为文稿与资料开放名称、日期排序，把「卡片」改成紧凑的「网格」，改善列表的信息对齐。排序状态两种视图共用，资料类型改为可选筛选。
2. 文件夹用于按田野批次、地点或任务组织项目。建议两页共用一个目录位置，各自显示本类条目；稿件、原件及关联通过稳定 ID 持续可读。
3. 2026-12-11 已确认第二批采用数据库内逻辑文件夹，保持物理托管布局，不提供磁盘双向整理。第一批适配现有读模型、本机偏好和原生控件。文件夹归属是项目数据，需在产品确认后单独定稿并验证历史、交换与备份。原先确认的网格默认值先沿用；改默认列表是独立的产品选择。

## 业界依据

| 来源 | 官方资料确认的做法 | 对解语的适配 |
| --- | --- | --- |
| macOS Finder | Apple 将「图标」「列表」「分栏」「画廊」区分为不同视图。图标按网格排列，可调图标大小和间距。列表用栏显示附加信息，点栏标题排序。画廊上方有当前项目的大预览。 [Apple 访达用户手册](https://support.apple.com/zh-cn/guide/mac-help/mchldaafb302/mac) | 把名称和元数据显示为对齐列表，缩略图或图标并排显示时用「网格」。预览是否有辨识度决定网格的价值。 |
| Windows 资源管理器 | 「详细信息」有名称、修改日期等排序按钮，内容区展示当前文件夹中的项目，导航区可切换位置。视图有多种图标尺寸和详细信息等模式，部分模式使用缩略图，部分使用文件类型图标。 [Microsoft 资源管理器键盘与读屏指南](https://support.microsoft.com/en-us/accessibility/windows/use-a-screen-reader-to-explore-and-navigate-file-explorer-in-windows) | 给排序提供固定可见入口，列表表头可提供快捷操作。文件夹当前位置和打开动作应能通过键盘和读屏使用。 |
| Apple HIG、Microsoft Learn | 两家均建议文本优先用纵向列表或表格，图片主导的集合适合网格。Microsoft 的网格项目横向铺排，超过可用宽度后换行。 [Apple HIG Collections](https://developer.apple.com/design/human-interface-guidelines/collections) · [Microsoft List view and grid view](https://learn.microsoft.com/en-us/windows/apps/develop/ui/controls/listview-and-gridview) | 转写稿以辨认标题和比较字段为主，优先列表。资料网格优先服务缩略图或图标浏览，根据内容区宽度、项目最小可读宽度和间距换列。这些指南没有规定通用列数。 |
| Apple 备忘录 | 支持文件夹和子文件夹，侧栏选中的文件夹决定内容；列表与带预览的缩略图画廊可切换；跨文件夹搜索结果显示所在文件夹。 [文件夹](https://support.apple.com/zh-cn/guide/notes/apd558a85438/4.13/mac/27) · [视图](https://support.apple.com/zh-cn/guide/notes/apd000074a4e/4.13/mac/27) · [搜索](https://support.apple.com/zh-cn/guide/notes/not18ab658ed/4.13/mac/27) | 文本条目也能做有价值的网格，但应有足够辨识度的预览。若提供全项目搜索，可在命中项显示文件夹位置。 |
| Adobe Premiere | Project 面板有可聚焦浏览的项目文件夹（Bin）。列表以元数据查找和排序，图标视图也能使用列表的排序方式。官方手册将 Project 面板的 Bin 与磁盘媒体引用分别描述。 [文件夹浏览](https://helpx.adobe.com/premiere/desktop/organize-media/file-organization/change-bin-behaviors.html) · [列表](https://helpx.adobe.com/premiere/desktop/get-started/customize-the-project-panel/customize-list-view-in-project-panel.html) · [图标与排序](https://helpx.adobe.com/premiere/desktop/get-started/customize-the-project-panel/customize-icon-view-in-project-panel.html) · [Premiere 手册](https://helpx.adobe.com/content/dam/help/en/pdf/premiere_pro_reference.pdf#page=189) | 复用项目内逻辑文件夹的组织方式。让列表和网格共用排序，避免仅因切换视图而改变条目相对顺序。 |
| Descript、ELAN | Descript 官方介绍项目侧栏把编辑对象（Compositions）和项目文件放在同一处，支持文件夹、类型过滤和关键词搜索。ELAN 官方手册分别描述了打开标注文档与从媒体新建文档的入口。 [Descript 项目侧栏](https://www.descript.com/blog/article/new-project-sidebar-edit-boundary-review-comment-tagging#organize-compositions-and-files) · [ELAN 文档管理](https://www.mpi.nl/tools/elan/docs/manual/Sec_How_to_manage_documents.html) | 逻辑位置、类型过滤和项目对象身份可以各自成立。移动转写稿时维持其媒体关系；是否共享文件夹体系取决于解语同一批田野材料的组织场景。 |

### 网格和列表应显示多少信息

- Finder 的图标视图可在图标下显示文件大小、视频时长、图片尺寸等简要信息。列表通过额外列对照字段，预览区补充细节。 [Finder 文件信息](https://support.apple.com/zh-sg/guide/mac-help/mchlp1774/mac) · [Finder 显示方式](https://support.apple.com/en-gb/guide/mac-help/mchldaafb302/mac)
- Premiere 的图标视图以缩略图识别素材；列表可显示媒体时长、帧率、画幅、使用次数和在线状态，也支持描述和备注。 [图标视图](https://helpx.adobe.com/premiere/desktop/get-started/customize-the-project-panel/customize-icon-view-in-project-panel.html) · [列表字段](https://helpx.adobe.com/premiere/desktop/get-started/customize-the-project-panel/list-view-columns.html)
- Apple 备忘录为文本条目提供缩略图画廊，并支持按创建或编辑时间分组；Descript 官方文档确认项目文件和编辑对象可一起浏览并按类型筛选。 [Apple 备忘录](https://support.apple.com/en-ca/guide/notes/apd000074a4e/mac) · [Descript 项目侧栏](https://www.descript.com/blog/article/new-project-sidebar-edit-boundary-review-comment-tagging#organize-compositions-and-files)

### 创建、导入和回收入口

- Apple 备忘录在工具栏保留新建入口，在选中的文件夹内创建；「最近删除」是可直接进入的独立范围，打开后可恢复条目。Windows 文件资源管理器的命令栏放新建等写操作，查找和列表排序另有控件。 [Apple 新建备忘录](https://support.apple.com/zh-cn/guide/notes/not9474646a9/4.13/mac/27) · [Apple 最近删除](https://support.apple.com/zh-cn/guide/notes/not5585d71a8/4.13/mac/27) · [Windows 文件资源管理器](https://support.microsoft.com/en-us/accessibility/windows/use-a-screen-reader-to-explore-and-navigate-file-explorer-in-windows)
- Premiere 在项目面板提供显式的 Import media；Descript 的导入指南将上传后的文件放在 Project 面板的 Files 栏。两者都让用户知道资料会进入哪个集合。 [Premiere 导入媒体](https://helpx.adobe.com/premiere/desktop/edit-projects/intro-to-editing/add-or-remove-clips.html) · [Descript 导入文件](https://help.descript.com/getting-started/import-overview)

- Zotero 把新建和独立文件导入放在中间条目窗格上方，而把给单条文献加附件放在选中条目的另一个入口。Obsidian 将新建笔记放在文件浏览器顶部。两者都让入口靠近动作完成后出现条目的位置。 [Zotero 新建条目](https://www.zotero.org/support/adding_items_to_zotero#manually_adding_items) · [Zotero 导入文件](https://www.zotero.org/support/attaching_files#new_item_button) · [Obsidian 文件浏览器](https://obsidian.md/help/plugins/file-explorer)

### 导航与键盘约定

- 文件夹可向下进入，并能从路径返回任一上级。Windows 导航指南推荐用面包屑表现当前位置和祖先层级，W3C APG 用具名的 `nav` 表达该导航区，当前项若是链接则标记 `aria-current="page"`。 [Microsoft 导航指南](https://learn.microsoft.com/en-us/windows/apps/design/basics/navigation-basics#breadcrumb) · [W3C Breadcrumb Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/breadcrumb/)
- 详情列表若采用表格，原生表头内用按钮触发排序，仅当前排序列的表头设置 `aria-sort` 并同步可见方向。移入文件夹应有可聚焦、可直接执行的菜单操作。拖放可作为附加入口。 [W3C Sortable Table Example](https://www.w3.org/WAI/ARIA/apg/patterns/table/examples/sortable-table/) · [WCAG 2.5.7 Understanding Dragging Movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)

## 解语现状核查

代码证据以 2026-12-06 本地核对过的远端 `main`（`1a997d5a`）为准。下表是该日的历史核查，不作为当前检出或实现状态说明。2026-12-11 调整仅定组织方向，P0 须按届时主线重核生产入口和格式。

| 项目 | 当前行为 | 依据 |
| --- | --- | --- |
| 文稿顺序 | 先过滤标题，再按活动时间降序；缺活动时间用创建时间，同值按 ID。工具行没有排序控件，无查询时仍写“按创建时间排列”。 | [控制器](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/pages/useDesktopDashboardController.ts) · [文稿页](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/pages/DesktopDashboardManuscripts.tsx) · [活动时间查询](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/db/desktop/projectOverviewActivity.ts) |
| 资料顺序 | 目录查询先按资料记录 `updated_at` 降序，界面再强制拆成录音／图片／文档／其他，每组先显示 100 项。资料关联的变更有独立时间，不能一并解释成资料信息的修改日期。资料页仍受开关控制。 | [资料查询](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/db/desktop/projectAssets.ts) · [资料集合](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/pages/DesktopAssetCollection.tsx) · [资料写操作](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/db/desktop/projectAssetOperations.ts) · [功能开关](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/ai/config/featureFlags.ts) |
| 密度与偏好 | 两套样式都把宽布局限制为三列，窄布局退为两列或一列。两页共享本机 `cards/list` 偏好，默认 `cards`。早先确认过默认卡片，改变默认值属于产品决定。 | [文稿样式](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/styles/pages/desktop-dashboard.css) · [资料样式](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/styles/pages/desktop-project-assets.css) · [视图偏好](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/desktop/workspaceView.ts) · [原 Dashboard 双视图合同](../../../design/jieyu-paper/DESIGN.md) |
| 文件夹 | 现有项目资料以记录 ID、托管文件引用和对象关联组织。托管目录名及哈希路径服务存储和校验，数据模型没有用户编排的父文件夹。 | [ADR-0158](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/docs/adr/0158-project-assets-format-and-file-publication.md) · [ADR-0154 的格式政策](../../adr/0154-workspace-foundation-format-and-coordination.md) |

## 评审结论与验收

2026-12-06 用户同意第一批先进入 Pixso 精稿评审。第二批目录方向获认可，以下阻断项待定。

### 第一批 · 排序和视图

- 两页的工具栏都放「排序」和「视图」。“排序”显示当前字段与方向，提供名称（文稿可呈现为「标题」）、创建日期、最近活动（文稿）／修改日期（资料），支持正序与逆序。默认沿用各自当前顺序；名称按当前界面语言对**显示出来的名称**做数字感知排序（如「访谈 2」在「访谈 10」前），原始日期值负责日期排序，同值按对象 ID 固定顺序。文稿没有活动时间时沿用创建日期兜底，并在展示中写明是创建日期。文稿比较器和标题渲染必须调用同一个 dashboardTitle(title, locale)。验收覆盖当前语言、und、首个可用标题及语言切换。文稿、资料各自按项目会话保留排序，切换标签、切换视图和打开后返回均沿用。关闭项目、切换项目或重启应用后恢复各自默认排序；已选列表／网格仍由本机偏好恢复。
- 「修改日期」使用 project_assets.updated_at。导入时初始化。真正修改名称、说明、来源、许可或访问限制及相关撤销／重做时更新。仅关联、移入回收、恢复、提醒和同哈希原件重连均不更新。当前重连拒绝不同内容，新增异内容替换能力时须先定义其日期语义。验收按保存后重开读回比较。 [资料编辑](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/db/desktop/projectAssetOperations.ts) · [删除与恢复](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/db/desktop/projectAssetLifecycle.ts) · [重连原件](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/db/desktop/projectAssetReconnect.ts) · [历史](https://github.com/Abe-Junwei/Jieyu/blob/1a997d5a/src/db/desktop/projectAssetHistory.ts)
- 项目资料默认显示统一清单，用「类型」筛选录音、图片、文档或其他。这样“按名称”能跨类型排序。排序和筛选作用于完整候选集，再截取首屏；已删除资料继续走独立入口。保留标题搜索、中文输入法组合态和项目概览的全项目统计。
- 两页使用同一组文案「列表／网格（List / Grid）」。两种视图都把现有类型图标和标题放在同一行，图标对齐标题首行；长标题在标题列内完整换行，末端给三点菜单留位。文稿网格显示对象语言、正文填写进度与活动日期，缺活动日期时显示创建日期。文稿列表用列对照对象语言／录音、最近活动和填写进度，标题下保留类型文字。资料网格显示已知格式、大小、录音时长和修改日期，文件缺失等异常放在技术信息前。资料列表按名称／类型、文件信息、修改日期及许可／访问分列；详细来源和使用位置在资料详情。图片尺寸等字段只有具备可靠读模型时才显示，没有尺寸时仍可显示已知大小，不从文件名猜格式。列表若以列头排序，列头与工具栏共用同一个状态，激活列提供 `aria-sort`。切视图时保持搜索、排序和对象定位，通过稳定 ID 保持焦点或可见锚点。
- CSS 按**内容区**宽度自动列数，栏宽扣除侧栏等占用后再计算；用原生 Grid 的自动重复轨道，避免稀疏结果撑成大块。精稿可先试最小项宽 176 px、间距 12 px。以此试算，600 px 约 3 列、760 px 约 4 列、1080 px 约 5 列；长标题、中英文和 140% 字号决定最终密度。既有 `cards` 值可继续映射到网格并沿用原默认，独立评审是否改成默认列表。排序使用原生 `Intl.Collator`。 [W3C CSS Grid 自动重复](https://www.w3.org/TR/css-grid-2/#auto-repeat) · [ECMA-402 Collator](https://tc39.es/ecma402/#collator-objects) · [WAI 可排序表格](https://www.w3.org/WAI/ARIA/apg/patterns/table/examples/sortable-table/)
- **落位与验证**。在现有 `useDesktopDashboardController.ts` 和 `useDesktopProjectAssetsController.ts` 接排序状态与派生，名称与时间比较放进现有展示 helper 或邻近的纯函数；工具栏和呈现沿 `DesktopDashboardManuscripts.tsx`、`DesktopDashboardContent.tsx`、`DesktopProjectAssets.tsx`、`DesktopAssetCollection.tsx` 和两份桌面 CSS，文案进字典。复用项目读模型及本机视图偏好。实施前读 Pixso 并确认两页的明暗、窄窗与双语精稿，遵照界面改动范围确认是否需独立 flag。定向 Vitest 覆盖排序双向、同名／同时间、数字标题、不同语言标题和先排序再截取；运行 `npm run typecheck`、`npm run check:changed` 和 `npm run check:desktop-selectors`，用 `npm run test:e2e:desktop-project -- --grep "Dashboard browse|asset library UI"` 验证两视图、100 项边界、排序与筛选切换、打开回返；资料用例按现有测试契约开启两个界面 flag。

- **集合操作**。研究者在资料采集后反复回到当前项目新建转写稿或导入文件，结果直接加入眼前的文稿或资料集合。旧方案把按钮放在标签行末端，宽窗上距列表起点约 800 px，切到资料时又和低频的「已删除资料」靠在一起。新版将唯一写操作放在**当前集合内容工具栏左端**，与首列／网格起点对齐。文稿显示「新建文稿」，资料显示「导入资料」，均用 28 px 实底主按钮，亮色用墨底白字，暗色用纸底墨字，直接打开现有表单／文件选择。按本轮评审要求，两项常驻操作在文字左侧加 16 px 图标，间隔 8 px：「新建文稿」用 Plus，「导入资料」用 FolderOpen 表示本地文件选择。图标沿用文字色，辅助技术只读按钮文字。这是该工具栏两项操作的局部例外。搜索接在按钮后，类型、排序和视图靠右。空集合、无匹配和加载都占同一个按钮位置；不可写或正在导入时保持位置并用已有禁用或忙碌状态，取消后返回原按钮焦点。在 720 px 暗色资料稿中，将类型、排序和视图整体换到下一行，创建／导入文字和位置优先保留。
- **已删除资料**。在项目资料标签行右端保留独立的文字范围入口，复用已存在的资料生命周期视图。进入后保留「项目资料」选中态，内容标题改为「已删除资料」，标签行右侧改为「返回现有资料」。浏览控件只查当前范围；返回后恢复现有资料列表和焦点。导入动作在此视图隐藏。列表将被删除时间单列为「删除日期」，与修改日期各自显示，仍由指定排序字段决定顺序。恢复、保留期提醒、永久清除走已有条目菜单和业务检查。空态写「没有已删除资料」，有搜索条件但无命中时显示无匹配；分别验有条目、空态、返回和键盘焦点。

- **改名回归**。同步两个字典、视图读失败提示、dashboard-browse.spec.ts 的英文精确选择器及 project-assets-ui.spec.ts 的双语正则。检查测试、样式和 DOM 中有关旧标签、类名与 data-view 的契约，内部 cards 值兼容保留。文稿旧提示单独小修。

### UI 精稿对照（待用户确认）

[Pixso 评审入口](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=453%3A214168&item-id=210%3A1)。基于现行 Dashboard 壳层和既有控件，另放待审区。评审说明写明项目会话结束后排序恢复默认、列表／网格仍读本机偏好，以及资料信息日期的范围。画板是静态例子，键盘、持久化及 140% 实际渲染留在实施验收。

| 画板 | 核对内容 |
| --- | --- |
| [文稿网格](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A5) · [文稿列表](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A324) | 主区 892 px 示例四列；网格和列表示例共享六条的顺序。图标对齐标题首行，网格显示语言、填写进度和日期，列表对齐录音与进度列；新建文稿位于内容工具栏左端，与起始内容列对齐。 |
| [资料网格](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A547) · [资料列表](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A891) | 录音、图片、文档及其他资料混排，独立类型筛选；网格显示格式、大小、时长、信息日期及异常，列表对齐许可与访问；导入资料位于工具栏左端；已删除资料在标签行右侧。 |
| [窄窗暗色](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A1152) · [英文暗色](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A1443) | 720 px 窗口内主区 604 px 示意三列、长文稿名自然换行、排序栏折行，检查英文日期标签、可用宽度和类型筛选。 |
| [排序菜单](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A1989) | 资料列表打开排序菜单的示例，区分字段和方向。 |
| [已删除资料](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A2286) | 检查子视图标题、返回、修改日期与删除日期的区别，以及从行菜单恢复的入口。 |
| [窄窗资料](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A2587) · [空文稿](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A2947) | 检查同一个左端入口在浏览控件换行和空集合中仍能直接找到。 |

独立 UI Finish-Gate 复核通过上述精稿。1280 px 画板的两个中文按钮与内容区同为 x356、104 × 28，720 px 画板同为 x84，英文按钮文字完整。已删除资料单独在上一层进入。实施验收需从 Electron 检查 140% 字号、Tab 顺序、搜索无匹配时位置、只读和忙碌状态、取消后焦点，以及新建与导入实际写入当前集合。

<a id="第二批--项目内文件夹待定稿"></a>

### 第二批 · 项目内逻辑文件夹（2026-12-11 方向确认）

2026-12-11 用户比较两种方案后明确选择 A，文件夹保存在项目数据库，应用内组织不映射磁盘目录。该方向已确定，其余产品语义逐项确认。此前真实目录、文稿入口文件、伴随身份文件、监听核对和跨资源移动恢复方案退出本任务。第一批精稿不能作为第二批目录界面的验收。

## 整体功能调研

本节查阅于 2026-12-11。证据为官方产品文档、规范和仓库源码，未安装对照产品做实机实验。产品文档描述可见行为，不能据此推定其内部数据库、事务或文件身份算法。规范中的 MUST 仅适用于该规范适用范围。本文的“建议”均为解语适配判断。

### 产品架构与设计比较

| 产品与一手来源 | 文档确认的行为 | 解语应适配的部分与边界 |
| --- | --- | --- |
| [Obsidian 存储](https://obsidian.md/help/data-storage)、[文件浏览器](https://obsidian.md/help/plugins/file-explorer) | Vault 是真实文件夹及子目录，笔记是 Markdown 文件。浏览器提供创建、改名、删除和上下文操作。 | 用户目录与磁盘相同，支持系统文件管理器整理。解语文稿存在单库中，不能直接声称具有 Markdown 文件的独立性。 |
| [Obsidian 内部链接](https://obsidian.md/help/links)、[设置](https://obsidian.md/help/settings)、[CLI](https://obsidian.md/help/cli) | 支持 Wikilink、Markdown 链接、标题和块引用及独立显示文字，提供自动链接更新；移动／改名入口遵循该设置。 | 采用移动后引用保持、名称与显示文字分离。`[[...]]` 输入法不是本片必需项。官方文档没有保证关闭应用后的任意外部移动都可无歧义重连。 |
| [Zotero 文件](https://www.zotero.org/support/attaching_files)、[集合与标签](https://www.zotero.org/support/collections_and_tags/) | 存储副本与链接文件有不同管理方式；一个条目可属于多个集合，删除集合与删除条目分开。 | 文件位置、对象身份、使用关联和筛选应分别建模。逻辑文件夹是否单父或采用多集合语义仍待用户确认，不能混淆移动与添加到集合。外部链接资料不能混称项目内托管资料。 |
| [OneDrive 寻址](https://learn.microsoft.com/en-us/graph/onedrive-addressing-driveitems) | item ID 在移动／改名后保持，路径寻址随位置改变。 | 复用解语稳定 ID，由 ID 解析当前路径。其服务端 ID 合同不代表本地文件系统自带可跨复制保持的 ID。 |
| [VS Code Explorer](https://code.visualstudio.com/docs/editing/getting-started/userinterface)、[工作区](https://code.visualstudio.com/docs/editing/workspaces/multi-root-workspaces) | 提供文件树、上下文操作、排除规则和文件嵌套。嵌套组折叠时部分文件操作可作用于整个组。 | 采用明确选择、定位当前文件、隐藏系统项与搜索排除分离。首版不采用会隐含扩大删除范围的视觉嵌套，也不扩为多根工作区。 |
| [Premiere Bin](https://helpx.adobe.com/premiere/desktop/organize-media/file-organization/organize-bins.html)、[列表](https://helpx.adobe.com/premiere/desktop/get-started/customize-the-project-panel/customize-list-view-in-project-panel.html)、[重连](https://helpx.adobe.com/premiere/desktop/organize-media/ingest-proxy-workflow/relink-offline-clips.html) | 项目素材可按元数据组织，离线素材可通过 Link Media 重连，显示此前路径辅助定位。 | 保留资料对象、使用位置和离线诊断，目录移动不重建转写关系。Bin 是编辑组织，不能作为磁盘同构的证据。 |

### 标准、平台合同与适用边界

| 依据 | 对本功能的要求或建议 |
| --- | --- |
| [WAI Tree View APG](https://www.w3.org/WAI/ARIA/apg/patterns/treeview/) | 采用树控件时实现展开／折叠、方向键、Home／End、字符搜索、可见焦点和选中状态，焦点与多选独立。APG 是模式指导，不能只添加 role 就宣称无障碍通过。 |
| [Breadcrumb APG](https://www.w3.org/WAI/ARIA/apg/patterns/breadcrumb/)、[Sortable Table](https://www.w3.org/WAI/ARIA/apg/patterns/table/examples/sortable-table/) | 路径使用具名导航区，当前项按模式标记；列表列头提供排序按钮和 aria-sort。 |
| [WCAG 2.2 SC 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html) | 拖放操作提供无需拖动的单指针替代，例如“移到…”菜单。键盘操作另行验证，不能用键盘替代证明此项通过。 |
| [Windows 命名规则](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file)、[Unicode UAX #15](https://unicode.org/reports/tr15/) | 拒绝保留设备名、非法分隔符、尾随点／空格等不可移植名称。保留原始名称，另计算规范等价碰撞候选，明确 NFC/NFD 与大小写碰撞策略；UAX #15 本身不定义文件系统大小写比较。跨平台路径长度边界需用真实环境验证。 |
| [RFC 3986](https://www.rfc-editor.org/rfc/rfc3986) | URI 的路径段、查询和 fragment 分别编码，空格、百分号、井号不能直接拼接。URI 规范不提供对象 ID、不保证目标存在，也不授予路径访问权限。 |
| [SQLite 原子提交](https://www.sqlite.org/atomiccommit.html) | 数据库提交合同不覆盖任意普通媒体文件的移动。需要持久化操作记录和恢复核对，不能将一次 SQL 事务称为文件与数据库的共同原子提交。 |
| [Node 文件系统](https://nodejs.org/api/fs.html) | watch 有平台差异、事件可能缺 filename、inode 监听有删除重建边界。监听只触发重新核对；不能当作完整变更日志。实现时再核 Electron 内嵌 Node 对应版本。rename 可能替换目标，不能以 exists 检查后 rename 保证不覆盖。 |
| [BagIt RFC 8493](https://www.rfc-editor.org/rfc/rfc8493.html) | 参考载荷路径清单与校验和的完整性思路。它是 Informational RFC，不是本项目必须采用的交换标准，不替换现有 JYM/JYT。校验和验证字节，不能证明对象身份或语义一致性。 |

## 已选架构与适用规范

排期归位：当前只推进主路线图 1d-6 的目录、编号、基础元数据与面板、导入／生命周期及交换闭包。后续成果与保管恢复归切片 6；纯文本／HTML 及三馆准备归第二程。本篇产品选择不构成第二套实施顺序；完整格式选择不阻断当前批次。

采用 A，项目 SQLite 保存目录及对象归属，文稿仍为库内对象，资料继续使用现行托管字节与哈希路径。应用内移动／改名只改变组织信息，不移动字节、不改 provenance 路径、不制造文稿入口文件。共享字节、来源／许可独立性和现有清理保护保持。

这是项目数据中心型组织，与 Zotero 集合、Premiere Bin 的思路接近，但不推断这些产品的内部数据库实现。Obsidian／VS Code 的真实目录路线作为已比较的 B 保留研究证据。B 的外部整理收益不属于 A 的交付承诺。

### 研究证据的适用范围

上方规范表保留 A／B 比较的依据。A 的逻辑改名和移动不受 Windows 文件名规则、Node rename／watch 原语约束，也不需要原生不覆盖移动模块。Windows 命名、Unicode 碰撞、路径授权和 URI 编码仍用于物理导出与文件访问。目录导出不能直接把逻辑显示名当作安全路径。

WAI 树、路径导航、排序和 WCAG 拖放替代仍适用。SQLite 事务可覆盖目录归属、回执及历史的本机提交，不能据此宣称已实现远端协作或跨文件事务。备份交换沿现有快照和文件持有机制。

### 已确定边界

| 项目 | 已确定内容 |
| --- | --- |
| 文件夹真源 | 数据库内组织，系统文件管理器不修改应用内归属 |
| 文稿与资料存储 | 单库文稿和现有托管路径延续，不重排 media／attachments／sources |
| 引用 | 业务引用保持稳定对象 ID，目录位置不是对象身份；逻辑移动不改变录音、附件和来源关联 |
| 系统访问 | “在访达／资源管理器中显示资料”定位实际托管文件，不宣称该路径等于逻辑目录 |
| 目录导出 | 已确认生成访达可浏览、供其他工具使用的成果目录；单向输出，不反向同步，不承诺恢复解语完整内部状态；范围及首批四种格式已确认，具体映射经技术验证 |
| 协作 | 本片不新增协作。未来可同步目录 ID／父级／归属，须另定并发移动、删除、权限和离线合并 |
| 数据保留 | 不假定当前只有合成项目，不预授权删除或覆盖旧目录，不占格式号 |

### 已确认产品行为与技术落实

- 已确认文稿和资料共用一棵目录树，切换标签保持当前目录并显示对应对象类型。稿件与录音的使用关联独立，移动稿件不连带移动录音归属。已确认每个文稿／资料只有一个目录位置，“移到…”改变归属；多稿使用同一资料不增加目录位置。
- 已确认采用内容区当前层目录条目和顶部路径栏导航，点击目录进入，路径栏可返回任意上级；暂不增加文件夹树侧栏。当前层目录优先展示，其后显示本类型对象。已确认搜索默认整个项目，结果显示所在路径，可显式切换到当前文件夹及其子文件夹；切换范围必须可见。排序和视图偏好保持明确。
- 已确认新建文稿和导入资料默认当前目录，没有文件夹上下文的入口落项目根；复用已有资料保持原位置。提交携带明确目录 ID 并校验有效性，不能因界面后来切换目录而改变已提交目标。
- 候选支持新建、改名和移到。用户已确认删除非空文件夹时，文件夹及其全部后代（文稿、资料、子文件夹）一起移入回收站，不直接永久清除。确认前展示完整影响范围；跨类型内容不能被当前标签筛选隐藏。已确认任一内容存在文件夹外仍有效的使用关系时阻止整次删除，列出具体使用位置，目录和所有内容保持原状。提交必须重查完整后代与外部使用关系，回收与回执／历史同事务，失败不得部分提交；已确认恢复只覆盖该次目录回收的批次，较早独立删除的内容继续保留删除状态。批次成员恢复时还须校验后改／后续删除，不能凭曾属此目录恢复所有内容；已确认原父目录已删除或永久清除而不可用时，先让用户选择现有恢复位置，默认项目根；取消保持整个恢复批次的回收状态。恢复目标须在提交事务中重查可用性，不能静默换位置。已确认恢复目标存在同名子文件夹时，恢复前提供可用名称建议，由用户改名或另选位置，确认后恢复整批；取消则整批保持回收状态，不自动加后缀、不合并或覆盖现有文件夹。已确认允许批次内单项恢复，原父目录不可用时选择恢复位置；后续恢复整批跳过这些已恢复对象，不重复恢复或将其移回。已确认目录永久清除仅覆盖该次删除批次中仍处回收状态的成员，较早独立删除和已恢复对象不受影响；清除前列明范围，继续遵守共享字节、有效使用和历史持有保护。永久清除的物理步骤沿现有未知状态与恢复合同，不把逻辑整批规则误称为文件删除可回滚。已确认首版包含多选批量移动和回收，统一展示完整影响范围，任一项被保护规则阻断时整批零变更。已确认首版支持应用内单项及多选拖放移动，目标目录明确高亮，沿用整批校验和提交，同时保留无需拖动的“移到…”菜单及键盘操作。拖到系统文件管理器不在该决定内。已确认首版支持选择整个磁盘文件夹，预览结构、数量与冲突后按层级建立逻辑目录，文件沿现有资料资格／复制／登记流程导入；保留源目录原字节，不建立双向同步。已确认允许部分成功，预检问题先逐项列明并由用户确认继续；执行中新失败保留已成功项，完成时报告成功／失败／未执行项，支持针对失败项重试，不报全部成功。重试沿原导入任务和逐项身份核对，不能复制已成功登记。该规则不改变应用内移动／回收的整批事务合同。已确认目标位置已有同名目录时，新导入目录提供如“访谈甲（2）”的可用名称，由用户确认或修改；保留两套目录，不自动合并或改动已有目录。已确认整目录导入遇项目内相同字节时，默认在导入目录新建独立资料记录，保留名称、来源／许可独立性和导入层级；底层物理文件按现有规则共享去重，不额外复制同字节，已有资料和归属不变。
- 已确认批量移动／回收采用整批原子提交，目录归属、生命周期、回执和历史必须一致，失败不得部分提交。已确认目录批次恢复先列明并解决冲突，再整批恢复；确认前保持回收状态，提交失败零部分恢复，已单项恢复对象跳过且保留位置。不沿用 B 的文件系统逐项失败假设。选择父目录及后代时先消除重复目标。
- 已确认同一父文件夹下子文件夹名称唯一，新建、改名、移动和恢复均须校验；已确认文稿和资料均允许同名，包括同类对象同名，使用类型、日期、来源等辅助辨认。标题不作为对象身份，物理导出另处理文件名碰撞。逻辑名称支持研究材料命名，长度、空白及大小写／Unicode 等价策略由规范明确，不机械禁止 Windows 设备名。导出时另生成合法物理名称并报告映射。
- 焦点与选中分离，创建后可见、取消恢复焦点，改名 Enter 提交／Esc 取消。拖动有单指针“移到…”替代及键盘路径。精稿覆盖亮暗、中英、窄窗和 140% 字号。
- 缺失原件继续沿现有诊断和重连流程，本片不增加文件系统扫描、自动登记或外部双向同步。目录浏览不读取或重哈希媒体字节。

### 数据、历史和交换的技术评估

候选用稳定目录 ID 和父关系表达层级，对象归属按已确认的单父／多归属决定。项目、目录和对象引用必须同库，禁止自指／循环和跨项目归属。根目录表达、索引和修订字段由 schema 探针比较，不先锁死表结构。

目录改名、移动、对象归属变更与回执／候选历史共用现有外层事务。预览后提交重查修订和目标，提交后 IPC 丢失查询原操作号，撤销仍保护后改。目录动作加入哪些稿件历史作用域、回收对象的归属如何保留，随产品决定验证。

完整 JYM 和每日备份带目录结构、空目录和归属，沿原物理路径携带登记字节，现有去重不变。JYT 仅带所选稿件及依赖闭包。已确认跨项目单稿导入放当前文件夹，无目录上下文落项目根，不重建来源项目祖先目录；资料依赖仍按既有交换合同处理，不因来源目录同名合并目标文件夹，导入不得绑同名对象。完整恢复到新目录后核对目录、对象 ID、来源、播放和保留状态。

已确认“按目录导出”的用途是成果交付，文稿输出可读／交换格式，资料输出普通文件；不将其作为可继续编辑的解语交换包。已确认默认携带选中文稿使用的目录外录音与附件，导出前列明，输出放明确的“关联资料”位置，受支持链接改指向导出文件；项目内归属、引用和原字节不变。已确认应携带文件缺失、损坏或不可读时默认阻止，列出问题及受影响稿件；用户可返回修复或明确确认继续不完整导出，输出附缺失清单，完成提示标明不完整。该例外只适用成果目录，不放宽 JYM／每日备份完整性。已确认整批统一选择一种或多种文稿成果格式，不逐稿配置；存在无法完整表达的字段或对象时，导出前列明限制供确认，不静默丢弃。已确认首版同时提供 EAF、TextGrid、纯文本与 HTML，整批可选一种或多种；四种格式分别验证字段映射和表达限制，EAF／TextGrid 对应格式验证及目标软件往返另做技术核实。已确认每次导出生成新目录，目标重名时建议可用名称供用户确认或修改，不覆盖或更新已有成果。不得以 exists→rename 实现不覆盖承诺，具体安全发布原语须验证。已确认导出所选目录及全部后代中的文稿和资料，不受当前标签、搜索或类型筛选影响；确认面板列明完整范围和数量，按已确认规则补齐目录外关联资料。回收态不因完整范围自动作为正常成果导出。已确认同一资料对象只输出一份，已在所选目录内则使用其导出位置，目录外依赖统一放“关联资料”；受支持相对链接指向同一输出文件。不同资料即使同字节仍保留独立名称、来源／许可身份，不以字节去重静默合并对象。已确认默认附带资料说明清单，列名称、导出路径、来源、许可和访问限制，未声明明确标注，局部追加限制按对应使用位置记录。清单传递已有声明，不授予传播权限。用户更正为 B，资料存在访问或追加限制时，在导出预览与默认说明清单中展示受影响资料及原声明，不增加单独确认步骤；由用户自行核对交付权限。系统不自动推断许可文本的法律含义、不授予传播权限。输出保留原声明。重名映射和失败发布细节由技术方案落实。它不是完整项目备份的替代，也不在 P0 承诺实现。物理导出复用安全发布能力，另评文件夹最终发布和不覆盖方案，不能以 A 已选为由忽略输出安全。

旧格式是否转换按实施时有效合同和真实数据盘点决定。若需转换，在独立目录验证结构、字节和读回，保留原项目。格式依赖与主路线图重新核对，不继承已过时的候选版本号。

### 成果格式的源码核查（2026-12-11）

只读核查 `origin/main` a80c6e0b，未运行导出验收。新桌面生产页面未接通文稿成果导出菜单；`DesktopExchangePanel.tsx` 仅由 legacy 测试 harness 引用。`exchangeCommands.ts`／`projectExchange.ts` 有全项目及单稿 JYT 和完整 JYM 业务 API，JYT 不带字节，JYM 为完整包／备份，不能充当成果导出目录。

EAF、TextGrid、TRS、FlexText、Toolbox、SRT、CSV／TSV、LaTeX 等转换代码在旧网页 `useImportExport` 链中，Markdown／HTML 为旧 workset 工具，PDF 也属旧页。成果目录需要新增 SQLite 读模型→字段转换→格式验证→安全写出链路，复用旧转换器前逐项审计其 Dexie／旧层模型假设。用户已确认首批 EAF、TextGrid、纯文本和 HTML；它们应独立拆分桌面读模型／转换／输出交付片，不能把旧网页格式列表当作桌面现成能力，也不能将格式新增成本藏入“按目录导出”。

### 规模与平台

A 仍会影响 schema、overview／asset 查询、创建与导入目标、操作载荷、回执／历史、回收归属、完整性及 JYM/JYT 的目录字段，但不涉及重排字节路径或拆分共享文件。P0 按生产入口和包读写列出依赖清单，再估算交付片，不能把大型项目写成一个小规格。

目录查询按父 ID 和对象归属索引、搜索按已选范围执行，必要时分页。基准记录目录数、深度、对象量、硬件及查询／移动／恢复 P50/P95，核对现有性能合同后定门槛，不先新增树库或索引框架。

本规划验收范围明确为 macOS、Windows 和 Linux（Ubuntu CI）。不据此宣称 Linux 安装包或正式发行承诺，发布平台由发布合同另定。UI 在三平台 CI 验证，逻辑归属及包往返结果应一致。

## P0 决策与技术验证

[规格草案](../specs/desktop-project-file-tree/requirements.md)仅覆盖 P0。此前 P1–P5 的依赖性任务安排已撤下，P0 结束、用户确认共同理解并批准 ADR 后，再按可独立交付范围创建后续规格，不实施产品功能。

| P0 工作 | 交付与证据 |
| --- | --- |
| 产品决策访谈 | 一次一个问题，记录用户明确答案与剩余依赖，不默认批准推荐项 |
| 数据与入口盘点 | 列出创建／导入／复用／删除恢复、overview／assets、历史、交换备份的生产调用链 |
| schema／事务合成探针 | 比较层级与归属表达，循环／跨项目／修订冲突、失败回滚及连接重开读回 |
| 交换和保留成本评估 | 目录字段进入快照／过滤／插入顺序、JYT 归属和旧项目转换范围，无字节复制增长假设 |
| 新 ADR 草案与后续切片建议 | 与 ADR-0085／0158 保持单库及物理布局一致，只记录新增目录合同，用户确认后才生效 |

<a id="定稿前必须明确的五项"></a>

### 决策记录与技术验证项

| 项目 | 状态 |
| --- | --- |
| A／B 方向 | 已确认 A，数据库内逻辑文件夹 |
| 文稿入口文件／完整独立文件 | 随 B 退出本片，不再要求选择 |
| 文稿／资料是否共树 | 已确认共用目录树，切标签保持位置，使用关联独立 |
| 对象单一位置或多归属集合 | 已确认单一位置，移到改变归属，使用关系保持独立 |
| 非空文件夹删除 | 已确认递归回收；任一内容被外部有效使用则整批阻断，零部分提交；恢复按已确认批次／位置规则 |
| 目录永久清除 | 已确认仅本次批次仍回收成员，更早独立删除及已恢复成员不受影响，既有保护继续适用 |
| 文件夹恢复范围 | 已确认只恢复本次目录删除批次，更早独立删除的内容不恢复；允许批次内单项恢复，整批恢复跳过已恢复对象并保留其新位置 |
| 原父目录不可用时恢复位置 | 已确认由用户选择，默认项目根，取消保持回收状态 |
| 同级子文件夹名称 | 已确认不允许重名，适用于新建、改名、移动与恢复 |
| 恢复同名冲突 | 已确认恢复前改名或另选位置，提供可用名称建议，确认整批恢复；取消零恢复 |
| 文稿／资料名称 | 已确认允许同名，包括同类对象；导出另处理文件名冲突 |
| 创建／导入位置 | 已确认默认当前目录，无上下文落项目根，复用不移动原对象 |
| 搜索范围 | 已确认默认全项目并显示路径，可切换当前文件夹及其子文件夹 |
| 导航 | 已确认目录条目加顶部路径栏，暂不增加文件夹树侧栏 |
| 批量整理 | 已确认首版支持多选移动／回收，任一项受保护则整批零变更 |
| 首版拖放 | 已确认应用内单项／多选拖放移动，目标高亮，保留移到菜单及键盘路径，整批校验提交 |
| 目录导入 | 已确认首版保留磁盘目录层级，预览结构／数量／冲突，文件复制登记，原件不变，不双向同步；允许经确认部分成功，逐项报告并重试失败项，重名目录提供可用新名称由用户确认，保留两者，不合并；同字节默认在新目录建立独立资料记录，底层共享去重，已有资料不移动 |
| 创建／导入默认位置、搜索范围和导航形式 | 待组织模型确定后确认 |
| 目录导出用途 | 已确认成果目录，访达可浏览、其他工具可使用；不承诺完整恢复或反向同步 |
| 目录外关联资料 | 已确认默认携带并预览，置关联资料区域，改写受支持的输出链接，项目内归属不变 |
| 导出缺失依赖 | 已确认默认阻止，可明确确认继续不完整成果导出，输出附清单且完成提示标明不完整；备份不适用该例外 |
| 导出目录范围 | 已确认选中目录及全部后代的文稿／资料，不受标签和筛选影响，确认前列完整范围数量 |
| 导出共享资料 | 已确认同一资料对象单份输出，多稿共用；目录内用其导出位置，目录外放关联资料，不合并同字节的不同资料身份 |
| 敏感文档输出例外 | 后续已确认 A：明确标记的同意书、身份信息表、保密协议默认从成果导出排除，预览列出；档案准备按馆方要求单独输出受限文档目录，完整项目备份仍保留。此例外同时适用选中目录与关联资料，其他受限资料沿用 B |
| 受限资料导出 | 用户更正为 B，仅在预览和默认说明清单展示原声明及影响资料，不额外确认，由用户自行判断权限 |
| 资料说明清单 | 已确认默认附带名称／路径／来源／许可／访问限制，未声明明确标注，局部限制按使用位置说明 |
| 导出目标目录 | 已确认每次使用新目录，重名建议可用名称供确认或修改，不覆盖已有成果 |
| 目录导出格式选择方式 | 已确认整批统一选择一种或多种格式，表达限制预先确认；首批 EAF／TextGrid／纯文本／HTML 已确认，需独立接入和验证，不能等同于 JYM/JYT 完整备份 |
| 单稿跨项目归属 | 已确认当前文件夹／无上下文项目根，不重建来源上级目录，不同名合并 |
| 目录批次恢复 | 已确认先处理冲突再整批恢复，提交失败零部分恢复，已单项恢复对象跳过 |
| 历史作用域与数据保留 | 沿现有共享历史与数据保护合同进行技术核查，旧项目原字节保留；若发现新的产品取舍再单独确认 |

本轮仅调整规划，P0 仍为 draft，无最终 DDL、公开协议、UI 精稿或产品实现。

### 产品访谈收口

已记录本轮所有明确选择，受限资料导出按用户最终更正的 B 执行。用户已确认按整套范围收敛规划，后续规格与验证顺序见[交付总计划](desktop-fieldwork-delivery-plan-2026-12-11.md)；隔离探针和产品实施尚未批准。剩余工作为生产调用链核查、字段映射／命名与输出安全方案、合成事务及交换验证、历史作用域和格式兼容评估，不能以技术方案名义改变已定产品语义。P0 不实施产品界面或写入现有项目；生产实施另拆规格和 Pixso 精稿。

## 自动命名的配套研究

用户新增要求同时规划文件自动命名，见[田野资料命名、保管与存档综合草案](desktop-automatic-file-naming-research-2026-12-11.md)。该项仍在研究／产品访谈阶段，不改变已定逻辑目录、标题允许同名、托管路径和字节去重，不能将标题或路径作为对象身份。此前产品访谈收口仅针对已讨论目录功能，最终共同理解确认随命名边界继续讨论。
