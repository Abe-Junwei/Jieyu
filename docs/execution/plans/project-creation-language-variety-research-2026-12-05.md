---
title: 新建项目的语言与变体字段调研（2026-12-05）
doc_type: execution-plan
status: draft
owner: repo
last_reviewed: 2026-12-05
source_of_truth: execution-plan
---

# 新建项目的语言与变体字段调研

## 同类产品的新建入口

| 产品 | 创建时输入 | 语言与变体的配置位置 |
| --- | --- | --- |
| SIL FieldWorks Language Explorer（FLEx） | 向导要求项目名与默认语料语言书写系统。分析语言书写系统默认英语，可改。额外书写系统与人类学分类是可选步骤。 | `Vernacular` 指词条、例句、文本等所用的语料语言角色。可在向导的 `More` 步骤或创建后配置额外书写系统。FLEx 9.3 Beta 帮助说明该处可用 `Region` 或 `Variant` 表示方言。`Dialect Labels` 用于标记词条或义项。 [官方创建帮助](https://downloads.languagetechnology.org/fieldworks/Documentation/en/User_Interface/Menus/File/Create_a_new_Fieldworks_project.htm) · [语料书写系统帮助](https://downloads.languagetechnology.org/fieldworks/Documentation/en/Advanced_Tasks/Writing_Systems/Add_a_new_writing_system/About_vernacular_writing_systems.htm) · [官方发布历史](https://software.sil.org/fieldworks/help/release-history/) |
| SIL SayMore | `New SayMore Project` 对话框只填项目名，同时显示将创建的目录。 | 创建后在项目元信息页填写标题、描述、`Content Language`、`Working Language`、地点与归档责任信息。代码把内容语言存为 `VernacularISO3CodeAndName`，选择语言时也可输入所需显示名称。 [创建对话框源码](https://github.com/sillsdev/SayMore/blob/56b1d3081904005b0a725b0641f80bd465272d2c/src/SayMore/UI/ProjectChoosingAndCreating/NewProjectDialog/NewProjectDlg.Designer.cs#L45-L142) · [项目元信息源码](https://github.com/sillsdev/SayMore/blob/56b1d3081904005b0a725b0641f80bd465272d2c/src/SayMore/UI/Overview/ProjectMetadataScreen.cs#L165-L220) · [内容语言选择源码](https://github.com/sillsdev/SayMore/blob/56b1d3081904005b0a725b0641f80bd465272d2c/src/SayMore/UI/Overview/ProjectMetadataScreen.cs#L365-L373) |
| ELAN 7.2 | 新建的是转写文档。选择本地或远程媒体，可选 `.etf` 标注层模板。 | 添加层时可以指定 `Content Language`。多语言文档可以让各层用不同的内容语言。 [新建文档手册](https://www.mpi.nl/tools/elan/docs/manual/Sec_Creating_a_new_document.html) · [添加标注层手册](https://www.mpi.nl/tools/elan/docs/manual/Sec_Adding_new_tiers.html) |
| Label Studio | 填项目名，可选描述。企业版可选工作区。导入数据和选择标注模板可在创建时或创建后完成。 | 官方创建流程列的是项目基本信息、数据导入及标注配置。 [官方建项手册](https://labelstud.io/guide/setup_project.html#create-a-project) |

## 方言与变体的归属

- Mozilla Common Voice 把 `Variant (or dialect)` 合在一个概念中，并另行定义 `Accent`。这提供了面向语音语料、使用一个字段表示方言或其他语言变体的先例。 [Common Voice 官方文档](https://common-voice.github.io/common-voice-docs/en/languages/variants-and-accents/)
- PARADISEC 的归档条目表格设有独立的 `Dialect`，同时保留研究对象语言、内容语言、地区／村镇。该例支持同一集合内逐条记录具体方言。 [PARADISEC 存档指南](https://www.paradisec.org.au/info.html) · [归档工作流，第 14 页](https://www.paradisec.org.au/wp-content/uploads/2016/07/Paradisec_ArchivingWorkflow.pdf#page=14)
- BCP 47 分别定义语言、文字、地区、注册变体及私用子标签。注册变体可表示某些公认的方言或正字法区别，其值来自 IANA 注册表。田野记录中的本地名称和标准标签分别表达显示名称与可交换标识。 [RFC 5646 §2.2.3–2.2.7](https://www.rfc-editor.org/rfc/rfc5646.html#section-2.2.5)

若解语首轮只需记录项目主要语料的具体变体，适配这些做法的最小形态是在主语言下提供一个可选的「语言变体（含方言）」显示名称，创建后仍能补录。若希望同时记录两级名称，需要先给两者各自明确的含义，例如「方言分组」和「当地话名称」。`Vernacular` 在 FLEx 与 SayMore 中承担的是语料语言角色。项目内含多种语言或方言时，项目值可作为默认信息，具体语料的标注粒度再按录音、会话或层来定。

以上依据官方手册、源码和规范核对，未逐个启动应用实测。

## 解语当前规划与实现

| 层级 | 核对结果 |
| --- | --- |
| 1d-1 新建项目与项目信息 | 已接受的需求是名称、保存位置、至少一个对象语言和至少一个工作语言。两组可多选，每个所选语言可选正字法。新建规格无方言或变体字段。创建表单向每个角色提交语言 ID 和正字法 ID，项目关系表以项目、角色、语言 ID 唯一定位成员，无法为同一角色下的同一个语言绑定两个具体变体。 [1d-1 需求](../specs/desktop-project-dashboard-foundation/requirements.md) · [ADR-0153](../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md) · [创建载荷](../../../src/pages/desktopProjectCreationDraft.ts) · [桌面 schema](../../../src/db/desktop/schema.ts) |
| 语言目录元信息 | 有 `dialects` 和 `vernaculars`，中文旧界面为「方言」「土语」。两列在项目库的语言记录上分别保存字符串列表，列表项没有自己的 ID。旧语言元信息界面有这两个输入。桌面新建项目的行内登记仅收语言名称与可选 ISO 639-3，当前桌面语言目录页的编辑入口只接上名称。 [ADR-0067](../../adr/0067-language-document-json-columns.md) · [桌面 SQLite 合同 ADR-0088](../../adr/0088-desktop-sqlite-domain-landings.md) · [旧语言元信息界面](../../../src/pages/LanguageMetadataWorkspaceDetailColumn.tsx) · [桌面行内登记](../../../src/components/desktop/DesktopCreationLanguageRegistration.tsx) · [桌面目录页面](../../../src/pages/DesktopCatalogPage.tsx) |
| 转写层元信息 | 1d-3 草案已有 `dialect` 与 `vernacular` 两项可选文字，挂在层上。当前草案把它们视为描述字段，语言身份另由语言引用表达。 [1d-3 设计历史](https://github.com/Abe-Junwei/Jieyu/blob/a30553512d3e5dd37a29556f7ddcf23b46843185/docs/execution/specs/desktop-layer-metadata-records/design.md) |

如果新建时要表达「这个项目研究或使用该语言的哪些变体」，建议放在对应的对象语言下，并在项目信息中允许补录和修改。目录列表可以作为候选来源。保存的项目选值表达这个项目实际涉及的语料范围，语言目录描述该语言已知的变体。是否保留方言分组与当地话名称两个独立字段，取决于项目是否确实需要同时记录两级信息。
