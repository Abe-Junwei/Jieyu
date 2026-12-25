---
title: 基础元数据字段与保存合同 design
doc_type: execution-spec-design
status: active
owner: repo
last_reviewed: 2026-12-25
source_of_truth: desktop-fieldwork-metadata-model-spec
depends_on:
  - ./requirements.md
---

# a1／a2 字段与保存技术设计

> 收尾按[§47](#47-三批收尾合同)与 [ADR-0195](../../../adr/0195-defer-fieldwork-permissions-to-export.md)。早期提案、探针与候选验证保留原范围。涉及新增许可授权与发布分享限制的设计、M4 和对应格式前置均已后移，既有保护继续生效。

> 50 为历史开发格式，51 是已验收开发基线。按 [ADR-0154](../../../adr/0154-workspace-foundation-format-and-coordination.md) 逐片技术验收，首发前统一冻结。两片验收以[§29.4](#294-候选-50-与-51-冻结前验收)为准。§29.1、§30、§33–46 的版本及进度仅指当时基线。

> 2026-12-18 格式前置验收与结构设计见 [§34–36](#34-候选-50-前置验收复核)，切换准备见 [§45](#45-候选-51-生产联合切换准备)，候选分支的正式入口及验证见 [§46](#46-候选-51-生产联合切换)。格式 50、51 均未冻结。人物格式按 §35，取代早期匿名专号、旧列占位及名单宿主提案。
>
> 2026-12-16 修订见[项目人物与语段会话人实施提案](#31-项目人物与语段会话人实施提案)。冲突处按新增产品决定规划，旧正文仍记录当前实施或既有稿件依据。新稿尚未采用。

**2026-12-14 分片状态（历史）**　[a2a](#16-a2a-冻结前复审2026-12-13)、[a2b](#20-a2b-冻结前复审) 和 [a2c](#22-a2c-冻结前复审) 技术设计均已接受，待正式实施。f2a、f2b、f2c 精稿均已采用。生产格式未冻结，运行验收未完成。当前证据和技术验收条件见 [§29](#29-开发格式验收与首发冻结)。

**2026-12-21 转换片定稿。** [ADR-0197](../../../adr/0197-orthography-shared-units.md)、§10、§27 和 §29.2 为现行合同。§21–22 的旧探针只保留其验证范围，不能证明共用语段生成或正式回放已完成。前置见 §27.4，第一批见 §27.5。开发格式未冻结。

## 1. Research 与复用结论

产品方向及外部资料见[综合研究](../../plans/desktop-automatic-file-naming-research-2026-12-11.md)；逻辑项目组织、独立资料身份和物理去重并存，不重排磁盘。日期／时区及坐标依据见[技术附件 §2](../../plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md#2-数据表达与准确输入约束)。复用现有 SQLite、业务 StoragePort、单写者事务、回执和会话历史，无新依赖／属性平台。

a1 技术决定已按用户附条件接受路径记入 [ADR-0178](../../../adr/0178-fieldwork-single-item-metadata-and-lifecycle.md)，f2 精稿已定稿，a2 生产格式待核准。a1 精确 SQL 已在真实 schema 隔离运行，不是旧项目迁移脚本；a2 累计 SQL 未执行。a1 实施与验收进度见 tasks.md。

### 并片后的复用边界

[语言档案实践](../../plans/desktop-fieldwork-rights-research-2026-12-13.md)中 lameta 分开记录人物证明和场次条件。采用这种分工，保留协议原文，具体拦截只针对本软件正在交付的材料。[正字法调研](../../plans/desktop-orthography-standards-research-2026-12-13.md)区分文字代码与书写方案，转换器还需规则测试和文本位置映射。两份调研中的扩展建议受[范围审查](requirements.md#范围审查)约束。

- 复用 [projectLanguages](../../../../src/db/desktop/projectLanguages.ts) 的项目角色和语言 ID。每个节点独立登记，父节点可空且必须在本项目内，禁止自指和环路。父子关系独立于角色，兼任双角色仍只显示一个节点。方言／土语文本列表不能作为引用依据。子节点登记时确定归属，禁止直接删除仍有子节点的条目。
- 优先复用 languages、language_display_names、language_aliases。简称用 short 别名。人口、活力、代际传承和识字率的多期模型见 §23.4。已有研究资料说明暂用备注，不另建文献库。自定义字段沿用现有语言记录的值，跨对象类型化定义仍归切片 3。实施前逐字段核对读写、清空和重开，不能仅凭存在列判定已交付。
- [当前索引](../../../../src/db/desktop/schema.ts#L191)允许 ISO 重复，非空 Glottocode 唯一。ISO 只用于查询候选，目录读写入口仍须按 §47 的 1.1 对齐。正字法仍属具体节点。不同方案可同文字代码。只写可见字段，保留未编辑的专业配置。
- a2 资料语言引用按资料与语言去重，方案可空，校验属于所选语言。资料仍引用或层级要求保留的节点不得移除最后一个项目角色。项目角色只预填新稿，已有稿件保留自己的角色和绑定，禁止删除仍被层、文稿、资料、回收项或有效历史持有的方案。更改默认值不改既有文本或显式绑定。
- 维持现有原件保护、证明定位和引用校验。新增许可授权、发布分享及相关限制按 §26 后移。
- 下表与技术附件的四张关系表只覆盖并片前的集合。并片新增关系见 §8，生产 DDL 待验证，不把旧探针计作新增关系证据。

### 基础转换的读取与提交

复用 [转换桥工具](../../../../src/utils/orthographyBridges.ts) 的 table-map 与样例数据形状。旧工具直接读取数组的首个命中行为不符合 §10。样例、预览、提交共用最长匹配函数，转换按输出重建范围。规则和样例在项目中独立于文稿保存，生成时记录当次方案标识、规则内容指纹及来源修订，无需维护永久版本库。

提交前重新核对来源正文、语言范围、绑定及规则，过期返回重新预览。复用 [建层逻辑](../../../../src/db/desktop/layers.ts) 的来源草稿检查与默认方案一致性校验。一次业务操作、一个外层事务完成建文字层、关联宿主、写各段新正文及范围、来源记录、历史与回执，拒绝先建空层再逐段发请求。项目重开后结果不依赖原规则继续存在。

## 2. 两步存储与字段归属

| 对象／数据 | a1 | a2 |
| --- | --- | --- |
| 项目 | 标题单 und、说明；现有语言／custom 同事务 | 不加项目采集表 |
| 文稿 | 标题、说明、语言与 custom；只读创建时间和来源名称 | 参与者／多角色、体裁／关键词 |
| 资料 | 独有采集日期、时刻、时区、估计、地点与坐标；保留来源／许可／访问 | 实际语言、名单、体裁和关键词 |
| 持久增量 | project／manuscripts.description，单 fieldwork_metadata 表及约束／修订触发器 | 类别列＋terms／term_links／participants／participant_roles 四表及关系触发器 |

[ADR-0184](../../../adr/0184-manuscript-creation-time-and-asset-capture.md) 局部替代田野篇双宿主设计。文稿创建写入 manuscripts.created_at；metadataSnapshot.readMetadata 读取只读 createdAt 和来源资料 ID／显示名，不写入 patch、可编辑指纹或重放写集。

原始双宿主设计见[附件 §3.1／§3.2](../../plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md#31-两步格式增量与读写入口)，旧隔离 SQL 见 §9.4＋§9.5，不能照搬。各片按实际 DDL 登记开发版本；不提前创建第二步空表／列。a1 采集行只关联资料，可空坐标成对、有限及范围约束在 DB；Unicode 空白、完整 capture JSON、时区能力由 C/I 补齐。

## 3. a1 真实调用链与改动落点

| 链路 | 复用及必改点 |
| --- | --- |
| 项目／文稿保存 | controller→client→desktopCall→operationContract→projectMetadata→metadataSnapshot→readMetadata；校验原文标题／新字段、文稿生命周期，语言／custom 一次事务不拆 RPC |
| 资料保存 | asset controller→client→desktopCall→projectAssetOperations.patch→资产快照读回；扩展采集纯写助手，保留原文件可用性与回执／历史外壳 |
| 所有创建／导入 | title 校验独立于 configuredName；项目／稿件创建只写 und，语言／正字法／层名称仍保留原合同；旧多键新请求明确拒绝 |
| 显示／查询 | controller 读写、dashboardTitle、metadata／资产读回、历史和交换均适配；旧网页 pickTextTitle／pickProjectTitle 不全局改变，桌面不能依赖其 locale／trim |
| 完整性与包 | projectIntegrity／projectExchange.keepRow／projectExchangePayload／包头格式与 freeze 同片适配，未知新表默认全保留不可接受 |

具体输入及读回在[附件 §5.7](../../plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md#57-a1-单项生产合同补充待正式审阅非已实现-api)：项目仅单项，文稿／资料新增必需 lifecycle 基线。公开请求只含业务字段，不暴露表名／事务回调。a1 沿既有单项入口，不增加 fieldwork.updateMany。

## 4. a1 事务、修订与回执

请求白名单／纯值校验→按原 operationId 查回执→事务内查活动态、revision／generation→合成最终值及差异→写主字段／采集行→读回最终状态→同事务回执及候选历史→提交后发布历史。SQL 内不 await，任何异常必须向外抛。

文稿 description 加入回收态 UPDATE 守卫；采集表仅面向资料，业务入口检查活动态。辅助表 INSERT／实际 UPDATE／DELETE 触发器递增宿主 revision，程序主字段更新也可增号；令牌严格单调但不要求 +1。读取最终值写回执及历史，不能按旧值推算。上限失败整事务回滚。原意图相同的已提交重试先返回旧回执，不被新 revision 拒绝；UI 再读当前值，避免旧结果盖掉后改。

规范化后无差异不建 metadata 空行、不改 updated_at、不增历史；允许一个 no-op 回执。原有采集行清空可保留 ID。复合日期子字段动作按实际当前值合成，range=false 不暗清非空结束值；准确规则和错误路径见附件 §2／§5.2。

## 5. a1 历史与生命周期

metadata 扩展说明，仅资产扩展采集快照及 metadata 行身份，不加 fieldworkBatch。指纹不含源投影／渲染标签；空行存在不当用户内容差异。undo／redo 全量前检、写辅助行、读最终修订再更新 expected；首次行创建撤销后可删、redo 原身份重建，冲突整步拒绝。

真实接线清单见[附件 §5.8](../../plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md#58-a1-既有历史载荷适配清单)：write／read snapshot、replay、fingerprint、retarget 必须同时覆盖。工作区已接入两类单项历史，定向回归见 projectMetadata.test.ts 和 projectAssetOperations.test.ts。既有资产 file hold 保持，软删保留采集行，永久清除通过外键 ON DELETE CASCADE 同事务清除采集行。

用户已接受会话历史边界；P11 提交／发布之间 SIGKILL 后数据及回执保留，撤销历史可丢，安全重试不补造历史。实验证据见附件 §10；不新增持久历史服务。

## 6. a1 交换及受控恢复

全量包包含唯一新表，单稿说明按 selected manuscriptIds、采集行只按 scope.assetIds 过滤；不带无关宿主。完整性使用同源 C/I 校验，不把 SQLite CHECK 当读入校验。表／列集、SQL digest 及格式 ADR 随增量同步登记，旧包／旧库拒绝且不改原字节。

新增触发器使“先插最终 revision 的宿主，再插辅助行”错误增号，最大值会溢出。受控新目录安装应将宿主 revision 暂存 0，全部辅助行后恢复 payload 原 revision／updated_at，再校验发布；仅新库构建可用，不给活动项目编辑开放。实际 projectExchangePayload 的阶段化落点、删除态延后及失败路径见附件 §11；SQL 模型验证不代表包链已通。

## 7. a2 保留设计与依赖

附件 §5 的关系、动作、临时身份与共享历史按 §47 收窄。角色复用已有项目词项，体裁与关键词无预设。仅允许删除无引用、无历史持有的自定义词项。独立管理延后。

## 8. a2 数据库增量与复用清单

本节至 §12 是并入 3b 后的分片施工合同，a2a、a2b、a2c 的接受范围及实施条件分别见 §16、§20、§22 及 §27，覆盖附件中只按五表估算的部分。以下新增列、关系和操作均为拟议变更。a1 继续按 ADR-0178 执行。a2a、a2b、a2c 各自审阅增量、登记开发版本并验重开，不对旧库就地改写。

### 8.1 旧版能力如何落到桌面

| 已有实现 | 采用范围 | 必改处与验证 |
| --- | --- | --- |
| [旧语言页](../../../../src/pages/LanguageMetadataWorkspacePage.tsx)、[自定义值](../../../../src/pages/LanguageMetadataWorkspaceCustomFieldValueField.tsx) | 沿用字段分组、枚举与输入示例 | 桌面页按 ID 读取节点，不挂旧路由、目录服务或网页持久化。逐项填值、清空、折叠重开 |
| [旧正字法页](../../../../src/pages/OrthographyManagerPage.tsx)、[字符变体](../../../../src/services/projectCharacterVariantStore.ts) | 借用字符录入、配置及变体样例 | 不跨项目读取旧存储。变体归所选方案，先验证在该方案字符检索中的等价匹配，不改变正文和词典匹配 |
| [旧转换桥](../../../../src/components/OrthographyBridgeManager.tsx)、[规则工具](../../../../src/utils/orthographyBridges.ts) | 复用单表、方向、样例及纯函数用例 | 不接顺序正则、脚本执行或整页工作台。桌面主进程重算，验证范围和写入 |
| [项目语言](../../../../src/db/desktop/projectLanguages.ts)、[层语言](../../../../src/db/desktop/layerLanguages.ts) | 保留角色、语言 ID、层默认和方案组合外键 | 项目创建、属性、层编辑、选择器、导入均改用节点 ID。旧身份列按 §8.3 退出。关闭 flag 时旧入口也按 ID 读写，不支持的编辑只读 |
| [人物字段](../../../../src/db/desktop/speakerFields.ts)、[资料写入](../../../../src/db/desktop/projectAssetOperations.ts) | 保留逐字段修订、实名、化名、访问字段、资料分享开关 | 同意状态、证明与资料用途分别校验。保留既有文件可用性、媒体绑定及生命周期检查 |

### 8.2 新格式的键和约束

一库一项目。下表 ID 沿用宿主非空文本主键，除标明可空外必填。关联表禁止悬空，反查列建索引。所有新增修订为从 0 开始的非负安全整数，实际改变才增加，到上限拒绝整笔。直接 SQL 也须受 FK、唯一性、类型、范围和回收态保护。跨表业务规则在写入和导入完整性检查复用同一校验。

| 表与键 | 列和检查 | 写入与删除 |
| --- | --- | --- |
| languages | 新增 parent_id 可空自引用、索引及 catalog_revision。禁止自指，新增时用递归祖先检查拒绝环。languages_iso6393 改普通部分索引，Glottocode 保持唯一 | 先写父后写子，父须是本项目在用节点。角色仍存 project_languages，双角色共用一个语言节点，在 project_languages 中按角色分别占一行，各自保存默认方案。移除最后角色前检查子树和引用，不随移除角色物理删目录历史 |
| orthographies、orthography_bridges | 分别在 a2a、a2c 加 revision。字符清单用 exemplar_characters_json，字体、排序、规范化沿各自 JSON 列，变体等价组用 catalog_metadata_json.variantGroups，拒绝空项、同字符跨组。规则仅写 rules_json 与 sample_cases_json | source、target 必须不同且同属选中语言。默认方案仍按现有角色绑定。删除先查项目、稿、层、资料、桥两端和历史持有，不能靠清空 FK 强删 |
| fieldwork_asset_languages | 主键 (asset_id,language_id)，分别引用 project_assets、languages。可空 orthography_id 与 language_id 复合引用 orthographies | 仅允许项目在用节点，音频和视频拒绝写方案。无选择为零行，关系变化推进资料修订 |
| fieldwork_project_members、fieldwork_project_roles | 前者以 speaker_id 引用 speakers 为主键。后者主键 (speaker_id,role_id)，引用成员，沿附件 participant_roles 的 kind='role' 复合外键 | 与资料／文稿名单共用人物和角色词项，允许零角色。移出项目成员名单不删人物及材料角色 |
| speakers | 沿用 consent_status，目标值 NULL 未确认、granted、refused、withdrawn。新增可空 consent_date、consent_method、consent_note 和项目内唯一匿名编号 anonymous_code 和独立证明修订 evidence_revision（非负安全整数，默认 0）。日期按有效公历日，方式为非空文本 | 原 restricted、anonymous 不代表同意。受限沿 access_rights，匿名展示沿化名／编号。同步更新 SpeakerConsent、创建、字段补丁、字典、修订键、导入校验和历史快照。新编号由主进程分配，重试、恢复不重算 |
| speaker_consent_evidence | 主键 (speaker_id,asset_id) 分别引用人物与资料。original_sha256 绑定原件，见 §18.2。start_ms、end_ms 同空或均为安全整数且 0 ≤ 起点 < 终点 ≤ 已知原件时长 | 仅口述音视频可定位，未知时长只关联整件。引用变动推进人物证明修订。回收、清除、替换原件先查反向引用。解除最后一份提示复核，不推断同意或撤回 |
| project_assets | 已有 cloud_processing、sharing_allowed 和 access_text，敏感类别见 asset_sensitivity | 本轮保持原有读写保护。名单与批量编辑不写这些字段 |
| layers | 新增可空 conversion_source_json，限定对象，含生成时来源层 ID、来源内容摘要、各方向方案与桥 ID、规则摘要、目标配置摘要及生成时间 | 属于当次来源说明，无活动外键，不把源层设为父层，不用 bridge_id 建持续依赖。源内容、规则以后变更或删除不改变结果。历史中的 ID 不作跨项目实时跳转 |

**a2a 语系字段修订（2026-12-14）**　目标桌面格式使用 languages.family，可空非空文本。现行 schema 的 genus 在旧中文工作区承担语系含义。新格式仅使用 family，读写参数、校验、历史与库列集一起核对，不双写 genus。外部 WALS genus 不映射到 family。旧格式仍按版本规则拒绝，不在打开时自动迁移。空值与既有详细路径保持原义，项目父子关系独立。

**人口与使用**　同一语言 ID 下展示两类数据。使用人口、语言活力、代际传承、识字率共用页签，各自按 §23.4 保存。使用领域、官方地位、列为官方语言的国家或地区、记录程度只更新节点的 domains_json、official_status、countries_official_json、documentation_level。只提交本组修改并核对节点修订，刷新后保留项目草稿。已有研究资料说明继续复用语言备注。两类数据各自撤销，不能互相覆盖。

字段读写逐组对照 [schema](../../../../src/db/desktop/schema.ts)。名称与简称依 §1，分类用 family（语系）、subfamily（语族）、branch（语支）、classification_path。现有 countries_json、administrative_divisions_json 与单对 latitude／longitude 不能表达逐处对应。a2a 按 §28 保存分布地点。countries_official_json 和 macroarea 保留独立语义。原单值列作为值域对照，正式多期记录见 §23.4。人口用 speaker_count_l1／l2、speaker_trend，活力用 endangerment_level、aes_status、egids、intergenerational_transmission。社会语言信息用 domains_json、official_status、literacy_rate，记录及书写用 documentation_level、writing_systems_json。来源年份见 §1。枚举沿库约束，人口为非负整数，0 与未知分开，识字率按百分数 0–100。a2a 多期记录对识字率加可空数值 CHECK（integer／real 且 0–100），年份加可空整数 CHECK（1–9999）。主进程和包校验同步拒绝字符串、非有限值、越界及小数年份，禁止依赖 SQLite 隐式转换。更新 JSON 只合并明确提交的键，清空可空标量用 null、清空集合用 []，不得用界面默认值覆盖未展示的键。

### 8.3 各片格式验收条件

**a2a 目录和引用。** 新格式移除 layers.dialect、vernacular、variety_role 及其联合 CHECK，保留 project_languages 角色关系，移除该表与 languages 的 dialects_json、vernaculars_json。人物 speakers.dialect 仍是个人描述。以 language_id 为唯一绑定身份，祖先不自动取得角色。移除 [projectIntegrity](../../../../src/db/desktop/projectIntegrity.ts) 的旧列表成员和 JSON 元素检查，替换为逐节点检查双角色至少其一、父节点有效、无环、稿件角色属于项目、层成员属于稿件可选集合、方案归属正确。建库和导入均验。清退 layerVarietyRename 对文本的级联、layerMetadata 变体补丁、metadataSnapshot 旧键、项目建改与层表单、历史回放及包列集中的旧身份。旧请求拒绝，旧格式沿既有规则拒绝，不按字符串迁移。[catalog](../../../../src/db/desktop/catalog.ts) 的 findLanguage 不得按 ISO 返回唯一身份，显式新建即分配新 ID。此片交付节点、方案修订与资料语言。§11.3 映射按 §29 留到对应阶段。

**桥引用从 a2a 起保护。** 保留 layers.bridge_id 为用户在层属性中选择的默认出站转换桥，只用于预选。沿 [layerLanguages](../../../../src/db/desktop/layerLanguages.ts) 按既有预选兼容规则检查 active 或 NULL 与来源方案等于层默认方案。改默认时需显式清除或换为匹配桥。删除、停用、改源前反查活动层、回收层和历史持有，有引用拒绝并列出。生成层一律 bridge_id=NULL，来源摘要不是活动引用。导入先映射两端再映射桥和层，重验外键。

**a2b 人物与材料。** 本轮交付独立名单、多角色、词项及批量编辑。保留既有身份、证明、原件持有、来源切换、许可清理和备份恢复保护。新规则按 §26 后移。

**a2c 转换。** 此时才加桥 revision、转换来源列及生成操作。新增规则和追溯信息单独做本地读回。a2a／b 继续按既有桥列集校验。每片未通过本片的历史、完整性和重开验证，不作为后续依赖片的验收基线。

## 9. 业务操作与并发

沿 [client](../../../../src/db/desktop/client.ts) → [operationContract](../../../../src/db/desktop/operationContract.ts) 校验 → [desktopCall](../../../../src/db/desktop/desktopCall.ts) 分派 → 业务写入。下表是拟议操作语义，沿现有操作扩展时不另开同义接口。会话确定项目，拒绝多余键、跨项目引用和客户端指定物理路径。

| 调用 | 请求与成功结果 | 必须拒绝或重新读取 |
| --- | --- | --- |
| 材料单项保存与同类批量 | 资料、文稿继续使用各自单项入口。第三批 A 只为同类批量增加读写能力，见附件 §5、本文 §47。人物和词项返回引用 ID 与修订 | 带入预览不写，加入草稿时复核来源，保存时复核文稿和关联身份。冲突整笔拒绝，换源不更新已有名单。禁止复制采集事实、同意与分享权限 |
| catalog.read／saveLanguage | 先读树摘要，按 ID 读详情。写入 id 或临时身份、预期节点修订、角色与字段 patch。创建子节点时校验所选语言归属并返回新 ID、修订 | 角色变化同时核 project.metadata_revision。子页只改节点不覆盖父页未提交字段 |
| catalog.saveOrthography／saveBridge | 带所属节点、方案或桥 ID、预期修订、两端基线和变更字段。删除为明确动作，返回引用阻断项或提交结果 | 方案失配、目标消失、重复空规则、无效样例拒绝。草稿可保存未通过的样例，正式使用要求 active 且全部样例通过 |
| 人物创建／字段更新 | 沿 speakerFields 同一次提交校验变化字段及证明集合基线，证据含资料 ID、修订、生命周期和可选定位。返回实际人物 ID、编号及字段修订 | 不接受旧枚举代填同意。证明目标失效、编号冲突、人物后改均不部分落库 |
| conversion.preview／commit | 输入文稿、输入文字层、语段来源层、每个待转语言的桥、目标层名及 §27 的必填字段草稿。预览返回差异、未匹配位置、阻断项、字段缺项和基线摘要。提交带原选择、已核对的字段输入、摘要与 operationId，返回 layerId、实际语段数和提交回执 | 不接受渲染端生成的正文。未保存源草稿先处理。源、绑定、规则、样例或目标配置变化后重新预览 |

所有写入依次核对会话与写权限、解析冻结请求、用 [editReceipts](../../../../src/db/desktop/editReceipts.ts) 查同号同意图，命中先返回历史回执再刷新，不重复做已失效的预检。新请求在单写事务内重读生命周期、修订和引用，校验全部目标，再写依赖、业务值、修订和回执。校验或写入失败回滚。无变化不增版本或历史。只在提交成功后发布列表失效通知。未知结果按原号查证，禁止换号重发。目录标签变化刷新显示，实际变更与父草稿重叠时保留草稿、标出冲突，禁止直接替换预期修订。

## 10. 转换与历史

1. [ADR-0197](../../../adr/0197-orthography-shared-units.md) 允许从时间对齐的原始文本转写层、已有正字法转写文字层发起整层转换。其他层不作为输入。按输入层取文字、语言范围和方案，按宿主取语段 ID、时间、顺序和会话人。绑定字体沿用层覆盖优先和系统回退，排序限字符清单，变体限方案内检索，规范化仅用于显式转换输出。
2. 调用 [textLanguageRanges](../../../../src/db/desktop/textLanguageRanges.ts) 解析隐式默认与显式范围。未选语言原样保留，按源层内每种语言绑定的正字法选择规则，已选语言的所有范围都用同一目标方案。pending、缺规则、歧义或未绑定阻止该次生成。预览按语段列出全部阻断项，任一阻断时整层零写入。原始范围先按字素建立 UTF-16 边界映射，范围输入与规则左侧均以 NFC 比较，拒绝规范化后同键异值，等值去重。仅从字素边界开始和结束匹配，最长匹配、同长按表序、一次扫描，从原始切片保留未命中字符并提示。NFC 比较不写回。先按范围生成，只有显式指定输出规范化才对选中范围的整个结果应用（含未命中部分），再按 UTF-16 输出长度重算区间，拼接后复核字素边界，空结果不合法或跨界组合时返回具体语段。
3. 整次零命中且规范化未改变正文时不建层。预览和提交共用算法，提交按 §27 复核依赖，新增非默认正字法转写层和各段文字。不创建语段、不复制人物、依赖层、录音、分析图、待定证据或文字级笔记、确信度与形式标记。一次操作失败不留半层。
4. [sessionHistory](../../../../src/db/desktop/sessionHistory.ts) 与 [sessionEdit](../../../../src/db/desktop/sessionEdit.ts) 同步扩展。目录和人物维护归项目，转换归文稿，跨宿主沿附件 fieldworkBatch 共享一帧。目录帧含节点、别名、角色及关系差集，证明帧持有原件，转换一步只记录新增层、关联、层字段、正文、范围与来源，按 §27 保护共享语段。覆盖正反重放、fingerprint、retarget、共享帧清除及文件持有。撤销新建前查新增引用、目标修订、回收状态与后改，任一失败整步不动。重做使用原输出，不按最新规则重算。撤销恢复业务值但修订单调推进。重开仅保证数据和回执，沿 P11 不恢复会话栈。

## 11. 外发、交换与恢复

### 11.1 只在解语能执行的边界检查

| 入口 | 允许条件与失败行为 |
| --- | --- |
| 内部整理／本地模型 | 未确认可内部处理，遵守明确内部限制。[recordings.transcribe 分派](../../../../src/db/desktop/desktopCall.ts) 调用 [transcribeWavClip](../../../../src/desktop/projectTranscription.ts) 的本地模型，不消费云端开关 |
| 分享、云端处理 | 现有入口沿用已有检查。新规则留到切片 6，见 §26 |
| 完整备份与恢复 | 不套外发过滤，保留完整关系、证明与受限资料，按照现有缺失原件及代理规则报告。不得将普通分享请求降级为备份来绕过检查 |

本轮按 §46 核实现有行为，保持匿名映射、原件保护及备份完整性。下节历史提案中的新增外发规则不纳入当前实施。

### 11.2 包内容由用途确定

[projectExchange](../../../../src/db/desktop/projectExchange.ts) 的 exportDesktopJym 已区分 exchange／backup，但两者都从 snapshot 取表。exportDesktopJyt 同样使用整库快照。单稿走 manuscriptExchangeTables／filterManuscripts，视频另有 VIDEO_MANUSCRIPT_TABLES 和人物二次过滤。以下是早期提案，涉及新增授权判断和内容排除的部分已后移。原提案覆盖整项目外发、普通单稿和视频单稿，不能仅改某一个导出按钮。

1. 在一致快照内以允许的宿主为根，先过滤资料和文稿，再取 fieldwork_metadata、参与者、角色和词项。视频人物集合现只从 units 和 layer_lane_locks 推导，须补名单独有的人物。单稿不带无关项目成员、其他稿件、无关词项或证明。引用到受限必需来源的稿件整体阻止，不能去掉来源标志后输出。
2. 收集稿件、资料、层、人物引用的语言 ID 及必要祖先、角色、所用方案和必需桥端点。无关分支不带出。转换来源仅保留获准的生成说明，不反向拉入来源正文。外发人物仅保留可公开显示值与必要关系，剔除实名对应、地址、原始备注、同意证明及敏感扩展。导入后不得沿用发送方的分享或云端许可，外发投影重置为关闭／未确认。若必填字段与安全投影冲突则阻止，不能补造授权。
3. 从过滤后的关系重新计算媒体、附件、源文件、代理和清单。核查同一字节由其他链接、笔记、词项或相对路径重新带出的情形，冲突或无法安全过滤即停止。JYT 不新增媒体字节，JYM 只按最终清单取文件。发出前再验授权基线，失败清理暂存，不发布残包。
4. [projectExchangePayload](../../../../src/db/desktop/projectExchangePayload.ts) 更新精确列集、依赖顺序和完整性检查。完整恢复与空目录打开按原 ID，只有 1d-6g 向已有项目合并先建源 ID→新 ID 表，覆盖父子、人物、角色、资料、语言、层与范围引用。不得按同名或 ISO 合并。Glottocode 冲突按 §11.3 预映射，禁止静默覆盖。先父节点、方案、角色与宿主，再名单、证明和层内数据，保留既有层默认循环外键处理。辅助写入后恢复最终修订及回收态，检查外键、成环、范围、证明和字节清单，再发布新目录。失败保留原包与原项目。

### 11.3 单稿导入映射

a2a 定义只读映射输入与决策，禁止向已有项目提交。以下预览界面、目标项目写入、回执及编号重分配由 [1d-6g](../desktop-fieldwork-exchange-closure/design.md#41-跨项目单稿合并)实现。空目录安装继续拒绝非空目标。

导入预览按包内节点 ID 返回同 Glottocode 候选的路径、名称、角色、差异和目标修订。用户可明确复用已有节点（保留目标字段、父级和既有默认值），或另建无 Glottocode 节点（明确确认清空该码，预览列出损失），也可取消。缺少必要角色、形成环路或方案不匹配时先解决，不覆盖目标。已有节点的子节点按映射后的父 ID 新建。ISO 和名称只提示，不推断相等。

提交增加 languageMap（源 ID→useExisting 加目标 ID 与修订，或 create／createWithoutGlottocode）、包摘要及目标目录基线。未决项、重复映射造成角色或绑定折叠、包变化、编号占用均须重新预览，事务零部分写入。映射覆盖角色、父级、方案、桥、资料、稿件、层、人物语言、正文范围和证据。人物按包内身份去重后在目标项目新建，一律按目标编号分配器生成新号，不按姓名、化名或来源编号合并。来源编号不写入公开映射表。结果随原回执返回 ID 对应关系，重试不重复建人。整库恢复和空目录独立打开保留包内编号及 ID，禁止套用跨项目合并的重编号。

## 12. 验收矩阵和交付次序

以下均为待执行场景。a1／f1 沿附件 §9–14 验单项与来源。a2a／f2a 验目录与引用，a2b／f2b 验人物、名单、词项与批量，a2c／f2c 验转换。各项随写入一并接通历史及本地重开。M7 留待交换阶段，g 负责跨项目合并并做综合回归。

| 编号 | 真实入口和操作 | 正例与必须失败的变体 |
| --- | --- | --- |
| M1 | 项目页建同父同名同 ISO 双节点、无编码子节点、两种角色，保存全部专业组，登记子节点后撤销重做并重开 | 层、稿、资料仍指原 ID，人口 0 不变未知，来源年份分开。成环、最后角色仍被引用、旧移动请求不写入 |
| M2 | 项目草稿改标题，子页创建方案，返回取消。用音频和视频分别保存材料 | 标题未改，方案保留，双角色默认互不覆盖，字体、排序、变体及规范化效果归 M5、M6。音频和视频写方案、跨节点错绑及删除被引用项均失败 |
| M3 | 转写稿信息带入来源参与者，同人双角色，换源后批量编辑两篇转写稿，另按 §47 验资料语言追加与方案保留 | 不复制日期或授权，来源只读刷新。一个宿主回收或修订过期，全批零改动、无孤立人物，撤销重做均一帧 |
| M4（后移） | 许可授权及发布分享 | 切片 6 重新设计验收范围，不阻塞 1d-6 |
| M5 | sh→ʃ、s→z、a→b、b→c，两个语言范围交界，含未匹配符号、组合字素和非 BMP 字符 | 同范围 sha 得 ʃb，分界 s 和 h 不合并，未选语言原样保留，UTF-16 边界有效。pending、过期和写到一半抛错均无新层 |
| M6 | 转换后断响应，原号重试，再撤销重做、校订文字、修改规则、关闭重开 | 仅一个新文字层。重做按原结果，原语段、原文及后改受保护。同号换意图拒绝。另用新操作同目标再生成，层名不同且旧稿不变，人物统计不增 |
| M7（本轮不执行） | 同项目分别出完整备份、普通交换、单稿及视频单稿，解包核行和文件，再向空目录恢复 | 名单独有人物保留，对外分享不带证明，完整备份保留证明。无关节点、敏感路径及复用字节不泄露。篡改父 ID、角色类型或证明引用时拒绝安装 |
| M8 | Electron 从工作区进项目再返回，弹窗改稿，切换来源，模拟迟到响应与提交未知 | 两种语言、亮暗、窄窗和键盘操作保留焦点与草稿。旧响应不回写，flag 关闭仍保护新值。失败时可定位字段与安全重试 |

## 13. 成熟度、flag 与验证

2026-12-13 联合审阅稿，参见 [f1 §4.1](../desktop-fieldwork-metadata-panels/design.md#41-a1f1-联合审阅稿)。首轮 33 项、补充 25 项、既有回归 57 项、回收态 17 项及三平台 P04 分见附件 §9／§10／§12／§13.1。ADR 已接受，单项已在 #781 联合验收。

对照最初基线 `3fd5a57c0` 与 1d-5 合入后的主线，复核以下差异。

- 1d-5 合入后以 97e64bbf4 的 48／2 为基线，合入版本 49／3。资料表只按 asset_id 过滤。恢复先暂存资料修订为 0，插入采集行后回填已验证的原修订，最后恢复回收态。
- `useDesktopMetadataController.ts` 提交原文字符串，`desktopAssetFormDraft.ts` 保留显示名原文。验收用含首尾空格与分解字符的名称，从创建／导入到单项编辑、列表、历史、重开及包恢复逐字比较。只改说明也不得改名。项目请求沿 §5.7 不传 generation，读回为 null，文稿和资料必带各自基线。
- 复核主线 97e64bbf4，`operationContract.ts` 三个更新入口均已由 keep 改为 undoable。按 [ADR-0183](../../../adr/0183-desktop-write-history-coverage.md) 对接登记与回放门禁。分别测试只改说明、只改资料采集、与既有字段同改，断言一次提交仅一步，跳回任一子写失败整步回滚。软删再恢复后旧草稿即使内容相同也因 generation 失效。无变化与同号重发不得多记一步。
- 已存合法但不可解析的时区沿读取规则保留。只改地点或日期时不能要求重选时区；显式设置新标识才做运行时能力检查。撤销、恢复和来源展示不得将不可解析值降为未知。用例区分省略、显式清空、替换、非法载荷四条路径。

项目信息页签随 `desktopFieldworkPanelsEnabled` 开放。`desktopFieldworkPanelsEnabled` 启用全部单项面板及项目页，现行默认开，见 `featureFlags.ts`。不新增第二套字段模型。flag 只控制新 UI 开放，不能关闭格式检查／数据校验或让旧表单写回多键标题；关闭态的既有 controller 也须同片适配。

生产验证顺序：主进程输入／事务负例→真实单项保存与历史→JYM／JYT 独立恢复→flag 两态与 f1 Electron／中英文。a1 与 f1 联合退出，不以领域测试独立宣称用户功能交付；详见 tasks。

## UI 精稿对照

- 候选 51 采用现有[面板规格](../desktop-fieldwork-metadata-panels/design.md#ui-精稿对照)的会话人操作（帧 106、117）和既有语段记录、拆分与合并对话框。菜单沿用 ContextMenu，人物多选暴露勾选与混合状态。标注导入沿用表单选择控件。此次只调整受影响的入口，桌面复验范围见 [§46](#46-候选-51-生产联合切换)。

- 设计状态：现行
- 设计依据：a1 数据层沿用 [f1 项目信息页](../desktop-fieldwork-metadata-panels/design.md#ui-精稿对照) 的七页签定稿 Pixso 351:1193 与补充状态 364:24074。
- 运行证据：基线 97e64bbf4，项目行编辑入口经 Electron 验证中英文名称和说明、重开读回。命令与范围见 f1 任务。其他面板未验收。
- 变更与授权：按已定稿的项目顶部页签外观接入说明，说明不参与目录命名。a2 留待联合验收后推进。
- 组件与变量：沿用 f1 的 DesktopTabs 和 FormField，色彩沿用 --text-primary 和 --border-subtle。
- 清退与引用：数据层不另设入口。关闭页签开关保留旧弹窗，格式 49 仍拒绝旧库。
- 结案：只记录项目说明对应的界面，资料与转写稿信息不据此视为定稿。

> §14–22 为 2026-12-13 既有技术审查记录。文中分支、修复、版本和命令均按当日隔离环境理解，探针取自本地提交 a51c99719。主线差异与实施限制见 §23。

## 14. a2a 独立审查与隔离验证（2026-12-13）

**首轮结论为暂不冻结，最新设计决定见 §16。** 审查基线为 f3b8c750e 和本工作区并片草案。使用 Node 24.11.1、better-sqlite3 13.2.0、SQLite 3.54.1。未读取个人项目。以下区分可重复的候选 DDL 检查、一次性生产入口复现及待实施修订。

### 可重复的候选数据库实验

在仓库根目录执行 `sh scripts/probe-1d6a2b-review.sh language`。隔离脚本（`probe-1d6a2a-language.mjs`） 从现有完整 schema 字符串派生临时建库 SQL，仅在新建临时目录写入，关闭、重新打开后清理。未叠加未落地的 a1，也没有修改生产格式号。脚本成功表示下列正例和反例均按预期重现。

| 检查 | 观察与结论 |
| --- | --- |
| 身份与层级 | 三个同 ISO 节点、同一节点双角色可写。Glottocode 重复、自指、缺父、祖先成环和直接删父均拒绝。非法父子关系整笔回滚，旧修订重试影响零行，登记子节点重开后仍引用原 ID |
| 恢复顺序 | 开启延迟外键时先子后父可提交，包内两节点互指被递归触发器拦截，回滚无残留。递归用 UNION 去重。不能在逐行插入触发器内强制父角色已就位，角色要在整个事务写完、提交前验证 |
| 数值边界 | 识字率 0、100、空值及两类年份 1、9999、空值通过，越界、非数字文本和小数年份被拒。数字字符串 '2024' 被 SQLite 转为整数，因此必须在 RPC 和包解码时检查原始类型 |
| 资料和方案 | 重复资料语言、错配语言与方案、删除被引用方案或桥均失败。回滚反例后关闭重开，资料、层和桥读回一致，foreign_key_check 为空，integrity_check 为 ok |
| 外键不足的反例 | 已绑定桥改为 deprecated、回收层所用桥改源、移除仍被稿件及资料使用的语言最后一个项目角色，三次写入均通过外键检查。逐例回滚。候选 DDL 不能单独保证业务有效 |

### 生产入口复现和修订

临时 Vitest 使用真实桌面配置夹具、临时文件目录和内存库，三组断言通过后已清理。断言包含预期失败，未把现有实现当作新功能验收。以下入口及预期可用于实施时写正式回归。

1. **P0 目录身份。** 以下为早期探针记录，当前入口差异及验收以 §47 的 1.1 为准。当时 [ensureProjectLanguage](../../../../src/db/desktop/catalog.ts) 对两个不同名称、同 ISO 的创建请求返回同一 ID。候选删列库上该入口报缺 dialects_json，[业务完整性](../../../../src/db/desktop/projectIntegrity.ts) 报缺 vernaculars_json。新建必须用显式意图与新 ID，选择既有节点必须传 ID，编码查询只列候选。检查 [新建时临时 ID 解析](../../../../src/db/desktop/projectLanguages.ts)、[历史快照](../../../../src/db/desktop/metadataSnapshot.ts)及 §8.3 的全部旧读写，不能用补空列掩盖遗漏。保留项目和文稿各至少一种对象语言及工作语言，另验每个在用节点至少一个项目角色。
2. **P0 单稿范围。** 在现有桌面项目登记一条未绑定到所选稿件的语言。通过 exportDesktopManuscriptJyt 输出、importDesktopJyt 安装到空目录并只读重开，该语言仍存在。现有 [keepRow](../../../../src/db/desktop/projectExchange.ts) 未单独限定语言表，兜底放行；新增资料语言表也不可依赖兜底。a2a 必须从选中稿、有效资料、角色、层、正文范围及证据、人物和保留的其他业务引用求所需语言集合，再闭合祖先、方案及桥。同步裁切项目角色、别名、显示名、历史、扩展字段及资料语言。未能闭合则拒绝输出。验证无关分支消失、祖先和默认方案仍在且可恢复。
3. **P0 安装与合并是两个入口。** [Electron 打开包](../../../../electron/main.ts) 调 openDesktopManuscriptPackage，installPackage 拒绝非空目录。实测向已有项目导入 JYT 被拒且未执行映射。保留此保护。§11.3 的目标项目映射需要新增独立的导入预览和提交操作，不能直接放宽安装检查。空目录独立打开保持包内 ID，不重分配。a2a 先验证隔离目标的 ID 映射与回滚；跨项目真正提交仍须覆盖文件暂存、身份重分配、活动项目写锁、冲突重检、回执及撤销，未验证不得宣称单稿合并已交付。
4. **P0 恢复与桥。** [insertProjectPayload](../../../../src/db/desktop/projectExchangePayload.ts) 开启延迟外键，忽略自表排序依赖。合法倒序父子样例在旧完整性查询处失败，事务回滚。仅在隔离副本中把两处旧变体检查替换为节点角色存在检查，倒序样例恢复后父 ID 正确且外键无错，角色缺失包整笔回滚。这个替换尚未覆盖全部业务规则。正式实现需复用提交前校验，检查所有在用及回收层的默认方案与桥来源、状态、桥端点，以及稿件角色和资料归属。改桥时反向检查所有层，重放与包恢复不能绕过。关系和角色允许事务内暂时缺失，事务结束前必须闭合。

### 首轮未覆盖（后续增量见 §15）

未验证 a1 叠加建库、安装包驱动、完整候选 JYM／JYT 往返、真实跨项目合并、改动后的历史及界面。旧库 JYT 读回仅证实当前路径。Glottocode 碰撞仅测了唯一性拒绝，尚未完成目标映射。开发环境的类型检查与既有回归不计入本片冻结证据。

## 15. 四项阻断的补充合同及隔离证据

用户确认跨项目合并由 [1d-6g](../desktop-fieldwork-exchange-closure/design.md#41-跨项目单稿合并)承接。§14 记录首次复现，本节记录后续补验。用 Node 24.11.1 在仓库根运行 `sh scripts/probe-1d6a2b-review.sh language`，前半验证基础 DDL，后半调用合同探针（`probe-1d6a2a-contract.mjs`）。仅在自动清理的目录使用两个临时 SQLite 文件。结果为候选规则可行，未改生产读写。

### P0-1 身份解析

目录写入入口必须显式区分 create、select、update。create 接草稿键与名称、可选编码、父级及角色，用新 ID 写入并返回草稿映射。select 只接已存在 ID，update 接 ID、基线与 patch。查询标准码返回列表，禁止取首条替代选择。临时身份只在同一意图内解析一次，重试沿原回执。旧方言键在反序列化时拒绝。目录、角色和宿主更改必须同一事务校验。

实测五个同 ISO 候选可分别返回，按 ID 读到指定父级，明确新建第六个同码节点与同名无编码节点均保留，重复主键被拒。旧字段混入恢复行被拒。未替代正式 catalog、旧请求 IPC、历史快照与 flag 两态验证。

### P0-2 单稿投影和独立恢复

普通单稿与视频单稿都须显式求选中宿主引用集合。先裁资料、文稿及层，再取语言成员、正文及证据、人物和保留的扩展引用，再向上闭合父节点。保留选中节点必要项目角色与默认方案、引用桥的两端，过滤别名、名称、历史及无关方案。表白名单和行过滤均要更新，未知依赖拒绝，不能回退到全目录。恢复时媒体→合格资料→文稿须按序写入，延迟外键并不延迟 manuscripts_source_insert。其余依赖沿 §11 校验。完整备份不做单稿裁切。

隔离夹具含两稿、七个节点。投影一稿保留四节点（含纯祖先及仅由资料引用的无编码节点）、五条角色、两条资料语言、一条桥及两端方案。未选分支、无关别名及同节点未用方案排除。行集 JSON 往返、倒序父子插入、关闭后只读重开均通过。字符串年份、停用桥、缺角色、旧列和成环五份异常行集全部回滚。尚未测试压缩包、文件字节、视频白名单、正文证据、人物和扩展值的完整投影。

### P0-3 安装与合并分离

空目录独立安装保留包内 ID，非空目标继续拒绝。a2a 仅预演输入节点和目标候选到决策表的转换，不占号、不改目标。实测同 Glottocode 未选择、目标修订过期、缺父拒绝；取消无写入；复用保留目标原名，子级改指目标 ID；清码另建仅清新节点编码，子级指向临时新 ID；同 ISO 不折叠，重复预演一致。预演采用内存目标样本，不证明提交幂等。角色差异处置、实际合并 UI、包摘要、锁与回执、文件恢复及整步撤销按 g 验收。

### P0-4 提交前完整性

**历史预演。** 下列稿件角色必须匹配项目的假设已由 2026-12-16 取消项目语言角色决定（1fb4e8ea7）替代。项目默认角色与稿件已存角色独立，删除节点及撤销登记仍校验全部引用。

统一时点为写完全部关系后、事务提交前。普通写入、历史重放、恢复和未来合并均必须走同一业务校验。失败整笔撤销，不能先发成功回执或只移除出错行。项目及文稿至少各有对象和工作角色，每个在用节点至少具备一个项目角色。稿件角色必须匹配项目，层成员必须在稿件中。桥引用须包含回收层，校验有效状态、来源等于层默认方案、两端不同且属于同节点。历史持有另在删除前检查。

对照 §14 外键放行的反例，新增事务末检查后，停用桥、回收层改错桥来源、撤掉资料独占节点角色、撤掉稿件节点最后角色、破坏层与稿件成员关系、移除稿件仍用的工作角色均整笔失败，回读与写前相同。事务内暂删并恢复合法角色可提交。正式历史栈和全量数据库性能仍需独立验证。

## 16. a2a 冻结前复审（2026-12-13）

**复审结论：a2a 技术设计已接受，待正式实施。** 用户确认收口 §8–12 中的目录与引用合同及 §15–16 的补充修订。生产格式未冻结，未分配版本号。实际 a1 增量、正式接口、历史、交换和桌面验证转入[实施验收](tasks.md#a2a-实施与退出)，跨项目合并归 1d-6g。 本节更新 §14–15 未覆盖项的证据，不将探针实现算作生产接线。初审基线 f3b8c750e。复审转到包含 1d-5 的 main 6578b2f22，按该版 rememberHistoryFrame 的要求将候选变化存入 edit.undo，在独立验证分支重跑。测试创建的候选包仅在临时目录内使用，不能交给正式版。

### 16.1 实验边界与复现

复现历史实验需在完整克隆中运行，Git 须能读取 036569ad7 和 dba107f86。以下各节的复现命令统一使用这一历史基线。入口仅接受固定套件名，将 `tests/fieldwork-probes` 的夹具和历史源码复制到临时目录运行，退出时清理。各节原始计数对应当时的实验版本。复现结果仅说明历史候选的行为，当前生产格式及交换行为仍须使用主线测试验收。

建库探针（`probe-1d6a2a-language.mjs`） 读取 [a1 附件](../../plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md) §9.4 和 §9.5 原始 SQL，叠加当前 schema 派生的 a2a 变更。生产仓库尚无正式 a1 建库增量。用 独立 Vitest 配置（`probe-1d6a2a.vitest.mjs`） 仅在本次模块加载时替换 schema，接入 候选适配（`probe-1d6a2a-adapter.mjs`）。旧变体校验、恢复修订顺序、单稿选择、视频白名单及新历史分支有替换，其他实际打包、安装、打开、回执与栈调度沿用现有代码。默认套件不加载该配置。

在仓库根执行，使用带 TypeScript 类型剥离支持的 Node 22.23 或 24 和 PATH 中的 FFmpeg。第一条包含 P04 日期时区（`probe-1d6a2a-capture.mjs`） 与数据库守卫，第二条运行 归档和历史夹具（`probe-1d6a2a-roundtrip.mjs`）。两条均需实际执行。

```sh
sh scripts/probe-1d6a2b-review.sh language
sh scripts/probe-1d6a2b-review.sh a2a
```

第二条分别设置环境变量 JIEYU_PROBE_CONTROL=revision 和 JIEYU_PROBE_CONTROL=video 重跑，断言原恢复顺序失败及视频白名单覆盖范围。§16.5 的历史提交在视频对照组丢四表，§16.4 独立修复后的本地脚本要求保留两张语言表，仍排除两张候选田野表。对照成功表示复现缺口，不等于正常组成功。三组须分开记录。所有数据库、媒体及压缩包在临时目录内创建，结束清理。

### 16.2 结果及必须带入实现的修订

| 复审项 | 实测 | 实施与退出时验证 |
| --- | --- | --- |
| a1 与 a2a 联合 | 说明列、单 und 标题、采集宿主、双坐标、回收态、辅助行推进修订与同码语言、方案、资料关联、递归树约束可共存。错误标题、单边坐标、回收文稿修改均拒绝。P04 覆盖日期精度、公历闰日、仅时刻、部分未知范围、DST 重叠、偏移、未知时区读写差异及规范 JSON | 最终 CREATE 形式及 schema 摘要、正式 RPC、完整生命周期与冲突校验仍依赖 a1 落地。此前的仅 a2a 数值探针不能替代 |
| 五种压缩包 | 整项目 JYT、备份 JYM、单稿 JYT、视频仅标注 JYT、视频原件 JYM 实际压缩解包，安装到空目录，关库再开。逐一读回位置、日期精度、坐标、修订上限、语言、复核证据、人物化名、人物和方案扩展值。单稿排除无关节点、人物和方案值。两种 JYM 的生成 MP4 原件逐字节相同，三种 JYT 不含媒体。非空目录拒绝、非规范采集 JSON 拒绝、篡改成环 JYM 失败且无目标数据库或视频残留 | 仍需正式过滤和安装实现回归。此处不覆盖视频代理回退、所有扩展引用类型、权限、安全脱敏或真实播放 |
| 历史与引用 | 复用 withHistoryTransaction、rememberHistoryFrame、historyHoldsIds、replaySessionHistory、withEditReceipt。候选节点移父测试回执插入失败时数据与栈同时回滚、原号重试不重复、两次移动的连续撤销重做、后改阻断且无失败回执、undo／redo 持有及清栈解除。前轮 FK 和桥保护反例保留 | probeNode 是隔离分支，连续两帧基线调整在夹具中。正式 SessionEdit 联合类型、跨范围持有、非相邻帧、批量及真实删除入口仍须验收，不能仅凭 historyHoldsIds 返回 true 宣称删除按钮已受控 |
| 实际驱动 | 同一 macOS arm64 设备，仓库 Node 22.23.3 与 24.11.1 加载 better-sqlite3 13.2.0／SQLite 3.54.1。另用已安装解语 1.1.0 的 Electron 44.10.0（Node 24.22.1）以 RunAsNode 运行，显式加载该包内 better-sqlite3 13.0.3／SQLite 3.53.4。三个运行时的正常组与两组对照均符合预期 | 已安装包非当前源码构建，未运行桌面界面。三平台开发驱动见 §16.5，未验证 Windows 和 Linux 安装包 |

**恢复修订。** 去掉暂存适配，文稿 metadata_revision 已在安全整数上限时，插入采集行触发递增并拒绝安装。正式恢复仅在隔离新库内校验包中最终修订，暂置宿主修订为 0，插入全部关系后回填准确值，再恢复回收态、验业务和外键。不得在活动项目绕过修订保护。

**视频白名单。** 沿用旧白名单时，fieldwork_metadata、fieldwork_asset_languages、unit_text_language_ranges、unit_text_language_evidence 均为空。四表须先纳入白名单，再按最终作用域过滤。方案和桥的扩展值也要保留实际目标，禁止一律丢弃或带入无关值。现有字段在未加载候选配置的主线也会丢失，见 §16.4。

**历史重放。** 顺序移动同一节点时，恢复旧业务值也会推进修订。只在确认下一帧针对同一节点、父级相符、修订链连续时调整可重放基线。外部后改或断链必须拒绝。临时适配只验证相邻同节点情形，正式实现还需覆盖夹杂其他操作的栈。

### 16.3 运行时证据

macOS 已安装包以 ELECTRON_RUN_AS_NODE=1 运行包内 Contents/MacOS/解语，将 JIEYU_PROBE_SQLITE 指向同包 Contents/Resources/app.asar.unpacked/node_modules/better-sqlite3。进程报告 SQLite 3.53.4，darwin-arm64.node SHA-256 为 98e0e8acd01c632fe5615243e1296af0372826f8783b18fc31c506f73c47459c。仓库对应二进制 SHA-256 为 c45fd39d66a36bb4683a78ec6395429af0c4f0ebbbeea64ffc36c3a2380a3e03。版本及哈希均不同，不能互代。跨平台验收应保留提交、操作系统、Node、ICU、tzdata、实际原生模块与 SQLite 版本，区分安装包驱动和 CI 开发驱动。

### 16.4 主线视频导出丢行复现

在 6578b2f22 的临时源码副本中直接运行交换服务，未替换 schema、白名单或完整性检查。用 openConfiguredFixture 创建有分享许可的合成 MP4 文稿，正文 ab，区间 [0,1) 标 pending，证据原文 ab。分别导出到独立包、导入空目录、关库重开后查询。

| 导出入口 | unit_texts | unit_text_language_ranges | unit_text_language_evidence |
| --- | ---: | ---: | ---: |
| exportDesktopManuscriptJyt 单稿 | 1 | 1 | 1 |
| exportDesktopVideoManuscript annotations | 1 | 0 | 0 |
| exportDesktopVideoManuscript original | 1 | 0 | 0 |

源库与三份恢复库均通过 assertProjectBusinessIntegrity。两张表一起被过滤后，没有悬空外键，完整性检查无法发现原本应有的行。现有视频测试验证媒体、许可和正文，未比较范围及证据。生产修复须从 [视频选表](../../../../src/db/desktop/projectExchange.ts) 纳入这两张表，按所选正文和范围过滤并保留证据依赖，恢复后逐字段比对且排除未选文稿。此复现仅涉及合成数据，复现时未改产品代码，未验证代理视频。

**独立修复（本地）**。在现有视频白名单加入两张语言表，复用 filterManuscripts 按 text_id、range_id 过滤。[回归测试](../../../../src/db/desktop/projectExchange.test.ts) 修复前原件包读回范围为空，修复后 annotations、original、proxy 三包均保留已确认范围、待复核范围及完整来源证据，且不含未选稿件的证据。普通单稿及其他交换回归通过。macOS Electron 的 ProRes 代理导出和重开流程通过，语言字段逐项比对由数据库回归覆盖。已丢失证据的旧包无法由该改动补回。

### 16.5 同提交三平台复核

[Actions 49074195575](https://github.com/Abe-Junwei/Jieyu/actions/runs/49074195575) 对验证分支 codex/a2a-freeze-probe-1213 的 d4ec4e2e75a53ad7b9196bb75481c7613a85acaf 执行专用矩阵，仅含六个探针文件与临时工作流。原桌面 smoke 和 UI 流程未执行。下载三个按提交和平台命名的 report.log 核对，均为 Node 22.23.5、ICU 78.3、tzdata 2026e、默认 UTC、better-sqlite3 13.2.0、SQLite 3.54.1。

| 运行 | P04 | 联合建库 | 正常组归档耗时 | 正常／revision／video 各组归档及历史 |
| --- | --- | --- | --- | --- |
| [Linux x64](https://github.com/Abe-Junwei/Jieyu/actions/runs/49074195575/job/150954425240) | 77/77 | 通过 | 10.176 s | 各 2/2 |
| [macOS arm64](https://github.com/Abe-Junwei/Jieyu/actions/runs/49074195575/job/150954425061) | 77/77 | 通过 | 4.748 s | 各 2/2 |
| [Windows x64](https://github.com/Abe-Junwei/Jieyu/actions/runs/49074195575/job/150954425259) | 77/77 | 通过 | 63.735 s | 各 2/2 |

各报告中以 P04 pass 开头的行按原顺序统一 LF 后 SHA-256 均为 4365537d171970faac8e6eafd411d1a9393bebde7fe007a5d1f988659d99a214。关闭三平台 P04 隔离验证项。范围限于本组输入和实际运行时。

[首轮](https://github.com/Abe-Junwei/Jieyu/actions/runs/49073853667) Windows 归档用例耗时 35.547 s，超过 30 s 上限。[中间轮](https://github.com/Abe-Junwei/Jieyu/actions/runs/49074136883) 被新提交替代取消。最终仅将五包合计用例限时调至 120 s，保留断言。未设置产品性能基准。最终提交在 §16.3 的三个本机运行时也各通过 77 项和全部三组。独立分支本机类型检查和 8 文件 156 项既有回归另行通过，不计入新合同验收。

## 17. a2b 独立技术审查

2026-12-13，基线 a6747ef50。以下为首轮历史记录，视频修复及后续验证见 §18。沿用 §8.3、§11 和 M3／M4。首轮待补合同的最终处理见 §20。审查仅使用合成数据。

### 17.1 视频分享实测

在 [视频交换回归](../../../../src/db/desktop/projectExchange.test.ts) 的临时副本中，给选中语段绑定一个有合成姓名、化名、地址、备注的人物，consent_status 为 NULL，access_rights 为 confidential。原件和代理开启资料分享，仅标注关闭资料分享。调用实际导出，解压检查 data/project.json，再分别导入空目录、重开并比较整行 speakers。三包均保留上述四个身份字段及原同意、访问状态。未发送文件，未使用个人项目。

[视频 IPC](../../../../electron/videoExchangeIpc.ts) 调用 [exportDesktopVideoManuscript](../../../../src/db/desktop/projectExchange.ts)。videoManuscriptTables 只按语段和泳道引用筛人物行，未裁字段。annotations 在媒体许可检查之前直接打包，original／proxy 的检查针对资料和链接。现有回归能检出未选稿件混入及语言证据丢失，不能检出选中人物的多余字段。语言范围修复只改变两张语言表的选取。

**P0** 普通分享先核对人物限制，再生成允许公开的字段。用上述样本验证未确认或撤回时零输出，另用明确允许的样本验证包内匿名标识可用、实名对应及地址备注不在包中。另查 [语言复核证据](../../../../src/db/desktop/textLanguageRanges.ts) 的 sourceBody，它可能保留已替换原文。若包含被排除内容且无法保留合法证据，阻止分享，禁止静默丢弃复核信息。完整备份仍须无损。

### 17.2 实施前需要写清的合同

| 优先级 | 代码核查 | 待补规则与验证 |
| --- | --- | --- |
| P0 交换用途 | [普通交换](../../../../src/db/desktop/exchangeCommands.ts) 和 [每日备份](../../../../src/db/desktop/dailyBackup.ts) 都调用 exportDesktopJym。当前 purpose 影响不可用媒体处理，二者均从 snapshot 读取全表 | 明确整项目、单稿、视频、备份及恢复入口的可信用途。不能按扩展名决定授权。普通交换不携带可复用许可，完整备份恢复原值，验证文件和清单无旁路 |
| P0 证明与原件 | [资料导入](../../../../src/db/desktop/projectAssetImport.ts) 可在原 asset_id 上变更底层文件。只按资料 ID 引用不足以证明仍指原录音 | 列全替换、提升为媒体、回收、清除和历史重放路径。区分同字节转存和换源，绑定内容身份和修订，旧定位不可自动转移。核对同源副本、代理与关联文本，专用裁剪仍另审 |
| P0 来源与发送 | [建稿](../../../../src/db/desktop/manuscripts.ts)、[绑定及解绑](../../../../src/db/desktop/manuscriptMedia.ts)、[对齐与回放](../../../../src/db/desktop/manuscriptSourceAlignment.ts) 均能改变来源。仅查 asset_id 无法证明直接创作 | 逐条定义 direct_text 和 cloud_processing 的变更及撤销前提。普通导入、换源再解绑、旧预览后撤回、重试和后台继续均验零发送 |
| P1 人物与批量 | [人物枚举](../../../../src/db/desktop/speakers.ts) 仍用 granted／restricted／anonymous， [字段写入](../../../../src/db/desktop/speakerFields.ts) 逐字段查修订，[资料写入](../../../../src/db/desktop/projectAssetOperations.ts) 独立查 metadata_revision | 补齐编号分配及重试、证明集合与人物字段的冲突基线，区分匿名展示与同意状态。批量拒绝提权，任一宿主过期不能留下新人物、编号、回执或半帧历史 |

**发送路径初查。** [录音转写](../../../../src/db/desktop/desktopCall.ts) 走 transcribeWavClip 的本地路径。[主进程](../../../../electron/main.ts) 的 skeleton:start-request 经 runOutboundRequest 发起 GET，查到的 startRequest 调用为冒烟流程，未见该调用带项目正文。不能据此认定所有桌面助手、模型、重试或后台路径已完成审查。仍需从实际桌面入口逐条追踪到发送端，并用网络替身验证。此次未执行云端请求或候选授权探针。

## 18. a2b 剩余阻断项合同与隔离验证

2026-12-13，复核基线 `codex/1d4-preflight` 的 `dba107f86`。本节补充 §8、§11，记录冻结前的候选规则及验证。交换用途以 §19 为准，最终接受范围见 §20。

### 18.1 交换与恢复的用途边界

下表是将来对外分享及私有恢复的约束。常规 JYT／JYM 导入导出尚未交付。底层快照、单稿裁切及安装函数本身不定义产品用途，现状见 [§19](#19-普通-jytjym-独立审查)。

§17.1 的视频人物字段泄露已由 dba107f86 单独修复。该提交重建包内人物引用，未加入 a2b 授权判断。另在无候选改写的临时回归中，给选中人物写合成地址，给该稿写含标记的测试回执。分别执行 exportDesktopManuscriptJyt、exportDesktopJyt、exportDesktopJym（exchange），解包并导入空目录重开，三者都读回地址和回执内容。由此确认当前保真交换包有携带私密字段的能力。测试未外发，未检查用户文件。

| 主进程入口 | 写出及接收合同 |
| --- | --- |
| [普通交换命令](../../../../src/db/desktop/exchangeCommands.ts) 未来用于对外分享时，以及视频仅标注、原件、代理分享 | 由分享入口固定用途。先算本次可交付集合，再按允许字段生成包。仅标注也检查关联来源与人物。不能安全投影则拒绝生成，禁止改走全量快照 |
| 每日备份及显式完整备份 | 只在本地备份入口保真，保留许可、证明原件与定位、身份对应、回执。代理不能代替证明原件。缺件明确报告，禁止将缺件备份标为可完整恢复 |
| 未来的分享包接收与显式恢复 | 从分享入口调用 openDesktopManuscriptPackage 或普通导入时固定为普通接收，共用 importDesktopJym 时由主进程传入可信上下文。拒绝夹带证明、回执、可复用授权或直接创作标记的普通包。仅独立恢复入口可还原原值。文件名、扩展名、包内声明或渲染进程传值均不得升级用途 |

对外分享包仅带交付所需的人物，含未发言的名单成员。新建包内人物 ID，显示为 S1、S2 等，重写语段、泳道、名单与角色外键，仅带引用到的词项。禁带原编号、姓名、原化名、联系信息、限制备注、证明、聊天、历史与回执。人物同意重置为 NULL，证明修订归零，资料 sharing_allowed=0，资料与文稿 cloud_processing=unknown，direct_text=0。跨项目对应与合并留给 1d-6g。

逐项检查清单、文件路径、附件、代理、字幕、正文及语言复核 sourceBody。若被排除原文仍可从证据恢复，拒绝该交付，保留本地复核证据。预览列出排除项，确认后集合变化即失效。写临时目标并在发布前复验，失败清理，不留下半包。普通包投影和接收端校验均须独立成立。

### 18.2 证明原件与生命周期

- speaker_consent_evidence 以 (speaker_id, asset_id) 为主键，外键禁止悬空，original_sha256 为 64 位小写十六进制，分别索引 asset_id 与摘要。start_ms、end_ms 均空表示整件。定位仅限已知时长口述音视频，检查原始 JSON 安全整数及 0 ≤ start_ms < end_ms ≤ floor(duration × 1000)，入库前拒绝数字字符串。
- 事务先比较人物 ID、涉及字段修订、evidence_revision 及资料 ID、metadata_revision、lifecycle_generation 和原件实测摘要。任一不符整笔冲突。证明集合实际增删改推进人物 evidence_revision，安全整数从 0 起，溢出回滚。重复写同值不增号。撤销、重做继续推进修订。
- 候选要求用户明确确认资料的 consent 敏感类别，可与关联同事务设置。引用中禁止清除此类别，解除末份提示复核且保留类别，不能自动改变同意。类别纠错须单独复核原件及衍生物，批量不得解除保护。同摘要副本、录音附件及有来源链的代理、节选和对应文本一并检查。摘要无法识别转码，来源不明阻止交付。同源访谈在专用裁剪另审并交付前整件阻止。
- 导入替换、提升为媒体、回收、清除和历史回放都先查反向引用。转存须复核字节相同且定位仍合法。换字节须先显式解除，禁止沿用定位。[清除入口](../../../../src/db/desktop/projectAssetPurge.ts) 还须检查 assetHasUsage、assetFilePinned、sessionHeldAssetId、assetFileHeld，覆盖全部会话撤销与重做栈及过期文件清扫。
- 实测解除后通用 historyHoldsIds 可命中探针帧，sessionHeldAssetId 对该新类型返回 false。holdAssetFile 只在租约存续期间有效。生产必须补历史类型的资料 ID 与文件引用分派，并实测清栈前后清除行为。
- 恢复到空目录的暂存库，先验证包字段类型，宿主与证明修订临时置零，装载关系，再回填包中合法修订及回收态。校验外键、原件字节、定位和敏感类别后安装。候选对字节做了重开后比对，正式安装前的文件检查仍待接入。

### 18.3 来源和发送检查

直接新建纯文本文稿才可置 direct_text=1，默认许可 unknown。仅无直接或关联资料且标记为 1 时允许显式设置文稿许可。普通导入、绑定、换源、来源对齐改变及解绑均置 0／unknown。撤销须核对本地不可变快照、当前来源及链接、修订与生命周期完全匹配才可还原先前状态，冲突零写入。恢复许可也不恢复旧预览。

早期外发探针曾按用途、来源、人物与证明修订校验预览，结果仅作历史记录。新增规则的归属见 §26。

| 本次桌面入口核查 | 发送端与证据 |
| --- | --- |
| oralControllerApi → recordings.transcribe → desktopCall → projectTranscription.transcribeWavClip | [modelHost](../../../../src/desktop/modelHost.ts) 只接受 HTTP 回环地址，解析结果须全为回环，固定 /health、/transcribe，拒绝重定向。真实 runModelTranscribe 对非回环目标在 fetch 前拒绝 |
| useDesktopModelCandidatesController → preload → desktop:transcribe-project → transcribeProject | 同一本地模型边界。源码存在，默认渲染产物未见该控制器。不得将此路径当作云端上传成功证据 |
| index.html → main.desktop.tsx → DesktopApp | 本次 Vite 内存构建输出 501 个项目 src 模块，ai 下仅 featureFlags.ts，未见助手运行时或云转写服务。媒体、波形、VAD 和静态目录读取未见项目上传。skeleton:start-request 仅查到冒烟 GET 调用 |
| 候选云发送替身 | 允许时一次调用，撤回后三次尝试均零调用。未发送真实网络请求。实施基线须重新清点主进程、预加载、渲染、后台和重试入口，任何可发项目内容的路径未接检查即禁用，5b 承接新增入口 |

### 18.4 身份、批量与历史

anonymous_code 项目内非空唯一且不可改，由主进程事务内分配，探针采用 randomUUID。禁止按姓名合并。相同操作与摘要重试返回原 ID 和编号，摘要冲突拒绝；重做复用同一身份，编号被占用则整帧冲突。匿名展示不等于同意。

每批只处理同一项目的转写稿或同一项目的资料。读取、保存和历史重放均按本批唯一类型校验。先核对全部宿主的 metadata_revision、lifecycle_generation、回收态及涉及人物修订，再验证词项身份、角色 kind 和名单归属。按允许字段合并，禁止隐藏提权、修改编号或混入敏感授权。用一次 withHistoryTransaction 包住 withEditReceipt 和全部写入，项目及相关文稿共用一帧。任一失败不留人物、回执、关系或半帧。回放需全部作用域栈顶与修订匹配。探针调用 requireHistoryFrame 和 moveHistoryFrame 手动回放，未接正式 sessionEdit。

### 18.5 可复验范围

隔离配置（`probe-1d6a2b.vitest.mjs`） 复用 a1／a2a 候选及附件集合 SQL，仅在 Vite 内存变换中注入。用途检查（`probe-1d6a2b-policy.mjs`） 和 14 项验证（`probe-1d6a2b-checks.mjs`） 使用临时项目及合成字节。仓库根目录运行

```sh
sh scripts/probe-1d6a2b-review.sh a2b
```

本机 macOS arm64 上 Node 24.11.1、22.23.3（SQLite 3.54.1）及已安装解语 1.1.0 的 Electron 44.10.0（以 Node 24.22.1 模式加载随包 better-sqlite3，SQLite 3.53.4）各 14/14。覆盖证明冲突与定位、篡改拒装及清理、备份恢复、三种视频包重开、同源副本与附件、纯文本换源撤销、重试撤回、编号、集合和批量历史。现有 11 个测试文件 125 项及 typecheck 仅作基线回归。

候选视频只验单稿单媒体，调用内部选表、打包和实际导入重开。未验证全部普通 JYT／JYM 投影、伪造用途接收、任意 sourceBody 和衍生文件闭包。未跑真实音视频解码、裁剪、桌面 UI 或其他操作系统。正式实施须对齐最新 1d-5 历史基线，再走 f2b 退出验收。

## 19. 普通 JYT／JYM 独立审查

2026-12-13，dba107f86。普通导入导出尚未交付。本次只验证现有底层行为，修正 §18.1 一度把三个底层命令一律视作分享入口的假设。依据 [ADR-0046 第 2、6 条](../../../adr/0046-desktop-sqlite-project-folder.md) 与 [视频副本决策](../../../adr/0179-video-proxy-backup-and-sharing.md)，交换格式、内容范围和使用目的分别判断。

| 核查范围 | 当前代码能说明什么 |
| --- | --- |
| [导出面板](../../../../src/pages/DesktopExchangePanel.tsx) → client → operationContract → [命令](../../../../src/db/desktop/exchangeCommands.ts) | 面板只在 src/test/LegacyProjectReadHarness.tsx 装配。旧网页菜单和底层命令不代表正式桌面入口。exchange.importFile 调用 foreignImport，不能据此推断 JYT／JYM 合并已实现 |
| [最近项目](../../../../src/pages/DesktopRecentProjectsPage.tsx) → useDesktopRecentProjectsController → preload → [desktop:open-exchange-copy](../../../../electron/main.ts) | “打开交换包”受默认关闭的 desktopVideoAnnotationEnabled 控制。选择文件及目标目录后安装并打开独立副本，不合并当前项目 |
| [快照与安装](../../../../src/db/desktop/projectExchange.ts) | JYT 省略媒体字节。单稿 filterManuscripts 按关联裁切，keepRow 对未匹配的行默认保留，非 assets 类的选中稿回执也会保留。整项目 JYT 和 JYM 均读 snapshot。JYM 的 backup 参数影响原件缺失时的代理处理，未定义人物字段投影 |
| [每日备份](../../../../src/db/desktop/dailyBackup.ts) → restoreDailyBackup → importDesktopJym | 私有恢复保真。isCurrentDesktopBackup 校验格式、内容结构及可选项目 ID，不证明来源。普通打开与恢复底层均走 installPackage，不能凭安装成功授予外发权限 |

### 19.1 现状对照

六项探针（`probe-1d6a2b-exchange.mjs`） 使用独立配置，不加载候选表或改写生产模块。合成两稿、一份媒体、受限人物及未参与人物，写入旧文本证据和测试回执。经操作合同、一次性路径授权和真实命令写盘，解包后从文件打开到新目录，用 openProject 重查。

| 输出 | 文稿数 | 媒体字节 | 选中人物地址、未参与人物、回执、证据旧文本、媒体相对路径 |
| --- | ---: | --- | --- |
| 单稿 JYT | 1 | 无 | 均保留 |
| 整项目 JYT | 2 | 无 | 均保留 |
| 交换 JYM | 2 | 有 | 均保留 |

三条命令均拒绝额外 purpose 参数、跨会话及重复消费路径授权。相同项目的普通 JYM 能通过当前备份格式检查，每日备份也能由打开副本函数读回。真实每日恢复保留原值。错项目恢复、改后缀冒充另一格式、非空目标均被拒绝。以上为合成夹具现状对照，不把保留私密字段固化为未来分享的预期。

```sh
sh scripts/probe-1d6a2b-review.sh a2b-exchange
```

本机 Node 24.11.1 通过 6/6。未操作真实项目、界面或网络。没有验证尚未实现的分享投影、合并或接收策略。

### 19.2 对 a2b 的影响

- 本片随格式增量维护快照、单稿引用完整性和私有备份恢复。对已接通的对外分享路径执行 §11、§18 的授权与字段检查。不能将单稿裁切或去掉媒体视作匿名化。
- 普通导入导出进入施工时再按入口明确交付目的。若用于对外分享，按 §18.1 验证写出与接收两侧，特别复测表中五类内容。保真恢复不得复用分享过滤。当前不新增用途选择器、不默认新增项目迁移模式，也不改变包格式。
- 普通导入导出整套界面和未来入口验收不作为 a2b 技术设计冻结条件。跨项目合并仍归 1d-6g。

## 20. a2b 冻结前复审

2026-12-13，用户确认 **a2b 技术设计已接受，待正式实施**。接受 §8–12 中属于 a2b 的合同及 §18–20 的补充，以 §19 的交换范围和 §20.1 的复审结论为准。生产格式未冻结，未分配版本号。正式实施与 f2b 联合验收见[任务清单](tasks.md#a2b-实施与退出)。

### 20.1 复审后的施工合同

| 对象 | 写入、冲突与恢复 |
| --- | --- |
| 项目成员、角色 | 成员主键 speaker_id，项目角色主键 (speaker_id, role_id)，角色必须引用成员和 kind=role 的词项，反向索引 (role_id, speaker_id)。项目为单项目库，成员与角色的实际增删改推进 project.metadata_revision。项目成员不自动进入资料或文稿名单，反向亦然。删除成员先删项目角色，不删除人物或材料角色 |
| 名单与带入 | 已按 §23.2 修订。建稿不带入，转写稿信息按当前来源选择性合入人物及角色，随文稿保存。同类批量沿 §18.4 |
| 编号与修订 | 新人物由主进程生成 randomUUID，anonymous_code 在项目内精确唯一且不可修改，导入先拒绝非字符串、全空白和 NUL。重试查原回执，同名不合并。新同意字段分别维护字段修订，证明集合单独使用 evidence_revision。项目、资料、文稿、人物的修订互不代替。重放增加修订，不回填历史旧号。无变化不增号，达到安全整数上限全笔回滚 |
| 证明与文件 | 按 §18.2 绑定资料和字节摘要。关联须显式确认 consent 类别，解除不清类别、不改变人物同意。证明定位仅限已核实的口述音视频。无可核实时长的附件、来源文件只验整件。纠错、换源及清除前复查引用、仍在使用的同源副本与历史保留，禁止清除唯一保护标记后让其余副本自动取得外发许可 |
| 用途与预览 | 当时探针加入泳道人物，后续范围留待切片 6 审阅。关联资料的词条链接沿用 additional_restriction 检查，纳入链接 ID、目标和 revision。未核对限制、待对齐、直接创作身份与来源矛盾时拒绝。撤回再允许、限制改后清空均须重新预览。普通导入不能恢复直接创作身份 |
| 回放与持有 | 人物及证明用项目栈，共同修改文稿时共享对应文稿栈。仅因文稿引用某人物不为该稿创建编辑帧。记录变更前后资料 ID、文件种类及 ID、摘要、定位和修订基线。所有会话 undo／redo 同时保护资料与文件。重放仅调整能证明连续的相邻基线，独立后改一律阻断。使用 1d-5 的 jumpHistory、withHistoryTransaction 与单一 historyJump 回执，第 N 步失败全部回滚。按 interruptHistory 传播共享帧中断，清扫前再次检查剩余持有 |
| 备份与恢复 | 仅由受信恢复入口还原授权。完整 JYM 对每份证明按 media_id、file_id 或 source_file_id 取实际字节，写包前、认定可恢复时、安装前核摘要。缺原件即使有代理也不能生成完整备份或覆盖已有良好备份。非证明媒体沿现有代理规则。恢复先校验原始标志、编号、修订和定位类型，再零修订装载关系并回填项目、资料、文稿、证明修订，最后恢复回收态与完整性检查 |

整项目 JYT 底层快照可保留关系但无原件字节，不表示证明可用或可对外分享。单稿格式探针只保留所选宿主的名单、角色、词项、人物及必要语言，剔除项目名单与证明，重置同意和用途许可。此处验证引用完整性，未实现完整隐私投影。普通导入导出、跨项目合并及专用证明裁剪分别按 §19、1d-6g 和 §11.1 执行。

### 20.2 隔离验证与证据边界

复审脚本（`probe-1d6a2b-review.sh`） 在临时目录展开当日核实的远端 main 036569ad7 的 src，以本地 dba107f86 的 projectExchange.ts 和 speakers.ts 覆盖对应文件，包含两项既有视频修复。复用 Vite 候选配置（`probe-1d6a2b.vitest.mjs`）、检查逻辑（`probe-1d6a2b-policy.mjs`） 和 测试（`probe-1d6a2b-checks.mjs`）。运行后删除临时副本，不切换分支。仓库根目录执行

```sh
sh scripts/probe-1d6a2b-review.sh
```

本机 macOS arm64 下 Node 24.11.1 和 22.23.3（SQLite 3.54.1）、已安装解语 Electron 的 Node 24.22.1 模式（SQLite 3.53.4）分别 **27/27**。脚本可通过 JIEYU_PROBE_NODE 指定可执行文件，Electron 另设 ELECTRON_RUN_AS_NODE=1 和 JIEYU_PROBE_SQLITE 指向随包原生模块。共 27 个不同场景，含 §18 的 14 项。直接运行 §18 的当前分支命令不含两项 1d-5 专项。

| 新增 | 观察结果 |
| --- | --- |
| 项目名单、单稿、建稿复制 | 整项目 JYT 与每日恢复保留项目角色和修订，非法角色被拒。单稿恢复保留未发言参与者，排除无关角色及证明，外键检查为空。建稿旧基线失败，按新基线只复制一人双角色，改来源后仍能从备份独立读回 |
| 真实 1d-5 调度与候选证明分支 | 两位人物各一帧，第二步过期返回 stale、safeSteps=1，第一步写入、修订、共享栈和回执全部回滚。恢复测试基线后两步撤销、重做各一条回执。另一会话清除预览返回 held，中断共享帧后解除。用候选 proofUnlink 接入 sessionEdit，未执行实际文件删除 |
| 证明与恢复负例 | 媒体、附件、来源文件均读回实测字节。拒绝无时长文件定位、缺件、摘要不符、字符串标志／修订、空白编号、引用中清类别及修订溢出。证明原件损坏且可用代理存在时，同日备份失败，旧备份逐字节不变且可重开 |
| 发送前检查 | 旧探针中仅泳道引用的撤回人物、待对齐来源与词条附加限制均阻断。清除限制后旧确认仍失效。网络测试使用替身 |

这轮同时复核当前工作分支 8 个文件 105 项既有回归及 §19 独立对照，不计入 27 项。未跑 Windows／Linux、正式 Electron 界面、真实音视频解码或真实云端发送。

**生产冻结前还须验证** 正式字段与修订键、所有操作注册和回执重试、同一人物连续多帧及交错编辑的重放基线、跨会话各文件类型的持有与实际清除、备份恢复的受信入口和文件落盘失败、最新可达发送路径。候选建稿和批量使用合成请求，未验证生产 RPC。上述项目随 a2b 实施验收，不转交 1d-6g 补齐。

## 21. a2c 正字法转换独立技术审查

2026-12-13。按 [ADR-0186](../../../adr/0186-basic-orthography-conversion.md) 审查单步表格转换。首轮候选验证通过，后续复审见 §22。本节补充 §8–10、M5–M7。沿用已有[方案调研](../../plans/desktop-orthography-standards-research-2026-12-13.md)，不新增运行时依赖。 以下探针基于旧方案。共用语段的现行要求已回填 §21.1–2，实际验证另按 §27 执行。

### 21.1 可复用能力与对照结果

| 现有路径 | 独立核查 | a2c 处理 |
| --- | --- | --- |
| [旧转换工具](../../../../src/utils/orthographyBridges.ts) → previewOrthographyBridge | 文本解析会排序，直接传 mappings 数组时按首个命中执行。实测 s→S 在 sh→ʃ 前，另有 a→b、b→c，输入 sha 得 Shb | 复用表格与样例字段。样例、预览和提交使用同一匹配函数，预期 ʃb。高级规则、正则及整串顺序替换不进入本片 |
| [桌面建桥](../../../../src/db/desktop/catalog.ts) → [层预选](../../../../src/db/desktop/layerLanguages.ts) | createBridge 只检查外层形状并允许多引擎，写入未明确 status。预选检查把 NULL 当 active | 预选不自动执行。生成只接受显式 active 的 table-map，方向、语言、规则和样例须另外校验。旧桥、缺状态、失效预选不得静默切换到另一桥 |
| [范围读写](../../../../src/db/desktop/textLanguageWrite.ts) → [范围投影](../../../../src/db/desktop/textLanguageRanges.ts) | UTF-16 合法边界仍可能切开组合字素。只在切片内部检查会漏掉跨界组合 | 批量读取范围与证据，先校验整段输入，再按隐式及显式范围转换，拼接后再验整段。保留未选语言原始序列 |
| [建层](../../../../src/db/desktop/layers.ts) → [宿主关联](../../../../src/db/desktop/layerHosts.ts) | 现有正字法转写共用原语段，建层可写语言成员与层必填字段 | 要求唯一有效宿主，不带预选桥，非默认，不调用建段 |
| [层历史](../../../../src/db/desktop/layerHistory.ts) → [会话重放](../../../../src/db/desktop/sessionEdit.ts) | 旧探针复制 units 时普通历史无法完整回放。现方案不创建 units，仍需验证新增文字的删除路径 | 按 §27 先验反例，再以最小载荷复用现有历史 |

### 21.2 候选合同与假设

1. 规则采用 rules_json.mappings 中有序的 {from,to} 字符串对，样例采用 sample_cases_json 中的 {input,expectedOutput}。不解析脚本，不从 is_reversible 推断逆表。候选区分大小写，保留空格，左项非空，右项可删除匹配内容但不能清空一个有内容的范围。NFC 同键同输出去重，不同输出拒绝。探针允许没有样例，已有样例必须全部通过。草稿不能生成。
2. 按所选目标自动匹配唯一启用桥并固定每种待转语言的桥 ID。来源方案以 layer_languages 对应成员为准，目标必须同语言且不同方案。预选 bridge_id 只作为默认建议。缺桥、无绑定、方向错误、重复选择、样例失败均阻断。未选语言的方案和文字原样保留。目标 normalization_json.form 未指定时不改未命中原文，显式指定时对选中范围的整个结果规范化。
3. 先建立字素边界与 NFC 对照位置，仅允许从边界到边界的最长匹配，输出不再次匹配。未命中提示使用源段 UTF-16 半开区间。输出按新长度重建显式范围和新 ID，默认空隙保持隐式。pending、来源区间待复核、输入切开字素或输出产生跨界组合，逐段列出并整次拒绝。仅有空段或无选中内容不建层。
4. 预览只读。提交传入来源、语言与桥选择、新层键、预览摘要和操作号，拒绝客户端输出正文。先查同号回执，未命中才在写事务内重读。摘要包含文稿、源层、成员、语段、时刻、人物、原文、范围、桥与目标配置及生成结果。存在未保存的时间／文字草稿、来源待对齐、撞键或摘要变化时不写。一次事务创建层、宿主关联、语言成员、层字段、各既有语段的独立文字、范围、来源说明及回执，提交后发布一个文稿历史步骤。
5. 拟新增 orthography_bridges.revision，默认 0 的非负安全整数。layers.conversion_source_json 可空，候选 v1 为 version、source、sourceHash、at、directions。每个方向记 languageId、from、to、bridge、revision、sourceRevision、targetRevision、rules、target。后两项为 SHA-256 摘要。source 指当次输入文字层，仅记录生成事实，不设活动外键。持续依赖的语段宿主由 layer_links 表达。单稿取引用时仅追踪活动绑定，不因来源摘要重新带出已删除的桥或原文。
6. 新 ID 仅用于新层、关联和新增文字等实际新增对象。语段身份、人物和时间共用。输入文字层与宿主可能不同，约束见 §27。目标后改、回收或出现新增引用时必须保护已有内容和历史栈。

### 21.3 可复验范围

配置（`probe-1d6a2c.vitest.mjs`） 叠加 a1、a2a、a2b 候选格式，仅在 Vite 内存中加入列、包校验和回放分支。转换探针（`probe-1d6a2c-conversion.mjs`） 与 30 项用例（`probe-1d6a2c-checks.mjs`） 使用临时 SQLite 项目。可在仓库根目录分别执行当前分支及 §20.2 的 1d-5 隔离基线。

```sh
sh scripts/probe-1d6a2b-review.sh a2c
```

当前分支 dba107f86 上 Node 24.11.1 通过 30/30。036569ad7 加两项本地视频修复的隔离基线，在本机 macOS 的 Node 24.11.1、22.23.3（SQLite 3.54.1）和已安装 Electron 的 Node 24.22.1 模式（SQLite 3.53.4）分别通过 30/30。现有 10 个文件 108 项回归和 a2b 的 27 项复跑单列。

- 正例涵盖分解字符、非 BMP、表情字素、双语言双方向、范围缩短和扩展。实测 sha𐐀é 中 𐐀 的区间从 [3,5) 变为 [2,4)，跨语言的 s 与 h 分开处理。
- 在第二个语段和写回执时分别注入失败，均无新增层、语段、回执或历史帧。受保护的源层、人物与时刻保持原值。模拟提交后重试和重开后重试，均取原结果。删除预选和原桥后，重做及单稿 JYT、完整 JYM 读回保持目标内容和来源说明，篡改说明为空对象时拒绝安装。
- 此轮未进行产品注册、正式格式冻结、真实界面操作或跨系统验证。探针以整行摘要和五表快照验证最小路径，不能据此认定复杂依赖、数据规模与所有包校验已通过。

### 21.4 首轮待复审项（处理结果见 §22）

- 桥保存和包读取共享字段级校验。补 active／draft 转换、修订冲突及溢出、目标规范化变化后的样例复验、旧版双份规则来源冲突。检查源和目标修订、非法嵌套字段与篡改摘要。现有探针只在执行前校验规则，不能以一次成功执行代替入库校验。
- 补同稿连续生成、交错编辑、撤销后目标方案被删、同键占用和 1d-5 多步跳回失败。覆盖非外键引用、语段自定义字段、依赖层、草稿和回收态。明确快照保留及释放范围，避免把历史说明中的来源 ID 当成持续持有。
- 补多语段批量预览规模验证、空白和空段、未定时语段、重叠说话人、规则误用及重试后的失效提示。确认源稿未保存状态和必填字段的交互边界。字体显示、排序、变体检索及真实生成操作由 f2c 联验。

## 22. a2c 冻结前复审

2026-12-13，用户确认 **a2c 技术设计已接受，待正式实施**。接受 §8–12 中属于 a2c 的合同及 §21–22 的补充，共享语段调整以 ADR-0197 及 §27 为准。生产格式未冻结，未分配版本号。正式实施与 f2c 联合验收见[任务清单](tasks.md#a2c-实施与退出)。

### 22.1 复现及处理

首轮的两个反例均在未补检查的隔离候选上失败，修订后通过。它们涉及尚未交付的转换功能。

| 路径 | 反例 | 合同修订 |
| --- | --- | --- |
| 恢复 JYM → 装载桥 → 打开项目 | 将活动桥改为 é 与 e 加组合重音映射到不同输出，结构仍合法，原候选能恢复 | 保存、启用、执行、完整性检查及包恢复共用同一规则和样例校验。先检查原始类型，再验证端点、同语言、规范化后同键冲突及样例。失败不留下已安装项目 |
| 新层 → 添加层笔记 → 撤销 | notes.layer_id 没有物理外键。仅比较生成快照及依赖 SQLite 外键会删掉目标层，留下悬空笔记 | 在删第一行之前核对生成结果及所有新增引用。笔记、字段值、他处单值或多值引用、子层、挂接、草稿、语段映射、录音等任一阻断都保留数据与栈，返回过期原因 |

### 22.2 保存、生成与重放

- **桥与样例。** 本片新增规则只用单向 table-map。rules_json.mappings 和 sample_cases_json 分别为规则与样例的唯一写入来源。拒绝同时写 ruleText、单独样例列、隐含逆向、未知键和错误类型。旧引擎不执行，禁止猜测转换成表格。转换格式实施前须核对所有建桥入口，避免产生新读取器拒绝的合法在用数据。
- **并发。** 保存比对桥 ID、预期修订和所选两端方案基线。草稿允许空表及未通过的样例，激活必须有规则并通过所有已填样例。目标规范化变更在同事务复核受影响的活动桥。已有层预选的桥不能直接停用或改到别的来源。等价 JSON 空白及键序变化不增号，数组顺序参与比较。过期、溢出或复验失败整笔回滚。探针直接验证了桥修订冲突及目标配置回滚，正式保存还须联验方案修订和回执。
- **来源说明。** v1 字段按 §21.2 限定，拒绝非法修订、摘要形状和多余嵌套字段。摘要记录生成时的状态，不能证明外部文件的真实性。原桥或原层已变时不按现值反算旧记录。不得为了验证来源而重新引入已删桥或正文。
- **输入。** 同一层有可转文字时保留空段、未定时段、空白、异人重叠和原顺序。完全无选中内容则拒绝。遇到未保存草稿先返回原稿处理。旧探针只验证遇到必填定义时阻止生成。正式交互按 §27 在预览补填，缺项或校验失败才阻止生成，不能静默套用来源字段。
- **历史。** 生成归文稿栈，一次一帧。撤销前核验内容和关联，重做前核验稿件、目标层键、语言成员、目标方案及必填定义。当次桥和输入层仅作历史说明。实际宿主、共享语段、目标绑定及新增行仍须核对，输入层兼为宿主时不得省略宿主依赖。目标方案已删或同键占用时不移动栈。清栈或分支替换后释放持有。同号重试返回初次提交回执，界面按返回 ID 重查当前层，若已撤销则报告当前状态，不重新生成。
- **多步跳回。** 在 1d-5 中连续生成两层，先生成的层另加笔记。跳回起点第二步遇阻，safeSteps=1，第一步的删除、历史栈和回执全部回滚。显式解除阻断后，两步撤销和重做分别只生成一个 historyJump 回执。

### 22.3 规模与复验

本机当前分支 dba107f86、Node 24.11.1，五条规则，前两段为双语夹具，其余每段重复四组含组合字符与非 BMP 字符的短文本。计时包含读库、匹配、重建区间和计算摘要。每档一次，核对输出、行数及 SQLite total_changes 不变。

| 语段数 | 预览耗时 | 探针完整结果 JSON 字节 |
| ---: | ---: | ---: |
| 1,000 | 57 ms | 610,162 |
| 5,000 | 305 ms | 3,068,162 |

数字不包含建库、提交、IPC 或渲染。正式预览仅返回总数、阻断定位、摘要和当前页所需的差异，内部整行及无关字段留在主进程。确认时重算完整范围。正式验收在同规模复测提交、重放、内存和界面响应，另测长段与大规则表。此处没有设定硬性耗时阈值。

隔离配置（`probe-1d6a2c.vitest.mjs`）、候选逻辑（`probe-1d6a2c-conversion.mjs`）、复审用例（`probe-1d6a2c-checks.mjs`） 沿用 §21.3 命令。当前分支 57/57。含 1d-5 的 036569ad7 加本地两项视频修复，在本机 macOS 的 Node 24.11.1、22.23.3 和已安装解语 Electron 的 Node 24.22.1 模式各 58/58，包含首轮 30 项及一项真实 jumpHistory 调度测试。现有 12 个文件 123 项回归单列。未测 Windows、Linux 或实际桌面界面。

**正式冻结与实施验收** 仍须核定生产 DDL、包版本和完整性入口，接通正式保存和历史类型，核对跨宿主字段、内联引用、文件持有及失败恢复。真实生成提交、取消、交互、字体与排序及变体检索由 a2c／f2c 联验。探针不替代上述验收。

## 23. 主线复核

2026-12-14，主线 ca8d49b91。沿用 §16、§20、§22 已接受的技术方向。以下修订优先于旧审查记录。仅准备与设计，未确定下一版格式号。a1／f1 以 [#781](https://github.com/Abe-Junwei/Jieyu/pull/781) 实际交付为准。

### 23.1 证据边界

本机 macOS ARM64、Node 24.11.1、SQLite 3.54.1。用 git archive 展开独立临时目录，只运行已有探针与合成项目。既有设计来源 f87cabd67，脚本来源 a51c99719，均为本地 Git 对象，未将脚本、临时工作流或产品差异带入本次文档提交。§14–22 中命令只能在对应基线上复现。

| 核对项 | 证据与结果 | 对当前实现的限制 |
| --- | --- | --- |
| a2a 目录、选择裁切和历史 | 重读 [49074195575](https://github.com/Abe-Junwei/Jieyu/actions/runs/49074195575) 三平台 d4ec4e2e7 归档。另在 f87cabd67 运行 language 及 roundtrip，P04 77 项、目录检查与 2 项往返通过 | 三平台最终脚本与本地历史脚本有差异，分别记账。当前主线重放旧夹具会重复添加 description，两项往返均停在建库。不能据此判定新版恢复已通过或失败 |
| 普通交换 | 在 f87cabd67 与 ca8d49b91 分别运行 a2b-exchange，均 6/6 | 仅证明已有底层路径及负例，不覆盖新授权或视频匿名 |
| a2b、a2c | 依 review.sh 取 036569ad7 的 src 与 dba107f86 的 projectExchange.ts、speakers.ts，开启 JIEYU_A2B_JUMP。分别 27/27、58/58 | 仅在 f87cabd67 强开跳回时分别 25/27、57/58，缺 1d-5 跳回基线。直接用 ca8d49b91 则因缺匿名化插入点导致两套均未收集用例。不能将旧基线通过数记入新版 |
| 视频单稿 | 在 ca8d49b91 临时副本单独运行 dba107f86 既有用例 “shares video annotations with anonymous speakers and intact language evidence, preserving full backups”。首个隐私断言失败。解读实际包，2 条人物行含合成原 ID、姓名、地址和备注。预置 2 条语言范围和 1 条复核证据，包中两表均为 0 行 | 两项既有修复 a6747ef50、dba107f86 尚未并入。分别阻断语言保真与对外分享验收。断言失败后的备份步骤未作为证据 |

### 23.2 当前合同增量

1. **目录与引用**　从格式 49 的真实建库、修订和历史登记出发。保留 ADR-0184 的资料单宿主与原文标题约束，不再叠加 §9.4 的旧 DDL。新节点的初始项目角色随节点一起独立提交，依据当前项目修订校验，不能借此写入父草稿的其他角色变化。语言树 ID 与角色分离，ISO 可重复，Glottocode 仍唯一。新增方案须属于所选已保存节点。只改默认项不得重写旧层。对照 schema.ts 的 languages_iso6393、orthographies_id_language 及各查码消费者，禁止用第一条匹配自动绑定。
2. **带入参与者**　仅在已保存转写稿的信息面板提供。预览和「加入草稿」时复核当前稿件及来源 ID、修订、生命周期。未确认前换源、回收恢复或名单变化时，旧预览失效，重读后再选。确认加入后即为文稿自有草稿，以人物 ID 去重，按角色 ID 并集合入。换源不自动移除任何已合入角色。保存校验稿件当前绑定、修订、生命周期及人物和角色的有效性，不要求旧来源仍绑定，不再实时同步旧名单。稿件被外部改动时保留草稿并走冲突处理，不能强写旧基线。来源记录、采集字段、证明、许可和时间轴说话人均不写。一次保存、一个回执、一步文稿撤销。旧建稿探针不覆盖此路径。
3. **转换**　按 §22 的单步规则与范围检查，在本片实际格式的语言范围与复核证据上重新验算。预览只读，确认前复查版本。写新层、回执和历史一次完成，后改保护和跨范围定位须在当前 1d-5 跳回入口重验。

### 23.3 设计与实施分界

- [交互设计](../desktop-fieldwork-metadata-panels/design.md#6-a2f2-联合审阅)已采用，生产格式仍须逐片复核。未接入产品的目录、许可和转换不得作为已生效保护。
- 重新准备基于当前 DDL 的增量夹具，避免依赖源码片段替换。跨项目合并仍归 g。

### 23.4 首期修订：语言多期记录

2026-12-14 用户确认首期支持多期记录。以下约束替代历史审查中的统计单值假设，不改变现行格式 49。存储表达为候选，尚无新版探针证据。

**多期记录（a2a）**　参照 [W3C Data Cube §5.2](https://www.w3.org/TR/vocab-data-cube/#cubes-model) 对观测对象、时间、指标与值的区分。复用项目内语言 ID、现有值域和修订，不引入 RDF 或外部服务。

- 一个节点下按人口、语言活力、代际传承、识字率分别保存记录。每条有稳定记录 ID、所属语言 ID、指标组、可空年份、可空来源、该组值与首选状态。人口一条可含 L1、L2 与趋势，活力含濒危等级、AES 与 EGIDS。不同来源不拼成同一条，不用年份充当 ID。至少有一个实际指标值。0 与未知严格区分。
- 建议首选范围为同一节点、同一指标组、同一年份，年份未知单独成组。允许无首选，最多一条。换首选和取消旧首选同事务、一步撤销。改年份移入已有首选的组需明确选择，不静默覆盖。删除首选不自动指定其他来源。摘要展示年份及来源，同年多条未选时显示条数，不代选最后编辑项。未知年份不覆盖有年份记录。
- 按面板 §6.17 在「人口与使用」对应指标组独立提交当前记录，复核所属语言 ID 与节点修订，取消不建行。成功后刷新节点修订，保留无关项目草稿。旧语言详情草稿不得回写记录集合。正式冻结时去除单值双写，清点单值消费者。历史保留整组变更前后值及 ID。关系、数值、首选唯一性在写入、重放、重开后分别校验。禁止以 NULL 可重复绕过未知年份组的唯一性。
- **M1 补例**　同语言同年两个人口来源分别为 0 和 120，另有前一年、未知年和同年活力。切换首选只动当年人口，验撤销重做、重开后每条记录的来源和归属。并发双选、同组写入双首选整笔拒绝。

### 23.5 正字法绑定与转换

2026-12-14 用户确认正文不标记正字法。沿用 ADR-0181，正文范围只记录语言，层内每种语言最多绑定一种正字法。层内绑定用于显示与显式转换的默认依据，不限制实际写法。同层、同一语言、同一语段内允许混用其他正字法。输入、粘贴、保存与重开保留原文，不强制匹配字符清单，不要求切换方案、补标、拆层或拆段，不自动识别、纠正或规范化。转换按语言范围读取该层对应绑定，缺少绑定时提示补全，不按文字猜测方案。未标记的写法无法可靠区分，预览可能命中其他写法中的相同字符，不承诺自动跳过。保留输入层，生成共用语段的新文字层。范围表、复核依据及交换包均不新增片段正字法字段。

## 24. 界面与数据联合审阅

2026-12-14。面板[§6.8、§6.9](../desktop-fieldwork-metadata-panels/design.md#6-a2f2-联合审阅) 与下表配套。当前定稿以面板 §6.13–6.17 为准。分栏偏好只属本机，不进入项目字段、交换、历史或撤销。其余为既有合同的验收细化，未冻结格式或批准实施。

| 联审对象 | 预览与提交必须一致的结果 | 反例和读回 |
| --- | --- | --- |
| M1 多期和层级 | 同语言、指标组、年份最多一条首选。移动年份默认保留目标组首选，勾选后才替换。旧年允许无首选。「人口与使用」中各指标组独立保存当前记录，涉及首选切换时同事务更新新旧记录 | 0 和 120 都保留。未知年份独立成组。并发双选、非法语言父子关系整笔拒绝。验证撤销重做及本地重开后记录 ID、来源、首选归属 |
| M2 目录与资料 | 节点按 ID 选取。资料语言及可选方案随资料保存，移除只清本资料的关联。父页冲突不反向撤销目录 | 音频和视频提交方案、跨语言引用、目录修订过期都拒绝。取消后重开确认引用未变。按 ID 选择同码节点，不能以路径文字作键 |
| M3 来源带入 | 以 §23.2 为准。预览只展示差异，确认加入时校验来源并按人物与角色 ID 取并集。新关联不等于新建人物 | P017 新增翻译、P026 新增记录人，未选 P031 不变。换源、来源修改及回收恢复后旧预览均不得提交。已加入草稿后换源保留所有已确认角色，即使尚未保存文稿 |
| M3 词项与同类批量 | 保留附件四表分工。词项以类别和规范名防重，体裁／关键词通过带类别的关联表引用，参与者以宿主和人物去重，角色同时依赖该参与关系及角色类别。项目成员关系独立，敏感类别仅资料集合 | 删除已引用角色、错类关联、缺参与者挂角色、文稿写敏感类别均拒绝。临时身份仅限单项，随宿主事务分配，回执重试复用 ID。5 项有 1 项过期则 0 写入，成功只为实际变化形成一个共享历史步骤。后改或外部新引用阻止整步撤销 |
| M4（后移） | 新增许可授权与外发限制转切片 6 | 既有证明、引用及原件保护保持原状 |
| M5、M6 转换 | 308:1659 展示 sha→ʃb、sha ʃa→ʃb ʃb、sa→Sb。与 §12 四规则压力样例分开。未命中字符保留并提示，缺整套规则、绑定缺失、歧义、待复核或缺必填值阻止生成 | 换源文、改规则或目标配置需重新预览。确认后只生成一个独立层，目标绑定读回，新层不继承预选桥，重复原请求不再创建。重做依据已保存结果，不用当前规则重算 |

**证据复核**　重读 §23.1 记录及同轮原始日志。ca8d49b91 普通交换 6/6。目录两项旧夹具因重复 description 停在建库，人物与转换未收集用例。27/27、58/58 仅属于隔离复审组合。视频单稿匿名断言失败，包内缺少语言范围及复核证据。两项分别阻塞 M7 分享保护和语言恢复，不能从该失败推断备份通过。多期唯一性、当前来源带入、关系触发器、批量文件持有及正式历史均缺生产路径证据。本轮未运行新探针。

## 25. a2a 与 f2a 的读写边界（2026-12-14）

### 25.1 默认方案按项目角色区分

用户确认同一节点的对象语言和工作语言可以使用不同默认方案。沿 [schema](../../../../src/db/desktop/schema.ts#L1576) 的项目、角色、语言三列主键及方案与语言的复合外键，不在语言或方案表新增全局默认标志。[项目写入](../../../../src/db/desktop/projectLanguages.ts#L154) 和 [快照读回](../../../../src/db/desktop/metadataSnapshot.ts#L48) 均按角色区分。按 ADR-0200 仅项目语言页编辑角色默认值。两个角色可选同一方案，随项目保存共享一次提交和撤销，不改变成员顺序。目录的新建、改名、删除仍为独立操作。原文稿、层、层的预选桥、资料和正文范围都不在本动作写集中。

| 初始对象／工作 | 操作 | 保存后对象／工作 | 应核对 |
| --- | --- | --- | --- |
| A／A | 仅工作改为 B | A／B | 回到角色区与重开后显示一致。已有文稿和层仍为 A |
| A／B | 仅对象改为 B | B／B | 两角色同一默认，保留两条角色记录 |
| A／B | 同时设为 C | C／C | 一步撤销回 A／B，重做回 C／C。重试不重复登记 |
| A／B | 两者选 C 后取消项目修改 | A／B | 已独立创建的方案 C 仍在目录中 |
| A／B | 预览后目标角色消失或 C 已删除 | 不提交过期草稿 | 不改单一剩余角色，不重建关联，提示重读并保留无关输入 |

其中 A、B、C 属同一节点。单角色不补另一角色。某角色无默认时保持空，不借用另一角色的方案。未选中角色不参与变更。只改项目默认不触发 [层绑定及桥校验的写入](../../../../src/db/desktop/layerLanguages.ts#L27)。新建文稿按相应角色读取已保存的项目选择。

### 25.2 多期记录与单稿范围复核

[格式 49 的单值列](../../../../src/db/desktop/schema.ts#L146) 分成四组。下表是 §23.4 的字段归属，约束优先于 §8.2 的旧列分组。仅作新格式设计，不对现有库执行迁移。

| 记录组 | 代表一个来源的一条记录 | 不得推断 |
| --- | --- | --- |
| 人口 | speaker_count_l1、speaker_count_l2、speaker_trend，原来源与年份为 speaker_count_source、speaker_count_year | L1 为 0 仍是有效值，不以另一来源补空缺 L2 |
| 活力 | endangerment_level、aes_status、egids，原来源与年份为 endangerment_source、endangerment_assessment_year | 不取人口的来源和年份，不把代际传承并入 |
| 代际传承 | intergenerational_transmission，独立来源和年份 | 不继承同年活力的首选 |
| 识字率 | literacy_rate，百分数 0–100，独立来源和年份 | 空值不作零，不能沿用只检查非负的旧约束 |

拟以同一语言下的稳定记录 ID 更新，来源文字不作唯一键。对首选记录分别约束有年份的（语言、组、年）和未知年份的（语言、组）。同年切换先解除原首选再选新记录，整笔事务失败恢复原值。年份变更同时核对旧组与目标组。

**必须同时核对的现有路径**

- [显式登记](../../../../src/db/desktop/projectLanguages.ts#L105)已传 `create`，与[默认 ensure](../../../../src/db/desktop/catalog.ts#L109)分开核查。后者仍复用单个 ISO 命中，多条则报歧义。用同码兄弟分别挂资料和层，改名后验证引用不变。公开接口反例见 §47。
- [普通包筛选](../../../../src/db/desktop/projectExchange.ts#L481) 对未匹配宿主的行默认保留。[视频单稿](../../../../src/db/desktop/projectExchange.ts#L190) 另有表名单。[通用快照](../../../../src/db/desktop/projectExchange.ts#L726) 按列读整行。多期记录若只加表，可能在普通单稿多带无关节点记录、在视频单稿漏带所需记录。两条路径均按 §16 的语言集合裁切，再按记录所属节点取全部来源和非首选记录。完整备份保留全量。安装时拒绝跨语言方案、悬空记录及未知年重复首选。

**M7 判据（留待交换阶段）**　同码节点须按 ID 区分。仅引用子节点 L 时，保留父节点 P 和 L 的多期记录及必要方案，排除未引用的同码兄弟 Q 和无关方案。完整备份保留全部记录。

## 26. a2b／f2b 交付前的用途核对（2026-12-14）

原用途核对方案按 [ADR-0195](../../../adr/0195-defer-fieldwork-permissions-to-export.md) 后移。第一程切片 6 做导入导出时，按实际入口重新设计许可、授权、发布分享及限制。见[切片 6 导入导出任务](../desktop-fieldwork-export-common/tasks.md#许可授权与发布分享)。本轮不做视频分享临时规则，不调整已有检查范围。

### 26.1 当前代码与缺口

以下是 2026-12-14 的入口盘点，人物与证明接入进度见 §46，后续新增外发规则留到切片 6。

- [元数据快照](../../../../src/db/desktop/metadataSnapshot.ts#L21) 的来源摘要只有资料 ID 和显示名，不能当作名单基线。[来源读数](../../../../src/db/desktop/manuscriptSource.ts#L11) 已有资料修订与生命周期代次，可供编辑时预览复核。带入只适用于已保存稿件。未选带入时，不能因来源备注变化拒绝独立的文稿编辑。
- [人物表](../../../../src/db/desktop/schema.ts#L58)、[操作参数](../../../../src/db/desktop/operationContract.ts#L2309)、[人物解码](../../../../src/db/desktop/speakers.ts) 与 [字段更新](../../../../src/db/desktop/speakerFields.ts#L97) 要一起对齐。早期 granted、restricted、anonymous 无法表达拒绝和撤回，匿名或访问限制不能当同意。保留逐字段修订、新增独立证明修订。材料角色写入关联，不修改人物全局 role。
- [资料清除](../../../../src/db/desktop/projectAssetPurge.ts#L56) 已检查引用、固定与历史占用。新增证明及批量历史还须分别验证资料、媒体、附件和来源文件的持有，不能只凭现有清除测试放行。
- [项目转写](../../../../src/desktop/projectTranscription.ts#L106) 调用 [本地模型](../../../../src/desktop/modelHost.ts#L111)。回环限制测试只覆盖该通道。本次用途核对、云端撤回和普通分享脱敏仍须分别验证。

## 27. 共用语段的生成与回放

2026-12-21 三批已实施，按用户决定默认开放规则编辑与文稿转换。取代早期建段及逐段补字段方案。与[面板 §6.14](../desktop-fieldwork-metadata-panels/design.md#614-转换预览与层必填字段)共同验收。

### 27.1 规则与对象

- 沿用 [catalog](../../../../src/db/desktop/catalog.ts) 的桥与方案。统一创建、更新、启用、停用、执行、项目历史、打开及包恢复的校验。保存比对桥及两端方案修订。按有向方案 ID 对保证至多一套活动规则，草稿可并存。并发启用、历史回放和坏包均不得破坏唯一性。已有预选只作建议，旧引擎及空状态不自动执行或改写。先核定历史合法输入和停用保护，再审实际 DDL。
- 规则仅写 rules_json.mappings，样例仅写 sample_cases_json。未填样例可启用，有样例须全部通过，细则见 §22.2。建桥验 orthography-bridge 自身必填字段。生成只收新层必填字段，按定义 ID、修订、类型、选项与引用校验，默认值显式确认，0 和 false 有效。取消零写入。
- A 为同稿有效时间对齐转写宿主。输入可为 A 自身的文本或直接共用 A 的正字法转写 B。B → C 时按 B 的正文与方案计算，C 直接关联 A。仅允许一个有效宿主，拒绝缺失、多宿主、跨稿、回收或嵌套依附。生成层用 symbolic-association、transcription、text，非默认，bridge_id 为空。同宿主同目标的在用文字转写层须以不同层名区分，包括绑定目标正字法的宿主 A 自身。判重取各语言名称，去除首尾空白并按 NFC 比较，层键沿用现有冲突保护。不同操作可用同一目标方案。
- 沿用 [unitTextLayers](../../../../src/db/desktop/unitTextLayers.ts) 和 [units](../../../../src/db/desktop/units.ts)。新层保留输入层全部语言成员及默认语言，只改所选方案。不得只带默认语言。按共享 unit_id 和新 layer_id 读写文字，不按行号或时刻配对。语段、顺序、时间、会话人、跳过标记、语段字段及既有分析和录音保持原归属。人物次数、时长与项目语段数不得因新增写法而增加。

**层不设访问限制。** 按 [ADR-0198](../../../adr/0198-no-layer-access-rights.md) 取消层级权限。预览、摘要、生成和回放均不读取、继承或比较层访问等级。前置核对旧界面、接口、层快照、历史和包列集，按正式格式增量清退 layers.access_rights，联验签名、同版恢复和旧版拒绝。不得就地删改旧库、静默丢弃旧包字段或将其解释为公开授权。其他对象的访问限制与既有保护不变。

### 27.2 预览、写入与历史

1. 只读预览返回总数、命中及未处理位置、阻断原因、当前页差异和基线。摘要覆盖文稿、输入层与宿主关系、语段集合和顺序、时刻、会话人、正文与范围、方案及方向、规则与样例、目标配置、层名及必填定义修订和实际输入。未保存的来源正文或时间草稿、待对齐及复核阻断按 §21–22 处理。字段变化后刷新预览。
2. 同号先查意图及回执。新提交在一个写事务内重读依赖并重算整层，重查层名、键和引用。建立层和关联后写新文字，重建 UTF-16 范围，逐项读回。连同来源说明、回执和文稿一步历史整笔生效。最后一段失败全部回滚。重试只定位原结果，不覆盖校订，不复活已撤销的层。
3. 前置反例针对 [layerHistory](../../../../src/db/desktop/layerHistory.ts) 已捕获新增 unit_texts、普通回放删除循环却跳过文字行的路径。已复现外键失败，按 §27.4 优先补现有回放。避免复制无关层。撤销前核验所有新增行及新增引用，含正文的语言范围与范围证据、草稿、笔记、内联和跨宿主字段、录音与文件持有。安全时按依赖逆序仅撤本次新增内容，禁止移除原语段或其他写法。

   **格式审阅前置。** 用隔离合成库验证一次生成多行文字、撤销后原段不变且无残留、重做按原 ID 读回、失败时栈与数据不动。记录修改范围及是否影响持久化合同，独立复核结果见 §27.4。按 P11，会话内专用载荷本身不要求改库。若涉及生产列、持久回执或包结构，先审格式 ADR、增量归属和拒绝矩阵，不预判需改写 50／51。结论通过不等于授权冻结。
4. 重做复核实际宿主、语段身份及归属、层键、目标方案、字段定义和引用，恢复原 ID 与当次输出。拆并后禁止按位置猜配。冲突时数据、栈与回执均不移动。按 §22.2 验多步跳回、分支替换、文件持有释放与失败重试。重开仅核持久值和回执。

### 27.3 后续编辑与恢复

- 新增语段在全部共用层可见，仅录入层有正文，其他写法留空。共用时间和会话人，文字校订互不覆盖。按 ADR-0200 直接拆分，核对各层正文、组合字素、空格、空段、草稿与范围完整留左。合并按各层独立处理文字和关联。验证单层清空与删除共享语段的不同影响。
- 沿用 [layerStructure](../../../../src/db/desktop/layerStructure.ts) 保护。即使写法为空，仍有活动写法时也阻止宿主软删除及迁移删除。恢复先验宿主，永久清理复核保留期、引用与历史。回收期间宿主发生拆并时不得错挂。移除 B 不得损坏同宿主的 C。
- JYT 单稿裁剪、JYM 整库交换与备份均核对层、宿主关联、语段、文字、语言范围、方案、会话人、字段及引用闭合。先建关联再装载文字。来源只记当次事实，不因摘要重新拉入已删输入或规则。缺宿主、错挂、重复正文、非法活动桥或损坏来源须拒绝且无安装残留。按 §29 验同版独立恢复及旧版拒绝、原件字节不变。跨项目合并和完整 M7 留 g，新增授权与分享规则留切片 6。

**包筛选反例。** A 为宿主，B 为输入，C 为生成层。[JYT 单稿筛选](../../../../src/db/desktop/projectExchange.ts)以文稿为选择单位，本片不增加单层导出入口。任何可恢复包只要保留 C，即使 C 是仅存的附属写法，也须经 layer_links 保留实际宿主 A、对应语段 ID、顺序、时间、说话人、受话范围与指定人物关系及其必要引用，按既有匿名化与访问约束处理。C 的目标绑定、文字及其范围按原 ID 关联，不重建第二套语段。无法安全保留必要引用时阻止输出。

B 是输入写法，按正常范围独立决定是否入包。不得仅凭来源说明追加 B 的正文或已删规则，也不得据此排除原本在范围内的 B。分别验证 B 存在、B 已按保留规则清理后导出，在空目录恢复并重开，比对 A、C 共用的语段、时间、人物与统计以及 C 的独立文字。篡改包移除 A、关联或必要会话人引用，须拒绝且不残留项目。

### 27.4 前置验证记录

2026-12-21，候选 51 合成库，基线 7d57346f2。前置独立审查通过，仅签收反例、回放顺序与格式影响。运行 `npx vitest run tests/orthography-preflight`。正式实施时把现状反例改为拒绝坏数据或成功回放的验收断言。

- [正文探针](../../../../tests/orthography-preflight/sharedText.probe.test.ts)在真实 layers.create 事务内注入两条固定结果与语言范围。普通层差异已捕获两条文字、零条语段。撤销跳过 unit_texts 再删层，触发 SQLITE_CONSTRAINT_FOREIGNKEY。事务回滚，行、各历史栈与回执不动，重开可读。
- 同一失败帧仅在测试连接加临时触发器，删层前限定目标层和两条新增文字 ID 清理。重试撤销后层、关联、语言成员、文字与范围回到基线，宿主未变。重做在第二条范围注入失败，仍可用原操作号重试。恢复原 ID、正文和范围，文字修订号递增。同号重发创建不重复写入，重开比对持久值与回执，临时对象消失。
- 第二批在现有差异回放中按 §27.2 校验后，先删范围，再按层和行 ID 删仅本次新增的文字，最后删层。保留迁移更新路径。重做用原行。生产不用触发器。本反例不要求专用持久载荷、修改 50／51 或保存会话栈。尚须用真实转换入口验证整层写入、后改保护、来源与回执。
- [目录探针](../../../../tests/orthography-preflight/catalog.probe.test.ts)与[格式边界](../../../adr/0199-orthography-conversion-format.md)记录旧引擎、空状态、同方向重复活动及宿主异常。现有外键及重开检查不足以保证转换合同。按 §27.1 补校验，另审生产增量。

### 27.5 第一批本地验收

2026-12-21 采用[第三稿](../desktop-fieldwork-metadata-panels/design.md#转换规则编辑第三稿)。[ADR-0199](../../../adr/0199-orthography-conversion-format.md) 记录开发增量 52。§21–22、§27.4 的旧桥现象仅代表当时基线。未进入整层生成，不改层列或文稿历史。

- [规则引擎](../../../../src/utils/orthographyTable.ts) 共用试写、样例及保存校验。按完整字素 NFC 匹配，最长优先，不递归。等价输入同输出合并，异输出拒绝。未命中计数提示，输出按目标显式设置规范化。失败样例可存草稿。
- [桥测试](../../../../src/db/desktop/bridgeStore.test.ts)及目录回放覆盖双端和桥修订、同向唯一、目标设置变更、回执、撤销重做、跨栈引用保护和重开。补填必填项与启用同事务，重做创建推进修订。单稿包允许保留指向包外文稿的字段并报告缺项，新写入仍核对目标。JYT、JYM、备份和坏包回滚均有合成项目证据。
- 本地 38 个测试文件共 798 项通过。独立只读复审通过，执行验证由实施方完成。历史覆盖检查无违规。这里只验项目级规则，M5、M6、拆并和生成来源仍未签收。

### 27.6 第二批本地验收

2026-12-21，[开发增量 53](../../../adr/0199-orthography-conversion-format.md) 取代 §27.4 的探针状态，不迁移或冻结。用户已采用[转换预览](../desktop-fieldwork-metadata-panels/design.md#614-转换预览与层必填字段)。第二批验收时文稿入口默认关闭，现行设置见 §27。

- [整层预览](../../../../src/db/desktop/conversionPreview.test.ts)与[生成事务](../../../../src/db/desktop/conversion.test.ts)验证两类输入、仅按所选语言转换、未选方案保留和 UTF-16 范围重建。面板 §6.13 四例在预览、写入、重做、关闭并重开桌面项目会话后分别读到 ʃb、Sha、ʃb ʃb、E。第 21 段有草稿时定位第二页，整层拒绝。
- [转换](../../../../src/db/desktop/conversion.ts)按层名、目标方向、来源、字段和定义重算基线，真实回执仅存层 ID。B → C 直接关联 A，独立正文及范围按共享语段 ID 回读，宿主原行、预选和既有写法不改。末段失败、同号异意图、过期、后改和撤销后重试均有反例。重做恢复原 ID 和文字，复核宿主与当前必填定义及引用。会话重开只校验持久值与回执。
- 独立审查首轮发现重做字段、音频宿主、方向失效、查询冲突与跨页定位五项。修正后只读复审通过，实施方执行自动化。验空正文改挂音频宿主被拒绝、撤销后新增必填字段阻止重做，数据、栈及回执不变。跨稿交换、文件生命周期、共享编辑和规模验收保留第三批。

### 27.7 第三批本地验收

2026-12-21 在开发增量 53 上以合成项目联验。独立审查发现删除重做可能丢失草稿，错误正文角色可导致恢复后空文。补齐校验和反例后只读复审通过。未变更格式，未冻结。桌面范围见[面板 §6.14](../desktop-fieldwork-metadata-panels/design.md#614-转换预览与层必填字段)。

- [共享编辑](../../../../src/db/desktop/conversionEditing.test.ts) 从任一写法新增，另一层留空。修正仅附属层有正文时撤销失败。按层校订、共享时间及会话人、当批按各层切点拆并（已由 [ADR-0200](../../../adr/0200-desktop-fieldwork-review.md) 的直接拆分覆盖，各层原文完整留左）、清空单层和删除整段分别验证。删除单段或多段保留可撤销的文字和时间草稿。重做前如另有修改则拒绝，重开核对正文及草稿。
- [历史与清理](../../../../src/db/desktop/conversionHistory.test.ts) 回收层不参加在用层的合并选择，保留其正文供恢复。核对宿主删除保护、缺宿主恢复拒绝、层字段清理、内联和跨稿引用、笔记阻断跳回时的事务回滚、录音持有与过期释放。
- [同版独立恢复](../../../../src/db/desktop/conversionExchange.test.ts) 分别保留输入 B 和清理 B 后安装 JYT 单稿、JYM 整库和备份到空目录，重新打开核对宿主 A 与生成层 C 的身份、正文、语言范围、绑定、来源、字段及会话人，统计无重复。导出前校验宿主。错误正文角色、重复正文、缺失或错挂宿主等异常及旧版 52 共 39 组拒绝且安装目录为空。
- [规模复测](../../../../src/db/desktop/conversionScale.test.ts) 设置 JIEYU_CONVERSION_SCALE=1，以毫秒记录一次本机预览、提交、撤销、重做。1,000 段为 55／108／66／107，5,000 段为 235／497／312／611，单段 40,960 个 UTF-16 码元为 21／31／3／3，1,000 段配 5,000 条规则为 188／217／60／103。重开核对数量及正文。5,000 段命令前后 JS 堆采样依次为 84、119、126、109、138 MiB，未测峰值。只保留所需页的匹配位置，整层仍参与校验。普通首屏 20 行 JSON 16,067 字节，长单段 894,156 字节。桌面渲染另测。

### 27.8 转换收尾复验

2026-12-22 在 8cf3b3111 基础上，以隔离合成项目复验。继续使用开发增量 53。未新增表、回执字段或历史类型。

- [生成和回转](../../../../src/db/desktop/conversion.test.ts)核对同一宿主、同一目标正字法。B 回转到 A 的方案时，与 A 同名的预览和提交均阻断。另名生成 C 后关闭桌面会话，重新打开 SQLite 读到 A、A2 两段正文。不同宿主、不同方案不设全局名称限制。
- 每条历史行按键和内容比对，再按生成层核对范围与证据总数。栈外新增范围或证据时拒绝撤销，正文、语言范围、证据、回执和历史栈均不动。额外证据是合成防御反例。[历史跳回](../../../../src/db/desktop/conversionHistory.test.ts)遇到后改整笔回滚，重开仍有新增范围。同栈标记后按序撤销标记、撤销生成、重做生成和重做标记，重开读回原范围。
- [转换预览](../../../../src/db/desktop/conversion.ts)只在只读回包附上计算所用的语言、来源、目标和规则标识，提交仍在事务内重算基线。[共享删除预览](../../../../src/db/desktop/unitEdges.test.ts)区分活动文字写法、翻译和录音。交换恢复沿用 §27.7，前台实测见[面板 §6.14](../desktop-fieldwork-metadata-panels/design.md#614-转换预览与层必填字段)。

## 28. 语言的多处分布地点（2026-12-14）

用户确认同一语言允许登记多处地点。以语言节点为归属，分布可为空。每处独立保存国家或地区、行政区划或地点描述、可选纬度和经度。支持同一国家内多个地点及跨国分布，不按国家或名称合并，不把独立数组按下标配对，不推算中心点。资料采集位置保持原合同。

建议每处使用稳定记录 ID，按添加顺序展示。地点描述可单独填写。经纬度同时为空或同时为有限数，纬度 −90 至 90、经度 −180 至 180，0 有效。未填写的空行不生成记录。在语言分布页签按地点独立提交，复核所属语言与修订，一次变更对应一步撤销和重做。修改或移除一处不影响其他记录。

2026-12-14 用户确认基础地图纳入 a2a／f2a。地图和列表共用上述地点记录，以语言 ID、地点 ID 识别，临时编号、视口、搜索结果和服务凭据不进入项目库。未填写坐标的记录保留在列表。地图上的经度、纬度顺序与表单的纬度、经度顺序在边界显式转换。不得以显示精度覆盖未修改的原值。搜索、浏览与选点不生成历史，按地点保存后才写入。交互定稿见[面板 §6.18](../desktop-fieldwork-metadata-panels/design.md#618-语言分布地图定稿)。

正式格式冻结前核对语言读写、历史和库列集。重开后逐处核对记录 ID、顺序及坐标，确保只有一套分布数据来源。联网的部署和用户告知见面板 §6.18，格式与网络开关相互独立。

## 29. 开发格式验收与首发冻结

2026-12-14。此前决定先评定本地项目库。随后用户确认首发联网，并要求本候选修复已复现的 JYT、JYM 兼容问题，补单稿投影、坏值拒绝和独立恢复证据。完整 M7 分享权限矩阵与跨项目合并仍按对应切片安排。三片保留已接受的设计。§8.3 划定每片范围，§23–28 和本节覆盖旧探针假设。按 a2a → a2b → a2c 串行评定，不提前写入后片列。

2026-12-21 补充。49→50、50→51、51→52 均为已发生的开发增量，均未冻结。52 的验证见 §27.5 和 ADR-0199。按当前实际结构复核，不预建授权字段。后移的规则不阻塞 51 开发格式验收。每片保留版本登记与验证，首发前只冻结届时的实际格式，不补签历史版本。

### 29.1 基线与复验

远端 main 为 d2860f0d9（#782），与工作分支基线 ca8d49b91 的差异仅为教程流程及其检查。复验用前者的 git archive、macOS ARM64、Node 24.11.1 和已有依赖，合成数据，无真实项目。当时的库记录为 user_version 49、application_id 1247367242、journal_mode delete、无迁移器。

原六套 62 项通过，但 projectIntegrity 与 textLanguages 混有交换或备份用例，撤回将其全数计为本地证据的结论。a2a 本地基线按 §30.4 单独统计。

§16.5、§23.1 的旧日志中，三平台归档均见 P04 第 77 项。旧 a2a 往返 2/2，指定组合 a2b 27/27、a2c 58/58。ca8d49b91 上旧 a2a 夹具重复添加 description，a2b、a2c 缺替换锚点、未收集测试。旧结果不计入本轮通过数。

### 29.2 各片技术验收条件

| 片 | 必须核准的格式边界 | 本片需补齐的正反例 |
| --- | --- | --- |
| a2a／f2a | 以 49 为起点。列清 family 替换旧 genus、去旧文本身份、父节点、修订、资料语言、角色默认、分布地点和多期记录的具体列、键、索引及单值列去留。地点与多期记录各有稳定 ID，首选分别约束已知年和未知年。桥只保护引用 | M1、M2。验证同码不同 ID、双角色默认、成环、同年并发首选、零值和半对坐标、音频和视频错绑拒绝。目录独立保存后取消父草稿，确认旧稿、层和未改记录不被重写 |
| a2b／f2b | 基于当前候选及 a2a 复核，明确名单、角色、词项、引用、修订与历史。已有证明和许可随现有路径保真或裁切 | M3、M8。带入后换源保留角色并集，同类批量一项过期全批回滚。验证原件持有、释放和适用交换恢复 |
| a2c／f2c | 基于已验收的 a2b 按实际需要增加桥修订及生成来源。审阅单向活动规则唯一性、样例、旧引擎、宿主及目标绑定、历史与恢复实际列集 | M5、M6。未选语言逐字保留，跨界、过期、层必填缺项、最后一段失败均无半层。断响应重试只建一层，重做不重算。重开及独立恢复按 ID 核对共享语段、层字段、正文范围和来源 |

### 29.3 每片的放行记录

1. **先审增量。** 对照上一片已验收格式，列出新增、变更和移除的表列、约束、索引、写入入口、读取者和历史用途。字段宿主或引用保护未明确时不通过技术验收。
2. **同一候选验证。** 在同一提交上用真实建库、RPC、事务和历史验证本片场景。核对写入、重开、撤销重做、同号重试后的业务值。旧版、未知列和坏引用应被拒绝。冲突及写盘失败不得留下部分写入。记录平台、提交、用例、失败和复验结果。
3. **登记开发版本。** 对照格式 ADR、库版本、应用标识、DDL 摘要、表及列集和拒绝规则，用 [formatFreeze](../../../../src/db/desktop/formatFreeze.test.ts) 与实际建库重开交叉核对。按合入顺序更新开发版本与记录，不提前写入后片列。
4. **联合退出另记。** 各片运行 M1–M3、M5–M6 中相应场景，M8 在 Electron 合成项目核对双语、亮暗、宽窄、焦点、迟到响应、草稿与开关关闭后的数据保护。静态精稿、候选脚本和格式冻结本身不替代运行验收。跨项目合并仍归 1d-6g。

### 29.4 候选 50 与 51 冻结前验收

2026-12-21，macOS 27.3 arm64、Node 24.11.1、SQLite 3.54.1。仅合成数据。D1 A 对 §29.3 第 2 项作一次限定。各版本的源库、打包、安装、重开使用各自固定提交的生产实现。50 只核定其历史存储能力，旧 ensure 仍按 ISO 查找，ADR-0196 的最新业务行为在 51 验收。D2 A 将本机格式验收与发布候选验收分开。上述验收保留为开发基线。

**F01–F09 结构及恢复。** 在具有下列历史提交的仓库运行 `bash scripts/check-fieldwork-formats.sh`。[脚本](../../../../scripts/check-fieldwork-formats.sh)用 git archive 加载各版本，[用例](../../../../tests/format-preflight/history.ts)固定五份 DDL 摘要，逐库查记录、实际头、表名、外键和重开值。列数含生成列，索引只计显式定义。见 [ADR-0187](../../../adr/0187-project-language-directory-format.md) 和 [ADR-0188](../../../adr/0188-project-people-and-interlocutors.md)。

| 生产代码基线 | 验收结果 |
| --- | --- |
| 49 ca8d49b91、初版 50 155ddd25b、整数 51 f5a4e698a | 各 1 项，分别创建含两稿的合成库，关闭重开，按原版本导出并恢复四类包 |
| 50 5cd5ac2b3 | 10 文件 154 项通过，含历史回归与 5 项交叉检查。55 表、555 列、49 索引、57 触发器。49 库及包拒绝。初版 50 库结构不同，包缺 variety_kind，均拒绝 |
| 51 08cee60b9 | 5 项交叉检查通过。69 表、642 列、60 索引、72 触发器。50 库及包拒绝。整数 51 库拒绝，符合现行列和值约束的旧整数包可恢复，重开读回居住 1、受教育 12、习得年龄 5 |

- 四类为 JYT 单稿、JYM 整库交换、完整备份、每日备份。各自装入独立空目录再开库。核对单稿排除另一稿、主稿与语段 ID、正文，以及 50 起的同码父子、方案、零坐标和未知年份零识字率。每日备份按版本隔离，验证旧版不出现在新列表且按日期无法恢复，另将旧每日备份字节直接交给新导入器验证拒绝。同号初版 50 也不出现在可恢复列表。
- 两个目标版本均验证真实上一版库改大版本头仍被拒绝。拒绝旧库和旧包后逐字节核对原件，拒绝安装后目标为空。四类包分别加入未知列、移除必需列或制造悬空语言引用，均拒绝安装。反例初次限定错误信息时，悬空引用先被业务校验拦截，按实际错误复验。探针类型检查发现桌面 Statement 未公开 pluck，改用结果行读取。未修改任何生产读写规则。

**F04、F10–F12 业务基线 08cee60b9。** 各组有交集，不累计。历史撤销重做在本次会话内，关闭后核持久结果和回执。

- `node scripts/check-desktop-people-candidate.mjs` 51 文件 943 项通过。旧字段零命中。覆盖真实 50 夹具、人物、互斥、受话范围、导入撤回、冲突、写锁、进程中断、重投、历史跳转及恢复。候选套件含隔离测试，不能将其全部视作生产入口。
- Vitest 定向 27 文件 254 项通过。目录与身份、父草稿、单项及批量材料、文件持有、追加语言后另行绑定方案的撤销保护、桥预选及面板回归。旧桥空状态等仅记录现状。另验资料、证明、原件、文件锁 14 文件 199 项，包括音频错绑、原件替换和恢复。
- [同项目联验](../../../../tests/format-preflight/current51.test.ts)包含在 27 文件内。真实桌面会话保存人物、证明、材料关系、语言、词项和语段，重开后分四路恢复。每个目标再关闭、重开会话。核对身份、名单、角色、证明字节、回执集合及发号。单稿剔除无关稿与证明，保留 P002、P003 占号，下次自动发 P001。整库和两类备份均从 P004 继续。含受限原件的另一稿不能直接导出。
- [Electron M1、M2、M3、M8](../desktop-fieldwork-metadata-panels/design.md#冻结前桌面复验)按当前业务基线定向复跑。完整安装包、平台、真实地图、系统读屏等保持原待办。

复跑定向回归时，在本次验收提交使用 Bash 展开下列路径。若以后修改了业务代码，须重验受影响路径。

```bash
npx vitest run --no-cache --maxWorkers=3 tests/format-preflight/current51.test.ts tests/orthography-preflight/catalog.probe.test.ts src/db/desktop/{fieldworkBatch*,language*,material*,catalog,customFieldHosts,projectCreation,participantExchange,participantHistory,layerHosts,layerStructure,unitTextLayers}.test.ts src/pages/{DesktopMetadataDialog,MaterialFields,MaterialSource,ParticipantMaterials,fieldworkBatchDraft,projectLanguagePaths,useDashboardBatchSelection,LanguageMetadataWorkspacePage}.test.tsx
npx vitest run --no-cache --maxWorkers=2 src/db/desktop/{projectAsset*,participantProof*,projectLock.process}.test.ts
```

**F13–F14 本机冻结前验收通过。** 独立审查 PASS。初审指出仅验证父子关系不足以证明同码读回。补两行 ISO、方案归属、每日备份列表与按日拒绝断言后，审查者重新运行全部五个历史基线与 51 同项目四路恢复，均通过。Electron 由实施方定向运行，审查者核对记录。文档治理、变更、架构与类型检查通过。历史门禁覆盖 265 个方法、296 个登记场景，零违规。按后续决定取消两次单独冻结。本次不切换版本、开关或发布状态，不进入转换第一批。

## 30. a2a 生产库增量与实施次序

2026-12-14。对照当时的格式记录和候选建库代码与面板 §6.17、§6.18。基线 49 共 52 表。本地候选 50 已修改 4 张表的列定义，新增 3 张关系表，共 55 表。[ADR-0187](../../../adr/0187-project-language-directory-format.md) 记录列集和出口。以新建库验证，生产格式仍待核准。

### 30.1 逐表差异

| 宿主 | 拟写入生产格式的差异 | 保留与检查 |
| --- | --- | --- |
| languages | 增加可空 parent_id → languages.id、catalog_revision。最终候选另含子节点可选 variety_kind。genus 改为 family。删除下述 19 个旧列。为 parent_id 建索引，languages_iso6393 保留非空过滤，取消唯一性 | ID 非空稳定，Glottocode 保持唯一。新增时查自指、缺父和祖先环。学术谱系、角色和材料引用按各自字段保存。沿用 name_json、autonym、classification_path、subfamily、branch 及 §8.2 其余专业列 |
| project_languages | 去掉 dialects_json、vernaculars_json | 沿用项目、角色、语言的复合主键及角色内 sort_order。默认方案沿用现有复合外键，双角色改两行同事务，不增设全局默认列 |
| layers | 去掉 dialect、vernacular、variety_role 及联合检查 | 保留 language_id、layer_languages、bridge_id 与正文语言范围。保留 speakers.dialect。未改动的文稿和层不随项目默认项更新 |
| orthographies | 增加 revision，和 catalog_revision 一样采用非负安全整数，默认 0 | 复用 (id,language_id) 唯一键。示例字符、规范化、排序、字体及变体按 §8.2 分列或合并指定 JSON 键。保留未知配置，不启用第二套转换规则。桥修订与生成来源留给 a2c |

languages 删除项逐组核对，不能再从旧键补值。

- 两个身份列为 dialects_json、vernaculars_json。
- 五个地理列为 countries_json、administrative_divisions_json、latitude、longitude、location_id。当前桌面源码仅在 schema 中发现 location_id，不据此创建地点库。保留 macroarea 和 countries_official_json。
- 十二个单值列为 speaker_count_l1、speaker_count_l2、speaker_trend、speaker_count_source、speaker_count_year、endangerment_level、aes_status、egids、endangerment_source、endangerment_assessment_year、intergenerational_transmission、literacy_rate。使用领域、官方地位、记录程度和研究备注仍按 §8.2 写语言节点。

### 30.2 新增关系

| 候选表 | 列与键 | 写入和读回 |
| --- | --- | --- |
| language_distribution_places | id 文本主键，language_id 外键，sort_order 非负安全整数，country_code、description 可空文本，latitude、longitude 可空实数。唯一 (language_id,sort_order) | 按添加顺序读取，删除不重编号既有 ID。国家或地区沿用现有选择值，描述可独立保存。允许仅坐标。空白行不写入。坐标用显式双空或双非空再检查范围，避免半对通过空值检查。允许同名、同国、同坐标多条 |
| language_observations | id 文本主键，language_id 外键，kind、year、source、is_preferred，另有下述 8 个值列。year、source 可空，首选为 0 或 1，默认 0 | 普通索引 (language_id,kind,year)。仅首选行建立两个部分唯一索引，有年份按 (language_id,kind,year)，未知年按 (language_id,kind)。允许同年多来源和无首选。按 §23.4 同事务处理改年及切换首选 |
| fieldwork_asset_languages | (asset_id,language_id) 主键，分别引用 project_assets、languages，orthography_id 可空，和 language_id 共同引用 orthographies。反查索引按 language_id、(orthography_id,language_id) | 零行表示未选。资料类型按持久化宿主判断，音频和视频禁止方案。关系变更随资料保存，回收保留引用，清除时按现有生命周期解除。保护方案、语言及最后角色，不能靠级联清空引用 |

四种 kind 互斥。population 使用 speaker_count_l1、speaker_count_l2、speaker_trend，vitality 使用 endangerment_level、aes_status、egids，transmission 使用 intergenerational_transmission，literacy 使用 literacy_rate。本组至少一项有值，其他组列全空。沿用原枚举和 §8.2 的类型与上下界。年份、来源归记录，不能用来源文本去重。新增行 ID 显式非空，所属语言不可通过更新更换。两张子表分别以 language_id 引用 languages.id，使用节点修订保护写入，不额外保存地图副本、首选摘要或服务返回体。

### 30.3 实施顺序与风险

1. **先对照旧入口做负例。** 按 §47 的 1.1 分验默认 ensure、明确新建与选已有 ID。覆盖新建项目、项目信息、新建文稿及无界面的公开调用。保留草稿到正式 ID 映射和请求重试。同一草稿双角色只建一次，不同草稿同 ISO 不合并。Glottocode 冲突不得静默处理。
2. **同片切换格式与全部读取者。** 新库、[RPC 参数](../../../../src/db/desktop/operationContract.ts#L362)、目录投影、projectLanguages、metadataSnapshot、layerMetadata、projectIntegrity 和历史一起切换。清退 layerVarietyRename、useDesktopVarietyDraft、DesktopCreationVarieties 及层与文稿表单旧键。角色集合整组替换允许事务中间态，提交前复核项目与文稿双角色、节点父链、在用引用、回收层与桥端点。关闭界面开关也要能重开并保护数据。
3. **先打通撤销和冲突再放开编辑。** [目录回放](../../../../src/db/desktop/catalogHistory.ts#L88) 的更新分支只写名称、文字代码或桥规则，明细不含新增关系。新操作只回放本次受影响字段和行，保留稳定 ID，修订单调推进。切换首选、带角色建节点、双角色设默认各为一步。复核 [名称更新](../../../../src/db/desktop/catalog.ts#L325) 全删显示名的行为，保留未编辑的名称角色和语言版本。[自定义字段写入](../../../../src/db/desktop/customFields.ts#L997) 也须使旧语言草稿失效。角色变更核对 project.metadata_revision，不能误用文本的 form_revision。资料编辑核对修订和生命周期代次，不能借目录保存提交父草稿。
4. **接通关系和面板。** 先验项目语言与正字法，再接多处地点的手填、重开与地图，随后多期和使用记录、资料及稿层引用。资料路径对照 [现有编辑事务](../../../../src/db/desktop/projectAssetOperations.ts#L30)，只改语言也须生成历史和新修订。校验同事务修改采集信息时触发器与业务写入的最终修订，回执与再次查询一致。入口次序见面板任务清单。
5. **按 §29 放行。** 同一候选先跑库约束、业务读写、回执、重放与失败注入，再核对精确表列、索引、触发器、DDL 摘要及旧库拒绝。用实际发布驱动复核递归检查。M1、M2 及 M8 分开留证。地图服务未接通不影响手填和本地数据库验证，不能据此签收完整 f2a。

### 30.4 本次核验

静态比对确认 19 个语言列、2 个角色列和 3 个层列均存在，三个候选表名与 52 张现行表不冲突。未执行新建库验证。

本地 ca8d49b91，远端 main d2860f0d9。两者 src、electron、package.json 无差异。Node 24.11.1，运行现有 Vitest，用例均为现行行为。

- src/db/desktop 下 formatFreeze、schema、customFields、textLanguageRanges、catalog 五套共 44 项通过。projectMetadata 仅选项目回执、已用语言删除、注册回滚、工作语言引用、自定义字段修订五项，5 项通过，另 39 项未选。目录现有按码复用的通过用例需要补相反的新建意图用例。
- DesktopMetadataDialog 10 项通过，测试环境提示不识别 selectedcontent。LanguageMapEmbed.worker、languageMapEmbed.csp 和 LanguageMetadataWorkspacePage 共 22 项通过，同面板 §6.18，未重复累计。没有新库、六页签或真实联网验收证据。

## 31 项目人物与语段会话人实施提案

### 依据和现状

[TalkBank CHAT 手册第 75 页](https://talkbank.org/0info/manuals/CHAT.pdf#page=75) 的 %add 用参与者代码表示一位或多位受话人。[ELAN 添加参与者](https://www.mpi.nl/corpus/html/elan/ch02s04s10.html) 支持按已有参与者复制层属性。解语采用稳定人物引用与共享层，显示编号可改，层结构不跟人复制。两处仅作交互与语义参考，未承诺格式互通。

bcea25029 的 [schema](../../../../src/db/desktop/schema.ts) 已有 speakers、出生年、性别、姓名、备注、单角色及访问字段，name 要求非空，units.speaker_id 引用人物，addressee 仍为文本。[说话人控制器](../../../../src/pages/useDesktopTranscriptionSpeakerController.tsx) 已有列举、创建并指派及重叠校验。复用 [字段修订与回执](../../../../src/db/desktop/speakerFields.ts)、[现有记录入口](../../../../src/pages/DesktopUnitRecordDialog.tsx)和[转写记录字段](../../../../src/components/transcription/UnitRecordFields.tsx)。以下是候选技术方案，尚未冻结表名、格式号或接口。

### 分片和依赖

1. 先盘点姓名非空假设、说话人原有角色、字段修订、人物引用、回执与恢复检查。保留 speakers.id。允许缺实名，禁止用虚构姓名补非空约束。编号按项目内序列和已用编号校验，取消预览不落库。并发创建、撤销后新建和编号改名均不得串人。出生年和完整日期按精度互斥校验。沿用 §20 的同意、访问、原件指纹和证明定位合同。
2. 项目成员角色、资料角色、转写稿角色分别存关系。按人保存可重复语言背景和项目外语言标签，项目内精确关联目录节点。联系人资料隔离访问，普通分享、对外导出和 AI 默认排除私人联系方式。自定义定义带适用范围，按定义 ID 与人物 ID 读写，项目级字段不能误写入人物。人物保存以业务操作穿过存储端口，单事务校验人物及相关修订、编号、选项与反向引用，提交字段差集、证明关系、回执与一帧历史。取消零写入。证明文件生命周期复用原件机制，关联草稿不得提前改变人物。
3. 语段保留说话人外键。受话范围候选为未标注、人物集合、全体、不明确。指定人物时以语段与人物组成唯一关系，保存非空集合，其他状态不得带 ID。说话人与受话人共用项目名单，当前说话人在名单内保留原行位。按 [ADR-0189](../../../adr/0189-segment-interlocutor-exclusion.md)，同一归属语段的说话人 ID 不得出现在指定受话人集合。无冲突时说话人单选即提交。单段冲突须确认，移除原身份和改派在同一事务完成，共用一次撤销。批量对各段原集合逐人增减，部分选中补齐缺项。写入前按最新状态复核全部目标，存在冲突则整批零写入、不新增撤销记录，返回去重的冲突语段供计数和定位。无冲突时，受话人每次勾选、取消勾选、切换范围或清除立即生效，各自作为可撤销的一次操作。空集合归一为未标注，关闭菜单不再次提交或回滚。两个菜单的新建入口均已移至参与者管理。文稿名单由手动项和当前语段引用派生，解除引用后按剩余来源刷新。单段、批量、清除、继承、筛选、时间轴、拆合、撤销重做、回执重放及恢复共用归一规则。拆合遇到不同范围不得静默取首条或擅自扩人，实施前对照原有冲突处理验收。
4. 聚合读取从有效业务语段出发，按归属语段 ID 去掉层继承和多表连接重复，个人受话数仅取指定集合。聚合发言时长按人物与来源媒体稳定 ID 分组，用原时间轴半开毫秒区间排序合并，代理文件不另计。无有效时间只计条数。不同稿件没有共同来源证据时不按文件名猜测，无法定位来源的计时单列待核实。更新后失效人物详情、名单、检索和相关材料统计。查询保留现有片段筛选快照语义，按人物 ID 和身份进入，返回恢复位置。
5. 按 §33 的 B 方案严格拒开不兼容项目。用户说明无历史数据，不设计文本整理界面。实遇旧非空受话文本、旧角色或旧载荷不得丢弃、按同名关联或用空集合替代。保留原件，不提供迁移器。正式版本须同步核对项目完整性、备份恢复、交换入口及权限，跨项目合并仍按 1d-6g。受限姓名、证明路径和联系方式不得通过搜索、日志、诊断、历史展示或统计旁路泄漏。

### 人物增量验收

- 按 §31 决定匿名姓名、编号、人物扩展、受话范围及旧载荷兼容，核定格式和冻结矩阵。使用空库、含旧非空受话文本的合成库验证保护。
- 测单人双角色、同名异人、人物改名、退出项目仍被引用、删除保护、权限降级和失效证明。验证人物整份保存失败无部分写入，撤销、重做、结果未确认后核对同一操作 ID。
- 验证说话人改派、双向改派取消及确认后一次撤销、批量补齐与冲突整批拒绝、多个受话人、全体、不明确、清空、匿名建档、名单手工项与自动项、批量、拆合及跨层继承。两稿同源 10–20、15–25 秒并集为 15 秒，另一来源 10–20 秒后合计 25 秒。无时间语段只计数。
- 由未参与实施者独立审查真实写入至读回链路。提交前附项目关闭重开、进程重启、撤销重做、回执丢失、备份恢复和权限反例证据。

## 32 七页签与统一人物技术评审

2026-12-17，代码基线 dbaa67cbd。[七页签定稿](../desktop-fieldwork-metadata-panels/design.md#七页签与人物管理定稿)已采用。评审结论为可进入隔离验证，暂缓生产格式和写入实施。沿用 [ADR-0188](../../../adr/0188-project-people-and-interlocutors.md)、[ADR-0189](../../../adr/0189-segment-interlocutor-exclusion.md) 及 §31。以下为建议合同，表名和格式号未冻结，兼容策略见 §33。

### 32.1 入口与职责

| 入口 | 复用及调整 | 写入与读回边界 |
|---|---|---|
| 项目信息 | DesktopProjectInfoPage 负责页签与返回目标。共用目录分栏、摘要、分区、FormActionBar。各域控制器拥有基线、草稿和离开保护 | 基本信息、语言、地点、人口记录、人物分别保存。正字法切换只读，默认开关单独提交。切换对象前先解决未保存状态。保存成功后重读本域与概览，刷新失败只重读 |
| 参与者 | 沿用 [speakerFields](../../../../src/db/desktop/speakerFields.ts) 的修订检查与诊断重投。目录只取当前权限允许的显示名、编号、角色来源、计数 | 一次档案操作包含人物、角色变更及新增词项、背景、证明、自定义值。校验人物修订以及涉及的定义、证明和角色修订，事务中重读返回。取消不分配永久编号。材料分工仍由原材料入口改 |
| 语段 | [现有控制器](../../../../src/pages/useDesktopTranscriptionSpeakerController.tsx) 的列表仅取 id、name，按会话与稿件加载。改用共用人物投影和显式失效。右键、记录弹窗、转写字段与快捷操作共用一个命令 | 通过 [操作合同](../../../../src/db/desktop/operationContract.ts) → [desktopCall](../../../../src/db/desktop/desktopCall.ts) → 领域事务。移除自由文本受话人写口，保留其他记录字段。旧 speakers.assign、clear、createAndAssign、units.record.update 不得绕过身份约束 |
| 历史与查找 | [sessionEdit](../../../../src/db/desktop/sessionEdit.ts)、speakerHistory、unitViewScope 及现有片段筛选 | 同时刷新文稿名单、层、时间轴、筛选、人物统计及回显。按会话、稿件、选择快照丢弃迟到响应。权限变化清空旧投影及搜索缓存，重取后才显示 |

### 32.2 推荐存储与操作合同

- 沿用 speakers.id 及 §8.2 的成员、角色、证明关系。项目编号是所有人物都可用的显示编号，收敛早期仅匿名编号的提案。事务内分配，唯一约束兜底，自动序号高水位不随删除或撤销回退。允许仅编号，实名可空，检查既有 name 非空校验、排序、导入和所有直接取名处。出生日期按精度保存，不存年龄。旧单角色、同意值及语言数组与新结构的对应关系逐项核定，未知值不可擅自映射。
- 说话人继续存 units.speaker_id。受话人只在根段存特殊范围或 (unit_id, person_id) 唯一关系，反向索引支持人物筛选和删除检查。指定范围必须非空，其余范围禁止成员行。全体在场人员排除说话人，不展开、不贡献个人计数。与拼接文本或 JSON 名单相比，关系表可用外键限制删除并支持反查，代价是拆合、历史和交换要同时覆盖子表。避免双写旧文本。写入先消除冲突边，再改身份和范围、写目标关系，提交前校验完整集合并读回。恢复与完整性检查执行同一规则。
- 每个写命令要求操作 ID、项目会话、作用对象、预期修订与明确动作。指派带稿件、冻结的根段 ID、视图范围、目标人物或特殊范围及单段换身份确认的前态。受话人使用补齐、移除、设范围、清空等确定动作，禁止重试时按当前值反转。权限、名单、选择或受影响后代变化即返回过期，重新预览。无变化不生成撤销帧。
- [withEditReceipt](../../../../src/db/desktop/editReceipts.ts) 允许无操作 ID 直执，同号命中直接返回已存结果。新写入口先拒绝缺号，摘要绑定项目、动作和基线，回执只存稳定 ID 与修订等最低必要信息。先核验会话和权限，同号同摘要查已提交结果后按当前权限重新投影，不用陈旧基线拒绝已成功的重试。异载荷拒绝。未提交冲突整体回滚，不落成功回执。提交后才发布一次历史和刷新，进程中断遵守 P11。
- 受限姓名、联系方式、地址、证明路径不进入普通候选、搜索索引、回执正文、日志、AI 或普通导出。档案撤销所需敏感前态留在受控会话，权限下降后拒绝失权重放。完整包、普通分享、单稿交换和恢复分别验证引用闭包及授权，无法无损表达的目标格式明确阻断或提示需用户选择的损失。

### 32.3 反例评审与修正

| 风险路径 | 方案约束与验收 |
|---|---|
| [speakerAssign](../../../../src/db/desktop/speakerAssign.ts) 对显式同层目标递归展开后代。父段改为乙，根段已将乙列为受话人 | 在事务内复用同层、父级、重叠和 [筛选写保护](../../../../src/db/desktop/unitViewScope.ts)，先算实际写集再逐归属段检查。按根段去重。子段只读，直接写子段或清空子段均拒绝，禁止自动改写父段。批量有冲突则整批拒绝并指向来源。不可见对象只提示受阻，不泄露内容 |
| 三段中两段冲突，或单段确认后另一窗口已改人 | 批量零写入、零历史，返回去重冲突段。单段仅在确认前态一致时原子换身份。保存原批次和触发行，定位只暂停并移动到段首。逐段改派各自一次撤销，返回重查三态，不重放原批量命令 |
| [unitRecords](../../../../src/db/desktop/unitRecords.ts) 仍读写文本，[拆合](../../../../src/db/desktop/unitRecordTransforms.ts) 和 unitMergeFingerprint 也消费旧值 | 同步更新基线、拆分预览、合并指纹、删除快照、还原和重做。指纹按范围及排序后的 ID 集合生成。拆分显式核对字段去向。集合或范围不同的合并按既有冲突流程确认，禁止取首条。旧载荷不能按新集合解释 |
| 新添角色后另一个人复用该角色，撤销首次新增 | 撤销前核对词项引用和修订。有新引用时阻断整帧并说明，禁止连带删除或只回滚一半。先移出成员再查材料来源、层、语段、文稿及证明，保留有引用人物 |
| 同一人同时出现在项目、材料、两份同源稿及多个层 | 按身份与业务段去重，角色组分别去重。时长按人物、原件稳定 ID 合并半开区间，测试 §31 的 15 秒和 25 秒结果。材料时长不可替代发言时长 |

隔离逻辑推演使用三名合成人物。枚举每段 28 个合法状态，三段笛卡尔积对每个人分别执行说话人设置、受话人补齐或全选后移除，共 131712 例。75768 例因身份重合整批不改，55944 例满足互斥并保留其他受话人。当时假设子段可独立冲突，该假设已由 §33 的继承决定取代。此为内存规则实验，不覆盖真实数据库、回执或播放器。基线 speakerAssign、speakerFields、speakerInheritance 共 16 项通过，未覆盖新增多人关系。

### 32.4 分批顺序与放行条件

1. **隔离验证**。当前 schema 常量为 50，仍按 a2a 候选管理。使用合成新库、空旧库、带非空旧文本、旧角色和历史载荷的副本。验证外键、原子回滚、同号重投、旧客户端拒写及备份恢复。无历史数据免去人工整理流程，遇到未支持的非空值阻断写入并保留原件。兼容策略已选 B，格式另行确认，不占用版本号。
2. **公共布局**。可独立验证七页签、条件隐藏、目录与表单、窄窗返回、离开保护和默认开关。新写能力未就绪时不开放空入口。原窄窗方案菜单焦点超时单独复测。保留现行田野开关及退出路径，界面回退不绕过格式门。
3. **档案与名单**。通过格式门后接通项目角色、材料来源、隐私、匿名和自定义值。验证创建、取消、失败、截断写入、重开和同名异人，受限访问覆盖菜单、筛选及交换。
4. **指派与历史**。先接全量读写与拆合回放，再开放单段、批量、冲突定位和统计。新旧入口均受同一约束后才能启用。每批提供独立持久化审查、真实写入、关闭项目重开及进程重启读回、撤销重做和恢复证据。
5. **桌面验收**。按面板人物增量验收检查亮暗、中英文、长名、键盘、输入法、140% 字号、800×600、真实播放暂停、离线与失败恢复。核对使用指南和开关回退。跨项目合并仍归 1d-6g。

## 33 人物格式第 0 批隔离验证

2026-12-17 复核 02f994a4。确认候选 51 的结构方向及兼容方案 B。正式格式号、冻结和人物写入仍需另行核准。第 1 批公共布局沿用当前格式。当前生产常量仍为 50。试验只用可重建的合成目录，版本边界测试在测试进程内用 0x50524f42 代替发行号，关系测试直接传入试验建表语句。

### 33.1 可重复证据

运行 `npx vitest run tests/project-people` 覆盖 16 项。连同 src/db/desktop 下 speakerAssign、speakerFields、speakerInheritance、formatFreeze、dailyBackup、projectExchange、projectExchangePayload 七组基线，共 10 个文件 66 项通过。

- [候选结构](../../../../tests/project-people/project-people.probe.ts)保留 speakers.id，旧 role 和 addressee 只允许 NULL。根段特殊范围只存 everyone 或 unknown。普通范围用 unit_recipients 联合主键和人物反向索引，零行表示未标注。语段和关系两侧插入、更新均检查互斥。延迟外键先写关系再插入冲突语段时，同人冲突和特殊范围冲突都回滚。
- [角色与引用](../../../../tests/project-people/project-people-relations.probe.test.ts)分别保存项目、素材、文稿成员及多角色。角色必须引用角色类词项。未知值、空值、关键词和无成员的角色均拒绝。移出项目不改变材料分工。仅有项目身份和角色可删档，连带清理成员和角色，保留词典。分别只剩素材、文稿、说话人或受话人引用时均阻删。层与证明引用仍需在正式模型验收。
- 编号保留原文，比较键去首尾空白、做 NFKC、再去边界空白并按与区域无关的大小写规则归一。新增和改号共用唯一键。验证全角、大小写、组合重音、空编号、改号冲突及重开原样读回。数据库只保证键唯一，探针另行重算拒绝伪造键。正式接入须统一写入、打开和导入校验，并固定 Unicode 版本与大小写折叠测试向量。试验算法未做全字符一致性认证。
- 共用一段的转写、翻译共享同一集合。独立时间子段逐级继承，只有根段存储和编辑。试验创建时间子段并构造三级链，验证父段更改、清空、重开读回、子段名单与范围写入被拒、脱离父段和循环被拒。现有 speakerAssign 负责递归改派说话人，验证冲突拒绝与无冲突级联。独立审查指出只清父段说话人再把原说话人设为受话人，会令子段身份重合。试验用包含空值标记的说话人键和延迟复合外键约束父子在提交时一致，单改父段及同事务换身份漏改后代均回滚。生产批量命令须复查根段和后代基线，拒绝直接编辑子段。筛选显示有效值，计数按根段去重，拆合、撤销、恢复后重新解析归属。
- [写入与恢复](../../../../tests/project-people/project-people-format.probe.test.ts)验证批量第二段冲突回滚、档案角色失败无残留、模拟丢响应后重开同号重试。同号只验证回执摘要及异载荷拒绝，未验证生产并发基线。原项目与每日 JYM 恢复目录关闭重开后核对四种范围、人物编号、三类角色和合成媒体。另起 Node 进程只读核对两个目录的受话人 ID。
- [旧库保护](../../../../tests/project-people/project-people-compat.probe.test.ts)验证同号异构、异号同构及新旧客户端互拒不兼容项目和 JYM。仅配置、旧受话文本、旧单角色、历史回执及其他数据五类旧库均拒开，原库 SHA-256 不变。仅配置旧包被拒，未创建目标项目库，原包哈希不变。

### 33.2 兼容方案 B

遵循 [ADR-0086](../../../adr/0086-desktop-release-scope-and-format-freeze.md)。首发严格拒绝不兼容格式，保留原件。不做迁移器，不从仅配置项目复制语言或配置，不按姓名匹配。开发期只重建合成项目。项目同时校验版本和结构，每日备份按版本隔离。整包外层版本 3 沿用现状。若前版仍为 50，下一版暂称候选 51。前版仍按 §29 单独核定。

后续按 §32 验收生产入口、受限身份与外发、功能关闭时旧文本写入保护、异常库完整性、人物完整扩展字段、跨层撤销重做、Electron 重启和跨平台安装包。完整备份结果不覆盖单稿 JYT 投影，仍须专项检查默认全表枚举路径。

## 34 候选 50 前置验收复核

2026-12-18，macOS arm64，Node 24.11.1。以 7ba0c5b8d 为基线，复验本节所在提交的代码与合成项目。生产表列无变动，仍为候选 50，55 表，应用标识 1247367242，DELETE 日志。精确摘要及列集见该历史提交的候选记录。本节只记录本地前置验证，不核准冻结。

| 范围 | 同批验证及读回 |
| --- | --- |
| M1 目录、地点和多期 | [projectMetadata](../../../../src/db/desktop/projectMetadata.test.ts) 与 [languageDistribution](../../../../src/db/desktop/languageDistribution.test.ts) 覆盖同码独立 ID、父链、双角色默认、半对坐标、零值、未知年份和同年首选整步撤销重做。新增同修订两个首选请求，后者冲突，首个同号重投后只有一条 2025 年首选，关闭桌面会话并重新打开仍为 0 人。 |
| M2 资料与方案 | [资料操作](../../../../src/db/desktop/projectAssetOperations.test.ts) 覆盖跨语言错绑回滚、合法绑定撤销重做和关闭重开。[内容测试](../../../../src/db/desktop/projectAssetContent.test.ts) 核对音频与视频均只写语言，重开及独立 JYM 恢复读回原关系。 |
| F50-01 异常库与包 | 修复前 WAV、仅音轨 WebM 错绑均被备份保留检查接受。修复后普通打开、身份预检、导出、备份保留检查和异常 JYM 安装均拒绝，库文件字节不变，目标目录为空。无原件 JYT 按可判定的音频元数据拒绝。无法判轨的双用途容器在重连发布前检查同源资料，音视频均拒绝错绑且不落原件。 |
| 损坏与恢复 | [交换测试](../../../../src/db/desktop/projectExchange.test.ts) 模拟视频原件被错摘要 WAV 替换，保留缺损原件的代理恢复能力和语言关联。只在疑似错绑时核对本地原件摘要，不根据损坏替代件更改档案。 |
| 版本与历史 | formatFreeze、schema、projectIntegrity、projectExchangePayload、sessionHistory、historyJump、historyCoverage、editReceipts 等覆盖结构拒开、回执、历史及事务回滚。独立审查首次指出损坏视频和无原件重连风险，修正后复审通过，另验重连拒绝、截断、错摘要及还原后的三次重开。 |

定向 Vitest 33 文件 813 项通过，包含 365 项历史覆盖检查及 16 项第 0 批隔离用例。范围为 src/db/desktop 下 formatFreeze、schema、projectIntegrity、catalog、projectMetadata、languageDistribution、speakerAssign、speakerFields、speakerInheritance、sessionHistory、historyJump、unitMerge、unitSplit、operationContract、editReceipts、projectLock.process、dailyBackup、projectExchange、projectExchangePayload、openProject、historyCoverage、projectAssetContent、projectAssetOperations、projectAssets、projectAssetLifecycle、projectAssetPurge、projectAssetFiles、projectAssetCandidates、projectAssetImport、projectAssetMediaImport 以及 tests/project-people/project-people 三组原有测试。主工程及 Electron 类型检查通过。隔离构建补齐指南依赖与本地提交历史后，启用 Dashboard 的 Electron 定向用例 `1d2 asset library UI import duplicate edit preview and reopen` 中英文各通过一次，验证导入、重复处理、编辑及重开。异常包和错绑由上述数据库及桌面会话用例覆盖。

M8 公共布局既有证据见[面板记录](../desktop-fieldwork-metadata-panels/design.md#第-1-批公共布局验证)。同一干净发布候选的完整 M1、M2、M8，真实自配地名服务、限流与署名、安装包内驱动、适用平台签名和公证仍待发布专项。未启动发布，未使用真实项目，未改变布局开关或兼容策略。

## 35 候选 51 正式结构设计

2026-12-18。按 [ADR-0188](../../../adr/0188-project-people-and-interlocutors.md)、[ADR-0189](../../../adr/0189-segment-interlocutor-exclusion.md) 和本轮 A、B、A 决定，a2b 整体设计，档案与转写分批开放。当时的逐片冻结顺序已由 §29 更新。此处的 51 是候选称呼。只对合成新库执行 [试验 DDL](../../../../tests/project-people/project-people-round2.schema.ts)，未登记正式版本、生产摘要或客户端写入。旧版、仅配置库、旧包及未知历史载荷均按 §33.2 拒绝，原件不变。无迁移、按名配对或降级写入。

### 35.1 物理增量与宿主

相对 §34，第三轮试验为 55 张原表加 13 张关系表及 1 张发号记录表。下表及试验 DDL 给出拟用列、键和索引。沿用 §8.2 的非空稳定 ID、修订安全整数、外键及实际变化才递增约束。日期存有效公历日，空白文本归空，枚举不接收显示译名。正式建库应直接生成目标 CREATE 语句。试验复用了第 0 批建表文本，不能充当生产迁移脚本。

| 表 | 增量、约束与读写边界 |
| --- | --- |
| project | 增加 person_high_water、roster_revision，默认 0。前者记录最后自动发出的序号，后者保护项目成员、词项和角色变更。person_serials_sha256 保存发号表摘要，空表使用空字节串的 SHA-256。保留已有项目表单修订，标题编辑不覆盖名单。 |
| person_serials | serial 为正安全整数主键，automatic 记首次来自自动分配（1）还是手填（0）。每个自动序列可生成的已用号只记一次，不记人物、时间、姓名及自定义文本。无人物外键，改号、删档或撤销不删行。 |
| speakers | 沿用 id。code 存用户输入，code_key 非空且唯一，name 允许 NULL。保留 pseudonym、gender、dialect、accent、address、notes_json 和 access_rights。移除 role、language_ids_json 及相应旧修订键。profile_revision 覆盖整份档案，evidence_revision 单独保护证明集合，field_revisions_json 只存当前有效字段的修订，缺项按 0。 |
| speakers 扩展列 | birth_year 与 birth_date 至多一个，年龄只计算。地域用 origin、birthplace、raised_in、residence、residence_years。社会背景用 ethnicity、occupation、education、education_other、school_years、community_role、background_note。机构与联系用 institution、department、position、phone、email、other_contact、address。教育枚举与自填依[档案精稿](../desktop-fieldwork-metadata-panels/design.md#七页签与人物管理定稿)，年限为可空非负数，可含小数，见 [§46.5](#465-人物年限与习得年龄)。 |
| person_languages | 主键 (person_id,id)。language_id 引用目录且建反向索引，和 external_label 二选一，同人同节点唯一。relationship、from_childhood、acquired_age、proficiency、frequency、contexts、listening、speaking、reading、writing 分开存。指定年龄允许非负小数，自幼与年龄互斥，未知、不具备、不适用和未填分开。项目外语言不自动建目录。 |
| participant_terms | 体裁、关键词、角色按 kind、name_key 唯一。id、kind、is_builtin 不可原地改义，内置仅限角色，label、revision 管编辑。asset_terms、manuscript_terms 以 (owner_id,term_id) 关联宿主，仅允许体裁与关键词。两个方向均有索引。 |
| project_members、project_roles | 项目成员主键 person_id，角色主键 (person_id,role)。角色必须先有成员，允许零角色。删人物只可级联移除本人的项目成员、项目角色及档案自有明细。移出成员不删档。 |
| asset_people、asset_roles、manuscript_people、manuscript_roles | 名单主键 (owner_id,person_id)，角色再加 role。外键保护成员、人物及角色类别，按人物和角色分别建反向索引。材料、文稿各持独立名单，以宿主 metadata_revision、lifecycle_generation 保护。文稿只存手工项，显示时与语段说话人、指定受话人按 ID 并集。来源带入只复制选中角色差集，换源不覆盖既有角色或转移授权。 |
| units、unit_recipients | 保留 speaker_id，移除 addressee，增加 audience、interlocutor_revision。根段 audience 为 everyone 或 unknown 时无子表行。NULL 且无行表示未指定，有行表示指定集合。关系主键 (unit_id,person_id)，反向索引 (person_id,unit_id)。子段无私有受话范围。speaker_key 是虚拟生成列，用延迟复合外键约束父子说话人一致，不进入包的可写列。 |
| speakers 同意与 speaker_consent_evidence | consent_status 仅 NULL、granted、refused、withdrawn，另有 consent_date、consent_method、consent_conditions、consent_note。访问受限和匿名不再作为同意值。证明主键 (speaker_id,asset_id)，反查资产。original_sha256 绑定原件，start_ms、end_ms 同空或表示合法半开区间，口述定位需可验证原件时长。被引用原件禁止回收、替换或清除。 |
| project_assets、asset_sensitivity、manuscripts | 资料保留 sharing_allowed、access_text，增加 cloud_processing。敏感类别用 (asset_id,category) 去重，限 consent、identity、confidential-agreement。文稿增加 direct_text、cloud_processing 和 import_retracted。后者默认 0，仅在已删除稿可为 1，导入撤回与包恢复按 ADR-0191 处理。云端用途为 unknown、allow、deny，默认 unknown。只有直接新建纯文字且无来源的稿件能设独立许可，绑定或对齐来源时同事务失去资格并清空许可，解绑不自动回升。 |

词项与名单直接关联资料、文稿，沿用现有 fieldwork_metadata 的采集信息归属，不引入第二份采集记录。自定义值沿用 custom_field_definitions 与 custom_field_values，限定 speaker 目标和定义修订。layers.participant_label 仍是 ADR-0164 的描述字段，不解析为人物键。层锁、语段、名单、证明及自定义引用统一反查，回收中的宿主和未释放历史也在保护范围内。a2c 的桥修订和转换来源不进入本片。

### 35.2 编号、事务与回放

1. 编号按 §33 归一。显示值独立保存，所有创建、改号、恢复、包安装与公开重开都重算比较键，拒绝不一致、空号或重复。正式实现须固定并复核跨运行时大小写折叠样本。自动从 P001 起，三位为最小宽度。自动从上次自动号之后查找首个未登记序号，超安全上限拒绝分配。手工编号仅在比较键与自动序列的规范显示完全相同时登记，不推进上界。手工 Ｐ００３ 与 P003 占同一号，P3、P0003 仍是不同的自定义编号。上界随创建事务提交，失败回滚，删除、改号、撤销均不递减。
2. 释放的旧号可手工复用，项目内仍在用的号不可复用。撤销删除、撤销改号和重做创建按原 ID、原显示编号、原关系恢复。旧号已归他人、词项修订不符、权限不足或新增引用时整帧拒绝，不占新号、不改他人。没有永久禁用旧号的墓碑表。
3. 经 StoragePort、operationContract、desktopCall 进入单事务。核验项目会话、权限和非空操作 ID，再查项目与请求摘要。同号同意图按现权限重投，先于旧修订拒绝。不同意图拒绝。新意图先核对冻结的稿件、筛选、根段、后代、人物与词项修订，拒绝越权和过期。写入、读回和最小回执原子提交，随后发布一帧历史。空差集不发帧。权限降低失效受限前态及缓存。
4. 受话人 ID 按稳定顺序参与指纹，父子树按深度再按 ID 写入。先移除冲突边，父先子后更新说话人，再恢复指定集合。单段确认绑定完整前态，批量任何冲突零写入。拆分两段继承受话范围，合并对范围或集合差异要求确认。删除、拆合、撤销、重做共同保存归属根、后代结构及有序 ID 集。跨层统计按 §31 去重。
5. 旧 speakers.create、createAndAssign、assign、clear、patch、units.record.update 和拆合、回放、导入消费者必须同步切换或拒绝旧形状。只关闭入口不能保留旁路。档案只读投影优先化名，否则按权限显示实名或编号。禁止把受限前态写入回执、普通日志、搜索索引及 AI 请求。

### 35.3 备份、交换与授权

完整 JYM 按版本隔离，保留发号表、摘要、序号上界、原有 ID、角色、修订、证明与受限字段。恢复同时验证外键、业务键、主从关系、原件摘要、定位与用途资格，失败不覆盖原件。证明解除和历史清除分别核对附件、转码来源、资料原件的持有者。历史仍持有文件时不得回收。

按 [ADR-0190](../../../adr/0190-desktop-exchange-people.md)，普通导出保留范围内当前档案与身份。以下为匿名外发设计，§36 的单稿匿名试验仅用于该用途。选稿后先裁宿主，再收集手工项、语段两类身份、层锁、必要角色词项和语言闭包。包内匿名 ID 统一重映射，按包内身份从 P001 重建发号表、摘要及上界。排除项目名单、无关人物、证明、可复用授权、回执和联系方式。自定义引用、默认值、图内字段及附件无法安全裁切时阻断。敏感类别、同源证明、用途和所有关联人物同意状态均需在发送前重新检查，撤回令旧预览和重试失效。单稿的裁切试验不替代 §19、M7 完整外发验收或 1d-6g 跨项目合并。

## 36 人物第二轮隔离验证

以 34dcb97a6 为基线，macOS arm64、Node 24.11.1、临时 SQLite 与合成媒体。执行 `npx vitest run tests/project-people/project-people*.test.ts`，第 0 批 16 项、第二轮 10 项。连同 §34 中从 formatFreeze 至 projectExchangePayload 的 19 个桌面领域测试，共 24 文件 275 项通过。代码和证据均在本节所在提交。保留生产版本 50 与原格式记录，第二轮标记 0x50524f32 不分配发行号。

[结构与事务](../../../../tests/project-people/project-people-round2.probe.ts)使用真实 SQLite 外键、延迟约束及 withEditReceipt。直接关系测试向合成库传入试验 DDL。[包和重开](../../../../tests/project-people/project-people-round2.probe.test.ts)在测试进程内替换建库常量，并给公开业务校验、单稿目录裁切注入候选规则。项目打开、JYT 打包安装、每日 JYM 保存恢复使用现有实现。旧生产客户端不能读写此格式。

| 反例与正例 | 本轮证据 |
| --- | --- |
| 改号、删档、自动编号与历史 | 旧单角色、语言数组和文本受话人列均不可访问。只填编号建档，闰日合法、非闰日及双精度并填拒绝。释放 P001 后手工使用全角号，旧档恢复因占用整步拒绝。释放后按原 ID 恢复两角色、两条语言及出生日期。改号释放后手工使用 p002，关闭重开自动得到 P003。另验手工全角 P005 后删除，回执晚失败未占号，重试得到 P006。权限不足与角色已消失的恢复均无部分写入。 |
| 比较键与异常包 | 篡改显示值，使两个现用号规范化相同且旧键仍满足 SQL 唯一性。公开身份检查、JYT 安装、每日 JYM 有效性判断和恢复均拒绝，原数据库与备份字节不变，无目标数据库。 |
| [会话人、名单及回放](../../../../tests/project-people/project-people-round2-history.probe.test.ts) | 迟到选择、名单或后代变化均拒绝。两根段后一项冲突，前项及回执整体回滚。单段确认改派保留另一受话人，父子同步撤销重做。最初按 ID 写入导致 child 先于 root，复现 invalid inheritance，改为深度优先级后通过。旧帧拒绝。异意图及失权重投被拒，同号同意图重开重投后修订仍为 1。 |
| M3、M4 子集 | 两稿带入材料角色，第二稿过期时首稿也无改动。成功后各稿保留手工角色，移除材料角色不影响稿件。错类词项与被引用词项删除拒绝。直接文本绑定来源时须同时清除用途，解绑不自行回升。受控发送替身先通过一次正例，新增未确认参与者、撤回、过期预览与同源证明均零调用。 |
| 单稿 JYT | 真实选稿包安装至空目录重开，保留仅受话者和未发言名单成员，两者使用包内新身份。材料和稿件共享同一包内人物，排除无关项目成员、档案、私密联系方式和回执，清空用途。敏感资料和证明原件阻断该次输出。 |
| 完整 JYM | 原件摘要不符、定位越界拒绝。合法证明阻止删档和回收。原库和新目录恢复库均关闭重开，读回档案、两种语言、材料与稿件角色。另起 Node 进程分别只读核对 P001、序号上界 1、受话人 ID、证明范围 100–4000 ms 与原件摘要。 |

**放行边界。** 第二轮验证通过仅覆盖表中场景。合成命令、私有回放函数和发送替身没有接入正式 RPC、SessionEdit、云端或桌面界面。该轮未验证生产说话人入口的旧选择防护，格式 50 后续进展见 §38。正式切换前须以同一生产候选复核全部写者、拆合与非相邻历史、筛选并发、旧开关、敏感字段和复杂引用裁切、三类文件保留清除、故障恢复、全部实际外发点零发送及 Electron 进程重启。完整 M3、M4、M7 与跨平台发布验证仍待实施，不据本节冻结或开放人物写入。

## 37 格式 50 导出与备份的人物信息

[导出入口](../../../../src/db/desktop/projectExchange.ts)在内存快照中按用途过滤。普通整包与单稿保留当前人物数据。已有视频单稿分享对仅标注、视频原件、播放副本使用同一投影，所有语段均清空受话人，包括没有说话人或分析图的语段。媒体授权和原件复核不变。备份由内部调用方明确指定，不向界面开放用途参数。

普通交换排除内部诊断投递记录。仅为仍存在的文本稿保留 createText 或文本模式 createConfigured 来源标记，换用包内操作号和不可重投的全零摘要，移除原始标题与结果。仅当带稿件归属的 assets.import、assets.link、assets.unlink、assets.patch 结果仍与当前资料完整快照一致时保留。选稿再核对稿件、资料及每条关联。整项目保留未决的 assets.purge 凭据以通过资料完整性校验。匿名视频单稿不携带编辑回执。完整备份不应用上述过滤。以上规则不保证正文、音视频或其他用户填写的字段匿名。

### 回归证据

- [人物与语段](../../../../src/db/desktop/projectMetadata.test.ts)通过桌面会话新建并指派、改名、修改受话人两次。普通整包 JYT、单稿 JYT、普通 JYM 不含旧姓名、旧受话人、原始稿名和内部诊断投递记录。安装至空目录并打开新会话后读回当前姓名、化名、原 ID、说话人、受话人和文本稿来源。备份 JYM 另核对逐行回执相等。
- [视频分享](../../../../src/db/desktop/projectExchange.test.ts)验证三类包及安装后重开的项目库，受话人为空，匿名人物分组、层锁、语言证据仍在。源库及完整备份恢复库保留原受话人和档案。
- [未知回执](../../../../src/db/desktop/projectExchangePayload.test.ts)默认排除。[单稿资料导入](../../../../src/db/desktop/projectAssetImport.test.ts)回执往返，资料来源变更后不再带出旧值。遗漏未决清理凭据曾使三种整库 JYT 安装均报 asset reference is invalid，补入后[附件、来源文件和媒体](../../../../src/db/desktop/projectAssetPurge.test.ts)均能安装重开并核对原清理操作。
- [Electron 视频文稿](../../../../tests/e2e-desktop/video-proxy-workspace.spec.ts)在 macOS 开发构建使用合成 ProRes。取消和保存后原会话受话人均未变，代理 JYM 内无原说话人姓名和受话人文字。退出应用再启动，打开该交换包读到 S1 并播放副本。没有新增确认框。原件和仅标注包的受话人验证止于项目库重开。
- 独立复审首次发现改题、资料来源历史值和未选人物诊断摘要残留。修订后以生产导出、安装写入及 SQLite 新连接读回复审通过。连续选稿 JYT、整包 JYT、普通 JYM 仍保留当前稿名和文本来源。未覆盖其他平台、签名包和通用匿名选项。

在仓库根目录用 zsh 复跑。下列 Vitest 组合通过 37 个文件、871 项。Electron 另跑 1 项，使用本机的 FFmpeg 和同目录 ffprobe。项目首页和视频同步开关均须开启，旧测试首页及关闭同步的运行分别停在打开项目和生成副本之前。

```sh
npx vitest run --maxWorkers=3 tests/project-people/project-people*.test.ts src/db/desktop/{projectExchange*,projectAsset*,dailyBackup*,projectCreation*,manuscriptSource*,editReceipts*,projectMetadata,speaker*,projectIntegrity,formatFreeze,schema,unitTextLayers,textLanguages,foreignImport,historyCoverage,releaseChain,unitViewScope}.test.ts
VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 VITE_DESKTOP_VIDEO_SYNC_V1_ENABLED=true VITE_DESKTOP_VIDEO_ANNOTATION_ENABLED=true JIEYU_VIDEO_PROXY_TEST_ENCODER=h264_videotoolbox JIEYU_DESKTOP_TEST_FFMPEG_PATH=/opt/homebrew/bin/ffmpeg JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH=/opt/homebrew/bin/ffmpeg npm run test:e2e:desktop-project -- --grep 'video proxy workspace generates switches and reopens prores$'
```

## 38 现有说话人指派的并发保护

51-P0b 在候选 50 上收紧现有三个桌面写入入口。未改数据库、版本号、交换格式和默认开关。人物档案编辑的诊断投递与编辑回执跨入口查重留给 51-P0c。候选 51 的人物关系、编号与历史切换仍按 §35–36 单独验收。

[正文与波形菜单](../../../../src/pages/useSpeakerMenuSnapshot.ts)保留打开时的说话人操作。新建对话框保留原选择和操作号，切换文稿、层或筛选范围后失效。[选择状态](../../../../src/desktop/speakerAssignmentBasis.ts)包括稿件 ID、有序目标、按物理 ID 去重的整棵语段树及目标人物版本。每段核对层、父段、当前说话人和更新时间，每人核对 ID、更新时间和字段修订。共享文本层不重复计算。选择状态不含正文和姓名。

[正式写入](../../../../src/db/desktop/desktopCall.ts)要求非空操作号与选择状态。已成功的同号同请求直接读回原结果，同号异请求拒绝。新请求在回执事务内重新核验状态，已有筛选检查继续生效。任一目标过期，整批不改动，不新建人物、回执或历史。指派、清除和撤销让语段时间戳严格晚于本次操作涉及的所有语段原值，避免同一毫秒内清除再撤销使旧请求重新生效。新建并指派成功后，撤销只恢复指派，重做沿用同一人物。

### 回归证据

- [会话入口](../../../../src/db/desktop/speakerInheritance.test.ts)直接传入缺操作号、缺状态、后代改挂、人物更新和迟到批次。对无范围、全稿及重新预览的筛选请求，逐一核对批内未被中途修改的另一根段仍为空、已更新的三层语段保留新值，回执、名单和历史无新增。重开会话再读。固定时钟的清除再撤销反例修订前误放行，修订后拒绝。已提交的指派在清除和重开后同号重投仍返回原结果，库中保持清空。
- [批量指派](../../../../src/db/desktop/speakerAssign.test.ts)在新建、撤销、另建人物、重做、关闭会话并重新打开后核对原 ID 和两人名单。[回执](../../../../src/db/desktop/editReceipts.test.ts)模拟首次返回丢失。[控制器](../../../../src/pages/useDesktopTranscriptionSpeakerController.test.tsx)覆盖打开菜单后刷新、新建窗口重试及切换视图。
- macOS 开发构建使用合成项目。[中英文菜单](../../../../tests/e2e-desktop/transcription-merge-boundaries.spec.ts)打开后另行清除，旧菜单选择 Beta 被拒，父子两段读回空值。恢复父段后，单独改名使旧选择失效，重新打开能选择新名称。指派、撤销、重做、清除并撤销，退出 Electron 再打开，父子均读回改名后 Beta 的原 ID。[批量用例](../../../../tests/e2e-desktop/project-flow.spec.ts)选三段新建一人，撤销保留一人，重做三段恢复同名，重启应用核对各层语段与重启前一致。

- 独立复审通过。首审复现预览或写入未送达时换筛选、单独改名后名单未刷新、目标消失误报隐藏、共享层先后读取到不同版本。[筛选桥回归](../../../../src/pages/desktopTranscriptionViewHost.test.ts)覆盖三入口的两种传输失败，确认不会在全稿重发受限选择。已明确拒绝的请求按完成顺序保留最近 128 条，排队重试仍算在途。另验等待回执时 128 项编辑先完成、自动重试排在 128 项编辑后再次丢失回复，前者不扩大范围，后者仍能按原筛选找回提交结果。共享层状态不一致在客户端拒绝并刷新。名单独立刷新，不依赖语段列表改变。后代被隐藏仍显示筛选提示。

仓库根目录用 zsh 复跑。Vitest 27 个文件、664 项。Electron 启用批量编辑 6 项，含工作区和波形菜单面板检查，关闭时 3 项，包括分轨锁定重开。未跑全量桌面流程、跨平台或签名安装包。

```sh
npx vitest run --maxWorkers=3 tests/project-people/project-people*.test.ts src/db/desktop/{speaker*,operationContract,editReceipts,unitViewScope,unitMerge,untimedReview,historyCoverage,sessionHistory,historyJump,projectMetadata,client.requiredFields,formatFreeze,schema}.test.ts src/pages/{DesktopTranscriptionEdgeChrome,DesktopTranscriptionWaveMenu,useDesktopSpeakerLaneView,useDesktopTranscriptionLaneController,useDesktopTranscriptionSpeakerController}.test.tsx src/pages/{desktopTranscriptionViewHost,desktopSpeakerLanes}.test.ts
JIEYU_PANEL_THEME_AUDIT=1 JIEYU_PANEL_FOCUS_AUDIT=1 JIEYU_PANEL_THEME_SCOPE=motion-workspace,edge-delete-segment,create-and-assign-speaker npm run test:e2e:desktop-project -- --grep 'speaker inheritance menu assignment filtering undo redo reopen|transcription batch editing: three mixed skip states|desktop motion keeps focus|context menu waveform delete remains'
VITE_DESKTOP_TRANSCRIPTION_BATCH_EDITING_ENABLED=false npm run test:e2e:desktop-project -- --grep 'speaker inheritance menu assignment filtering undo redo reopen|speaker lanes split an overlap and keep the lock after reopen'
```

## 39 人物编辑与普通编辑的操作号

51-P0c 沿用 [ADR-0091](../../../adr/0091-field-revisions-diagnostic-delivery-and-later-milestones.md) 的两阶段投递。仅核对当前项目库内已有的 diagnostic_deliveries 和 edit_receipts。未增加表、列、索引或迁移，不改变交换包保留规则和版本号，格式 50、51 均未冻结。

- [字段编辑](../../../../src/db/desktop/fieldDelivery.ts)在查旧请求、补交和登记待投递记录时检查普通回执。人物修改要求非空白操作号，先查重再检查字段修订。来源、会话和书目编辑经同一公共路径。无实际变化且没有冲突时仍返回 unchanged，不新增投递。
- [普通编辑](../../../../src/db/desktop/editReceipts.ts)在查提交状态和事务内执行写入前，都检查本库字段投递，包括待补交及已确认。查状态返回 conflict，写入拒绝。非冲突的同号同请求保持既有行为。人物补交读取当前档案，不重复修改内容。[来源对齐](../../../../src/db/desktop/sourceAlignmentCompletionFlow.ts)还在项目写屏障内、创建备份前检查。
- 旧库若两边已有同号记录，双方都不得重放。项目仍须能重开。[资料清理凭据](../../../../src/db/desktop/projectAssetPurgeReceipt.ts)按原有资料 ID、未决状态、项目身份和请求摘要核对，只返回布尔值，不返回可重投结果。清理状态仍为未解决。没有自动修复重号、重新清理文件或补送旧诊断。

### 回归证据

1. [人物回执](../../../../src/db/desktop/speakerReceipts.test.ts)从正式桌面会话写入。最初 5 项反例均失败，修复后覆盖待补交、已确认、普通回执先写、旧库双记录、空白号和来源字段。检查冲突不新增人物、指派、历史或投递，不触发外部诊断。关闭会话并重新打开后，合法补交和重试保留姓名 After 与修订 1。旧重号保留，另用新号修改、撤销、重做、重开读回 Next 与修订 4。
2. 独立审查首轮发现旧库重号可能误伤未决清理，导致重开报 asset reference is invalid。[三类清理测试](../../../../src/db/desktop/projectAssetPurge.test.ts)复现后通过。用原基线 b3ac8718e 的正式入口先修改人物，再以同号模拟废纸篓结果 unknown，分别写出附件、来源文件和媒体合成库。独立审查者另起进程用修订代码重开三库，均读回改名后的 B，清理状态为 unresolved，重放、补交和再次清理均被拒绝。独立复审通过。仓库内回归在隔离测试库构造等价重号，另验替换为长度合法的错误摘要仍无法通过核验。
3. [来源对齐备份](../../../../src/db/desktop/sourceAlignmentBackup.test.ts)使用已被人物修改占用的操作号，拒绝后备份目录仍为空，两个语段原样保留。[中英文 Electron](../../../../tests/e2e-desktop/transcription-merge-boundaries.spec.ts)验证新建和改名两方向冲突，退出应用再启动，重试改名后仍只有原人物 ID、Renamed Beta 和姓名修订 1，父子段均指向该 ID，没有重复人物。[来源对齐桌面流程](../../../../tests/e2e-desktop/source-alignment-p3.spec.ts)另验证正常备份、撤销和恢复到新目录。

在仓库根目录用 zsh 复跑。桌面流程在单独工作副本运行，避免切换 SQLite 原生模块影响 Vitest。未跑全量 Electron、跨平台及签名安装包。

```sh
npx vitest run --maxWorkers=3 src/db/desktop tests/project-people/project-people*.test.ts
npm run check:desktop-history-coverage -- --base origin/main
VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED=1 npm run test:e2e:desktop-project -- --grep 'speaker inheritance menu assignment filtering undo redo reopen|source alignment P3: backup complete undo restore'
```


## 40 候选 51 第三轮隔离验证

51-P2 基线 275e6c83c，沿用 §35 与 ADR-0188、0190。只对合成项目使用 [试验 DDL](../../../../tests/project-people/project-people-round2.schema.ts) 和标记 0x50524f33。共享第二轮探针已改跑第三轮结构，§36 保留当时证据。结构总数 69，应用仍按候选 50 的 55 表运行，两个格式均未冻结。不引入迁移、旧包导入或生产写入。普通导出与匿名视频分享继续分开。

### 发号与读回

[发号试验](../../../../tests/project-people/project-people-serials.probe.ts)在建档或改号事务内校验比较键、当前规范号登记、自动序列连续性及摘要，再随档案和最小回执提交。按 serial 升序将每条十进制序号、冒号、0 或 1、单个 LF 编成 UTF-8 后依次计算 SHA-256。上界等于 automatic=1 的最大序号，没有自动发号时为 0。上界以内每个整数必须在表内，之后可稀疏登记手工号。摘要用于发现意外缺行或错值，不能抵御同时重写全部数据和摘要的行为。试验按全表核对，正式接入前需测量大名单批量写入开销。

[写入及重开](../../../../tests/project-people/project-people-round3.probe.test.ts)使用项目会话。手填最大安全序号及 P900000，自动首号仍为 P001。改为全角 P003 后按原号恢复，手工再次占用 P003 时重做改号整步失败。全部删档后保存每日 JYM 并恢复至新目录。原库和恢复库均关闭重开，自动得到 P002、P004，手工复用全角 P001，再次关闭重开读回三份档案及上界 4。回执落盘前注入失败，重开后旧档编号不变，下次仍能分配未提交的号。

### 写入、历史与异常输入

- [会话试验](../../../../tests/project-people/project-people-round2.probe.ts)将所选人物、原说话人和指定受话人的档案与证明修订纳入选择依据。最后一个根段的受话人变化时整批回滚，所选人改名后拒绝迟到指派。已提交的同号同意图先按权限重投。删档恢复还对照原角色词项及修订。交换回放、改号和删档恢复均为试验命令，生产 SessionEdit 尚未切换。
- 本轮试验的年限仅允许 NULL 或非负安全整数。当前候选已按 [§46.5](#465-人物年限与习得年龄) 支持小数。字段修订仅允许 §35.1 当前档案字段对应的驼峰键，缺项视为 0，拒绝重复、旧键和非安全整数。入库前检查包内数值类型，防止 SQLite 自动转型。库打开再检查存储值。模拟受损库绕过约束写入文字、小数或负数年限，身份预检拒绝且原文件摘要不变。
- [试验夹具](../../../../tests/project-people/project-people-fixture.probe.ts)只在 Vitest 内替换建库常量、补充业务与包类型检查及匿名裁切。[异常包试验](../../../../tests/project-people/project-people-round3-exchange.probe.test.ts)在 JYT、JYM 内分别改写修订、发号、年限或旧键，检查备份保留资格、安装拒绝及空目标目录。合法整项目 JYT 保留发号信息。匿名单稿试验额外核对源项目删档后保留的 P900000 不进入新包。普通单稿、外发授权和跨项目对应仍须生产专项验收。
- [旧字段门禁](../../../../scripts/check-desktop-people-fields.mjs)接入 `npm run check:architecture-guard`。候选 50 核对 24 个既有文件的命中数，版本变化后不再容许旧命中。范围为桌面数据库、桌面共享模块、桌面命名页面和 Electron 代码，排除测试与历史覆盖夹具。区分人物单角色与消息、项目语言等其他角色。静态扫描无法证明动态 SQL、同文件等量替换或其他模块已清退，切换前仍要核对全部写者并实际打开、回放和恢复。

### 独立复审与复跑

独立审查初次拦下四个反例。绕过 CHECK 的异常年限能重开，角色词项改版后仍能撤销删档，包中字符串修订会被隐式转型，字符串预期修订会使改号回执与库内值不符。补检后独立复审通过。隔离副本 38 项人物测试和独立追加的 9 项均通过。原库与完整 JYM 安装库关闭重开，按人物读回 P900000、P001、P003。受话人证明修订已变的批量指派无写入、无回执。匿名包重开可发 P003，源项目仍保留序号 1、3、900000。

本轮本地使用 Node 24.11.1 和 Node ABI 的 better-sqlite3。以下命令复跑仓库用例，范围含 12 项第三轮用例及 2 项旧字段门禁测试。独立追加用例与仓库用例分开计数。

```bash
npx --no-install vitest run --no-cache --maxWorkers=3 tests/project-people/project-people*.test.ts scripts/check-desktop-people-fields.test.ts src/db/desktop/{formatFreeze,schema,projectIntegrity,openProject,operationContract,speaker*,editReceipts,unitViewScope,unitSplit,unitMerge,sessionHistory,historyJump,historyCoverage,projectExchange,projectExchangePayload,projectMetadata,dailyBackup,projectAssetPurge,sourceAlignmentBackup}.test.ts src/pages/{desktopTranscriptionViewHost.test.ts,useDesktopTranscriptionSpeakerController.test.tsx}
npm run check:architecture-guard
npm run check:desktop-format-freeze
```

未在生产库接入候选结构，未验证真实多进程竞争、生产历史栈切换、Electron 重启、真实外发及跨平台安装。格式 50 的发布前置与 §36 未放行项继续保留。

## 41 候选 51 写入与历史合同预演

51-P3 基线 d4007a54f。沿用 §35、§38、§39 与 ADR-0188、0189、0190。仅 [合成会话](../../../../tests/project-people/project-people-session.probe.ts) 使用 §40 的 69 表和隔离标记。生产入口、版本、默认开关、项目文件及包版本均不改。格式 50、51 仍为候选。

### 41.1 业务操作与历史

[命令定义与输入检查](../../../../tests/project-people/project-people-command.probe.ts)是候选业务操作的可执行样例。每次提交带非空操作号。预览返回绑定会话、动作、修订和适用筛选范围的选择依据及冲突根段 ID。调用方不得传入 SQL、原始表行、历史快照或预计算后的修订。服务端分配稳定人物 ID，重新计算编号键并从目录核对引用。结果只返回受影响 ID，显示资料须按当前权限重新读。

| 动作 | 输入和变更范围 | 撤销与重做 |
| --- | --- | --- |
| create、edit | [人物档案](../../../../tests/project-people/project-people-profile.probe.ts)一次保存编号、姓名、化名、电话、出生年、居住及受教育年限、项目角色、目录语言。省略保留，空白可空文本归空，编号保留外观。projectRoles 为 NULL 时移出项目成员，为空数组时保留无角色成员。catalogLanguages 只调整目录关系，保留未移除行的稳定 ID、语言明细及外部描述。 | 独立创建撤销前检查所有引用。编辑仅推进变动字段的修订，整份变更推进档案修订，项目名单变化另增 roster_revision。恢复用原人物 ID 和原号，恢复或回改继续推进修订，失败不挤占别人的号。 |
| delete | 必须持有当前选择依据。项目成员、角色和语言随档案删除。语段、受话人、层锁、材料及文稿名单、证明依外键保护。自定义字段、默认值、图和未释放的会话人历史另查。 | 私有会话保留原档案和关系。编号冲突、词项修订过期、权限变化或其他约束失败均不移动历史。 |
| assign | [会话人](../../../../tests/project-people/project-people-interlocutors.probe.ts)绑定文稿、同层唯一根段和整棵可见子树。speaker 设人或清空，add 补齐，remove 移除指定者，range 在全体、不明确和未指定之间切换并清空指定人。 | 只有同一根段可确认改派，确认绑定原动作和原状态。改派只清掉冲突身份，保留其他受话人。批量预览返回冲突段，提交整笔拒绝。按树深度写说话人，受话人只写根段。变更树共用严格晚于全部受影响旧值的时间。撤销和重做一次还原所有变更树。 |
| createAndAssign | 新档案、发号、全部目标树和唯一回执同事务提交。最后一段失败时不能留下人物。 | 只撤销指派，重做使用同一人物。 |
| undo、redo | 传当前栈顶票据，不能由调用方构造前态。回放本身也带操作号，重复成功请求不能多走一步。 | 同一事务中先校验栈顶、修订和可见范围，再执行反向变更。新编辑清除重做分支，失权立即清空敏感快照和旧选择资格。关闭后无内存撤销栈，已提交的回执仍可核验。 |

[历史事务](../../../../src/db/desktop/sessionHistory.ts)包住[编辑回执](../../../../src/db/desktop/editReceipts.ts)和业务写入。当前权限先于查回执，同号同意图命中后不再校验已过期的初次状态，异意图拒绝。新意图在事务内复核，读回后才允许提交。使用 afterHistoryCommit 发布一帧或移动一次指针。失败回滚后保持原栈，未变化时回执记录空结果、不发帧。诊断投递仍受 §39 跨入口查重保护，生产 speakers.patch 的两阶段投递不能用试验回执直接替换。

试验为小型合成库整项目比较修订，包含时间、字段修订、档案与证明修订、名单、词项、目录语言、文稿生命周期、层、语段树和受话人。未参与本次命令的其他修订也可能令预览过期。会话私有的逆操作用于验证写入顺序和跨帧恢复。正式接入须按作用域缩小比较范围，补齐 SessionEdit 的穷尽分支、文件持有、跳转与刷新的真实语义。试验的布尔授权、可见 ID 和目录语言选择不替代完整权限模型、筛选器或人物全部字段。

### 41.2 联合切换顺序

1. **锁定生产边界。** 先独立核定 50，按 §29 复核版本、表列、索引、触发器、摘要与旧格式拒绝。获得切换决定后才启用直接建库 DDL。旧库、旧包和未知载荷均拒绝，原件保留。无按姓名迁移、兼容双写或降级保存。
2. **同步改读写。** 通过 StoragePort 业务接口衔接 [operationContract](../../../../src/db/desktop/operationContract.ts) 与 [desktopCall](../../../../src/db/desktop/desktopCall.ts)。替换旧人物数组、单角色、字段修订和文本受话人。同步替换语言删除与目录历史反查、普通及无时间建段、录音、层锁、受话人菜单与表单。外部文件导入的身份对应须绑定预览、导入事务和历史。候选列表只投影当前授权字段。
3. **同步改历史。** 在 [sessionEdit](../../../../src/db/desktop/sessionEdit.ts) 将旧 speaker、assign、unitRecord 各自持有的旧值换成稳定 ID、关系差异及修订。语段删除、拆合、指纹、过滤保护和批量历史都要包含根段归属和有序 ID 集。覆盖连续与交错编辑、非相邻跳转、失败重试、失权、历史清除及恢复文件。不得将私有试验闭包写入项目。
4. **同步改交换。** [项目交换](../../../../src/db/desktop/projectExchange.ts)和[包校验](../../../../src/db/desktop/projectExchangePayload.ts)按 §35.3 逐表核定。普通整包保留当前身份，普通单稿按宿主和引用裁切，匿名视频按包内新身份重建关系和发号记录。完整 JYM 恢复原始关系、授权证明及回执。验证各包独立安装、退出重开、重投、缺失原件与失败清理。
5. **联合验收。** 旧字段门禁零命中后再核动态访问、正式写者清单与开关两态。相同候选跑真实 RPC、并发、写盘中断、进程重开和完整发布矩阵。各组放行前不开放参与者或会话人新入口。

### 41.3 隔离验收与独立复审

Node 24.11.1，临时 SQLite 合成项目。[档案与历史用例](../../../../tests/project-people/project-people-session.probe.test.ts)和[会话人用例](../../../../tests/project-people/project-people-interlocutors.probe.test.ts)共 9 项。复用 §40 的定向 Vitest 命令（通配符含新增脚本），本轮 34 文件 759 项通过。单独复跑本节可用以下命令。

```bash
npx --no-install vitest run --no-cache --maxWorkers=2 tests/project-people/project-people-{session,interlocutors}.probe.test.ts
```

- 两名同名人物交错修改，连续撤销五帧后无档案，重做五帧恢复原 ID。再撤销一帧并新编，重做分支清空。关闭重开按编号读回 P001 为 A1、P002 为 B2。另验移出项目角色不影响材料角色，撤销恢复语言明细，删档恢复后原库与完整 JYM 安装库重新打开均保留角色及原语言行。
- 单段确认换人，指定受话人只保留未冲突者。撤销、重做后原库和完整 JYM 安装库关闭重开，根段和子段说话人均为 b、会话人修订均为 6，根段受话人只有 c，子段无独立关系。批量仅补缺失目标。冲突、隐藏后代、旧确认或末段故障均无部分写入。
- 初次独立审查发现整批更新时间未统一、旧路径仅改人物字段修订或时间时仍可接受旧指派。修正后将其中一段时间设为 2090 年初，指派、撤销、重做均在整批最大值上依次递增 1 ms。字段修订与时间分别变化均拒绝旧请求。
- 独立副本复审通过，47 项仓库人物用例与 8 项独立用例共 55 项。回执与延迟外键失败均未留下部分数据或历史。新建并指派后撤销保留档案与角色，重做并关闭重开原库和完整 JYM 恢复库，同号重试仍是原 ID、P001、原目录语言及两段指派。普通整项目 JYT 保留当前身份并移除内部试验回执，匿名单稿验证同名不同人按包内 ID 对应。
- 仅验证合成会话和数据库连接级重开。未验证生产历史栈、真实多进程、桌面界面或云端，不能据此冻结格式。

## 42 候选 51 专项验收

P4 基线 901ddf0c0。P4 至 P6 依次做并发、语段历史及交换专项，导入对应与跨进程恢复联验，最后核对可复跑证据和生产放行条件。只用合成项目。试验 DDL 增加证明原件保护，隔离标记改为 0x50524f34。历史证据沿用各自提交的标记。无迁移，不修改生产版本及包版本，50、51 均未冻结。

### 42.1 并发与语段历史

- [选择依据](../../../../tests/project-people/project-people-scope.probe.ts)按文稿、选中树、现有及目标会话人、词项、目录语言和名单修订收集。手工编号检查占用者。会话和筛选仍由 §41 的随机标识约束。写入前在同一事务重新检查。历史暂保留全局修订比较，外部变化后新帧不能跨回旧代。
- [两个 SQLite 连接](../../../../tests/project-people/project-people-p4.probe.test.ts)分别写同一项目。无关人物改名后旧选择仍可提交，目标人物改变后拒绝。持有写锁时另一连接整笔失败，释放锁后原操作号重试，关闭重开查到唯一回执。独立副本 1 万档案上 100 次双段预览 24 ms、一次提交 81 ms，为本机观测值。提交仍全表复核发号和历史，不能据此推断生产延迟。
- [拆合与删除](../../../../tests/project-people/project-people-transform.probe.ts)仅限同层、无正文无标注的时间根段。已知笔记、自定义引用、历史映射、图及后代阻断。仅恢复可写列，虚拟 speaker_key 由数据库生成。拆分明确左、右或两侧，合并须同说话人且相邻，受话人集合或范围不同时明确选边。变更和回放都需未筛选的完整层。
- 跨帧撤销和重做以方向、栈顶票据及正整数步数定位。整条路径先核验权限、代次和可见性，反向操作在同一事务执行，提交后才移动指针。独立审查初次复现非外键笔记悬空及过滤回放改变隐藏排序，补守卫后复审通过。原库和完整 JYM 安装库关闭重开均读到还原段 u 的终点 1000 ms 和受话人 P001。末帧故障未移动数据、历史或回执，同号重试成功。

### 42.2 单稿和证明原件

- [普通单稿](../../../../tests/project-people/project-people-manuscript.probe.ts)先按所选稿件与材料取名单，补入说话人、受话人、层锁和自定义字段引用。沿人物语言、上级语言和自定义引用求闭包，裁掉无关成员、角色与历史占号。保留可见人物原编号，新副本只登记所带的规范编号，不承接源项目发号历史。清除可复用授权。完整项目交换及完整备份仍保留发号表。
- [匿名试验](../../../../tests/project-people/project-people-exchange.probe.ts)由夹具显式选择，重建身份和编号。不能安全处理的复杂引用或敏感原件拒绝导出。两种试验都借用单稿 JYT 容器，不能替代正式视频三种输出的授权检查或媒体脱敏。普通导出仍可能包含姓名和联系方式。
- [证明原件试验](../../../../tests/project-people/project-people-p4-exchange.probe.test.ts)分别写入合成媒体、附件及来源文件，阻止证明仍持有时修改摘要、改换路径、进入清理或回收。完整 JYM 安装到新目录，关闭重开核对三个证明关系和文件字节。仅验证数据库持有保护及真实文件恢复，未调用系统废纸篓或真实外发。
- 交换独立审查补测四项，修正三处边界后 12 个文件 58 项通过。普通单稿保留三跳引用，匿名单稿遇内嵌人物引用拒绝。证明时间拒绝字符串及越界值，重开读回 [100, 200) ms 和原件摘要。损坏原件仅剩有效代理时仍可能生成 JYM 字节，但不能取得完整备份资格或安装为含证明的项目。无证明媒体仍可恢复代理。

## 43 候选 51 导入与恢复联验

P5 基线 5d717e11。只在[合成会话](../../../../tests/project-people/project-people-session.probe.ts)验证外部标注**解码完成后**的单一语言时间层。输入采用已有媒体资料，试验中对象语言和工作语言相同。未接真实文件解析、暂存文件、生产导入预览或桌面历史。无旧项目、旧包转换。

- [导入命令](../../../../tests/project-people/project-people-import.probe.ts)要求每个来源键明确指向已有 ID 或新建档案。未使用、遗漏、重复、映射后身份冲突和失效资料均拒绝。预览绑定完整行、对应决定、会话权限与视图、名单、资料、媒体、语言和选中人物修订。提交在事务内重新核对。
- 建档、登记编号、写文稿语言和层、写双向指派与正文、读回及回执同事务。只发布一帧。撤销移除此帧新建的文稿和人物，原人物与发号记录保留。重做按原 ID 恢复。项目历史不保存试验闭包。同号同请求重试只返回原结果。
- [故障与恢复回归](../../../../tests/project-people/project-people-p5.probe.test.ts)初测发现工作语言遗漏、撤销级联删除新增名单，补齐双角色、完整性校验与引用保护。独立审查另复现语言标记丢失、正文编码失真、正文或受话人被静默跳过、回执未插入和重做漏写。现于提交前核对正文、ID、关系和回执，重做对照原快照，保留新生成的正文修订。失败保持原票据。新增的标记、音频、名单或其他引用阻止撤销。
- 独立复审通过。仓库定向 7 项及独立 10 项通过。两名同名新人物与已有档案分别对应，撤销后重做首次失败，再次重做成功。原库及完整 JYM 安装库关闭重开，读回原说话人 ID、两名受话人、联系方式和唯一回执，下号 P003。仓库另测普通单稿重开、匿名副本核对和独立 Node 进程中断未提交 SQL 后的新进程读回。按 §40 命令复验 37 文件 773 项通过。

## 44 候选 51 联合复验与生产条件

P6 基线 e03905f18。沿用兼容方案 B 和 §41.2 的联合切换要求。应用仍按候选 50 运行，候选 51 仅在合成库使用隔离标记 0x50524f34。没有登记版本 51、冻结格式、转换旧库或改动默认开关。

### 44.1 复跑

在仓库根目录使用本地依赖和与原生 SQLite 驱动匹配的 Node。第一条[联合检查](../../../../scripts/check-desktop-people-candidate.mjs)运行当前字段基线及定向回归。第二条按候选 51 要求独立查旧字段，有命中时逐文件列出并返回 1。两条命令都不改变格式。

```bash
node scripts/check-desktop-people-candidate.mjs
node scripts/check-desktop-people-candidate.mjs --check-exit
```

### 44.2 证据与退出条件

| 检查 | 本次结果 | 尚需满足的生产条件 |
|---|---|---|
| [库与包双向拒绝](../../../../tests/project-people/project-people-p6.probe.test.ts) | 两边均拒绝对方项目、整项目 JYT 和备份 JYM，拒绝对方备份资格。项目文件及包字节摘要不变，安装目录保持为空。原结构重开后，50 仍能读回自由文本、单角色与语言数组，隔离库能读回原受话人 ID 与 P001。 | 独立确认 50。按正式结构重核版本、DDL 摘要和拒绝矩阵。 |
| [进程退出](../../../../tests/project-people/project-people-p6.probe.test.ts) | 子进程运行 §43 的导入命令。回执插入后仍在事务内时退出，重开只见原文稿和 u、v 两段，人物、发号、正文、受话人和回执均为空。另起子进程用同号重新预览并提交后退出，重开重投此次完整请求，仍仅一份新文稿、一段 recovered、说话人 P001、受话人 P002、一条回执，新会话无撤销帧。 | 仍需桌面主进程、正式 RPC、生产历史栈、权限、并发写入和真实文件故障验收。 |
| 旧字段退出 | 当前 50 基线通过。按 51 零容许检查为 HOLD，24 个文件共 149 处静态匹配，含语言反查、菜单、读写合同、拆合与交换路径。匹配数不等于业务入口数。 | 同批清退旧读写与历史，复核静态规则覆盖不到的动态路径。 |
| 产品及发布 | §42–43 覆盖部分合成场景。 | 复杂正文与标注拆合、真实标注文件导入、材料清理、视频授权与脱敏、开关两态、Electron 和发布矩阵仍须按 §41.2 联验。 |

Node 24.11.1 联合回归 38 文件 776 项通过。独立副本复审 3 项通过，旧字段退出检查同样返回 1。结论为隔离预演通过，生产切换暂缓。仅旧字段扫描清零或通过当前结构一致性检查，均不能代替冻结决定。

## 45 候选 51 生产联合切换准备

基线 7e97b78ad。本轮仅使用合成库、合成文件和临时目录。现有应用按候选 50 运行。兼容方案 B 与外部标注导入撤销 B 是两项独立决定。均不涉及旧库迁移，不登记或冻结正式版本。

### 45.1 从生产入口定位写入与回放

在仓库根目录执行以下命令。第一条输出带文件行号的字段清单及按场景展开的 JSON，第二条仅按候选 51 检查旧字段，第三条验证当前 50 基线和隔离试验。

```bash
node scripts/check-desktop-people-candidate.mjs --inventory
node scripts/check-desktop-people-candidate.mjs --check-exit
node scripts/check-desktop-people-candidate.mjs
```

[入口清单](../../../../scripts/lib/desktop-people-cutover.mjs)从实际操作合同读取方法策略，从 desktopCall 和 exchangeCommands 读取处理函数，按场景关联[历史登记](../../../../scripts/desktop-history-coverage.json)。本次圈定 63 个方法、71 个场景。calls 只列处理函数内直接出现的具名调用。清单是逐项复核的起点，不能证明调用可达、权限正确或全部动态路径均已覆盖。仍需独立运行全库历史门禁。以下各组必须在同一生产候选上通过。

| 范围 | 当前依赖 | 切换时的验证 |
|---|---|---|
| 档案与目录，9 个方法 | [人物字段](../../../../src/db/desktop/speakerFields.ts)走诊断投递，建档走编辑回执。语言删除与目录历史反查旧数组。[引用搜索](../../../../src/db/desktop/customFieldReferences.ts)直接读取姓名。 | 单角色、语言数组及旧修订键同步退出。编号、角色、语言对应和字段修订同事务。列表、搜索和重投只返回当前获准字段，跨投递通道拒绝重号。 |
| 身份与投影，11 个方法 | [说话人选择](../../../../src/desktop/speakerAssignmentBasis.ts)使用人物和物理语段基线。[菜单快照](../../../../src/pages/useSpeakerMenuSnapshot.ts)保留原说话人操作，却从刷新结果取受话人。当前受话人经姓名菜单进入语段记录。 | 两个身份都绑定打开时的根段、后代、筛选、权限和人物修订。多人按 ID 去重。受话人退出普通记录和拆合字段选择器。共享时间轴、配对阅读、未对齐段与层锁读回同一选择。 |
| 建段与结构，23 个方法 | 有时间、无时间、录音、模型接纳、连续建段、拆合与删除共用语段读写。[来源对齐完成](../../../../src/db/desktop/sourceAlignmentCompletion.ts)经 unitSpan 暂存和恢复，层删改经 layerHistory 持有层锁。 | 正文、子树、分析图、语种标记与身份同步恢复。补来源对齐预览指纹、删层恢复、清除和过滤下的隐藏段。录音既有段写草稿与新建段的历史策略分开。 |
| 回执与回放，12 个方法 | [SessionEdit](../../../../src/db/desktop/sessionEdit.ts)中旧档案、指派和语段记录分别回放。客户端丢响应后用 units.inspectEdit 查回执。 | 替换帧、冲突判断、跨域跳转、旧撤销入口和重投摘要。提交后发布历史。失败保持指针，清除时释放引用。 |
| 交换与回收，8 个方法 | [导入](../../../../src/db/desktop/foreignImport.ts)在单次文件内按来源名称缓存人物，普通项目、单稿和视频副本沿用不同裁切规则。 | 预览明确对应，导入与撤销按 §45.3。普通交换保留当前身份，匿名副本重建身份及编号，完整备份校验全部关系与证明原件。独立验证回收恢复和最终清理。 |

另行核对非 RPC 的 [openProject](../../../../src/db/desktop/openProject.ts) 直接建档、[安装校验](../../../../src/db/desktop/projectExchangePayload.ts)、[每日备份](../../../../src/db/desktop/dailyBackup.ts)、Electron 打开包及导出文件。入口开关不能改变落盘格式。正式启用前禁止用试验 DDL 建真实项目。切换失败时保留原库和原包，不能用 50 写回新库。

### 45.2 格式 50 对照与旧字段检查

[桌面会话对照](../../../../tests/project-people/project-people-cutover.probe.test.ts)通过 createDesktopClient、callDesktopSessionWithVerifiedFiles 和正式合同进入 SQLite。夹具只负责准备合成项目和提取历史票据。客户端与主进程业务函数在同一 Node 进程内调用，未经过真实 Electron IPC。

- 建两名同名人物后改第一人的角色与语言。过期指派被拒。有效指派丢失响应后通过查回执交付，未再次写入。自由文本受话人经记录写入，连续撤销两步、重做两步。原会话关闭重开及完整 JYM 安装读回原说话人 ID、角色、语言和受话文本。重开重投未新增历史。角色、受话人或导入的混合新旧请求被拒。
- 记录上述路径实际准备的 SQL，在内存试验结构重新编译。人物和语段各有 SELECT、UPDATE 两类不兼容语句。另用旧建档函数验证缺少必填编号时写入失败，无残留档案。该负对照用于发现不能只换 DDL 的依赖，正式切换时替换为新写入正例和旧请求拒绝用例。
- [字段守卫](../../../../scripts/check-desktop-people-fields.mjs)扩大至 src 和 electron 的业务源文件，排除测试、字典及已核对的浏览器和 EAF 同名用法。对命中行及相邻非空行计算摘要，行号仅供定位。新增共享菜单快照、TimelineAnnotationItem 和 TimelineSegmentRecordMarks，补充回调、类型、属性和 SQL 写法。按新口径 27 文件 168 处，替代 §44 的旧统计。静态检查仍无法识别任意别名、拼接 SQL 或受限身份的间接传播。

### 45.3 标注导入撤销 B

按 [ADR-0191](../../../adr/0191-annotation-import-people-undo.md) 区分两个运行层级。

- **当前 50**。带 PARTICIPANT 的合成 EAF 通过真实文件授权和解析导入。项目已有同名人物时另建不同 ID。撤销使用 manuscriptCreate 软删除，人物与语段保留。重做并重开后文稿恢复可见，原两人同名、ID 不变，正文 spoken 只有一份。保持现有 D-exchange.importFile 决定。
- **候选 51**。[导入撤销试验](../../../../tests/project-people/project-people-import-undo.probe.test.ts)从解码后的标注行开始。绑定一个已有和两个新建同名人物，记录本帧拥有的新建 ID。阻断材料、层锁、证明、语言、词条和义项中的外部引用。失败不改变历史、档案、语段、编号或回执。在修订未变化的夹具中解除引用并重试，既有人物和项目关系保留，两个新档案随导入撤回。重投原请求不复写，重做恢复原 ID、编号、正文和两名受话人。原库和完整 JYM 安装库关闭重开分别读回。
- **过期与失败**。实际调用 setFieldValue 再移除语言引用会推进目录修订，原票据仍过期。禁止绕过重新核验。另在撤销写回执时注入丢写，整步回滚。同号重试成功后关闭重开原库及完整 JYM 安装库，仅保留 P001 和原资料，重投不复建，下次发号 P004。
- **分析建议**。独立审查复现了待采纳建议的悬空引用。语段当前分析图未必含有建议中的引用，必须另查 analysis_candidates.graph_json 中节点和关系的自定义字段。[引用检查](../../../../tests/project-people/project-people-references.probe.ts)供人物删除与导入撤销共用。用 submitAnalysis 写入节点引用导入语段、关系多选引用新人物，均阻止整步撤销。只有来源残留数据含相同 ID 时允许撤销。三例在原库和完整 JYM 安装库重开后均可 acceptAnalysis。历史可以恢复建议状态，被后续建议替换的旧记录若仍持有引用，也会阻断撤销。
- **生产切换验收**。不能在旧软删除之后直接删人物，保留的语段仍有外键。正式历史帧需区分新建与复用 ID，记录原关系、修订、恢复所需字段和资料持有者。先在同一事务内检查整批外部引用，撤回本次关联，再撤回本次新档案。重做先核编号和权限，再恢复原人物与关系。文稿在回收站时不能留下悬空引用，也不能绕过冲突检查单独恢复。正式处理、回收站恢复、永久清理、历史清除与丢响应重试要联合验收。按 ADR-0183 同步替换 annotation 分支决定及用例，保留 sourceOnly、LIFT 和转写区新建并指派的独立策略。

### 45.4 联合复验与放行范围

- Node 24.11.1 执行 §45.1 第三条命令，44 个文件 833 项通过。主工作区 npm run typecheck、check:architecture-guard、check:desktop-format-freeze 和 check:desktop-history-coverage -- --base origin/main 通过。历史检查为 257 个方法、276 个场景，零违规只表示登记与规则一致。
- 独立副本复核生产入口、旧字段及 50 对照通过。定向 2 文件 9 项通过，额外核查匿名导出等量替换、EAF 姓名改变和重做未恢复文稿。另一份独立副本发现 §45.3 分析建议引用缺口，修复前节点和关系两例均可错误撤销，修复后 [11 项撤销回归](../../../../tests/project-people/project-people-import-undo.probe.test.ts)通过。另由未参与实施的审查者在独立副本中交换引用方向，节点指向新人物、关系多选指向导入语段、无关残留三例复审通过。
- 本轮为切换准备。旧字段退出检查预期返回 1，生产切换继续暂缓。尚未验证 51 正式文件解析与导入预览、生产写入与历史、跨进程并发、真实 Electron 及发布矩阵。两个候选格式均不冻结。

## 46 候选 51 生产联合切换

2026-12-19，基线 5cd5ac2b3。独立分支 codex/people-51 的真实桌面入口使用候选 51。§45 中生产为 50、旧字段未清零的结论仅适用于切换前基线。只用合成项目。两格式均未冻结，不据此发布或打开真实旧库。

### 46.1 写入和兼容

- 新库、打开、交换安装、每日备份与恢复共同校验结构和关系。按兼容方案 B 拒绝旧库、旧 JYT 和 JYM，不原地升级或猜测文本指向。[合成 50 夹具](../../../../scripts/generate-people50-fixture.sh)提供跨版本对照。formatFreeze.record.json 记录本分支候选结构以验证一致性，开发基线按 §29 技术验收。
- 人物采用持久 ID。编号按 NFKC 与大小写归一判重。已发序号独立保存，撤回创建不回收序号。项目、文稿和材料的角色分别记录，语言引用、授权证明和关系均检查归属。受限姓名从名单、选择器和回执读回路径排除。参与者页保留只读边界。
- 说话人与受话人的选择基于当前人物和语段状态。根段保存受话集合或特殊范围，子段继承。批量冲突整步拒绝，拆分两段继承受话人，合并处理差异。单步回放和跨步跳转都校验可见范围。历史内部的授权快照不随 history.state 返回。
- 按 ADR-0183 和用户 2026-12-18 的批准，在历史清单登记受话人文本、单角色旧断言及场景的等效替换。保留原有操作、回放及重开验证，新增[多角色、人物 ID 集和过期选择](../../../../src/db/desktop/historyCoverage.speakers.ts)。登记检查只核对覆盖关系。
- 普通单稿按所选范围保留身份，内部回执按允许清单裁剪。视频分享先查权限，保存对话框返回后复核依赖，再在副本中重编身份。ProRes 桌面用例在分享包重开后读到说话人 P001、受话人 P002。完整备份保留原始身份和回执。

### 46.2 导入和历史

按 ADR-0191，在授权文件、音频、来源及选择仍匹配时，将人物对应、资料和语段写入同一步。撤销时保留复用人物、撤回新档案，保留原编号账，外部引用阻断整步。重做恢复原 ID。禁止从回收站绕过人物核验单独恢复。文件遵循原有按内容复用规则，回执丢写时回滚数据库和历史，已发布的共享字节可能保留。重选文件后可复用，不能将这些字节作为独占临时文件删除。

直接文本稿挂接原件或关联资料时撤回直接文本授权。逆操作只在来源、身份、权限和修订仍匹配时恢复。资料更新、关联与解除关联、导入及回放在提交前核对写入结果。采集信息触发器的修订增量也计入预期。共享媒体多次导入时，已验证的正反向资料回放只更新匹配的历史修订，外部变更继续阻断。

### 46.3 复验与独立审查

- 使用 Node 24.11.1，执行 `node scripts/check-desktop-people-candidate.mjs`。用 `--inventory` 查看 64 个方法、73 个登记场景，用 `--check-exit` 核对旧字段零命中。另跑 `npm run check:desktop-history-coverage -- --base origin/main`。
- [正式入口](../../../../tests/project-people/project-people-cutover.probe.test.ts)经真实文件授权、人物编辑、指派、历史和备份后关闭并重开会话。[进程测试](../../../../tests/project-people/project-people-production.probe.test.ts)用第二连接持锁，失败不写入，释放后重试只产生一条回执。子进程在回执提交中退出，重开无人物和发号残留。提交后退出，重开同号重投只读到 P001。
- 独立审查覆盖人物与导入、转写筛选与冲突、建库与交换恢复。复核修复了筛选下跨步回放、过期改派、授权与资料修订丢写、出处丢写和共享媒体交错回放问题。导入与资料复审 7 文件 161 项通过，含 35 项独立反例。两次导入同一 EAF，中间修改媒体，连续两轮撤销均仅留 P001，重做后会话重开读回 5 人、6 段和原对应。另验完整 JYM 安装重开。
- 桌面用例按 `npm run test:e2e:desktop-project -- --grep` 定向执行。项目信息与视频使用 Dashboard 开关，语段记录、跨视图徽标及无时间段落使用工作区入口。标注导入对话框由测试宿主驱动，正式导入经 RPC 验证。未恢复已退役菜单，未验收完整人物编辑面板、全量桌面流程或发行包。

### 46.4 本地记录

候选联合套件 49 文件 901 项通过，旧字段 0 文件 0 命中。历史覆盖 258 方法、278 场景、4032 个写入点，零违规。桌面存储、转写与公共菜单回归 204 文件 2228 项通过，限定环境的 projectFlowSeed 在 Electron 命令中单独通过。以上套件有交集。

```bash
node_modules/.bin/vitest run --maxWorkers=4 src/db/desktop/ src/pages/DesktopMetadataDialog.test.tsx src/pages/*Transcription*.test.* src/pages/*Speaker*.test.* src/pages/*Split*.test.* src/pages/*Merge*.test.* src/components/Timeline*.test.* src/components/ContextMenu*.test.*
```

Electron 用例分组复跑。项目入口使用 Dashboard，工作区独立测试使用默认入口。开启视频同步时同一 WAV 由视频元素承载，检查仍要求媒体就绪、范围请求返回 206 和 RIFF、定位到 600 ms。确认改派后先移开指针再用键盘进入菜单，避免悬停抢占焦点。

```bash
export JIEYU_PANEL_THEME_AUDIT=1 JIEYU_PANEL_FOCUS_AUDIT=1
export JIEYU_DESKTOP_TEST_FFMPEG_PATH=/opt/homebrew/bin/ffmpeg
npm run test:e2e:desktop-project -- --grep 'layer records slice|shared segment badges across views|1b7 approved recording dialog and mixed alignment queue'
VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED=1 VITE_DESKTOP_OPERATION_HISTORY_V1_ENABLED=false VITE_DESKTOP_FIELDWORK_PANELS_ENABLED=0 npm run test:e2e:desktop-project -- --grep '1d-1 annotation creation fields and references'
export VITE_DESKTOP_VIDEO_SYNC_V1_ENABLED=true VITE_DESKTOP_VIDEO_ANNOTATION_ENABLED=true
export JIEYU_VIDEO_PROXY_TEST_ENCODER=h264_videotoolbox JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH=/opt/homebrew/bin/ffmpeg
VITE_DESKTOP_DASHBOARD_V1_ENABLED=0 npm run test:e2e:desktop-project -- --grep 'layer records slice|shared segment badges across views'
VITE_DESKTOP_DASHBOARD_V1_ENABLED=1 npm run test:e2e:desktop-project -- --grep 'project information workspace|video proxy workspace generates switches and reopens prores$'
```

### 46.5 人物年限与习得年龄

2026-12-20，F-01／D-08。受教育年限、现居地居住年限和指定语言习得年龄分别对应 `speakers.school_years`、`speakers.residence_years`、`person_languages.acquired_age`，均为可空 REAL。沿用原有 0 到 9007199254740991 的数值范围，按 JavaScript number 精度传递，不设固定小数位。自幼时年龄必须为空。出生年、修订号及证明毫秒仍要求整数。

[表单](../../../../src/pages/ParticipantFieldsControls.tsx)区分不完整输入与清空，校验通过后才能提交。[整档保存](../../../../src/db/desktop/desktopInputChecks.ts)及 [speakers.patch](../../../../src/db/desktop/operationContract.ts) 的两个年限均用[同一数值规则](../../../../src/desktop/participantYears.ts)。原有整档历史、字段修订与原子事务继续有效。[包检查](../../../../src/db/desktop/peopleIntegrity.ts)在 SQLite 转型前拒绝数字字符串、负数和越界值，项目完整性检查同时核对三列。

仍为候选 51，不冻结、不迁移。旧整数结构 51 库与本次 DDL 签名不同，按 [ADR-0188](../../../adr/0188-project-people-and-interlocutors.md) 拒开并保留原文件。相同版本且载荷符合当前合同的整数包仍能安装到空目录。以 fe95c3b39 合成库验证，旧库拒开前后字节相同，旧 JYT、交换 JYM 与完整备份分别安装后重开会话，三项读回 16、0、3。此结果不扩展到格式 50 或真实旧项目。

[整档保存](../../../../src/db/desktop/participantWrite.test.ts)依次验证 0、0.5、1.5、12.5、16 与空值，撤销恢复旧值，重做和重开项目会话后读回原输入。[交换与备份](../../../../src/db/desktop/participantExchange.test.ts)验证 JYT、JYM 和完整备份分别安装、关闭重开，读回受教育 12.5、居住 0.5、习得 1.5，自幼语言年龄仍为空。

<a id="participant-local-evidence"></a>

### 授权证明的本地添加与联合保存

2026-12-20，D-03 至 D-05。沿用候选 51 的原件、证明、敏感类别和回执表，无迁移与格式冻结。用户采用专项 01 后实施。

- [人物保存](../../../../src/db/desktop/participantWrite.ts)只接受当前项目、会话代次和窗口的暂存候选。主进程校验本地源文件身份、候选内容和已登记原件。提交前在三类文件库按内容重查，重名不等于重复。不可用、已删除或未登记的同内容副本不得静默恢复。明确复用要求所选资料版本及摘要匹配，保留原件、来源和转写关系。候选令牌和本地路径不进入证明关系。
- [原件登记](../../../../src/db/desktop/participantProofImport.ts)、人物、证明时间范围、首次敏感标记和操作回执同事务完成。历史只生成一步。未提交时回滚发布副本并保留可重试候选，已提交时消费候选，结果未知先按同操作号查回执。主动解除保留原件与敏感性。撤销只收回本次新增的原件和标记，已有原件保留。其他引用阻止整步回放。目录自动检测和手动复用不得改绑受保护原件。
- [文件恢复](../../../../src/db/desktop/participantProofJournal.ts)在项目临时区写入发布或撤销记录，校验内容寻址路径、文件身份和摘要。持锁重开后由 SQLite 已提交状态决定，保留已登记、预存或被替换的文件。重做字节只放临时区，刷新同一会话时保留有效重做副本，撤销分支失效或会话结束时释放。新进程没有上次会话的重做历史。
- 独立持久化审查通过。首次发现的不可用同内容提示、中断遗留、会话刷新丢失重做、重新探测或手动复用产生多余副本均已修正复测。[联合回放](../../../../src/db/desktop/participantProofImport.test.ts)覆盖回执落库失败、重试、重复投递、跳转、冲突回滚、重开和文件身份。[项目交换及日备](../../../../src/db/desktop/participantProofRecovery.test.ts)核对 JYT 记录、JYM 原件与日备安装后重开、单稿导出限制、取消与撤销后不入包。另用合成 PNG 和 WAV 在首次写证明关系前结束子进程，待项目锁到期后新进程重开同目录，人物、关联、原件和敏感记录均为零，两处正式目录与暂存目录为空，两个源文件仍在。未模拟硬件断电。

<a id="47-五批收尾合同"></a>

## 47. 三批收尾合同

2026-12-21 按 [ADR-0196](../../../adr/0196-language-identity-and-batch-add.md)、[ADR-0195](../../../adr/0195-defer-fieldwork-permissions-to-export.md) 调整。第一批已实施，第二批单个材料已实施，第三批 A 已接入多目标事务与共享历史，第三批 B 已实施并通过本地自动化。沿用现有别名、人物、角色及材料词项关系。三批均不增加许可判断。原第四批改为第三批，分 A、B 两步交付。

### 第一批　目录与引用

- 1.1 新建项目、项目语言、资料、文稿、层和人物语言选择均按节点 ID。允许同级同名，即使路径、名称和 ISO 相同或都无 ISO 也只提示。复用指定 ID，明确新建分配新 ID。保存前按草稿 ID 区分，提交后按回执映射。保留同 ID 去重、层级、防环和 Glottocode 独立校验。
  - [新建项目](../../../../src/db/desktop/projectLanguages.ts)、[子节点录入](../../../../src/pages/DesktopLanguageChildren.tsx)与[选择器](../../../../src/desktop/languagePaths.ts)按身份区分同名节点。验同一方言下两条同名土语，分别复用第二条、新建第三条、取消、改名与撤销重做，重开后逐项核对引用。
  - **公开接口也在 1.1 范围内。** 保留 [client](../../../../src/db/desktop/client.ts) 的 `catalog.ensureProjectDefinition`。从[输入合同](../../../../src/db/desktop/operationContract.ts)经[桌面分派](../../../../src/db/desktop/desktopCall.ts)传入操作号与意图。[目录写入](../../../../src/db/desktop/catalog.ts)先核对回执。默认 `ensure` 遇到仅 ISO 匹配时返回 `language choice required`。指定 `intent: reuse` 和 `existingId` 时按 ID 复用，指定 `intent: create` 时明确新建。
  - **复用和新建分开。** 现有 `id` 只供无编码自定义身份。保留其校验和重试语义，不把它解释为可给有编码新节点指定主键。按 ID 复用有编码节点时，使用明确的已有节点选择，按项目和 ID 读回，不存在则拒绝，不补建。默认 ensure 对非空 Glottocode 先精确查找，唯一命中即返回原节点，未命中按新定义登记。两种情况都不再按 ISO 推断身份，差异仅提示，不覆盖原属性。明确指定的已有 ID 和 Glottocode 若指向不同节点则拒绝。参考库选取和显式新建遇到占用码须先按面板规则处理，不能借默认 ensure 悄悄复用。
  - **只给 ISO 时的确定结果。** 对合法定义，无候选时沿用首次登记。命中一条或多条都给出调用端可识别的“需选择已有节点或明确新建”业务提示，候选由现有目录读取。不得自动复用、隐式再建、返回原始歧义异常或伪造成功回执。沿用成功返回单个 `ProjectLanguage` 的合同。明确新建仍走 `create`，允许相同 ISO。
  - **必验反例。** 在同一项目用不同 ID 登记 A、B，ISO 相同，Glottocode 不同。经公开 RPC 用新操作号分别验证仅带 ISO 时提示且零写入，带相同 ISO 与 B 的 Glottocode 时返回 B，明确选 B 按原 ID 绑定，显式新建无占用码的 C 得第三个 ID。再验单候选不自动复用、重复 Glottocode 建新被拒、改码或确认去码后可建。提示与冲突不改目录、引用、修订或历史。复用不产生新建帧，同号同意图重试取原回执，不因候选后来增加而改判。重开核对 ID、引用及条数。
  - [目录测试](../../../../src/db/desktop/catalog.test.ts)区分编码规范化和身份匹配。[公开接口反例](../../../../src/db/desktop/projectMetadata.test.ts)核对同码、明确选择、占用冲突和重试，另验[无编码建档及重开](../../../../tests/e2e-desktop/language-registration.spec.ts)与[历史回放](../../../../src/db/desktop/historyCoverage.catalog.ts)。
- 1.2 新增按语言→方言→土语，保持已有合法父链。所有层级可引用，不提供移动。验跨项目、成环、删除和回收态保护。
- 1.3 编辑普通检索别名仅允许 `alias_type=search` 且 `source_type=user-custom`。写入、更新和删除均核对语言及别名 ID、类型和来源，保留 display、legacy、short、variant 及其他来源。检索结果按节点 ID 去重，同一别名可命中多个节点。[目录读取](../../../../src/db/desktop/catalog.ts)按行返回别名 ID 和来源，[提交](../../../../src/db/desktop/languageProfile.ts)时复核，不按文字覆盖整组。自定义值按适用定义独立保存，不覆盖项目值。
- 1.4 项目两种语言角色各自设默认方案，不回写已有资料、文稿和层。音频和视频只选语言。其他适用资料的方案按语言检查，保留无方案状态。
- 1.5 按 M1、M2、M8 定向复验受影响的地点、多期记录、目录独立保存与父草稿重放。未受影响的已有能力沿用原证据，联合退出复核缺口。返回时只合入父草稿实际差异，同字段冲突须提示。字体、排序、规范化、变体规则实际生效与转换归 a2c／f2c。

**2026-12-21 第一批本地验证**　`projectCreation.test.ts`、`projectMetadata.test.ts`、`languageExtensions.test.ts` 和 `historyCoverage.test.ts` 使用合成项目核对同名身份、别名来源保护、扩展字段、分角色默认、同年首选与使用领域的保存、回放和重开。父草稿由 [useMetadataFormDraft](../../../../src/pages/useMetadataFormDraft.ts) 在新基线上重放实际改动，双方修改同一角色时阻止覆盖，已删除的目录节点不能按新节点补回。定向回归共 50 个文件、882 项通过，包含 377 项历史覆盖。联合退出与格式冻结单独跟踪。

### 第二批　单个材料与第三批 A 的共用合同

开工先审[技术附件 §5.5](../../plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md#55-撤销重做)。名单带入按 §23.2，单项沿用资料与文稿各自的保存入口，只提取共用关系校验和事务内写入，不改造项目单项 RPC。体裁和关键词按项目及类别复用，保护预置角色，纠错见附件 §5.6。

- 快速建人只在草稿中使用临时身份。姓名与化名分别选填，查找词不入档，另收必填扩展，保存时自动编号。沿用[当前建档](../../../../src/db/desktop/participantWrite.ts#L102)及[成员写入](../../../../src/db/desktop/personCatalog.ts#L49)，初始项目角色为空。复用人物不改变已有成员关系或项目角色。取消或提交失败不占号。人物、材料关联、角色和新词项随材料保存，一笔事务、一个回执、一步历史。
- 明确区分本次创建与复用。撤销时撤回本次创建且仍可安全撤回的人物和词项。已有身份、已发编号记录保留。若任一新身份出现外部引用、后续修改或其他有效历史持有，整步拒绝，保留全部原值及历史位置。
- 重做恢复原 ID、编号和对应关系。占号或失权须拒绝，不另建替代者。重投原操作只返回原回执。转写区“新建并指派”的既有撤销语义保持不变。
- 共用历史记录需包含每个材料的稳定 ID、种类、变更前后自有值与关联、预期修订与生命周期代次、创建身份与修订、共享步骤和作用域、前后文件身份。仅持有必要文件标识，避免把原件、私密显示文本或路径写入历史摘要。
- 第二批在现有单项历史中记录一个目标的关系差异、创建身份和必要持有。第三批 A 复用同一目标载荷，扩展多目标事务与共享回放。不迁移单项 RPC 或现有历史。回放后仅更新本步已验证的修订依据，普通后续编辑不得自动视为同一基线。

#### 第二批单项验证

2026-12-21 已接入 `assets.patch` 和 `manuscripts.metadata.update`。宿主快照保留修订、代次和原有文件身份。[关系差异](../../../../src/db/desktop/materialRelations.ts)关联单个目标及本次新建的人物与词项，回执返回已保存的 ID。关系写入不触发宿主修订，沿用宿主单次保存更新。共享作用域用于保护历史顺序，文稿回放仅重定位实际写入的元数据目标。未引入批量操作或更改格式。

- `historyCoverage.participants.ts` 在公开入口核对操作号重试、共享步骤、撤销、重做和重开。新增人物按原编号恢复，已发编号保留。另见 `materialRelations.test.ts` 的后改、外部引用、必填扩展与重做冲突。
- `materialSave.test.ts` 验证同值修订冲突、权限字段拒绝、失败整步回滚、资料与稿件独立，以及 JYT、JYM、备份安装后关闭重开读回。独立纠错沿用目录历史，见 `materialTermRemoval.test.ts`。

### 第三批 A　多对象写入和历史

同一项目、同类、显式 ID，关联对象不自动加入写集。按技术附件 §5.5 的作用域登记一帧 `fieldworkBatch`。核对第二批名单、角色、词项的前后差异与回执，未修改关系不得重写。所有目标通过权限、代次和修订检查后同事务写入并读回。无变化不发帧，同号同意图只取原回执。覆盖文件持有和释放、回收清除、跨作用域 retarget、非相邻历史与末项失败。保留 P11 的进程边界。

2026-12-21 已接入 `fieldwork.read` 与 `fieldwork.batch`。仅接受已有名单、角色及词项的保持、追加或非空替换。未改变的目标也检查修订和代次。只给实际改动的宿主写入时间和修订，关联稿件仅参与回放保护。回执保留操作结果，重开后不恢复会话历史。见 [事务与回放用例](../../../../src/db/desktop/fieldworkBatch.test.ts)和[文件持有用例](../../../../src/db/desktop/fieldworkBatchHolds.test.ts)。

### 第三批 B　批量字段白名单

2026-12-21 复用第三批 A 的读取、回执与共享历史，预览和保存共用同一份逐目标计算。日期逐端修改，地点描述和坐标分别选择动作，经纬度成对提交。仅插入缺少的语言关联，回放核对资料信息行身份与原有绑定。见[资料批改验证](../../../../src/db/desktop/fieldworkBatchAssets.test.ts)和[面板验收](../desktop-fieldwork-metadata-panels/design.md#第三批-b-同类批量本地验收)。

资料与文稿均允许批改参与者及角色、体裁、关键词，动作限保持、追加、非空替换。追加同一人按角色并集。资料另可改采集日期、地点及追加已有语言。禁止批量创建身份、改编号、时刻、正字法、文稿语言、自定义字段、敏感类别、同意要求、证明与许可。不得借名单或角色变更覆盖现有许可。

资料语言仅接受保持或追加项目内已有的语言 ID。逐份读取当前绑定，按 ID 求差集，只对缺少的语言建立无方案关联，不采用默认方案。不得以共同模板调用[整组替换](../../../../src/db/desktop/projectAssets.ts#L48)。资料语言的替换、移除、清空、夹带方案及失效引用均须整批拒绝。更正仍由单项完成。

验两份资料的汉语分别绑定方案甲和乙，再向两份追加汉语和英语。各自汉语方案不变，新增英语方案为空。含音频和视频的资料不产生方案。重复追加不增修订或历史，部分已有只统计实际变化的资料。撤销只撤本次新增关联，重做与重开逐份核对。

### 三批联合复核（2026-12-21）

- 单项材料在同一事务中核对必填定义 ID 和修订，按变更集合的前后并集校验词项。保存结果的 `materialReceipt.people[draftId]` 提供正式 ID 和初始字段修订，`terms[draftId]` 返回正式词项 ID，包含同名复用。按原操作号重试返回原映射。普通读取不依赖回执。沿用已有回执存储与历史，无格式增量。
- [M1](../../../../src/db/desktop/projectMetadata.test.ts) 从最少字段建节点，写入专业字段、四组同年多来源和未知年份记录，仅换人口首选，修改使用领域，逐步回放，再单独改名和重开会话。多处地点、边界值与分角色默认方案沿用同文件的独立用例。
- [M3](../../../../src/db/desktop/fieldworkJoint.test.ts) 以真实桌面调用验证确认双角色后换源、两篇稿件过期时零写入、成功后跨稿撤销重做、重开读回及单稿 JYT 独立安装再重开。核对被排除的另一稿、人物和词项。JYM 走整项目 exchange 和 backup，见 materialSave.test.ts、fieldworkBatchAssets.test.ts。
- 批量预览和保存共用日期计算，非法日期按端点定位，区间倒置定位唯一改动端或结束端。单项冲突测试见 materialRelations.test.ts，回执重试与恢复见 materialSave.test.ts。批量历史仍按共享步骤回放。

- [M2](../../../../src/pages/DesktopMetadataDialog.test.tsx) 项目改名未提交，独立新建方案后提交与首次查证响应丢失，重试取回同一方案。确认丢弃父草稿，会话重开后原项目标题和独立方案均保留。另由 Electron 设工作语言默认、切回对象角色核对，进程重启后按语言 ID 和方案 ID 读回。
- 候选 51 用 formatFreeze.test.ts 对照正式结构摘要、表和版本，校验不兼容库拒开与字节不变。projectMetadata.test.ts 核对停用活动桥、回收层改桥来源整笔回滚。fieldworkBatchAssets.test.ts 覆盖资料引用下取消最后角色、完整性检查和缺失角色时整步重做拒绝。历史注册门禁 265 方法、296 场景，0 待登记，0 违规。以上均为本地合成项目证据，未冻结格式。

本地实施提交 `2509ccc49`。基于 2e2a03816 的扩大回归 78 文件 1068 项，补充正式结构、完整性与表单回归 8 文件 169 项。追加最后角色反例后，最终变更回归 15 文件 236 项。各组有重叠，不累计。historyCoverage.test.ts 单跑 385 项通过。独立复核发现的双端日期误定位已修复并复审通过。全量 CI、实体机输入及发布验收不在这些计数内。

#### 三批本地补验（2026-12-21）

- 正式候选 51 建合成库，沿用项目会话和实际表约束。projectMetadata.test.ts 中 joint closeout 分别验同 ISO 与无编码的同名节点、双角色默认值、两方案、跨语言错绑及删除拒绝、改名与回放、重开按 ID 读回。另验两个年份的 SQL 与 RPC 边界和旧文本身份键拒绝。生产 src 和 electron 未检出 dialects_json、vernaculars_json、variety_role 或 varietyRole 的读取。新建库证据不覆盖旧包迁移。
- 反例为层绑定撤销后直接用 SQL 停用桥或换源，外键仍完整，原实现两例均错误允许重做。正常修改桥规则的入口不提供这两种操作。layerHistory.ts 在同一事务恢复层和语言成员后检查受影响层（含回收层）的桥状态和默认语言方案。修复后两例均拒绝，层和历史栈不动。还原有效桥后可重试并重开读回。fieldworkBatchAssets.test.ts 从外部引用出现前的基线核对最后角色保护。
- 桌面表单联验见[面板记录](../desktop-fieldwork-metadata-panels/design.md#三批本机补验)。历史在同会话逐步撤销重做，关闭会话后核对持久值。格式冻结和同一干净发布候选上的复验仍按[共享检查](tasks.md#共享检查)执行。

## 手测调整验收

2026-12-22 复测 P1-1、P2-1、P5-1 不新增持久字段、历史类型或接口。两角色仍按各自的正字法 ID 或空值提交。启用前检查同一来源和目标的其他启用记录，冲突时不发写请求，允许独立保存草稿。删除按完整层集的父子边和宿主边判定，隐藏的从属层仍受保护，数据库继续复核。

按 [ADR-0200](../../../adr/0200-desktop-fieldwork-review.md) 执行。97b50f246 为手测基线。2026-12-22 完成以下增量及独立复核。前三批验收保留各自范围。

- P1 同节点双角色共享目录，分角色默认值按原键读写。P2 空白新行只属界面草稿，空输出和失败样例的存储合同不变。P3 继续验证来源、方向、名称、预览与提交一致，不改格式。
- P4 同时覆盖定时、未定时、共享写法、混合子树及跨界递归。桌面只提交时间、基线与按源语段 ID 分组的缺项值，解除旧对齐时另带确认。自动拆分仍保留显式文字切点的旧调用兼容，不从桌面发送这些参数。核对 0、否、失效引用、缺项、取消、并发变更与最短时长。预检与提交共用规则，原子写入。验拆分、撤销、重做、重开读回，重做不重新套用后改默认值。
- P5 核查 2026-12-21 的 41 个远端分支头均在本地。75 个本地及远端跟踪引用中 74 个含 DesktopTranscriptionLayerList，三个文件版本均保留 layerDeleteSoft。c8edb4d45（#739）只明确全局回收站不列层，未清退双按钮。本次统一为可撤销删除，不新增恢复入口。验删除 B 后同宿主 C 可编辑、宿主受保护、撤销读回与引用保护。P6 复用项目关闭流程，验关闭后释放锁、重开读回、历史清空及取消保留会话。

2026-12-22 在 23863afe8 基础上完成工作树验证。DesktopMetadataDialog 用新会话打开同一项目，分角色读回默认值。bridgeStore 覆盖空输出样例、草稿、启用与撤销重做。conversionEditing 真实关闭项目会话后重开，复核双写法共享语段、左右正文、草稿、语言范围、标记和会话人。unitSplit、untimedReview 覆盖三代跨界、无时间后代留左、短于 10 毫秒拒绝、补填缺项和部分输入整笔回滚。重做沿用原右段值，关闭数据库重开后分别读回父子段的值。旧左段已有缺项不拦截，拆分导致必填引用失效须回滚。旧的显式分配参数仅为兼容，默认路径不依赖它们。

独立审查发现左段历史缺项、跨段补填串值、时间点和独立草稿的删除风险计数及多级依赖问题。修正并补回归后复核通过。历史登记增加 units.split 直接操作。数据库、交换包格式和冻结状态不变。
