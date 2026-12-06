---
title: 解语项目资料与转写稿组织方式调研
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-12-06
source_of_truth: execution-plan
---

# 解语项目资料与转写稿组织方式调研

调研日 2026-12-06。本文记录官方规范、同类产品实践和解语候选方案，供方案确认使用。外部证据来自厂商文档和 W3C，未对同类应用做实机测试，也没有针对解语语料的可用性实验。

## 结论

1. 先为文稿与资料开放名称、日期排序，把「卡片」改成紧凑的「网格」，改善列表的信息对齐。排序状态两种视图共用，资料类型改为可选筛选。
2. 文件夹用于按田野批次、地点或任务组织项目。建议两页共用一个目录位置，各自显示本类条目；稿件、原件及关联通过稳定 ID 持续可读。
3. 第一批适配现有读模型、本机偏好和原生控件。文件夹归属是项目数据，需在产品确认后单独定稿并验证历史、交换与备份。原先确认的网格默认值先沿用；改默认列表是独立的产品选择。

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

代码证据以 2026-12-06 本地核对过的远端 `main`（`1a997d5a`）为准。当前工作区检出的是较早的 `codex/1d1-baseline-review`（`617bdc27`），其中没有现行资料库实现。本次核查的是源码和合同。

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

[Pixso 评审入口](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=210%3A1)。基于现行 Dashboard 壳层和既有控件，另放待审区。评审说明写明项目会话结束后排序恢复默认、列表／网格仍读本机偏好，以及资料信息日期的范围。画板是静态例子，键盘、持久化及 140% 实际渲染留在实施验收。

| 画板 | 核对内容 |
| --- | --- |
| [文稿网格](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A5) · [文稿列表](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A324) | 主区 892 px 示例四列；网格和列表示例共享六条的顺序。图标对齐标题首行，网格显示语言、填写进度和日期，列表对齐录音与进度列；新建文稿位于内容工具栏左端，与起始内容列对齐。 |
| [资料网格](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A547) · [资料列表](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A891) | 录音、图片、文档及其他资料混排，独立类型筛选；网格显示格式、大小、时长、信息日期及异常，列表对齐许可与访问；导入资料位于工具栏左端；已删除资料在标签行右侧。 |
| [窄窗暗色](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A1152) · [英文暗色](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A1443) | 720 px 窗口内主区 604 px 示意三列、长文稿名自然换行、排序栏折行，检查英文日期标签、可用宽度和类型筛选。 |
| [排序菜单](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A1989) | 资料列表打开排序菜单的示例，区分字段和方向。 |
| [已删除资料](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A2286) | 检查子视图标题、返回、修改日期与删除日期的区别，以及从行菜单恢复的入口。 |
| [窄窗资料](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A2587) · [空文稿](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=210%3A2947) | 检查同一个左端入口在浏览控件换行和空集合中仍能直接找到。 |

独立 UI Finish-Gate 复核通过上述精稿。1280 px 画板的两个中文按钮与内容区同为 x356、104 × 28，720 px 画板同为 x84，英文按钮文字完整。已删除资料单独在上一层进入。实施验收需从 Electron 检查 140% 字号、Tab 顺序、搜索无匹配时位置、只读和忙碌状态、取消后焦点，以及新建与导入实际写入当前集合。

### 第二批 · 项目内文件夹（待定稿）

- 推荐**文稿和资料共用一棵项目内文件夹树**。例如切到「2026 田野／访谈」，文稿标签显示这一目录的文稿，资料标签显示同一目录的录音、照片和其他资料。根目录和子目录的内容区先列当前层文件夹，再列本类条目；点击进入后用路径栏回到上级。跨文件夹搜索结果显示所在路径；初始范围按下表待确认。首版用路径栏与文件夹条目即可，深层项目的侧栏树可根据实际用量决定。 [WAI 路径导航模式](https://www.w3.org/WAI/ARIA/apg/patterns/breadcrumb/)
- 用稳定文件夹 ID 和父级关系记录逻辑归属，初始条目归项目根，同一条目只有一个浏览位置。两个对象之间的关联继续独立；把稿件移到另一目录，不连带移动其录音或其他关联资料。首版支持新建、重命名、移到和删除空文件夹。键盘可通过「移到…」完成；新建文稿和导入新资料默认落入当前文件夹，必须保证复用现有资料不会悄悄移动该记录。删除空文件夹前检查仍受保护的回收条目，保留可确定的恢复位置。服务端写入验证项目范围、目标存在、同级重名与循环关系。
- **候选比较**。按类型自动分组成本低，适合作为筛选，无法表达地点、批次或任务。按操作系统目录浏览可以自动反映外部变动，和托管字节共享、哈希路径和完整项目交换合同冲突。标签或多归属集合适合一项多分类，文件夹的单一位置更容易解释“移到”、当前目录和恢复行为。采用项目内逻辑层级后，归属能随项目流转，代价是新格式、事务、历史及备份交换验证。
- **落位与验证**。待选定目录模型后按仓库约束写 SDD，确认格式及兼容方案；复用已有主进程 `desktopCall`、项目写事务与操作回执，读端在 `projectOverview.ts` 和 `projectAssets.ts` 对应投影接入，Dashboard 只组合路径、显示和动作。沿 `projectExchange.ts` 与每日备份的实际入口验证带目录树和归属的复制或恢复。定向 schema／领域测试覆盖空根、嵌套目录、循环拒绝、移动失败原子性、撤销重做与回收恢复；Electron 从两页操作后关闭重开、再在另一目录恢复项目，核目录、稿件／资料 ID、预览和关联均可读。旧项目升级政策须按实施时主线和真实项目保留需求决定，既有格式结论不自动外推。

#### 定稿前必须明确的五项

| 阻断项 | 待确认的建议及验收 |
| --- | --- |
| 格式编号 | 依[唯一执行队列](解语-主路线图-master-roadmap-2026-06-01.md#项目工作区五片执行与销账)先完成 1d-3 格式 40 合入及 1d-4 候选 41 冻结。之后从届时主线认领下一格式。 |
| 单稿包跨项目归属 | 建议默认进目标项目根目录，原项目目录是项目内的组织信息，不按来源名称重建。验证单稿往返、重名冲突及目标目录写入。全项目交换及备份带树和归属往返。 |
| 无当前文件夹的写入口 | 建议统一落根目录，包括转写工作区导入录音、口译创建的适用资料和 recordings.createPair。Dashboard 明确选择目录的创建或导入携带目录 ID。已有对象复用保持归属。定稿逐条列出入口和写后读回证据。 |
| 历史作用域与恢复位置 | 建议目录自身及纯资料移位进入项目历史；涉及稿件归属的动作进入项目和对应稿件作用域，共用同一 frame 并保留后改阻断。删除目录前检查仍在回收期的子项。建议恢复时优先使用原目录，原目录确实不存在时落项目根并告知。需按资料、文稿和组合操作定稿。 |
| 默认搜索范围 | 建议沿用当前集合全项目标题搜索，命中项显示路径；在文件夹中提供显式「当前文件夹」范围开关。精稿须确认默认、切换及搜索清空行为，验证已有查找路径与键盘焦点。 |
