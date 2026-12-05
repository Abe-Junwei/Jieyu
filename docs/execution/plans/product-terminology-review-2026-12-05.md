---
title: 全产品中英术语与用户入口盘点及文案落地方案
doc_type: execution-plan
status: active
owner: repo
last_reviewed: 2026-12-05
source_of_truth: execution-plan
---

# 全产品中英术语与用户入口盘点及文案落地方案

方案定稿，2026-12-05。用户随后以“开始”授权实施；在隔离分支 `codex/product-terminology` 按桌面入口落地，基线为 `origin/main` ad5292ca。不改内部键名、数据模型、默认开关，不合入 main。下列原始盘点记录保留其当时语境，实施修订见本节及 §12。

## 0. 已确认的用词与范围

| 项目 | 定稿用词 | 适用边界 |
| --- | --- | --- |
| 主对象 | 转写稿 / Transcript | 口语或媒体内容的转写记录；没有可播放或已关联录音仍是转写稿 |
| 录音关系 | 已关联录音 / Recording attached；未关联录音 / No recording attached | 同一种转写稿的关联状态，不设文字稿/声文稿两个类型名；文件缺失另报 |
| 语言角色 | 对象语言 / Object languages；工作语言 / Working languages | 保留原词；用说明解释用途，与界面语言分开 |
| 显示模式 | 时间轴视图 / Timeline view；对读视图 / Parallel view | 对读是显示模式，可编辑和播放；内部选项为并排、仅原文、仅译文 |
| 整体标注与字段 | 标注 / Annotation；词语标注 / Word gloss；词素标注 / Morpheme gloss | 中文统一用标注；英文字段沿用原有 Gloss/Word gloss/Morpheme gloss，不以改中文为由改英文 |
| 自由记录 | 备注 / Note | 与词语/词素的标注字段分开 |
| 句段来源职责 | 句段来源层 / Segment source layer | 共用关系提示“共用句段：{name} / Segments from {name}” |
| 层关系控件 | 依附关系 / Layer relationships；依附层 / Linked transcription layers；显示在此层下 / Display under | 多来源与显示位置分开；不改链接模型 |
| 翻译链接类型 | 直译 / Direct translation；意译 / Free translation；逐字翻译 / Word-for-word translation；教学翻译 / Pedagogical translation | 保留四类内部值，不合并 |
| 基本编辑单位 | 句段 / Segment | 可不是整句，可尚未设置时间；片段用于媒体剪辑 |
| 录制译文 | 口头翻译 / Oral translation | 动作写“录制口头翻译 / Record oral translation” |
| 说话人状态 | 说话人未指定 / No speaker assigned | 句段未分配说话人；不是身份未知，也不是引用损坏 |

其余无争议项按第 4–8 节定稿，包括 Creation history、英文 sentence case、起始转写层，以及按真实对象/范围区分保存、删除、清空、清除和恢复。这里只确认文案方案；未运行的产品行为和未完成的落地任务不标完成。


## 1. 结论、方法与范围

将原来的“转写区局部改词”扩大为“全产品概念、入口、文案触点检查”，实施仍严格限制在文案与说明。先确定概念边界，再分批改同一概念在所有入口的称呼，不按字典文件机械分批。

证据以当前 `src/main.desktop.tsx` → `src/DesktopApp.tsx` → 页面/控件 → controller → desktop client 的静态调用关系为基础；关键关系追至 SQLite 写入校验与读回投影。检查了全部字典字符串，并附逐键双语原文及直接引用索引。直接引用不证明入口可达，零直接引用也不证明无用（消息适配器、动态 key、旧构建均可能使用）。未逐屏启动验收、未核验实际发行包的环境变量、未以源码存在声称功能已交付。

覆盖：桌面主导航、资产导航、首页两条分支、项目/转写稿创建、录音与无录音、层与句段、播放与声学显示、标注、词典、语料查询、分析复核、备注/对话、交换备份、删除恢复、自定义字段、设置、帮助、主进程原生菜单与对话框、教程图、打印/PDF 和 README。旧浏览器/云协作/开发调试词列为兼容或排除项，不带入桌面对外承诺。

状态：**D** = 按源码缺省配置可进入（仍依赖已打开项目/host 等条件）；**F** = 开关或宿主能力条件；**C** = 兼容/管理入口；**L** = 旧构建/内部词。这里的缺省仅指本次检出的 fallback，不保证发行包配置。

盘点不是把全部字符串都变成术语。完整字符串附件用于查漏；第 4 节只收录对象、操作、状态和高频界面词。明确排除用户自命名内容、语料正文、ISO/IPA/格式标识、代码/SQL/查询语法、文件扩展名、历史快照和第三方系统术语。

## 2. 定稿依据、业内对照与概念边界

### 2.1 时间主人：统一为“句段来源层 / Segment source layer”

**不采用 Time-aligned layer 作为 timeOwner 的全局显示名。** 该标签表达层持有句段、其他正文层可以共用它的句段这一职责；句段可以无时间。把它称为“时间对齐层”容易与“已完成对齐”状态、时间细分子层混淆。ELAN 也区分可对齐能力和层关系，而不是把所有可对齐层都当作唯一时间所有者。[E1]

定稿文案：

- 层头徽标：**句段来源层 / Segment source layer**。
- `timeFrom`：**共用句段：{name} / Segments from {name}**。只在实际共用句段的正文层使用；独立层即使拖到别层下面，仍从自身读写句段，不可套用此说明。
- 删除阻断：**不能删除此转写层：请先删除与它共用句段的正字法转写层。正文和草稿未改变。 / Can't delete this transcription layer. First delete the orthographic transcription layers that share its segments. Text and drafts are unchanged.**
- 成对录音层重复提示：**此句段来源层已有对应的语音转写或口头翻译层，请使用已有层。 / This segment source layer already has the corresponding voice transcription or oral translation layer. Use the existing layer.** 实施时逐分支保持原有判定范围，不把“已有其一”改写成“两者都有”。

证据：[S4] 中层头依据 `tierType` 选择标签；[S5] 以 `units.layer_id` 检查正文写入所属，拒绝独立转写层借写其他层句段。独立层的拖动只改层树位置，不能推断句段改了归属。**用户已确认采用；这是解语的产品用词，不宣称为跨产品标准。**

### 2.2 依附关系：保留中文，英文 Layer relationships

标题/菜单：**依附关系 / Layer relationships**；字段：**依附层 / Linked transcription layers**；单选列：**显示在此层下 / Display under**。

说明：**“{name}”使用勾选转写层的句段；单选项只决定它在时间轴上的显示位置。 / “{name}” uses segments from the selected transcription layers. Choose one layer to display it under on the timeline.**

不采用 Parent layer：翻译层允许多个依附层，其中一个首选；正字法转写只允许一个。不能把内容关系和显示父子关系混成一个字段。不采用 Attachment：词典已经用它表示附件。处理正文/草稿阻断、循环依附、至少一个依附层、拖动失败的文案也必须同步。[S3]

适用边界：上述对话框只用于当前允许修改依附的关联层。普通独立转写层拖动只改变组织位置，应称“移到此层下 / Move under this layer”，不能写“改用此层句段”。

### 2.3 Direct / Literal：保留四类，不合并枚举

| 内部值（不改） | 当前中文 / 英文 | 定稿中文 / 英文 | 解释边界 |
| --- | --- | --- | --- |
| direct | 直译 / Direct | 直译 / Direct translation | 保留当前分类；不承诺逐词一一对应 |
| free | 意译 / Free | 意译 / Free translation | 以整段意思的自然表达为主 |
| literal | 逐字 / Literal | 逐字翻译 / Word-for-word translation | 表达逐字取向；不声称自动完成词对齐 |
| pedagogical | 教学 / Pedagogical | 教学翻译 / Pedagogical translation | 面向教学的翻译分类 |

上表是已确认的标签及解释边界，并非代码已验证的语言学约束。对话框四个值均可独立选择并落盘；当前实现不能证明它们触发不同翻译算法。原方案把 direct 改成 Literal 会与现存 literal 撞名。[S3]

标注行的“直译 / Literal”是旧网页整行内容类别；桌面当前未使用，本轮保留原值，排除映射。不要仅因中文同为直译就把标注行类型与层链接枚举当成同一实体。词/词素字段分别称词语标注 / Word gloss、词素标注 / Morpheme gloss；现有短字段英文 Gloss 保持不变，并解释意义/语法标签，不混入四类翻译链接。Leipzig 规则分别处理行间 gloss 与自然翻译，不应把二者统称 Literal。[E2]

### 2.4 文稿、文字稿、声文稿：统一为转写稿 / Transcript，录音按关联状态区分

**用户已选择 Transcript，中文统一“转写稿”，并选择同一对象＋录音关联状态。** 它表达口语或媒体内容的转写记录，不以当前是否存在配对音频决定对象名称。Text、Document 等研究结果保留在下面作为取舍依据，不再是未决选项。现有无录音创建流程保留，不因此要求先导入录音，也不新增限制原生文字输入的校验。

本轮采用产品官方手册、官方帮助、官方开发文档或发行说明。先核对对象层级和媒体关系，再判断名称是否可借用；不是产品词频统计，也不是逐个产品安装验收。资料中当前 UI、版本手册、较旧官方培训材料分别注明，不把历史术语冒充当前产品标签。

#### 2.4.1 产品对象与媒体关系

| 产品及一手出处 | 官方词及对象边界 | 纯文字/媒体关系证据 | 对解语的可比性判断 |
| --- | --- | --- | --- |
| [ELAN](https://www.mpi.nl/tools/elan/docs/manual/Sec_How_to_manage_documents.html) | Document / Annotation file；层及标注在文档中 | 可通过媒体建立新文档，也打开已有 EAF；本轮不据此保证它原生无媒体流程的全部行为 | Document 与解语的多层内容容器较接近；有媒体并不要求把容器叫 Recording |
| [FLEx 9.3 帮助](https://downloads.languagetechnology.org/fieldworks/Documentation/en/Beginning_Tasks/Importing_Data/Import_interlinear_data.htm)及[官方培训材料](https://downloads.languagetechnology.org/fieldworks/Documentation/Intro%20to%20Lexicography/Introduction%20to%20Lexicography.htm) | Text；Texts & Words → Interlinear Texts | 官方培训允许新建空 text 后输入或粘贴；9.3 导入说明另处理“若 FLExText 带音频” | **Text 是强候选**，可以指一篇完整可分析语言材料，不只是正文字符串；培训材料为 2014/2016，音频证据另来自 9.3 帮助 |
| [SayMore](https://software.sil.org/saymore/features/) | Project → Session → 文件/元信息；Transcription 是一种内容或完成阶段 | Session 集合一次语言记录事件相关文件；有 oral transcription/translation | Session 比解语一份可编辑内容宽，不建议作为替代词 |
| [EXMARaLDA 官方指南](https://www.exmaralda.org/pdf/How_to_use_an_EXMARaLDA_corpus_EN.pdf) | Communication 下含 Recording、Basic transcription、Segmented transcription 及导出/可视化 | 指南明确区分 communication、录音与转写，语料的音频可用性可能不同 | Transcription 是领域成熟词；Communication 是上层组织对象，不应只因它是容器就照搬 |
| [CLAN / CHAT](https://talkbank.org/0info/manuals/CHAT.html) | Transcript；CHAT 文件有主行及依存行、媒体头 | @Media 可说明 missing/unlinked；不存在“没有可播放音频就不算 transcript”的必然关系 | **无关联音频不能直接排除 Transcript**；不过 transcript 仍表达转写/话语记录，不是任意原生书面材料 |
| [SALT](https://www.saltsoftware.com/training/stepbystep) | Transcript；分析目标亦称 Language sample | 官方流程包括录入、编码、分析 transcript；本轮没有核验其无媒体创建全部条件 | Transcript 很常见于语言样本分析；Sample 强调抽样材料，不是通用研究内容容器 |
| [Transana 媒体教程](https://www.transana.com/tutorial/load-media/)及[项目存储说明](https://www.transana.com/tutorial/pro-start/) | Library → Document 或 Episode → Transcript；同一个 Episode 可有多个 Transcript | 纯文本 Document 与 Transcript 入项目数据库；媒体可有逐字、描述性、翻译等多个 transcript | 同一产品同时使用 Document/Transcript/Episode，直接证明应按对象边界选；不能把一次 Episode 等同一个解语内容项 |
| [INCEpTION](https://eclipse-inception.github.io/documentation/latest/user-guide) | Project → Documents；以文本进行多层 annotation | 项目导入文本/PDF，文档是被标注对象；本轮未核验音频对齐路径 | Document 是成熟标注对象词；仅能证明文本标注用法，不能当可选媒体关系的证据 |
| [Label Studio](https://labelstud.io/guide/task_format) | Project → Task → 数据及 annotation results | 数据可为 text/audio 等，task 承载标注结果 | Task 是分配/提交标注的工作项；解语的长期可编辑内容若无对应任务生命周期，不建议叫任务 |
| [MAXQDA 媒体导入](https://www.maxqda.com/help/import/inserting-audio-and-video-files-in-a-maxqda-project)、[文档属性](https://www.maxqda.com/help/viewing-and-editing-data/the-document-properties-window?view=full)及[转写导入](https://www.maxqda.com/help/import/transcripts) | Project → Document / Text document；Transcript 表示转写内容 | 媒体导入可建立并链接 text document；已有文字后加、换或移除媒体；属性有 No media file linked | **最接近“同一种文字对象＋可选媒体关联”的产品先例**，但不强制解语中文翻成文档 |
| [ATLAS.ti 官方帮助](https://atlastihelp.helpscoutdocs.com/article/716-how-to-add-data-to-your-project-in-atlas-ti)及[25 Mac 手册](https://manuals.atlasti.com/Mac/en/manual/ATLAS.ti_ManualMac.pdf) | Project → Document；包括文本、PDF、图片和音视频 | 可 New Text Document；音视频可带 transcript、自动转写或不带 transcript | Document 是分析材料总称，范围比解语一份多层文本更大；手册证据限定 25 Mac |
| [NVivo 14 Win 手册](https://help-nv.qsrinternational.com/14/win/Content/concepts-strategies/bring-in-sources-and-get-organized.htm) | Files 为材料总称；Document files 为文本；音视频可含同步 Transcript | 文本转写可单独导入；音视频可直接编码或附转写 | File/Source 容易指原始研究材料；解语对象存在项目库内，不能把文件级对应关系写错。证据只限 14 Win，不声称当前最新版标签不变 |
| [Dovetail 官方 API](https://developers.dovetail.com/reference/get_v1-data)及[2026 live transcription](https://dovetail.com/changelog/live-transcription/) | Project → Data / Data entries；legacy Notes 是同一资源的旧名 | 内容可为转写、问卷、支持工单、记录等；live transcription 结束可把音频附到 transcript | Data 是泛研究资料对象，不限语言文本；不能沿旧 API 名就把其现状记作 Note |
| [Descript 入门](https://www.descript.com/blog/article/descript-tutorial-for-beginners-6-steps-to-get-started)及[Season 6 发布说明](https://feedback.descript.com/changelog/descript-season-6-release-version-91) | Project → Composition，内有 Script / Timeline，也有素材 Files/Sequences | Start Writing 可先写 Script；Script 的编辑可控制对应媒体 | Composition 是音视频成品编排；Script 是创作脚本，不是纯粹的研究转写对象。旧版本资料只用于对象语义，不代替最新 UI 验收 |
| [Transkribus 开发文档](https://docs.transkribus.org/documents/)及[上传帮助](https://help.transkribus.org/uploading-files-to-transkribus) | Collection → Document → Pages；页有图像、转写和版面 | 图片/PDF 上传建立 Document；不是本轮查到的原生无媒体文字流程 | 同叫 Document 也可能是图像文献容器，说明不能只看是否用了这个单词 |

共 15 个产品/工具体系：直接语言记录/分析 7 个（ELAN、FLEx、SayMore、EXMARaLDA、CLAN、SALT、Transana），相邻标注/研究/创作工具 8 个。它们的“项目”与解语项目不一定同层；这里只比较表内已指明的对象。

#### 2.4.2 已确认的命名与动作

主对象为 **转写稿 / Transcript**；入口用 **新建转写稿 / New transcript**，提交用 **创建转写稿 / Create transcript**，信息页用 **转写稿信息 / Transcript details**。项目包含多份转写稿；转写稿包含转写、翻译和标注等层，可关联录音，在项目库内保存，不意味着对应独立磁盘文件。

取舍：Transcript 体现用户选择的口语/媒体记录重心。Text 能涵盖更广语言文本，Document 是通用容器，但本轮不采用它们作为解语主对象名；不将英文改名与数据库实体重命名绑定。Manuscript/document/text 仍可出现在代码、外部格式、引文或通用文档语境，不进行全仓替换。

#### 2.4.3 录音关联状态，不另立两类对象

- 标签：**已关联录音 / Recording attached**，**未关联录音 / No recording attached**。
- 需要在正文区分时：**已关联录音的转写稿 / Transcripts with linked recordings**，**未关联录音的转写稿 / Transcripts without linked recordings**。语境明确后可简称“有录音的转写稿 / 无录音的转写稿”；这里指关联状态，不断言原始来源。
- 创建时：选择已有录音、导入录音，或 **不关联录音 / Without a recording**；无录音起稿仍创建转写稿。
- 文件不可用另报 **录音文件缺失 / Recording file missing** 或已有不可用状态，不归入未关联录音。内部 unknown 状态保留 **关联状态待确认 / Recording status unconfirmed**，不能推断为无录音。
- “文字稿、声文稿、录音转写稿”不再作为相互独立的用户类型名；不用“纯文本”来表示无录音，以免与 plain text 文件格式混淆。

源码事实：`projectOverview.ts` 将 `listManuscripts` 逐项映射为看板项；kind 根据媒体引用及 textOrigin 得到 recording-transcription/text/unknown，`desktopDashboardDisplay.ts` 当前显示“录音转写稿/文字稿”。每项是一份转写稿及其录音引用，不是按录音聚合。只改显示文案；kind、textOrigin、manuscript、mediaId 等内部值及分支语义均不变，不新增录音聚合界面。

### 2.5 对象语言与工作语言：保留原名，说明用途

| 一手用法 | 实际范围 | 对解语的借鉴与限制 |
| --- | --- | --- |
| FLEx：Vernacular language / Analysis language | 被研究语言的材料，及解释、gloss、definition 所用语言；还配置多种 writing systems | Analysis language 可复用；不直译 vernacular 为白话，也不把语言和正字法合成一个实体 [E4] |
| SayMore：Content language / Working language | 官方发行说明确认项目屏幕可设置两类语言；working language 用于描述、备注等 | Working language 并非错误或自创；Content language 是可借鉴的角色词，不是整个软件界的通用标准 [E7] |
| OLAC：Subject language 与 Language | 前者是资源描述/讨论的语言，后者是资源所使用的语言 | 提醒两者不一定相同；属于归档元数据，不能直接套成解语层语言或源语言 [E8] |

**用户已确认保留：对象语言 / Object languages；工作语言 / Working languages。** 单数概念说明可用 Object language / Working language，表单多选沿用复数。

说明分别写“本项目转写和描写的语言”“用于标注、释义、翻译和说明的语言”。熟悉 FLEx 的用户可参照 vernacular/analysis 的用途，但不把两款产品的语言/正字法实体写成严格对应。Content language、Analysis language 是调研对照，不替换现有字段。

同一语言可兼任两个角色，不新增互斥校验；Source/Target language 仅描述具体翻译任务的相对关系，不作为项目级二分。两类角色均不等于界面语言。不迁移 objectLanguages/workingLanguages。

### 2.6 显示模式：时间轴视图 / Timeline view ↔ 对读视图 / Parallel view

**用户已选择保留中文“对读”，明确为显示模式，英文采用 Parallel view。** 不采用 Paired reading，也不把它改成独立工作流程、只读阅读页或数据对象。并排显示与同步滚动是不同设置；对照研究见 [E6][E9]。

- 主模式：**时间轴视图 / Timeline view** ↔ **对读视图 / Parallel view**。
- 切换动作：**切换到对读视图 / Switch to parallel view**，**切换到时间轴视图 / Switch to timeline view**。
- 对读视图内部选项：**并排 / Side by side**、**仅原文 / Source only**、**仅译文 / Translation only**。
- 说明：“按句段显示原文和译文，可编辑并播放对应录音。”单列仍处于对读视图，不改名为另一种对象。

“双列”只描述确实显示两列的布局；水平/垂直是实现方向，不强加给用户。内部 pairedReading/verticalView key 不改。没有译文时的可进入条件和禁用提示以实际入口为准，不沿旧 legacy 字符串推断限制，也不借文案改动增加限制。

### 2.7 说话人状态、标注、gloss、备注：按所指对象分开

**说话人未指定 / No speaker assigned** 是句段的状态：该句段还没分配说话人。不是存在一个说话人而不知道其身份，也不要求用户先给某个人取真名。撤回上一版 **Unassigned speaker** 作为完整状态名；在“说话人 / Speaker”字段下面可短写“未指定 / Not assigned”；筛选项用“说话人未指定 / No speaker assigned”，统计用“说话人未指定的句段 / Segments with no speaker assigned”。删除指定的动作写“清除说话人指派 / Clear speaker assignment”，不写删除说话人。已有 speakerId 但引用缺失/对象被删属于另一错误状态，不归入未指定。

**用户已确认中文用“标注”，英文不变。** 整体活动与字段用对象限定区分，不强行让 Annotation/Gloss 在中文中各占一个不同名词；自由记录仍叫备注。

| 所指概念 | 定稿界面用词 | 边界 |
| --- | --- | --- |
| 整体语言处理活动/结构化结果 | 标注 / Annotation；帮助首次可写语言标注 / Linguistic annotation | 上位词，包括词性、结构关系、gloss 等 |
| 逐词 gloss 字段 | 词语标注 / Word gloss | 填写简短词义或语法标签；现有短字段英文为 Gloss 时保持 Gloss |
| 逐词素 gloss 字段 | 词素标注 / Morpheme gloss | 如 house、PL、PST；兼有词汇意义和语法属性，不是整段翻译 |
| 词典 gloss 字段 | 标注 / Gloss，可按已有词条/义项上下文补对象 | 仍是短 gloss；实际 sense translation 字段继续叫义项译文，不机械合并 |
| 完整意义解释 | 释义 / Definition | 与短 gloss 区分；不把释义批量替换成标注 |
| 自由记录、疑问、待办 | 备注 / Note | 说明整段/正文/节点等锚定对象 |
| 源码或查询表达式 comment | 注释 / Comment | 技术用词保留，不作为语言分析字段的统一名称 |

英文不变指现有 Gloss、Word gloss、Morpheme gloss 各按原上下文保留，不因统一中文而把英文 gloss 改为 Annotation，也不强制把短字段 Gloss 扩成 Word gloss。帮助解释其词义和语法属性范围，依据见 [E2][E4]；这是用户确认的产品中文，不宣称为行业唯一标准译法。

## 3. 用户入口盘点（静态路径）

入口 ID 用于第 4 节和批次验收引用，不是新增产品 key。所有入口都要检查标题、按钮、菜单、提示、禁用原因、空态、错误、成功状态、ARIA、tooltip、快捷键名称与对应帮助。

| ID | 用户入口/路径 | 状态与真实边界 | 主要术语及 owning source |
| --- | --- | --- | --- |
| U01 | 全局左栏：首页、转写、标注、词典、语料库、分析 | D；不是六个功能同等成熟的承诺 | 导航标签及摘要；[S1] |
| U02 | 资产栏：语言元数据、标注模板、正字法、正字法桥接 | D；模板页当前只显示范围说明 | language / orthography / bridge / template；[S1][S12] |
| U03 | 首页、打开文件夹、最近项目 | D；缺省走 DesktopProjectReadPage | 项目/文件夹/转写稿/最近记录；[S2][S6] |
| U04 | 新看板：最近项目→项目看板→转写稿及关联录音（现有旧名含文稿/声文稿） | F；dashboard fallback false，不写成人人可见 | 看板、转写稿项、录音引用、进度；DesktopHomePage / DesktopDashboardPage |
| U05 | 新建项目→位置授权→语言/正字法→创建→核对 | 检查 host 与入口分支；创建结果未知不是失败 | 创建、继续、放弃、暂存、核对；DesktopProjectCreationDialog / useDesktopProjectCreationController |
| U06 | 创建记录→核对并打开/继续/清除旧记录 | F/分支条件；不等于项目历史版本 | Creation history；DesktopCreationHistoryEntry / useDesktopCreationHistoryController |
| U07 | 新建转写稿→已有录音/导入录音/无录音 | D/host 条件；录音与转写稿非一一对应 | 起始转写层、默认语言；DesktopManuscriptCreationDialog |
| U08 | 项目/转写稿元信息和语言管理 | D/管理分支；不能将两个作用域写成同一对象 | 对象语言、工作语言、层语言、正字法；DesktopMetadataDialog |
| U09 | 无录音开始→新建转写稿（不关联录音）/粘贴→关联录音 | D；untimed fallback true | 录音关联状态、待对齐、句段、关联/解除关联；DesktopNoAudioState / DesktopRecordingAttachDialog |
| U10 | 转写页侧栏层树和时间轴层头 | D；两个入口使用同一套层词 | 新建、重命名、删除、显示/隐藏、折叠、顺序；DesktopTranscriptionLayerList / LayerRows |
| U11 | 依附关系对话框、拖层、根层位置 | D/按层类型受限；拖动组织关系不总是共享句段 | 依附层、显示位置、来源层；[S3][S4] |
| U12 | 波形/正文/译文右键菜单，选中范围 | D；输入框原生文字菜单独立 | 句段、正文、选中、拆分、合并、清空；desktopTranscriptionSegmentMenu / MenuContext |
| U13 | 拆分/合并/改边界/解除时间/补时间确认框 | D/类型条件；子孙段和多层正文范围不同 | 共享句段、子段、草稿、保留时间；SplitDialog / MergeDialog / AssignTimeDialog |
| U14 | 待对齐队列、无时间正文和粘贴预览 | D；无时间也可有正文 | 待对齐/全部已对齐/当前层；DesktopUntimedPendingGroups / UntimedPasteDialog |
| U15 | 播放、循环、速度、缩放、波形/频谱/声道 | D；播放滚动设置 F，fallback false | 播放位置、选区、跟随播放、波形、频谱；WorkspaceControls / WavePreferences |
| U16 | 说话人目录、按说话人分行、筛选 | D；批量指派部分 F | 说话人、未指定、重叠、行；DesktopSpeakerCatalogPanel / useDesktopSpeakerLaneView |
| U17 | 句段搜索与筛选、多选、批量操作 | 搜索 D；批量编辑 F，fallback false | 搜索/筛选、确信程度、跳过处理；DesktopTranscriptionSegmentFilter / MetadataController |
| U18 | 正字法转写→按层清空→删除保护 | D/类型条件；共享句段但各层正文独立 | 正字法转写、正文、句段来源；[S4][S5] |
| U19 | 语音转写、口头翻译→录制/播放/转文字/离开 | D/设备与 host 条件；不得默认有实时模型能力 | 音频片段、录音、转写；DesktopTranscriptionOralTools / OralLeaveDialog |
| U20 | 自动分段、模型候选→预览→采纳 | F；autoSegment / modelCandidates fallback false | 自动分段≠自动转写；候选≠已保存正文；ModelCandidates / AcceptPanel |
| U21 | 切换对读视图→源文/译文列→返回时间轴 | D；pairedReading fallback true | 显示模式、原文、译文、显示列；DesktopApp / DesktopPairedReading |
| U22 | 标注→转写稿/句段→词/词素/POS/gloss→保存 | D；不照搬旧版丰富标注说明 | 词、词素、词性、gloss、标注行；DesktopAnnotationPage / useDesktopAnnotationWords |
| U23 | 标注→链接词条→选义项/新建词条→解除链接 | D；实际关联到义项，不是只有词条 | 词条、义项、词头、义项译文；useDesktopAnnotationLexemeLinks |
| U24 | 词典→过滤→新建/编辑→保存→附件 | D；附件 F（fallback false）；当前桌面表单较窄 | Headword / Entry / Sense；DesktopLexiconPage / LexiconAttachments |
| U25 | 语料库→按正文/词形/gloss/词性/词条/义项查询→定位 | D；词条/义项字段当前要求 ID，不应假称名称搜索 | 查询条件、匹配结果、定位句段；DesktopCorpusQueryPanel / useDesktopCorpusQuery |
| U26 | 分析→句段→当前分析/候选→采纳/恢复 | D；不能照字典摘要承诺完整统计与洞见产品 | 分析、候选、复核、恢复；DesktopAnalysisPage / useDesktopAnalysisReview |
| U27 | 整段/正文/时间轴/波形/分析节点备注 | D/各入口；锚定对象不同 | 备注 / Note 与语言分析字段 / Gloss 分离；ScopeNote / AnchoredNoteField / NotesDialog |
| U28 | 管理页对话→创建/消息/重命名 | C；本地消息 CRUD 不证明 AI 对话 | 对话 / Conversation、消息 / Message；DesktopConversationPanel |
| U29 | 导入标注文件→预览/语言映射/部分导入 | D/host 条件；保留诊断与未导入范围 | EAF/TextGrid/格式名不改；DesktopAnnotationImportDialog / ExchangePanel |
| U30 | 导出项目 JYT/JYM、当前转写稿 | D/host 条件；两类项目包内容不能仅凭名字推断 | 项目包、媒体、导出成功；DesktopExchangePanel / db/desktop/exchange* |
| U31 | 每日备份→选日期→恢复到文件夹→打开副本 | D/host 条件；恢复副本不等于覆盖当前项目 | 备份、恢复副本；DesktopDailyBackupPanel |
| U32 | 已删除内容/回收站→恢复；到期清除提醒 | D/管理分支；清除与删除不同 | 删除、恢复、永久清除；DeletedItemsPanel / DeletionReminderDialog |
| U33 | 移除最近项目、从列表移除、放弃创建 | D/入口条件；不删除磁盘文件 | Remove / Abandon / Clear records 分离；RecentProjects / CreationHistory |
| U34 | 编辑→保存中/失败/未知→离开/关闭→重试/留下 | D；结果未知时不能放弃关闭 | 保存、草稿、核对、冲突；DesktopDraftLeaveDialog / useDesktopDraftGuard |
| U35 | 项目自定义字段→定义/必填/关联对象 | F；projectCustomFields fallback false | 字段/定义/值/关联对象；ProjectCustomFieldManager / CustomField* |
| U36 | 设置→外观/快捷键/界面语言/播放 | D；播放标签由滚动 flag 控制 | 界面语言≠工作语言；DesktopSettingsDialog / settings/* |
| U37 | 帮助入口、情境帮助、更新摘要、历史、搜索、图片 | D；help fallback true | 使用说明、更新历史、未查看；useDesktopHelpController / user-guide |
| U38 | 原生菜单、文件选择器、锁/同步盘/安装错误对话框 | D/平台条件；非 renderer 字典覆盖面 | electron/main.ts / helpView.ts / project*.ts |
| U39 | README、教程首页、图解、正式截图、打印/PDF | 文档触点；英文部分含占位/范围未验收 | user-guide/guide.json / screenshots.manifest.json / README |
| U40 | 旧浏览器、云协作、AI chat/debug/实验页 | L；单独登记，不用旧字符串推断桌面能力 | src/App.tsx 与 src/ai/messages；不扩充桌面发布范围 |

覆盖结论：6 个主导航、4 个资产入口均有入口行；所有二级入口归入上述 40 组。原生弹窗和兼容管理页不可从字典扫描中遗漏。该分组完整覆盖本轮识别的产品域，不声称逐个条件分支均已运行验收。

## 4. 中英术语对照（定稿规范词）

“保留”指认可既有产品词，不表示当前每个触点均已一致。“统一”包含清理旧别名；“分开”禁止合并相邻概念；“限定”仅适用表内范围。本表为已确认方案；现有架构术语表将在后续实施批次同步，本次不改。

### 4.1 项目、文件与创建（U03–U08、U30–U35）

| 定稿中文 | 定稿英文 | 处理 | 定义/适用边界 |
| --- | --- | --- | --- |
| 项目 | Project | 保留 | 研究材料的整体；不把 projectId/textId 等内部别名显示给用户 |
| 项目文件夹 | Project folder | 保留 | 日常项目数据所在文件夹；不同于项目包 |
| 项目包 | Project package | 保留 | 用于交换；JYT/JYM 按实际包含内容说明 |
| 转写稿 | Transcript | 统一 | 替换用户界面中的文稿/Manuscript；口语或媒体内容的转写记录，可未关联录音；不改内部实体名 |
| 已关联录音 | Recording attached | 状态 | 转写稿存在录音引用；文件缺失/不可用另报，不再设声文稿类别 |
| 工作区 | Workspace | 保留 | 界面布局；不代替项目或文件夹 |
| 首页 | Home | 保留 | 全局入口，不称项目库除非确为项目列表 |
| 最近项目 | Recent projects | 保留 | 本机打开记录；从中移除不删除项目 |
| 项目概览 | Project overview | 统一 | 统计范围为项目；看板仅为显示形式 |
| 打开文件夹 | Open folder | 保留 | 系统选择器动作，必要时说明选择项目文件夹 |
| 打开文件夹中的转写稿 | Open transcripts in folder | 统一 | 原 Open folder library 的长入口；若实际动作打开整个项目，短按钮仍用 Open folder |
| 新建项目 | Create project | 统一 | 导航和提交动词可按入口用 New project / Create project，不强行一个句式 |
| 新建转写稿 | New transcript / Create transcript | 统一 | 入口用 New，提交用 Create；同一转写稿可关联录音或不关联 |
| 不关联录音 | Without a recording | 创建选项 | 替换文字稿作为独立对象类别；创建选项表明暂不关联录音，状态写“未关联录音 / No recording attached” |
| 起始转写层 | Initial transcription layer | 统一 | 替换起始文本层；不替换通用自定义字段中的 text layer |
| 创建记录 | Creation history | 统一 | 列表/页面标题；单条 creation record 保留 |
| 核对创建结果 | Check creation result | 分开 | 未确认不是创建失败，避免诱导重复创建 |
| 继续创建 | Continue creation | 保留 | 沿原请求恢复，不能假称重新创建 |
| 放弃本次创建 | Abandon this creation | 分开 | 关闭请求/记录，不删除文件 |
| 保存位置 | Save location | 保留 | 文件夹授权和路径，非云存储账号 |
| 项目元信息 | Project details | 统一 | 一般界面避免 metadata 技术词；专业资产“语言元数据”保留 |
| 自定义字段 | Custom field | 保留 | 字段定义和对象字段值分开 |
| 字段定义 | Field definition | 分开 | 名称/类型/必填规则，不是某条数据的值 |
| 关联对象 | Related objects | 保留 | 对象引用选择器，不统一成依附层 |

### 4.2 语言与资产（U02、U05、U07、U08）

| 定稿中文 | 定稿英文 | 处理 | 定义/适用边界 |
| --- | --- | --- | --- |
| 语言元数据 | Language metadata | 保留 | 专业资产入口；不冒充全面语言目录编辑器 |
| 对象语言 | Object languages | 保留 | 转写和描写的语言；单数概念 Object language，多选字段用复数；见 §2.5 |
| 工作语言 | Working languages | 保留 | 用于标注、释义、翻译和说明；单数概念 Working language，多选字段用复数；见 §2.5 |
| 界面语言 | Interface language | 分开 | 应用菜单与提示的语言 |
| 转写稿语言 | Transcript languages | 统一 | 当前转写稿可用语言，不等同全项目登记语言 |
| 层语言 | Layer languages | 分开 | 该层正文语言，允许配置多个语言 |
| 默认语言 | Default language | 保留 | 未逐项标注语言时采用的值，不保证文本自动检测 |
| 正字法 | Orthography | 保留 | 语言的一套书写约定，不是转写内容本身 |
| 正字法转写 | Orthographic transcription | 保留 | 同一句段另一份正文，不另建时间段 |
| 书写系统 | Writing system | 限定 | 只在确有相应概念时出现，不把所有 orthography 改名 |
| 文字代码 | Script code | 统一 | 如 Latn；不叫语言代码 |
| 语言代码 | Language code | 分开 | ISO 639-3/BCP 47 分别按实际字段注明 |
| 正字法桥接 | Orthography bridge | 保留 | 正字法之间的转换规则，非翻译 |
| 转换规则 | Conversion rule | 统一 | 入站/出站或手动规则按实际执行边界注明 |
| 标注模板 | Annotation template | 统一 | 入口不承诺当前已可编辑；不显示内部 structural profile |
| 登记语言 | Register language | 保留 | 登记到项目/本次创建表单的范围需说明 |

### 4.3 层、句段与关系（U10–U14、U18）

| 定稿中文 | 定稿英文 | 处理 | 定义/适用边界 |
| --- | --- | --- | --- |
| 层 | Layer | 保留 | 业务界面词；tier 仅外部格式/专业结构 |
| 转写层 | Transcription layer | 保留 | 承载转写，不简称 Text layer 混淆其他正文 |
| 翻译层 | Translation layer | 保留 | 译文内容层；链接类型与层类型分开 |
| 点层 | Point layer | 保留 | 保留原方案，不与有区间句段混用 |
| 时间点 | Time point | 保留 | 单点标记，不称句段 |
| 句段 | Segment | 统一 | 可有或无时间；不预设为完整句子或单人 utterance |
| 子段 | Child segment | 保留 | 隶属结构或受父段范围约束，不仅显示缩进 |
| 正文 | Text | 统一 | 层内文本内容；不把正文清空说成删除句段 |
| 原文 | Source text | 分开 | 相对译文而言；不可代替所有转写层 |
| 译文 | Translation | 保留 | 翻译内容，与翻译层容器分开 |
| 句段来源层 | Segment source layer | 统一 | 替换 timeOwner 的显示值；已确认产品词见 §2.1 |
| 共用句段 | Shared segments | 统一 | 正文层使用同一批句段及时间，不是复制文本 |
| 依附关系 | Layer relationships | 统一 | 关系对话框，不用 Attachment |
| 依附层 | Linked transcription layers | 统一 | 复数来源选择，不用 Parent layer |
| 显示在此层下 | Display under | 统一 | 首选项控制排列位置，不是唯一内容来源 |
| 直译（链接） | Direct translation | 限定 | 内部 direct 保留，不与 literal 合并 |
| 意译 | Free translation | 统一 | 正文/链接场景可复用，但不合并实体类型 |
| 逐字翻译 | Word-for-word translation | 统一 | 内部 literal 对外标签，不承诺自动对齐 |
| 教学翻译 | Pedagogical translation | 统一 | 内部 pedagogical 对外标签 |
| 直译（标注行） | Literal translation | 限定 | 整行类别，与 direct 链接不同上下文 |
| 新建转写层 | Create transcription layer | 统一 | 英文 sentence case；New 也可用于子菜单标题 |
| 新建翻译层 | Create translation layer | 统一 | 与转写层平行 |
| 折叠/展开 | Collapse / Expand | 保留 | 收起子层或正文需有对象 |
| 显示/隐藏 | Show / Hide | 分开 | 只影响显示，不删除内容 |
| 行 | Lane | 限定 | 时间轴排布行；IGT 的一行用 line |
| 轨道 | Track | 限定 | 确为显示/音频轨道才用，不取代 layer |

### 4.4 录音、对齐与播放（U09、U13–U21）

| 定稿中文 | 定稿英文 | 处理 | 定义/适用边界 |
| --- | --- | --- | --- |
| 录音 | Recording | 保留 | 已录制的材料；行为用 Record |
| 音频文件 | Audio file | 分开 | 磁盘文件，不等于转写稿或录音引用 |
| 媒体 | Media | 限定 | 确实泛指音视频时用；只有音频的入口优先写录音 |
| 音频片段 | Audio clip | 统一 | 媒体剪辑对象；“片段”不再指普通句段 |
| 导入录音 | Import recording | 分开 | 把外部文件纳入项目，不等于新建转写稿 |
| 关联录音 | Attach recording | 分开 | 转写稿引用录音，不叫同步录音 |
| 解除录音关联 | Detach recording | 分开 | 不暗示删除源文件；按真实保留策略写提示 |
| 语音转写 | Voice transcription | 限定 | 既有录音正文功能；不能等同 AI 自动转写 |
| 口头翻译 | Oral translation | 统一 | 以说话录制的翻译；替换口译/Interpretation |
| 录制 | Record | 分开 | 动作；“录音”保留作材料名 |
| 自动转写 | Automatic transcription | 分开 | 语音识别生成文本，不等于自动分段 |
| 自动分段 | Automatic segmentation | 分开 | 按语音活动等生成边界，不承诺生成正文 |
| 待对齐 | Needs alignment | 统一 | 无完整起止时间；不等同待保存 |
| 已对齐 | Aligned | 分开 | 时间状态，不由层类型名称推断 |
| 设置时间 | Set timing | 统一 | 为句段补时间，不称同步 |
| 解除时间对齐 | Remove timing | 统一 | 移除时间信息而保留哪些正文需逐操作说明 |
| 边界 | Boundary | 保留 | 句段起点/终点，不等于播放光标 |
| 起点/终点 | Start / End | 统一 | 字段补秒/毫秒单位；不改内部时间单位 |
| 播放位置 | Playhead position | 统一 | 当前位置，不与编辑边界或选区混称 |
| 选区 | Selection | 限定 | 时间范围需写 time selection；句段多选需写 selected segments |
| 播放选区 | Play selection | 统一 | 区分整段播放与时间范围播放 |
| 循环播放 | Loop playback | 保留 | 播放模式，不改变句段 |
| 播放速度 | Playback speed | 保留 | 数值带倍率 |
| 跟随播放 | Follow playback | 统一 | 滚动行为，不暗示自动选中/改边界 |
| 波形 | Waveform | 保留 | 时域显示 |
| 频谱图 | Spectrogram | 统一 | 时间—频率图；不与 spectrum 混称 |
| 声道 | Channel | 分开 | 音频 channel，不等于说话人或时间轴行 |
| 对读视图 | Parallel view | 统一 | 与时间轴视图平行的显示模式；可并排、仅原文或仅译文，支持编辑与播放；见 §2.6 |
| 说话人 | Speaker | 保留 | 不改 consultant |
| 说话人未指定 | No speaker assigned | 纠正 | 句段尚未分配说话人；“说话人”字段下短值可用“未指定 / Not assigned”，不表示已有说话人的身份未知 |
| 按说话人分行 | Speaker lanes | 统一 | 显示方式，不另建说话人层 |
| 重叠 | Overlap | 限定 | 说明是时间重叠、说话重叠还是布局占用 |

### 4.5 标注、词典、语料与复核（U17、U22–U28）

| 定稿中文 | 定稿英文 | 处理 | 定义/适用边界 |
| --- | --- | --- | --- |
| 标注 | Annotation | 保留 | 不要用 Tagging 代替所有语言学标注 |
| 词 | Word | 限定 | 普通界面称词；内部 token 不强行全译为语言学“词” |
| 词素 | Morpheme | 保留 | 不是音节或任意分隔片段 |
| 词形 | Form | 统一 | 正文出现形式；词条屈折词形需补限定 |
| 词性 | Part of speech | 统一 | 统一词性/词类；窄字段可用 POS |
| 词语标注 | Word gloss（现有短字段 Gloss 保留） | 统一中文 | 简短词义或语法标签；不因中文改名调整英文；见 §2.7 |
| 词素标注 | Morpheme gloss | 统一中文 | 词素意义或语法标签；英文保持原值；见 §2.7 |
| 行间标注 | Interlinear annotation | 限定 | 不声称当前桌面已具备旧版全部 IGT 行编辑 |
| 词典 | Lexicon | 保留 | 项目词典，不改 vocabulary |
| 词条 | Entry | 统一 | 用户对象；lexeme 保留内部/专业解释，不要求实体重命名 |
| 义项 | Sense | 保留 | 词条中的意义单位；链接选择实际义项 |
| 词头 | Headword | 统一 | 桌面创建主字段；旧 lemma/citation form 字段不盲目合并 |
| 词元 | Lemma | 限定 | 旧/专业字段若确为规范形式才用；不同于用户词头的机械别名 |
| 引用形式 | Citation form | 限定 | 只对应真实独立字段；不与 Headword 合并 |
| 义项译文 | Sense translation | 统一 | 当前桌面义项简短译文；不冒称完整定义 |
| 释义 | Definition | 分开 | 解释意义的文本，不与 gloss/translation 一键互换 |
| 例句 | Example | 保留 | 引用句段时标明来源，不复制成独立句段承诺 |
| 词典链接 | Lexicon link | 统一 | 显示选中词条·义项；解除链接不删除词条 |
| 备注 | Note | 统一 | 用户自由记录，与 Gloss 分开 |
| 整段备注 | Segment note | 分开 | 随句段共享 |
| 正文备注 | Text note | 分开 | 某层该句段正文的备注 |
| 附件 | Attachment | 保留 | 词典文件附件，不作层依附标题 |
| 对话 | Conversation | 限定 | 本地消息集合，不默认称 AI chat |
| 消息 | Message | 保留 | 对话中的记录，与模型工具输出分开 |
| 语料库 | Corpus | 统一 | 导航建议用 Corpus，帮助可解释项目语料范围 |
| 搜索 | Search | 限定 | 输入关键词找内容；保留用户常用词 |
| 筛选 | Filter | 分开 | 限制当前列表，不等于全项目查询 |
| 查询 | Query | 分开 | 多字段检索/结构条件；专业查询语法不翻译 |
| 查询范围 | Query scope | 统一 | 项目/转写稿/层/选中句段，必须写明 |
| 匹配结果 | Matches | 统一 | 命中不代表相似或置信度高 |
| 定位句段 | Locate segment | 统一 | 回转写并定位，不写成打开未知文件 |
| 分析 | Analysis | 保留 | 现有页以当前分析与候选复核为界，不承诺完整统计 |
| 候选结果 | Candidate result | 统一 | 未采纳内容，不直接叫结果已保存 |
| 预览 | Preview | 分开 | 查看待应用结果，不等于写入 |
| 采纳 | Accept | 统一 | 用户明确把候选用于正文/分析；与 apply 的动作范围核对 |
| 应用 | Apply | 限定 | 设置/选择生效；不替换所有 Accept |
| 复核 | Review | 统一 | 用户检查内容；不与导入 validation 或权限审批混用 |
| 确信程度 | Certainty | 统一 | 人工对内容的确信；删除自我确信度等同义变体 |
| 置信度 | Confidence | 分开 | 模型分数；必须说明来源与量纲，不能替代人工确信 |
| 待复核 | Needs review | 分开 | 复核状态/筛选，不等于低模型置信度 |
| 跳过处理 | Skip processing | 统一 | 排除后续处理，不删除正文 |
| 撤销/重做 | Undo / Redo | 保留 | 作用于支持的编辑栈，不保证所有管理动作可撤销 |

### 4.6 保存、删除、交换与帮助（U29–U40）

| 定稿中文 | 定稿英文 | 处理 | 定义/适用边界 |
| --- | --- | --- | --- |
| 保存 | Save | 保留 | 实际持久化操作，不用同步替代 |
| 草稿 | Draft | 统一 | 尚未成为目标正式内容的编辑；是否持久保留必须按路径说明 |
| 保存中 | Saving | 分开 | 请求尚未完成 |
| 已保存 | Saved | 分开 | 与真实写入成功信号一致；界面刷新失败另报 |
| 保存失败 | Save failed | 分开 | 已知失败，保留输入/可重试按真实情况说明 |
| 保存结果待确认 | Save result unconfirmed | 分开 | 不能写成失败；不能诱导放弃尚未核实写入 |
| 已保存，视图未刷新 | Saved; view not refreshed | 统一 | 写入与加载区分，避免重复写入 |
| 重试保存 | Retry save | 统一 | 继续原操作；不默认可重复提交结构操作 |
| 放弃未保存的修改 | Discard unsaved changes | 限定 | 只在允许放弃的状态出现 |
| 留在此处 | Stay here | 统一 | 关闭/离开保护，不模糊写“取消” |
| 草稿冲突 | Draft conflict | 分开 | 版本/正文来源冲突，与写入失败分开 |
| 删除 | Delete | 限定 | 对象离开普通列表，是否可恢复逐域说明 |
| 移到回收站 | Move to recycle bin | 限定 | 已支持回收站的对象；不套用到永久删除的音频剪辑 |
| 已删除内容 | Deleted items | 保留 | 项目内保留的对象，不等于系统废纸篓 |
| 恢复 | Restore | 限定 | 恢复已删除对象；备份另用恢复副本 |
| 清空正文 | Clear text | 分开 | 清空选定层正文/草稿，不删除句段 |
| 解除链接 | Unlink | 分开 | 删除引用关系，不删除被引用对象 |
| 从最近项目中移除 | Remove from recent projects | 统一 | 只移除列表记录，不删除磁盘文件 |
| 永久清除 | Permanently remove | 限定 | 从当前项目清除；不声称追删已有备份 |
| 清除创建记录 | Clear creation records | 限定 | 本机操作记录，不删除项目 |
| 导入 | Import | 保留 | 新内容进入当前项目；不等于覆盖或恢复 |
| 导出 | Export | 保留 | 生成交换成果；不等于当前项目已保存或有备份 |
| 每日备份 | Daily backup | 统一 | 当前 Daily snapshots 建议改 backup；历史技术 snapshot 保留 |
| 恢复为副本 | Restore as a copy | 统一 | 写入选定空文件夹，不覆盖当前项目 |
| 打开恢复的副本 | Open restored copy | 统一 | 恢复成功后另一动作，仍可能打开失败 |
| 同步 | Sync | 限定 | 只在真实同步能力中使用；同步盘文件夹警告不等于内置云协作 |
| 使用说明 | User guide | 统一 | 内置帮助与外部站点一致 |
| 更新摘要 | What's new | 统一 | 帮助内容更新，不冒充应用已自动升级 |
| 更新历史 | Update history | 统一 | 不与创建记录/撤销历史混用 |
| 外观 | Appearance | 保留 | 主题、字号、缩放等 |
| 快捷键 | Keyboard shortcuts | 统一 | 菜单、设置、帮助中的动作名一致 |
| 播放设置 | Playback | 保留 | 条件入口；不擅自开启默认 flag |
| 语言设置 | Language | 限定 | 在设置中说明是界面语言 |
| 无匹配结果 | No matches | 统一 | 仅在查询成功且无结果时；加载失败另报 |

## 5. 具体触点差异与修改规则

1. `app.desktopRead.queryGloss` 当前中文“查询注释”，英文按实际 gloss 字段；定稿为“查询标注 / Query gloss”，保留现有英文；按字段范围解释标注内容。`queryPos` “查询词类”改“查询词性”。词条/义项输入当前传 ID，应先把标签写清“查询词条 ID / 查询义项 ID”，不能用文案承诺按名称查询；增强选择器另案。
2. `workspace.lexicon.summary` 描述 lemma/primary gloss/notes 等，但当前 DesktopLexiconPage 用 headword/translation 表单。按实际桌面能力收窄摘要，不以旧浏览器完整表单反推功能存在。`app.nav.summary.annotation/analysis/corpus/lexicon` 与侧栏 fallback 摘要也需逐入口校对。
3. 当前 `selfCertaintyLabel`、segmentCertaintyLabel、筛选及完成提示混用“自我确信度 / 确信程度 / 确信度”；人工统一“确信程度 / Certainty”。语音识别和 AI 分数继续“置信度 / Confidence”。未检查来源的通用 lowConfidence 不能直接改成人工确信。
4. `layerActionLabels.ts` 中 New Transcription Layer / New Translation Layer / Delete Layer 改 sentence case；菜单动作建议 Create transcription layer / Create translation layer / Delete layer。通用 Text layer 不全局替换，它也可能是自定义字段或旧导入结构。
5. “句段 / Segment”应用于用户编辑对象。旧数据库/专业统计确有两种对象时，不抹掉区别：用“转写句段 / 层内句段”，或直接写范围说明；内部 unit/utterance/segment 原样保留。无录音正文中的 paragraph 只有表达自然段时才保留“段落”。
6. 原生主进程存在直接中文“已在别处打开”“文件夹在同步盘里，仍可继续”，以及写死英文 Minimize。它们属于完整盘点范围，renderer 字典改完也不会自动覆盖。建议分别为“项目已在其他窗口或进程中打开 / This project is open in another window or process”；“项目位于同步文件夹中 / This project is in a synced folder”，后接已有风险与继续行为说明，不新增安全保证。原生系统 role 名由系统管理，应用自写文案按应用语言处理；若需新增主进程语言传递，拆出独立批准项，不伪装成纯替词。
7. 保留错误提示中的阻断原因、处理方式和内容是否保留，不为追求短句删掉数据保护信息。错误未知不一律写“未改变”。“已保存”只接成功状态；导出成功不能替代项目保存成功。
8. 术语统一不要求同一英文单词覆盖所有词性：New project 是入口名，Create project 是提交动作；record 是单条记录，history 是记录列表；line 是标注行，lane 是显示行；translation 是内容，translation layer 是容器。
9. 用户自定义层名、用户语料中的“语段/口译”、导入文件内标签、查询字面量均不替换。专业文档解释或外部格式中的 utterance/tier/literal、JYM/JYT、LIFT/DMLex/EAF/TextGrid 不机械改名。

## 6. 成熟做法对照与采用结论

- **ELAN：适配概念边界，不照搬 tier/parent。** 官方手册将独立可对齐层与引用层区分，也允许部分依附层的标注在父段范围内直接对齐。因此 time-aligned 不足以表达解语的句段来源职责；解语翻译层多依附关系也不能硬套单父树。[E1]
- **SayMore：采用 Oral translation。** 官方功能说明同时列 oral transcription 和 oral translation，支持将口头翻译与文本译文区分；不因此把解语转写稿改成 SayMore session。[E3]
- **Leipzig：保留 gloss / 翻译分层。** 规则处理词/词素对齐及语法标签，自然翻译为另一层信息；本方案不把 gloss 简化成 literal translation。[E2]
- **语言角色：用户确认保留对象语言 / Object languages、工作语言 / Working languages。** FLEx 的 vernacular/analysis、SayMore 的 content/working 作为帮助用途对照，不据此改名，也不把 writing system 与语言实体等同。详见 §2.5。[E4][E7]
- **成本：** 复用现有字典/消息适配器/帮助清单，不新增依赖、术语运行时服务或全局字符串替换器。新名只在桌面用户界面和解释层生效；内部键名、落盘格式、历史协议完全保持。

## 7. 分批落地清单与验收

### B0：方案确认（已完成；随后获实施授权）

- [x] 用户逐项确认：转写稿/Transcript；同一对象＋录音关联状态；保留对象语言/工作语言；对读视图/Parallel view；中文标注且英文不变；句段来源层；依附关系控件；四类翻译；句段；口头翻译。
- [x] 用户纠正已纳入：说话人未指定是句段的指派状态，不是说话人身份未知。
- [x] 用户确认其余无争议项按本方案处理，并只回填方案；已同步第 0、2、3、4、7、10 节。
- [x] 明确边界：不改产品代码、字典、键名、数据模型、开关或现有架构术语表，不提交、不推送、不开 PR。
- 退出结果：命名及本轮方案范围已确认。后续已获“开始”实施指令；每批 PR 按“旧值→新值→入口→帮助→验证”留证据。最终实施完成再删除本计划，长期规范收敛回现有术语表。

### B1a：层、句段与录音（U09–U21）

- [ ] 改双语字典及 `layerActionLabels.ts`；句段来源层、依附关系、四类翻译、句段、口头翻译、起始转写层同步落地。
- [ ] 覆盖层树和时间轴层头、依附对话框、波形/正文/译文菜单、禁用原因、录音离开提示、筛选、ARIA 与 tooltip；说话人空指派状态统一“说话人未指定 / No speaker assigned”，不与引用缺失合并。
- [ ] 同批更新 `transcription-layers.md`、`transcription-segments.md`、`transcription-time.md`、`transcription-workspace.md`、`transcription-extended.md`，相关 SVG 标题/正文/替代文本。
- [ ] 正式 PNG 中含旧词者按清单重采、审阅和登记；不得修改 captureRevision 冒充重采。
- 验证：`npm run typecheck`；层关系/菜单/LayerRows/对读相关 vitest；`npm run check:desktop-selectors`；`npm run check:changed -- --dry-run` 后按实际选择执行；定向 desktop-flow grep `layer hosts|正字法转写|oral clip|point layer|split unit|merge unit`，对读相关测试；en-US + zh-CN 关键触点检查。既有测试名称仅作 grep 候选，实施时先核对实际用例。
- 退出标准：四类翻译选项可区分，多来源/单显示位置说明一致；无时间句段不被称作已对齐；按层清空未被写成删除句段。仅改文案不要求重写存储测试，但不能删掉既有保存读回断言。

### B1b：桌面显示模式

- [ ] 只改桌面 `transcription.subnav.timeline` / `transcription.subnav.paired`，同步桌面对读选项及帮助。
- [ ] 旧网页专用 `transcription.toolbar.*View` 键保持不变；按桌面视图测试验收。

### B2：项目、创建、管理与数据保护（U03–U08、U29–U35）

- [ ] 统一主对象为转写稿 / Transcript，取消声文稿、文字稿作为独立类型名，改用录音关联状态；同步创建、信息、列表、统计、导入导出、打开文件夹及帮助引用。分别检查默认首页与 dashboard 开关分支；保留 unknown/文件缺失分支。
- [ ] 创建记录标题用 Creation history，单条记录和核对/继续/放弃说明保持精确。
- [ ] 保存成功/失败/未知、草稿冲突、删除/永久清除、移除最近项目、解除关联、恢复副本逐操作核对。
- [ ] 备份 Daily snapshots 改 Daily backups，并用 Restore as a copy 表达真实恢复策略；JYT/JYM 摘要按实际导出范围写。
- [ ] 同步 `save-recovery.md`、`getting-started.md` 及对应截图；不扩写尚未支持的异常承诺。
- 验证：相关 vitest（DraftGuard、DeletedItems、DailyBackup、创建/最近项目）；desktop selectors；相关 en-US/zh-CN `manual: saved text`、`manual: workspace`、创建、session-history 用例；至少保留保存→新进程重开→读回和备份副本路径的既有业务断言。
- 退出标准：未知结果不叫失败；移除记录不写成删项目；清空正文不写成删句段；恢复备份不写成覆盖原项目。

### B3：标注、词典、语料、分析及语言资产（U02、U22–U28、U35）

- [ ] 统一词/词素/词形/词性；Annotation 及 gloss 中文按上下文统一标注/词语标注/词素标注，英文原值保持，词典 Gloss 仍与释义、义项译文区分；词头/词条/义项/释义/译文按字段边界分别保留。
- [ ] 人工 Certainty 与模型 Confidence 分开；正文备注和整段备注标对象；对话不冒称 AI 会话。
- [ ] 查询字段按真实可输入形式标注，尤其 ID；搜索/筛选/多字段查询与返回定位一致。
- [ ] 收窄旧功能摘要，避免词典、分析、模板和资产入口承诺未接入能力。
- [ ] 检查字典中旧版丰富表单的用词，但不借机把它们接入桌面或删除旧兼容文案。
- 验证：annotation、lexicon、corpus、analysis、catalog、scope note 相关 vitest；定向桌面场景按 tests/e2e-desktop 实际映射选择；确认查询成功空结果与查询失败不同，义项选择和保存后读回不受文案改动影响。
- 退出标准：gloss 不混备注/整段翻译，不因 Annotation 与 Gloss 中文同用标注就合并字段或实体，entry 不混 headword，语言角色不混界面语言；功能说明与桌面实际表单相符。

### B4：全局、原生壳层、帮助与对外叙事（U01、U36–U40）

- [ ] 设置、快捷键动作名、全局导航摘要、空态和侧栏标题与 B1–B3 对齐。
- [ ] 原生菜单/文件选择器/错误对话框逐处列差异；可纯文案改的同批处理，需语言状态接线的另列技术项，等待批准。
- [ ] 根 README 改为桌面产品、本机项目文件夹、项目内转写稿；浏览器构建只写开发/测试范围。删去与当前构建矛盾的“桌面是未来目标”。核对启动入口、数据说明和协作承诺，引用 current-state 过时处不当现状背书。
- [ ] 修当前术语表的产品词及必要边界；不改历史 ADR 的结论，不全量翻译工程文档。
- [ ] 帮助 `guide.json`、导航、正文、搜索索引来源、SVG、正式 PNG、web/desktop/print 三产物一起检查；英文仍遵循文章状态与适用范围，不包装成完整官方英手册。
- [ ] **不顺手改已确认 updates.json 历史含义。纯修词不发新批次。** 若另有真实功能更新，按既有确认规则新增条目。
- 验证：`npm run check:docs-governance`、`npm run check:plans-frontmatter`、`npm run check:user-guide-impact`；`npm --prefix user-guide run docs:build` / `docs:build:desktop` / `docs:build:print` 及对应 guide:check；重出 PDF 时另做页面目检，不以 build 代替。原生菜单需 Mac/Windows 分别核对，未做的平台明示未验。
- 退出标准：README、界面、帮助不会对同一对象给两套称呼；新帮助截图符合清单；历史和格式标签无破坏。

### 每批共同约束

按批准的批次开小 PR，不必等全部改完才审查；每批界面和相关帮助同 PR，README 可以先纠正确定过时的段落。测试中的文字断言同步更新，但业务断言、选择器和测试稳定性不因“只是文案”削弱。无需把每次改词变为新 feature flag，不改已有开关默认值。涉及桌面页面/样式或新共享组件才按既有 Pixso 精稿门禁补对照；本轮字典不改布局，已读取 Pixso 依附关系精稿 88:471；原布局保留，文字以本方案已确认术语为准。

所有实现前先核对工作区与目标分支。当前存在他人/其他任务未提交的改动，不归入术语 PR。完成后删本计划（git 历史保留），长期规范收敛回现有术语表与用词所在文件，不新增第二份永久现状表。

## 8. 审查与覆盖验收清单

- [ ] U01–U40 每组给出批准/保留/延后与理由，不用“未命中字典引用”作为排除依据。
- [ ] 每个被改术语跨可见文本、ARIA、title、placeholder、禁用原因、通知、确认框、快捷键名称与原生触点查漏。
- [ ] 关系不变：翻译层多来源、首选只管显示；独立转写层组织位置不改变句段来源。
- [ ] 范围不变：正文/句段/整层/转写稿/项目/磁盘文件明确；成功/失败/未知各有文案。
- [ ] 特殊语料：未对齐句段、空正文、同段多层、多个说话人、重叠、无录音、双语、多义词、已删除对象、断开引用。
- [ ] 导入旧包/外部 tier 标签/内部 key/查询表达式和用户自定义名称保持原样。
- [ ] flag 开/关两侧都审查，不把试验分支说成缺省已交付。
- [ ] 已确认 updates 历史不被改写；正式图与可打印文档没有遗留旧菜单词。
- [ ] 中英分别检查自然度、计数占位符、标点、长文本截断与键盘可达名称；英文 sentence case 不改 ISO/IPA/专名大小写。

## 9. 证据索引与附件说明

以下为本轮静态 owning source；链接定位文件，检索 key/函数名可复核，不把易变行数写成永久合同。

- [S1 主导航与资产入口](../../../src/pages/desktopShellNav.ts)，[桌面路由](../../../src/DesktopApp.tsx)，[桌面启动](../../../src/main.desktop.tsx)。
- [S2 首页分支](../../../src/pages/DesktopHomePage.tsx)，[开关注册](../../../src/ai/config/featureFlags.ts)。
- [S3 依附对话框](../../../src/pages/DesktopTranscriptionLayerHostsDialog.tsx)，[写入校验与持久化](../../../src/db/desktop/layerHosts.ts)。
- [S4 层头及正文投影](../../../src/pages/DesktopTranscriptionLayerRows.tsx)，[拖层控制器](../../../src/pages/useDesktopTranscriptionLayerDragController.ts)。
- [S5 正文写入归属校验](../../../src/db/desktop/unitTextLayers.ts)。
- [S6 管理页装配](../../../src/pages/DesktopProjectReadPage.tsx)，[项目看板](../../../src/pages/DesktopDashboardPage.tsx)。
- [S7 标注](../../../src/pages/DesktopAnnotationPage.tsx)，[词典](../../../src/pages/DesktopLexiconPage.tsx)，[语料查询](../../../src/pages/DesktopCorpusQueryPanel.tsx)，[分析](../../../src/pages/DesktopAnalysisPage.tsx)。
- [S8 离开保护](../../../src/pages/DesktopDraftLeaveDialog.tsx)，[备份](../../../src/pages/DesktopDailyBackupPanel.tsx)，[删除内容](../../../src/pages/DesktopDeletedItemsPanel.tsx)。
- [S9 原生菜单和弹窗](../../../electron/main.ts)，[设置](../../../src/pages/DesktopSettingsDialog.tsx)。
- [S10 现有术语表](../../architecture/术语表.md)，[帮助维护规则](../../../user-guide/README.md)，[文章与场景清单](../../../user-guide/guide.json)，[正式图清单](../../../user-guide/screenshots.manifest.json)。
- [S11 中文字典](../../../src/i18n/dictionaries/zh-CN.ts)，[英文字典](../../../src/i18n/dictionaries/en-US.ts)，[独立层操作标签](../../../src/i18n/layerActionLabels.ts)，`src/i18n/*Messages.ts` 适配器及其调用方。
- [S12 资产页实际能力](../../../src/pages/DesktopCatalogPage.tsx)。
- [E1 ELAN 官方层与标注说明](https://www.mpi.nl/tools/elan/docs/manual/Sec_Basic_Information_Annotations_tiers_and_linguistic_types.html)。
- [E2 Leipzig Glossing Rules](https://www.eva.mpg.de/lingua/resources/glossing-rules.php)。
- [E3 SayMore 官方功能说明](https://software.sil.org/saymore/features/)。
- [E4 FLEx 官方词典与 writing systems 说明](https://software.sil.org/fieldworks/features/how-to-create-a-dictionary-using-fieldworks/)。
- [E5 ELAN 官方文档操作](https://www.mpi.nl/tools/elan/docs/manual/Sec_How_to_manage_documents.html)；FLEx Text 用法见 [FLEx 官方首页](https://software.sil.org/fieldworks/)。
- [E6 Word 官方并排显示](https://support.microsoft.com/en-us/word/view-and-compare-documents-side-by-side)。
- [E7 SayMore 官方发行说明：3.2 content/working，3.6 working language font](https://software.sil.org/downloads/r/saymore/ReleaseNotes.htm)。本轮未把镜像帮助站当作当前官方产品界面的证据。
- [E8 OLAC Metadata Set，Language / Subject.language](https://www.language-archives.org/OLAC/olacms/)。本轮搜索返回定义，页面直开失败；仅作概念对照，不依赖它确定解语新字段。
- [E9 Paired Reading 的教育用途一手说明](https://education.gov.scot/media/0iudcg0n/lit17scotlandreadsparentsleaflet.pdf)。
- 本轮追加源码核对：[看板逐文档投影](../../../src/db/desktop/projectOverview.ts)、[类型标签映射](../../../src/pages/desktopDashboardDisplay.ts)、[文本视图编辑和布局](../../../src/pages/DesktopPairedReading.tsx)、[显示投影](../../../src/pages/desktopPairedReadingProjection.ts)、[句段说话人引用](../../../src/pages/useDesktopSpeakerLaneView.ts)、[创建语言角色](../../../src/db/desktop/projectLanguages.ts)。


全量字符串附件位于本次聊天产物目录：`terminology-string-inventory.tsv` 与同名 JSON。包含当前中英原文、稳定 key、src/electron 非测试文件中的字面量 key 引用；它是搜索证据，不是已人工批准的逐键新译文。缺失直接引用的字符串可能由嵌套消息适配器、动态 key、旧浏览器代码调用。附件不写入产品仓库，避免把生成的现状快照当长期真源。

## 10. 首批逐键旧值→定稿值

以下为已核对存在的 key 与定稿值映射；不是第 4 节每个概念都对应单一 key，也不代表实现范围止于这些 key。第 2 节长提示、其余入口同义词、无障碍与动态消息须按批次继续展开。相同旧新值表示保留该侧、只修另一语言。

| 稳定 key（不改） | 当前中文 / 英文 | 定稿中文 / 英文 | 批次/条件 |
| --- | --- | --- | --- |
| `app.desktopTranscription.timeOwner` | 时间主人 / Time owner | 句段来源层 / Segment source layer | B1 |
| `app.desktopTranscription.timeFrom` | 时间：{name} / Timing: {name} | 共用句段：{name} / Segments from {name} | B1；仅真实共用句段路径 |
| `app.desktopTranscription.layerHostsMenu` | 依附关系… / Hosts… | 依附关系… / Layer relationships… | B1 |
| `app.desktopTranscription.layerHostsTitle` | 依附关系 / Hosts | 依附关系 / Layer relationships | B1 |
| `app.desktopTranscription.layerHostsHost` | 宿主 / Host | 依附层 / Linked transcription layers | B1 |
| `app.desktopTranscription.layerHostsPreferred` | 首选 / Preferred | 显示在此层下 / Display under | B1 |
| `app.desktopTranscription.layerHostsDirect` | 直译 / Direct | 直译 / Direct translation | B1 |
| `app.desktopTranscription.layerHostsFree` | 意译 / Free | 意译 / Free translation | B1 |
| `app.desktopTranscription.layerHostsLiteral` | 逐字 / Literal | 逐字翻译 / Word-for-word translation | B1 |
| `app.desktopTranscription.layerHostsPedagogical` | 教学 / Pedagogical | 教学翻译 / Pedagogical translation | B1 |
| `app.manuscript.layerName` | 起始文本层名称（必填） / Starting text layer name (required) | 起始转写层名称（必填） / Initial transcription layer name (required) | B1 |
| `app.creationHistory.open` | 创建记录… / Creation records… | 创建记录… / Creation history… | B2 |
| `app.creationHistory.title` | 创建记录 / Creation records | 创建记录 / Creation history | B2 |
| `app.desktopRead.entry` | 打开文件夹文稿 / Open folder library | 原值保留 | 排除：仅旧网页入口使用 |
| `app.desktopRead.backupTitle` | 每日快照 / Daily snapshots | 每日备份 / Daily backups | B2 |
| `app.desktopRead.backupRestore` | 恢复 / Restore | 恢复为副本 / Restore as a copy | B2 |
| `app.desktopRead.backupOpen` | 打开恢复副本 / Open restored copy | 打开恢复的副本 / Open restored copy | B2 |
| `app.desktopRead.queryGloss` | 查询注释 / Query gloss | 查询标注 / Query gloss | B3；英文保持原值 |
| `app.desktopRead.queryPos` | 查询词类 / Query part of speech | 查询词性 / Query part of speech | B3 |
| `app.desktopRead.queryLexeme` | 查询词条 / Query lexeme | 查询词条 ID / Query entry ID | B3 |
| `app.desktopRead.querySense` | 查询义项 / Query sense | 查询义项 ID / Query sense ID | B3 |
| `app.desktopRead.queryEmpty` | 没有语段 / No segments | 无匹配结果 / No matches | B3 |
| `workspace.annotation.lineLiteral` | 直译 / Literal | 原值保留 | 排除：仅旧网页入口使用 |
| `workspace.annotation.glossLabel` | gloss / Gloss | 标注 / Gloss | B3；英文保持现有短字段 Gloss |
| `workspace.annotation.selfCertaintyLabel` | 自我确信度 / Self-certainty | 确信程度 / Certainty | B3 |
| `app.desktopTranscription.segmentCertaintyLabel` | 确信程度 / Self-certainty | 确信程度 / Certainty | B3 |
| `app.nav.corpus` | 语料库 / Corpus library | 语料库 / Corpus | B4 |
| `app.workspace.new` | 新建文稿 / New manuscript | 新建转写稿 / New transcript | B2 |
| `app.manuscript.create` | 创建文稿 / Create manuscript | 创建转写稿 / Create transcript | B2 |
| `app.workspace.manuscriptInfo` | 文稿信息 / Manuscript details | 转写稿信息 / Transcript details | B2 |
| `app.workspace.textType` | 文字稿 / Text manuscript | 转写稿 / Transcript | B2；类型只命名对象，录音状态另列 |
| `app.workspace.recordingType` | 录音转写稿 / Audio transcription | 转写稿 / Transcript | B2；关联状态不充当类型 |
| `app.creation.object` | 对象语言（至少一种） / Object languages (at least one) | 对象语言（至少一种） / Object languages (at least one) | B2；原值保留，只补用途说明 |
| `app.creation.working` | 工作语言（至少一种） / Working languages (at least one) | 工作语言（至少一种） / Working languages (at least one) | B2；原值保留，只补用途说明 |
| `app.desktopTranscription.segmentSpeakerUnassigned` | 未指派 / Unassigned | 说话人未指定 / No speaker assigned | B1a；句段行使用完整文案 |
| `transcription.speaker.common.unassigned` | 未标注 / Unassigned | 说话人未指定 / No speaker assigned | B1a；筛选使用完整文案；引用失效另核查 |
| `transcription.toolbar.verticalView` | 双列对照 / Paired columns | 原值保留 | 排除：仅旧网页入口使用 |
| `transcription.toolbar.horizontalView` | 多轨时间轴 / Multi-track timeline | 原值保留 | 排除：仅旧网页入口使用 |
| `transcription.toolbar.switchToVerticalView` | 切换到双列对照（按组向下浏览） / Switch to paired-column layout (scroll groups downward) | 原值保留 | 排除：仅旧网页入口使用 |
| `transcription.toolbar.switchToHorizontalView` | 切换到多轨时间轴编辑 / Switch to multi-track timeline editing | 原值保留 | 排除：仅旧网页入口使用 |

### 实施复核补充映射

| 键 | 中文 | 英文 | 桌面职责 |
| --- | --- | --- | --- |
| `app.workspace.unknownType` | 转写稿 | Transcript | 类型不表达关联状态 |
| `app.workspace.noRecording` | 未关联录音 | No recording attached | 明确未关联 |
| `app.workspace.unknown` | 录音关联状态待确认 | Recording status unconfirmed | 不把未知当未关联 |
| `transcription.subnav.timeline` | 时间轴视图 | Timeline view | 桌面显示模式 |
| `transcription.subnav.paired` | 对读视图 | Parallel view | 桌面显示模式 |

## 11. 本次验证记录

- `node scripts/check-docs-governance.mjs`：通过，检查 396 个 Markdown；有其他既有文档的失效路径警告，本文件无警告。
- `npm run check:docs-governance`：组合命令未全部通过；在既有 `DESIGN.md` 类型改动处停止，报必须为指向 `design/jieyu-paper/DESIGN.md` 的符号链接。本轮不改该文件。
- 后续子项独立运行：`check-plans-frontmatter`（43 份计划）、`check-spec-research-filled`、`check-current-state-freshness` 均通过；freshness 只校验其登记范围，不证明所有现状正文正确。
- 全量附件：4,431 对中英字符串，无缺失英文；排除 dictKeys/messageCatalog 声明后 4,062 个 key 有字面量引用、369 个无字面量引用，均不作入口可达性或死代码结论。另独立核对两侧 key 集合完全相同（各 4,431 项），没有英文独有或中文独有 key；附件不包含独立 `layerActionLabels.ts` 的字符串，后者已在正文人工盘点。
- 本文件相对 Markdown 链接存在性与附表稳定 key 已用本地脚本核对；JSON/TSV 行数一致。未运行 typecheck、产品 vitest、桌面流程或正式教程构建，因为没有实施产品文案变更；第 7 节为后续实施要求。
- 本轮只新增/修订本计划和聊天产物附件，未提交、推送或开 PR，未改现有产品文件或其他任务改动。

### 定稿回填验证

2026-12-05：只回填用户已确认的用词、接受的无争议项和 B0 状态；B1–B4 未勾完成。全量双语字符串附件仍是原始盘点快照，不随方案改写。定向检查定稿表与逐键建议，不允许恢复 Document 主对象、Text view 显示模式、Content/Analysis language 替换角色或中文保留 gloss 的过期建议。英文 gloss 相关字段原值不变。

实际结果：本次重跑文档治理主体、plans frontmatter、spec Research 和现状 freshness 子项均通过；组合命令仍被既有 DESIGN.md 非符号链接问题阻断。定向断言通过：40 个 key 及当前原文列保持不变、gloss 英文原值保持、语言角色保留原名、Transcript/Parallel view 定稿值一致、15 产品调研表未改写、相对链接和标题有效、B1–B4 无已完成勾选。只更新本计划，未改其他文件。


## 12. 实施前复核（ad5292ca）

- **桌面范围证据：** 从 `src/main.desktop.tsx` 跟随非 type import、export 和动态 import，静态覆盖 463 个文件、1,675 个字面量字典键；动态 catalog 按桌面实际 leaf 引用补查。这是静态范围证据，不等于运行验收。静态范围初轮保留 270 项桌面字典调整；随后补齐资料动态键 7 项，201 项旧网页专用变更已撤回。逐键归属以实际 owning 文件为准，不依赖仓库外 TSV。
- **显示模式：** `DesktopTranscriptionWorkspacePage` 使用 `transcription.subnav.timeline/paired`；`TranscriptionLeftRailLayerActions`、`TranscriptionTimelineVerticalView` 使用的旧 toolbar 视图键排除。
- **入口：** `app.desktopRead.entry` 属于旧 `HomePage` 的 `/desktop-project` 导航链接，并不执行文件夹选择；本轮不改。桌面首页“打开文件夹”实际调用项目打开流程，保留该动作名。
- **类型与录音状态：** `desktopDashboardDisplay.ts` 的 `dashboardKind` 对 text / recording-transcription / unknown 三分支均显示“转写稿 / Transcript”（含 `app.workspace.unknownType`）；`dashboardRecording` 独立显示文件名、未关联录音 / No recording attached、录音关联状态待确认 / Recording status unconfirmed、文件缺失或不可用。unknown 不转为未关联。同一行不会在类型列重复录音状态。接受 Transcript 作为产品对象名，覆盖原生文字内容；它不承诺文字来自录音。
- **标注：** `DesktopAnnotationPage` 词字段短标签统一“标注 / Gloss”；词素字段“词素标注 / Morpheme gloss”。英文不变。`workspace.annotation.lineLiteral` 只被旧网页 `annotationIgtLines.ts` 使用，排除本轮；桌面四类关联中的直译与逐字翻译可区分。
- **查询：** `DesktopCorpusQueryPanel` 六个兄弟字段统一保留 Query / 查询动词；词条、义项明确 ID，内部键不改。
- **说话人：** 两个 unassigned 键均用完整“说话人未指定 / No speaker assigned”，用于行标签和筛选；当前不采用短写。不能据此声称已区分所有引用失效路径，行组件缺失引用的既有回退另记录核查。
- **原生壳层：** `electron/main.ts` 自检先只比较 `busy.lock === 'busy'`，解除中文提示耦合；原生双语涉及语言状态接线，单列技术项，本轮不冒称已经完成。
- **证据与生命周期：** 本节将关键范围证据纳入仓库；原主检出的 DESIGN.md 未提交改动不纳入本分支。计划保持 active；完成后依 ADR-0051 删除，由 git 历史留存，长期规范回收到术语表。

### 本次实施验证进度

- 独立 worktree 基于 ad5292ca；原检出及其 DESIGN.md 未提交修改保留。
- typecheck、desktop selectors、docs governance 通过；后者仅有仓库其他文档既有路径警告。
- 桌面页面及 controller 相关 vitest：391 项通过。
- 双语字典的键集合和模板参数逐项与基线比对一致；旧网页专用视图键及入口未改。
- 桌面 en-US / zh-CN 入口、依附关系保存读回、两种语言对读编辑及重开均已通过；帮助三种构建通过。原生双语接线与说话人引用失效行为排除本轮，独立记录，不据此勾全产品所有长期项完成。

- 帮助 web / desktop 构建与 guide:check 通过，print HTML 构建通过；`guide:check` 仅支持 web / desktop，无 print target。
- 首轮 Electron 定向测试 4/5 通过（中英文入口、英文对读、依附关系保存读回）；中文对读的旧“翻译”选择器同步后重验通过。
- 原生 smoke 在 macOS safeStorage 写入阶段因钥匙串拒绝加密停止，不能据此确认整条 smoke 通过；未改安全存储逻辑。

### 正式教学图批准与替换

2026-12-05 用户明确批准替换这 10 张候选图。9 张转写教程图采自干净提交 9042964e，快速开始图采自干净提交 4abfd084，metadata 均为 dirty=false，真实保存及新进程读回通过。全部按原始 PNG 提升，登记 captureRevision、clip、viewport、SHA-256、字节数与批准日期；其中 3 张像素与原图相同，仍更新采集来源及审阅记录。web / desktop build + guide:check、print HTML build 均通过。PR #724 保持未合并，最终 CI 与评论状态以 GitHub 当次检查为准。

### CI 回归补齐

Ubuntu 资料 UI 失败日志揭示动态 `app.assets.target.*` / `origin.*` 未进入字面量清单：补齐转写稿、句段及对应录音/来源称呼；资料恢复仍用 Restore asset，区别于备份恢复副本。共享创建辅助函数改为识别 New transcript / 新建转写稿，补齐中文句段搜索、补时间及录音关联选择器。测试数据中的自定义对象名不随产品术语替换。
