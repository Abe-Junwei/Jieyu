---
title: 桌面项目素材使用设计
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-06
source_of_truth: desktop-project-material-use-spec
depends_on:
  - ./requirements.md
---

# 桌面项目素材使用设计

本篇确定功能、数据与验收合同。用户已确认媒体资格先行冻结，见 ADR-0165；新增 UI 精稿仍须独立确认。

## 1. 成熟方案扫描 / Research

- [调研方案](../../plans/desktop-manuscript-asset-relationships-research-2026-12-06.md)比较了 MAXQDA 的文档内媒体、Descript 的先入库再使用、ELAN 的主媒体和 Premiere 的源文件复用。采用从实际编辑动作保存引用，再从资料侧定位实际使用。
- 播放共用 [HTMLMediaElement](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement) 时间位置和跳转事件。音视频复用 Electron 已有安全媒体 URL、原生媒体元素和 [FFmpeg 流选择](https://ffmpeg.org/ffmpeg.html#Stream-selection)。仓库打包脚本关闭 ffprobe，使用已打包 FFmpeg 的有界解码检查，先跑三平台短夹具探针。
- 复用原件哈希身份、编辑回执、撤销及全部消费者反查。单靠扩展名无法确定音轨或格式，双播放时钟易漂移，逐资料查询反向引用也会放大开库成本。用真实音轨、单播放时钟与现有索引处理。
- 这次适配现有库和工作区，保持现有依赖。若打包媒体能力不足，先记录可重现的失败及影响，再为依赖变更单独决策。

## 2. 媒体入库、选源和播放

- 音视频候选复制并校验哈希后在受控临时文件上检查。逐项返回检查中、可转写、无可用音轨、暂不可播或损坏等状态。资格依据真实媒体流、有效时长及可用解码。可转写项共用一条 `media` 身份；正常入库即登记资料记录。保存在资料库的不可转写文件按附件身份处理，状态与理由同记录保存，重开读回。候选切换或取消后，迟到结果无法改变已提交记录。
- 同一内容再用遵循现有核验、去重和发布原语。数据库登记、回执和相关历史一次提交；已发布字节的失败处置按已有清理准入。两次并发导入同一原件须核验 ID 和字节数，文件格式过滤以实测支持集合为准。
- 稿件保存 **`asset_id`** 作为唯一转写源，从 `project_assets` 推导媒体身份。重复导入可以另建保有各自元数据的资料记录。旧按 media ID 读取的播放、波形、自动转写与来源投影改用同一派生入口。建稿预选资料 ID，确认后保存，自动转写由用户启动。
- 普通换源在 `manuscriptMedia.ts` 的预览、提交与历史重放重查原源、候选资格、对象版本和已知时间。已赋时稿可切换经验证字节相同的资料记录；此操作可撤销。不同字节走换源锁。重连同内容的原件恢复文件可用性。
- 独立「替换为同一录音的其他版本」动作需要用户明确确认。事务内重查版本、候选可用性和时长差，允许差值不超过 0.5 秒（含等于边界），超过则拒绝。只改转写源资料 ID，保留所有句段和时间点原值，波形与后续转写用新音轨。一次历史记录保存前后资料 ID，重放时复核并更新使用位置。旧资料继续留库；其他稿、附件使用和历史持有都独立计算。
- 第一批复用音频播放、波形和转写输入，用视频原件的可用音轨工作。独立子批接入原生 `<video>` 作为单一时钟，通过既有控制器同步画面、播放和句段跳转。单设默认关闭的画面同步开关；关闭时视频能入库和用音轨转写。

## 2.5 换源锁验收矩阵（已确认）

用户已确认下列边界；实现须覆盖固定夹具和观测点。明确存在有效时间的稿件应锁住不同原件，重连同内容仍可恢复可用性。

| 边界               | 固定验收场景                                                                 | 已确认的期望                                                                             |
| ------------------ | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 仅有未赋时语段     | 稿件有原源、正文与未赋时段，持久时间为空；界面可能给该段排出显示位置。       | 不触发锁；界面排版位置不算已赋时。核对界面、预览和确认一致，以及换源前后未赋时正文与时间空值。       |
| 已软删的层或语段   | 分别构造仅可恢复层含已赋时段或时间点、仅可恢复的语段有时间，活动内容无时间。 | 两者均触发锁，只要可恢复内容仍含时间。覆盖预览、确认、关闭重开及恢复后的媒体 ID 和时间。               |
| 撤销栈可恢复的时间 | 当前行均无时间，撤销一个编辑能恢复原时间；另测清栈或重开后的同稿。           | 可撤销历史能恢复时间即触发锁；清栈或重开仅在相关历史确已失效时按剩余持久数据重判。覆盖换源、撤销／重做和原源完整性。 |

## 3. 附件、词条图片与使用位置

**执行顺序调整：** 用户于 2026-12-06 明确将词条图片、词条附件和图片排序后移到词典阶段；以下词条合同保持原决定，当前不实施。当前优先稿件附件与项目／语段旧关联收口，不以共享组件变更顺带修改词典入口。图片顺序的格式冻结随词典阶段再协调，当前不为它新增字段。

- 稿件页「附件」接受所有类型，按加入时间及稳定关系 ID 排列。稿件附件和转写源是独立用途；添附件的操作只写附件关系。词条图片区只接受可用图片，非图片只能进入词条附件区，后者同样按加入时间展示。
- 插图从项目库选择或从本机入库并在同一操作中插入。顺序仅存于词条图片关系上，整组一次写入，以关联 ID 集合与版本拒绝并发覆盖。重开、撤销／重做及包往返按已保存顺序展示。现有 LIFT 图片导入提供确定初序；附件关系无需保存顺序列。
- 退役项目级、语段级通用关系和通用关联编辑。删除 `purpose_note`／`additional_restriction` 的字段、读写类型、导入载荷、历史快照、字典及相关测试。资料访问和许可只读取资料记录的 `access_text`、`license_text`。
- 删除拆分／合并资料分配 UI 与领域路径，包括 `DesktopAssetAllocationFields` 和 `projectAssetAllocation.ts`，同步收口候选、回执、输入校验和撤销／重做。真实的 `unit_text_audios` 保留现有生命周期和拆合保护。
- 按资料 ID 反查稿件转写源和附件、词条插图和附件；语段录音等真实消费者沿现有域反查。把用户可见的使用位置与文件级清理持有分开。多个资料记录共用字节时，切源只移动实际使用行，文件级保护仍检查所有真实使用、撤销与备份。旧版本仍可预览，撤销后还原前后资料的使用位置。
- 回收按拍板记录满足「软删后至少 30 天」与「实际显示清理提醒后至少 7 天」两个条件。已核对 #732（`29cc4a91`）的现行 ADR-0163 和实现：当前到期日固定为 30 天，提醒不推迟到期，允许提前主动永久清除。用户已确认保留主动永久清除的提前清除例外；自动清理两条门槛均进入测试。主动清除仍须通过使用与文件持有保护。沿用真实使用、共享字节、结构历史和正在读取的保护。

## UI 精稿对照

- 既有基准实读 Pixso 文件 `va44BZLBUSYRQ7KoiO3PJw` 的资料页 `210:547` 与对象选择器 `193:28267`。对齐 [DESIGN 项目内容双视图](../../../../design/jieyu-paper/DESIGN.md#项目内容双视图) 和[浮层合同](../../../../design/jieyu-paper/DESIGN.md#浮层与贴边抽屉)，主要操作沿用墨色图文，状态与次要动作保持在对应对象附近。
- 资料状态、开稿和换源精稿见下文。当前补稿件附件与使用位置；视频同步另批，词条多图选择和排序留到词典阶段。新增帧经确认并实读后，再改桌面 UI。

### 稿件附件与使用位置（已确认并实施）

2026-12-06 补齐评审组 [217:22741](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=217%3A22741)，经 MCP 逐帧截图核对。用户已确认本组六帧并授权实施稿件附件和使用位置；词条相关留到词典阶段。精稿不代表运行验收。

| 帧 | 场景 | 状态 |
| --- | --- | --- |
| `217:22744` | 稿件更多菜单增加「附件…」，标准菜单锚定首稿更多按钮下方。 | 已确认 |
| `217:22995` | 附件列表按加入时间排列；预览、移除、添加；独立于转写源。 | 已确认 |
| `217:23246` | 全类型资料选择、搜索和导入；已添加项禁选。 | 已确认 |
| `217:23497` | 移除确认只解除当前稿件使用，原件与其他用途保留，可撤销。 | 已确认 |
| `217:23748` | 从资料使用位置分别打开转写稿或稿件附件，不再编辑通用关联。 | 已确认 |
| `217:23990` | 960 英文深色、整体 140% 的附件列表与标准按钮。 | 已确认 |

复用公共 Button 默认 32 px／13 px、Radio、Input、IconButton、Modal 表面与标准菜单；英文深色按钮为 44.8 px／18.2 px，文本使用英文并按内容 Hug。界面实施复用现有 `assets.import`／`assets.link`／`assets.unlink`、编辑回执及共享历史，不新增附件格式字段或依赖。附件列表以加入时间及稳定关系 ID 排列，许可及访问只读资料本身信息；缺失原件仍显示已有附件并允许解除关系，添加端禁止不可用资料。成功提示复用公共 Toast，结果未知复用既有回执核实流程。

本批落位：`DesktopManuscriptAttachments.tsx` 负责列表与移除确认，`DesktopManuscriptAttachmentPicker.tsx` 复用资料目录和导入表单，`useDesktopManuscriptAttachmentsController.ts` 协调列表、回执及结果未知；`projectAssetContent.ts` 增加按稿件索引读取，现有 link/unlink/import 保持原事务。`DesktopDashboardContent.tsx`／`DesktopDashboardPage.tsx` 装配入口与深链，使用位置按真实用途跳转。验证覆盖定向领域测试、UI 回执失败测试、中英 Electron 撤销重做及进程重开。

先实现稿件附件与准确定位，再收口项目／语段通用关联及拆合分配；冻结格式 41 的字段不就地删除，载荷、历史及格式变更另行完整核定。词典入口、词条图片／附件及图片顺序本批不改。

### 资料状态与开稿精稿（已确认）

2026-12-06 已用 MCP 实读既有资料页、最新页头、建稿表单及无录音工作区，补齐评审组 [216:413](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=216%3A413)。以下六帧已逐帧截图检查；用户已确认本组六张精稿，授权接入资料状态、开稿预选与媒体选择器；精稿本身不代表运行验收。保留现有资料说明、来源、许可和访问说明字段。

| 帧 | 场景与重点 | 状态 |
| --- | --- | --- |
| [216:416](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=216%3A416) | 1440 亮色资料列表；可转写／无音轨／损坏或不支持／暂不可检查；可用行菜单开稿。 | 已确认 |
| [216:738](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=216%3A738) | 从资料开稿，预选视频音轨；沿用语言和起始层；明确不自动启动转写。 | 已确认 |
| [216:1020](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=216%3A1020) | 无录音稿选择媒体；只列可用音轨，试听、搜索与导入入口。 | 已确认 |
| [216:1288](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=216%3A1288) | 无音轨仍可保存资料；反馈与原有信息字段、保存动作。 | 已确认 |
| [216:1547](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=216%3A1547) | 预检处理中可取消，完成前不登记资料。 | 已确认 |
| [216:1800](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=216%3A1800) | 选择器组件的 960 英文暗色／140% 字号校验；选中形状与单行主按钮。 | 已确认 |

取消保存、结果未知与草稿保留继续使用现有表单合同，不新增自动成功或静默关闭行为。普通换源锁和同录音其他版本确认仍需对应后续精稿；本评审组不提前批准这些界面。

### 普通换源与同录音版本精稿（已确认，实施中）

2026-12-06 新增评审组 [217:681](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=217%3A681)。实读既有有声工作区 `19:6187`、全部未赋时且已有音轨的 `157:157`，复用上一批选择器、公共按钮／输入及关闭组件。以下八帧已逐帧截图检查；普通未赋时示例使用待对齐背景，已赋时示例使用原时间轴背景。模态正文纵向 Hug，操作区按控件占用高度排布，英文暗色按钮字号按原组件的 140% 实读核验。

| 帧 | 场景 | 状态 |
| --- | --- | --- |
| [217:684](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=217%3A684) | 顶栏时间码右侧，媒体名称旁的媒体文件图标展开；普通换源与同录音版本作为两个独立动作。 | 已确认 |
| [217:1180](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=217%3A1180) | 只有未赋时句段，普通换源不锁；保留正文及时间空值。 | 已确认 |
| [217:1698](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=217%3A1698) | 可恢复时间锁；显示实际锁因，只列同字节资料，并提供独立版本入口。 | 已确认 |
| [217:2215](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=217%3A2215) | 已选版本的前后资料、时长差、保留原时间说明；明确勾选前不能替换。 | 已确认 |
| [217:2734](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=217%3A2734) | 差 0.501 秒拒绝，保留当前状态，允许返回重选。 | 已确认 |
| [217:3245](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=217%3A3245) | 英文暗色 960／140%；差恰为 0.500 秒，仍需明确确认。 | 已确认 |
| [217:3268](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=217%3A3268) | 结果待核实，保留选择，只核实同一请求，不显示成功或允许重复换源。 | 已确认 |
| [217:3777](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?page-id=19%3A6184&item-id=217%3A3777) | 完成后更新当前媒体与总时长，关闭菜单并使用公共结果 Toast；撤销／重做沿用既有底栏。 | 已确认 |

2026-12-06 外观复核：撤除按钮的任意宽高与文字覆盖，使用公共 Button 默认 32 px 高／13 px 字号及 Hug 宽度；暗色英文以同一主件整体 140% 放大。单选使用 `11:29684`／`11:29671` 的主题色选中／未选中变体，复选使用 `11:29619`，禁用主操作使用 `11:29141`，不再以整体透明度模拟。弹窗沿 `11:29920` 的表面、描边、直角及阴影，菜单沿 `11:29840` 与 `11:29819`。已回读控件实际尺寸、字号、变体与暗色变量模式，并截图核对普通选择、中文确认、英文暗色及入口。入口按用户最新确认将媒体名称和其右侧换源图标一起放到顶栏时间码右侧，使用公共 IconButton 默认 28×28、16 px 的 Lucide FileHeadphone（FileAudio 别名）媒体文件图形；Replace 图形已有其他用途，不再复用。悬停／辅助名称为「更改转写媒体」。入口从顶部右侧稿件操作组移除，保留新建、取消关联与粘贴；菜单贴在顶栏媒体名旁图标下方并左沿对齐。普通与未赋时工作区共用这一位置，波形区不重复显示该名称和按钮；成功后媒体名随源更新。未修改公共主件。

小菜单按用户最新要求恢复标准弹出菜单外观：使用公共 Menu `11:29840` 的外壳与 MenuItem `11:29819`，运行复用公共 ContextMenu 的 264 px 宽、8 px 圆角，内距 4 px、菜单项高 32 px，两个操作各占一行，总高 72 px；精稿已按公共实现回同步；移除补充说明及额外分隔。入口与菜单锚点保持在顶栏时间码右侧的媒体名旁。本轮不改后续弹窗。已截图及回读主件与尺寸。

核实结果帧同步校准 Modal 外壳、分隔线及默认尺寸按钮；对比字段明确标为「提交前／本次选择」，未知结果不冒称已保存。替换成功关闭菜单，只通过公共 Toast `11:29866`（kind=result）反馈「已替换版本，原时间标注保持不变。」，沿现有 ToastContext 的成功结果 4 秒自动关闭语义；位置按 DESIGN 与 global-toast.css 为整窗底部居中、距底 64 px（另加 safe area），1440×900 稿中 420×52 提示条坐标为 (510, 784)；精稿展示关闭按钮，不新增常驻成功面板或第二套提示条。核实帧及成功帧已回读主件、几何并截图检查。

用户已确认最终菜单与顶栏布局并授权执行；精稿不代表运行验收。已有 0.5 秒容差及换源锁矩阵保持不变；用户另确认容差内更短但已有／可恢复时间越界时拒绝替换且不改原时间，例如原长 10.000 秒、末段到 10.000 秒、新版 9.600 秒。正文未保存、结果未知及导入取消沿上一批和既有工作区守卫，不以新选择器跳过。

### 本批执行补充：精确时长与历史

- 用户已授权执行最终精稿。复用 `ContextMenu`、`IconTipButton`、`ModalPanel`、`PanelButton`、公共 Toast 和现有未知结果回执，不引入新的控件或依赖；顶栏名称与 FileHeadphone 图标位于时间码右侧，普通菜单两行。
- `manuscriptSourceTimes.ts` 从已知历史联合类型读取时间，而非递归猜测数字键；涵盖持久时间、可恢复软删层及两侧历史栈。预览基线同时约束前后源事实、生命周期和时间证据；已确认较短版本的越界拒绝也覆盖历史可恢复时间。
- `sameRecordingVersion` 是明确的操作意图，提交需 `confirmed: true`；普通换源继续受同字节锁保护。历史记录保留意图，按该意图重放，SQL 和历史栈仍由已有历史事务一起提交／回滚。无格式字段或 DDL 变更。
- 真实文件验证发现 FFmpeg 人类可读摘要将 2.501 秒舍入成 2.50 秒。沿[FFmpeg 输入定位](https://ffmpeg.org/ffmpeg.html#Main-options)复用已打包解码器：首秒仍验证音轨，再从接近结尾的已知位置有界解码最多 2 秒，以 16 kHz PCM 样本数计算有效音轨终点，保留起始静音；版本操作在尾部不能确定时返回未知时长，不以粗略摘要放行容差；普通导入仍可沿已知容器时长使用音轨较短的视频。它不证明全文件无损。
- 版本预览及提交经主进程再次检查前后原件，将旧舍入时长修正为样本时长事实；修正前后核对源身份、哈希、生命周期和会话，统一事务保存媒体事实，不重写稿件、句段或时间。内存历史仍不跨进程保留。

## 4. 落位与接口

| 状态/派生/异步/动作/导航 | 文件与职责                                                                                                                                                                                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 资料导入状态、预检与发布 | `electron/main.ts` 的候选与媒体协议、`src/db/desktop/projectAssetImport.ts`、`media.ts` 复用发布、文件保护与回执。                                                                                                                                    |
| 开稿、换源、启动和播放   | `DesktopProjectAssets.tsx` 装配资料入口；`useDesktopManuscriptCreationController.ts` 预选；`useDesktopRecordingAttach.tsx` 和 `manuscriptMedia.ts` 管预览、同字节切换和另一版本的明确确认；`useDesktopTranscriptionMediaController.ts` 管同步与切换。 |
| 词条选图、顺序和编辑     | `DesktopLexiconPage.tsx` 装配；`DesktopLexiconAttachments.tsx` 复用已有图片区和打开路径；选择与多步写行为下沉词条 controller；`attachments.ts` 和 `projectAssetOperations.ts` 管类型限定的真实引用；清理拆合和历史中的旧语段分配。                    |
| 反查、导出与清理         | `projectAssetAssociations.ts` 和 `useDesktopAssetUsesController.ts` 管反查和跳转；`projectAssetLifecycle.ts` 管使用保护；`projectExchange.ts`、`projectExchangePayload.ts`、`dailyBackup.ts` 管载荷与持有。                                           |

写入口走既有 `operationContract`／`desktopCall`／编辑回执，DB 业务动作各自使用一个事务；页面只装配、绑定与渲染。用户可见文本用字典；controller 遵守 300 行与 hooks 上限，样式沿同一路径最多两层边框。

## 5. 格式、开放和验证

- [ADR-0164](../../../adr/0164-project-material-use-from-workflows.md) 局部修订 ADR-0153 §3 的产品合同。用户已明确调整顺序，本批媒体资格按 [ADR-0165](../../../adr/0165-project-asset-media-qualification-format.md) 从主线格式 39 冻结为 40；1d-3 的并行候选 40 与 1d-4 均须基于届时主线重新协调，不能直接合并冻结值。转写源与图片顺序的格式仍另行核定。交换、备份、恢复、语段录音及共享文件持有都用新冻结的完整载荷验证。
- 规格分支已 rebase 到包含 #732 的本地 `main`（`a1051007`），实施起点为 `086f2a38`。自动清理改为两道门槛，保留主动清除例外；精稿和测试引用仍随实施逐项复核。
- 资料 UI 沿 #732 后的既有开关语义核对。视频画面同步另设默认关闭的开关，第一批的入库资格、音轨、格式和底层源锁始终生效。
- [任务与验证](./tasks.md)覆盖格式合同、写后重开、并发／失败／未知结果与中英 Electron。视频成功以打包平台实播、对齐和音轨读取为准。

## 首批实施证据：媒体探针

`electron/mediaProbe.ts` 使用现有 FFmpeg 有界解码首秒音轨，返回可解码、无音轨、格式不支持或损坏、时长未知及解码器不可用状态；取消继续作为取消传播。限制协议、容器、输出大小及执行时间。首秒成功不保证完整文件无损；实际波形和转写仍须处理后续解码失败。

复现命令：`node --experimental-strip-types scripts/probe-desktop-media.mjs <待测打包FFmpeg> <生成夹具的FFmpeg>`。两条路径分别传入，避免误用系统 FFmpeg 作为打包能力证据。夹具仅写临时目录并清理。

本机 macOS arm64 的仓库构建 FFmpeg 9.1 已验证 WAV、有声 MP4、无音轨 MP4 与损坏文件。该二进制缺少当前构建脚本新增的频谱能力，本轮证据只覆盖入库探针，不代表当前打包产物或三平台通过。Windows、其余目标平台、项目内资格状态持久化、真实波形及转写接线仍待实施；不勾选完整媒体任务。

## 自动清理实施证据

`projectAssetPurge.ts` 复用现有 `deleted_at`、`retain_until`、`reminder_shown_at`，候选扫描与逐条提交前均检查软删满 30 天、原保留期已到以及实际提醒满 7 天。空提醒时间不满足清理条件。主动清除继续复用原保护路径，不受这两道时间门槛限制。没有 DDL 或格式变更。

`projectAssetPurge.test.ts` 通过 `assets.reminder`、会话重开、`sweepCurrentAttachments` 和再次重开检查记录与原件。覆盖删除第 29／30 天、未显示提醒、提醒后第 6／7 天及晚提醒；已有主动清除、共享文件、正在读取、失败与未知回执用例继续回归。界面文案和用户指南同步说明两道门槛。

本批验证：`npm run typecheck`、`npm run check:changed -- --base HEAD`、`npm run check:architecture-guard`、`npm run check:desktop-selectors`、`npm run check:docs-governance`、`npm run check:dev-agent-workflow-verify` 均通过；agent evals smoke 为 7/7。定向 `projectAssetPurge`、`projectAssetLifecycle`、`attachmentHold`、`mediaProbe`、`mediaWaveformPeaks` 共 60 项通过。`npm run test:e2e:desktop-project -- --grep '1d2 asset lifecycle reference guard retention undo and reopen'` 的 en-US／zh-CN 两项通过，桌面用户指南构建与检查通过。此命令不覆盖尚未接入的媒体探针 UI。

## 第二批：探针接入导入与持久化

`projectAssetIpc.ts` 注入主进程实际解析的 FFmpeg 路径。`prepareAssetCandidate` 仅对音视频候选调用探针；`StagedAssetFile.readPath` 返回核验过的受控副本。探针前后校验原件哈希；窗口销毁或会话重开中止在途检查，迟到结果不注册候选。候选读模型返回资格状态与有效时长，不向 renderer 暴露路径。

`assets.import` 在原有回执和历史事务内保存 `media_qualification_status`。可用媒体复用核验后的同哈希媒体身份；新媒体复用现有发布与 `createMedia`，资料允许独立命名。失败、未知和解码器不可用按附件保管并保存原因代码，非音视频资料保持空资格。先前以附件保管的资料在明确复用并通过新探针时可提升为媒体资料；旧附件文件的其他消费者继续受保护。该提升及资格变化进入资料历史；字节发布后 DB 回滚留下的未登记文件沿既有发布／清理准入，不直接删字节。

格式及列合同见 ADR-0165、schema.test.ts 和冻结记录。项目包、日备份与资料历史沿完整列快照保存资格；`assertProjectAssetIntegrity` 额外拒绝 `ready` 引用非正或无效时长。此批不增加资料状态显示或选源 UI，不宣称自动转写已接通。

第二批验证：`npm run typecheck`、`npm run check:changed -- --base HEAD`（106 项 Vitest）、`npm run check:architecture-guard`、`npm run check:desktop-selectors`、`npm run check:docs-governance`、`npm run check:dev-agent-workflow-verify` 和 `npm run check:agent-evals:smoke`（7/7）通过。另跑 formatFreeze、operationContract、projectExchange、projectExchangePayload 和 mediaProbe 共 32 项合同测试（含路径门重复项）。本批没有用户可见状态 UI 变更，使用说明和现有教学图无需随底层接线更换。

真实 Electron 复现命令：`JIEYU_DESKTOP_TEST_FFMPEG_PATH=<仓库构建的解码器> JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH=<生成夹具的完整FFmpeg> npm run test:e2e:desktop-project -- --grep 'project material use: real media import qualification|1d2 native asset candidate confirmation reuse new and cancellation'`。中英共 4 项通过，覆盖 WAV、有声 MP4、无音轨 MP4、损坏文件、原件读取及完整进程重开。首次附加波形断言误用了长录音专用协议（短媒体未获得该能力，404），已移除这项不属于本批导入合同的断言；不以本轮通过宣称波形／自动转写接线完成。Windows、三平台打包及新增状态 UI 均未验收。

## 第三批：音轨消费与按片转写

`mediaUrl.ts` 为已通过资格检查且处于支持时长内的媒体授予既有峰值／PCM 能力，短媒体波形不再依赖原生全量解码；既有未检查媒体的长录音阈值保留，解码器不可用时不授予 FFmpeg 能力。播放器继续使用已有单个音频元素，画面同步未接入。

`projectTranscriptionAudio.ts` 负责文件哈希、受控文件身份、模型音频格式与片段解码。主进程在有 FFmpeg 时向 `transcribeProject` 注入 `mediaAudioDecode.ts` 解码器，使用原音轨时间基准、模型要求的采样率和声道，按现有模型分片输出 PCM WAV。每片输出有内存与执行时间边界；短缺仅允许既有媒体时长误差范围内的尾部补零，超过即失败。取消／重置同时中止在途解码及模型请求；每片前后核对原件身份，后续文本仍先候选后接受。无解码器时保留原 PCM16／64 MiB 路径。未改 DDL、来源身份或稿件换源合同。

`project-material-import.spec.ts` 使用真实 FFmpeg 导入 2 秒 MP4（音轨仅前 1 秒），验证静音播放时钟、非零波形、PCM／采样尾部静音及频谱 PNG，受控 HTTP 模型检查收到的 16 kHz 单声道 WAV，再验证无声尾部片段为空候选，最后接受有声候选并在完整进程重开后核对 250–750 ms 文本。该模型只证明解码、调用、时间映射和持久化，不代表真实识别质量。`probe-desktop-media.mjs` 另验证延迟音轨的静音前缀、后段声音及视频无声尾部，保持视频原始时间轴。

视频容器的合法静音区间由 `mediaAudioDecode.ts` 的共享时间滤镜处理，峰值／PCM、转写及 `mediaSpectrogram.ts` 均使用同一时间口径；视频尾部按容器时长补静音，FFmpeg 解码错误仍中止。WAV 等纯音频保留原有时长不符拒绝，不以补零吞掉损坏。视频频谱与转写片段从原点解码以保留音轨偏移，保留既有时间／缓冲边界；若后续实测延迟构成瓶颈，再做保留时间戳的精确跳读。

本机按 `scripts/build-desktop-ffmpeg.sh` 重建当前配置的 FFmpeg（含已声明的 apad／PNG），不再使用上一批缺少这些能力的旧二进制。真实复现命令中的解码器路径为本工作树 `.tmp/desktop-ffmpeg/ffmpeg`。本批不新增依赖或改变格式 40。文稿仍使用既有媒体绑定；按资料身份选源与开稿、资料状态 UI、真实模型质量、视频画面同步及跨平台打包继续留在后续验收。

第三批验证：改动路径门的 30 项定向测试、补充 localWhisper／VAD 回归、完整架构守卫、桌面选择器、typecheck、文档治理、工作流和 smoke evals（7/7）均通过。中英 Electron `--grep 'project material use: real media import qualification'` 两项通过，覆盖原件读取、静音播放、峰值／PCM、频谱、受控模型有声及无声片段和完整进程重开。CLI 四类资格与音轨起止静音探针通过。无新增用户界面或入口，本批不更换现有使用说明截图；新增入口仍在后续精稿确认范围内。

## 第四批落位（六张精稿已确认）

- `DesktopProjectAssets.tsx`、`DesktopAssetCollection.tsx` 和 `desktopAssetDisplay.ts` 展示资格结果并按可用资料身份提供开稿。物理文件缺失／损坏仍沿 `AssetContentInfo.status` 诊断，不能仅凭一次历史探针状态开放开稿。
- `DesktopManuscriptCreationDialog.tsx`、`useDesktopManuscriptCreationController.ts` 接预选资料 ID。控制器已接近上限，资料选择及入库协调须按职责拆分；复用 `DesktopAssetForm`、现有候选／回执，不重复实现原件发布。检查中取消需要主进程在途请求身份及 renderer 迟到结果护栏，不能只关闭弹窗。
- 持久化按 ADR-0164 实现每稿唯一 `asset_id`，媒体 ID 从资料推导；不在 `manuscripts` 同时保存可独立变化的 `asset_id` 与 `media_id`。`projectCreation.ts`／`operationContract.ts`／`manuscriptMedia.ts` 管预览、校验和提交；正式格式 41 与人工合同按 ADR-0166 固定，不在格式 40 原地改结构。
- 已发现真实消费者：`manuscripts.ts` 的读模型、`projectTranscription.ts`、`modelRuns.ts`、units／points／unitEdges／unitSplit／unitAutoSegment、`projectOverview.ts`、资料使用与文件持有、`manuscriptCreationHistory.ts` 和历史失效，以及 `projectExchange.ts` 的文稿闭包。读模型可保留派生 `mediaId`，写接口不可借任取同媒体的第一条资料来掩盖身份歧义。来源表自身的媒体引用仍按其领域合同保留。
- 验证必须包括：同一原件两条不同资料记录分别开稿，重开后仍能区分真实所选资料；无效／软删资料拒绝写入；取消不创建稿件或转写源使用；预选状态不启动自动转写；回执重试、撤销／重做及项目包／日备份往返。现有稿换源仍执行已确认矩阵，不能因为新入口漏掉底层锁。


本批复用现有候选、资料表单、回执、原件发布和音轨预览。创建表单只保存所选资料身份，浏览／导入协调移入共享媒体选择器，原创建控制器的导入和媒体列表代码移除。无录音稿选择同一个组件；返回的资格列表同时要求活动资料、ready 资格、媒体身份及当前文件存在，提交再核对实际字节。独立资料记录按实际 asset_id 反查，文件持有继续共享媒体检查。

候选检查沿主进程按窗口／会话／请求身份取消；renderer 迟到结果回收并拒绝覆盖。资料表单原有结果未知、回执查证与草稿保留继续复用。新选择器及开稿运行截图仅存测试输出，不提升为正式教学图；现有工作区总览和句段拆合图不展示本次选择器，保留原图，正文与场景映射同步更新。


第四批验证：`check:changed -- --base HEAD` 的 278 项定向测试通过；格式、候选取消和源身份另跑定向回归，`typecheck`、CSS 架构／可访问性／哈希基线、桌面选择器、完整架构守卫、文档治理与工作流通过，agent evals smoke 为 7/7。构建时门控的 projectFlowSeed 在常规 Vitest 中不执行，在每次桌面运行器中实际生成夹具并通过。

本机 macOS arm64 Electron 的中英 `material source picker:` 两项通过：真实资料行开稿预选、独立资料共享原件、取消检查后的迟到结果、取消建稿、空稿选择／取消／确认、暗色 960／140% 与完整进程重开读回，并核对来源使用位置。`1b7 approved recording dialog and mixed alignment queue` 中英两项、`project material use: real media import qualification` 中英两项及 `importing the first recording requires` 一项通过。后者同时验证本机文件→检查→资料表单→选择器→配置开稿；修复单选状态等待异步预览和嵌套导入成功 toast 遮挡下一步按钮的问题，不靠强制点击或固定等待绕过。

复现：`VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 JIEYU_DESKTOP_TEST_FFMPEG_PATH=<本工作树FFmpeg> npm run test:e2e:desktop-project -- --grep 'material source picker:'`；旧网页集成夹具的三组回归去掉 Dashboard 夹具开关，并设置 `JIEYU_DESKTOP_FFMPEG_PATH` 和探针夹具所需的生成器路径。测试窗口隐藏，不抢焦点。Windows／其他打包平台、视频画面同步、同录音其他版本入口和词条用途不在本批验收范围。


## 下一批换源落位与验证计划（精稿待确认）

- 复用 `manuscriptSource.ts`／`manuscriptMedia.ts`、`operationContract.ts`／`client.ts`／`desktopCall.ts` 的业务校验、回执和事务。普通路径与同录音版本必须是明确区分的意图；版本操作提交包含明确确认，不能用普通换源端点偷偷绕过锁。预览、提交和历史重放共同重查原资料、候选资格与实际文件身份、对象版本及时间证据，按有效时长精度比较 0.499／0.500／0.501 秒，不能先把超界差值四舍五入成 0.5 秒。
- `manuscriptSource.ts` 的时间证据需覆盖持久句段／时间点、软删层及当前会话中确实能恢复时间的历史。避免仅按任意 JSON 键名推断时间。解绑后仍有时间不能伪装成未赋时稿；原来源不明时必须明确阻断，不能任取文件来证明相同内容。
- `AttachMediaUndo` 与 `sessionEdit.ts` 必须保留前后资料和换源意图。当前 `replayAttachMedia` 会再次走普通预览；若直接复用，会让「已赋时的不同字节版本」撤销被普通锁误拦。版本重放要按其真实意图复查，失败时 SQL 与历史位置均不变。旧文件和资料在当前稿实际使用之外仍受其他稿、共享文件及历史持有保护；使用位置只移动本稿的真实来源。
- `DesktopTranscriptionDocumentMenu.tsx`、`useDesktopRecordingAttach.tsx`、`DesktopMediaPicker.tsx` 装配两个独立动作，空稿选源沿上一批组件。显示真实锁因、前后资料／有效时长／差值，明确确认后提交；取消、迟到预览和回执丢失均保留当前源和输入。播放器／波形／后续转写刷新只消费提交后派生媒体。只改来源，不重写正文、时间或已接受结果，也不自动启动转写。
- 定向验证走注册业务入口：同字节不同资料普通换源；仅未赋时不同内容可换；软删层／时间点／已删句段历史／清对齐历史可恢复时间均锁；清栈或重开后按确实剩余证据重判。覆盖预览后对象／文件／资格变化，以及解绑不能绕锁。版本两方向测 0.499／0.500／0.501 秒、未明确确认、原源／候选失效、任务进行中和结果未知，越界边界按本次用户答复落实。
- 真实 Electron 中英用例在替换→撤销、替换→撤销→重做的每个结果写后关闭进程并重开，核对资料 ID、派生媒体、正文／所有时间原值及两侧使用位置；检查换后的实际音轨／波形与候选输入。不把内存撤销栈说成重开后仍持久。延续 `typecheck`、定向 Vitest、路径门、完整架构守卫、CSS／选择器、文档治理与 smoke evals。当前格式 41 已保存唯一来源；是否需要额外持久字段须先证明必要并走正式格式合同，不为这次 UI 先改冻结结构。


## 本批：项目／句段通用关联退役

用户授权继续收口；按 [ADR-0167](../../../adr/0167-project-unit-asset-link-retirement.md) 冻结格式 42。Research 复用已有 SQLite CHECK／外键、格式摘要核验和无迁移拒开机制，不引入依赖或新关系框架。仅隐藏 UI 会留下外键、历史分配和旧载荷可达路径，故同时收紧存储与公开写边界。

范围：删除项目标题关联与句段通用入口、拆合分配模块及预览／回执／历史输送；真实语段录音沿原音频持有和拆合路径。关系只保留稿件附件与词条兼容关系，稿件附件拒绝非空关系备注／限制；词典兼容字段和编辑路径随词典阶段移除，不提前改变词条行为。格式 41 不在原地删列，旧库拒开且保留字节。

UI 精稿对照：MCP 实读 `161:648` 的解除对齐拆分、`111:1` 的合并确认及 `217:22741` 的真实使用位置。当前只移除已退役关联入口和资料分配区域，恢复既有正文、子段、录音取舍与历史确认；不创建替代面板或新交互。对应域为 `unitSplit.ts`／`unitMerge.ts`／`sessionEdit.ts`，页面只减少装配；`schema.ts`／格式记录／公开输入共同收口。

验证：独立 schema 与格式拒开、领域拆合和真实语段录音历史、JYT／完整包／备份往返；中英 Electron 用真实操作验证无旧分配控件，录音确认保留，撤销／重做及进程重开读回。词条兼容回归只确认原有行为，不实现专用词典素材流程。
