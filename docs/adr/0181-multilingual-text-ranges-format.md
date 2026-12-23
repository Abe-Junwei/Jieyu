---
title: 1d-4 多语言正文技术合同与准入验证
doc_type: adr
status: accepted
owner: repo
last_reviewed: 2026-12-12
source_of_truth: multilingual-text-ranges-format
depends_on:
  - ./0153-project-workspace-five-slices-and-multilingual-assets.md
  - ./0154-workspace-foundation-format-and-coordination.md
  - ./0165-transcription-form-ranges-format.md
---

# ADR-0181：多语言正文范围、草稿基准与格式 48

2026-12-12 用户批准修订后的技术合同、实施计划与 Pixso 精稿并授权实施。物理格式决定以本 ADR 为准，实施和验收见本文末节。产品语义沿 ADR-0153，语言详情按需显示。

## 1. 基线与选择

核查基线为主线 `82df707bc36293cf788d174aa2164b115c5ebb59`，格式 47，schema SHA-256 `d9dad1abc19002dafc5b5337e388147bdf7f5e560f434ba974bf21c9a111d67d`。1d-3 已合并且默认开放；不再保留额外观察期或“待提交”前置。

- 复用 `layer_languages` 及默认成员外键，不建立第二份语言目录。项目对象／工作语言同一 ID 在层内去重；保留成员顺序。每成员独立绑定本语言正字法，不自动转换正文。
- **复用 `project.form_revision`／`unit_texts.form_revision`，不新增 language_revision。** 正文及语言范围共享过期判断，避免两套计数器和交叉比较。形式对照仍有自己的范围语义，不把 `segmentFormRanges` 直接当语言映射器。
- **一个当前范围表，同时表达 confirmed／pending；一个关系化旧依据表。** 两种当前区间统一检查互斥，旧依据不参加当前语言投影。相比两个范围表减少跨表重叠漏检；相比 JSON 依据，外键、语言移除和包闭包可直接追踪全部语言引用。
- 沿用输入框／文本域、选区及 IME 守卫；不换富文本编辑器、不引依赖。操作位置映射借鉴 [ProseMirror StepMap](https://github.com/ProseMirror/prosemirror-transform/blob/master/src/map.ts)，复合／延迟外键沿 [SQLite 合同](https://www.sqlite.org/foreignkeys.html#composite_foreign_key_constraints)。[Unicode UAX #29](https://www.unicode.org/reports/tr29/)约束本次新写端点，不决定旧库存能否打开。

## 2. 冻结物理格式

完整候选见 [`scripts/probe-1d4-language-contract.py`](../../scripts/probe-1d4-language-contract.py)：`SAFE_BASE` 将两个 form_revision CHECK 收紧为安全整数，并将 `DRAFT_COLUMNS` 插入草稿建表定义；其后接新增表／索引 `DELTA`。这是新库定义的拼装，不对旧用户库执行 ALTER 或迁移。其余格式47 DDL逐字保留。

| 变更                          | 精确字段／约束                                                                                                                                                                                                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 项目／文本修订                | INTEGER，0…9007199254740991；INSERT 和正文／形式／归属 UPDATE 继续沿既有触发器                                                                                                                                                                                                                                 |
| `unit_text_drafts` 新列       | `base_text_id` 非空；`base_form_revision` 安全整数；`base_layer_language_basis` 64位小写SHA-256；`base_role` 非空；`basis_needs_review` 为0／1、默认0。前四列均NOT NULL，不允许只存base_body。历史基准ID／修订／摘要不是当前文本外键，允许草稿保留失配事实；导入既有项目强制review标记，防数值偶合被误认新基准 |
| `unit_texts_identity_layer`   | 新唯一索引 `(id,layer_id)`，供范围归属复合外键                                                                                                                                                                                                                                                                 |
| `unit_text_language_ranges`   | `id,text_id,layer_id,start_utf16,end_utf16,state,language_id,reason`；confirmed 必有语言且无原因，pending 无已确认语言且必有原因；`(id,layer_id)` 唯一；文本身份／层复合外键 `ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED`，层语言成员外键只延迟、不级联                                                   |
| `unit_text_language_evidence` | `id,range_id,layer_id,language_id,source_range_id,was_explicit,source_body,source_start_utf16,source_end_utf16`；语言必填，包括当时的隐式默认；范围／层外键 `ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED`，语言成员外键不级联；`source_range_id` 是历史来源身份，允许原范围已删除，故不是活表外键          |
| 索引                          | 范围按文本／起点、按层／语言；依据按范围、按层／语言。只按当前文稿批量读，不逐段全库扫描                                                                                                                                                                                                                       |

新增 **2 张表**及既有草稿表5列，基线表集加两表即完整表集；application ID、DELETE journal、无迁移器策略不变。审查修订后的完整候选DDL SHA-256 为 `5c68ee91c51cf6508cc6c3ef5cb1400b387c5dc77d1566b0f0eb34a194e16310`；增量摘要为 `ee0b81a38b44aa77f3959c19871a6376810be597babb1bf784ee0c9a694cacea`，精确定义为UTF-8编码的 `REVISION_CHECK + '\n' + DRAFT_COLUMNS + '\n' + DELTA`。前版两个摘要撤销。实施前重核 origin/main 仍为上述基线，正式冻结格式 48、完整表集及该摘要；不对旧用户库迁移。

SQL 只保证类型、状态和引用。领域写入与公开打开／导入边界还必须验证：仅文本能力层可有语言范围，范围在正文内、UTF-16 代理对完整、非空、confirmed 与 pending 合起来互斥；pending 至少有一条有效旧依据，confirmed 不带依据；旧依据坐标在各自 source_body 内，语言归属同层；形式与语言范围彼此独立，允许相互覆盖。source_body 只保留受影响片段及必要上下文，坐标相对这个片段，不为每条依据复制整篇正文。SQL `length()` 不是 UTF-16 长度，不能充当端点校验。

## 3. 文本身份、版本与写入基准

1. 槽位为 `(unit_id,layer_id,role)`。未物化槽位无文本行；首次正文／备注／确信度／录音／记录需要载体时创建稳定 ID，沿 INSERT 触发器领新版本。只改整段受话人不物化文本。
2. 存活槽位物化后，正文清空、清最后一项附着对象、撤销首次写入均保留原空行和 ID。UI 完成度、导出正文和空段判断以业务内容为准，不能以行存在判断有正文。结构销毁／替换槽位才物理删除，关联清理在同事务完成。
3. 领域写入共用 `unitTextIdentity.ts` 和 `textLanguageWrite.ts`：先检查基准，再写正文及两类范围。若现有触发器已经推进该行版本，语言步骤不再二次分配；仅语言／复核变更时显式推进共享计数器并写回该行。实际改变的每行至少推进一次。附着对象普通字段变更、空操作和回执重复不推进正文版本；事务失败整体回滚，溢出拒写。
4. `languageBasis` 带会话、槽位、textId、formRevision、baseBody，以及该层语言集合／默认／正字法的内容摘要 `layerLanguageBasis`。摘要从有序成员、默认及绑定生成，避免复用含所有正文内容的巨大层元数据 baseline。事务内重新核对；层语言变化即使正文未变也能拒旧请求。
5. **取消空槽位的项目计数器基准。** 首次进入可写编辑时，显式写操作 `units.prepareTextEdit` 先核会话、层／宿主／文稿可写资格，再在事务中复用或物化该槽位的稳定空载体，返回完整行基准；准备完成才接受此轮草稿。普通读、悬停、只读和仅改受话人不物化。取消编辑保留纯空行，不压内容历史、不计完成度；并发准备得到同一行。之后别处自动保存只推进项目分配器，不使本行基准过期。结构删除／宿主解除销毁槽位，重建或同ID恢复取新修订，旧请求仍拒绝；不再接受无textId的空基准。模型新建等内部入口可在自身创建事务内完成准备。
6. `units.updateText` 继续提交最终text及完整基准；可选replacement相对baseBody且须重建同一结果。`textSave.ts` 的put/read/carry/finish、IPC、client及工作区草稿同步保存／返回新增列，不能从重开后的当前正文补造原基准。正式保存即使baseBody相等也比较ID、修订、role、层摘要及review标记；A→B→A和删除恢复均拒旧。失配仍保raw_input及旧基准供人工恢复。查询、重开、撤销和包导入不能自动重设基准；只有明确复核，或同一操作回执证明成功的前序保存对其声明的精确后继草稿carry，才原子更新完整基准。carry／回执摘要覆盖全基准及rawInput，不再只更新base_body或只凭文字删除新草稿。
7. 撤销／重做快照保留文本／范围／依据身份和实际前后态，恢复内容时重新领更大修订；连续重放比较业务前后态，不能拿旧数字版本作为下一步的唯一历史守卫。后改、增加新关联和跨对象共享历史仍沿既有拒绝与原子回滚规则。
8. **共享修订造成形式对照过期是有意取舍。** `unitFormEdits.ts` 已按textId／revision拒陈旧选区；语言独立修改会使已打开的形式对照保存过期，形式修改也会使旧语言／正文基准过期。宁可要求重读确认，也不增平行计数器。界面保留未提交对照文字，重读／重新确认后再提交，不盲重试、不清输入；该交叉影响须有实际入口回归。

## 4. 映射与复核规则

- UTF-16 半开区间；新选区、受影响重算端点按当次 `Intl.Segmenter` 字素边界检查。打开／导入和已提交历史快照只验稳定结构。仅整体平移且邻域未改的旧端点沿用，不因 ICU 升级拒绝旧项目；不规范化正文。
- 可证明的区间内部替换继承原显式／隐式语义。纯删除移除被删除范围；首尾仅有一侧时沿该侧。两种语义的边界插入进入 pending，显式与隐式即使当前语言相同也算不同语义。
- 无坐标时，取所有可能最小替换共同保证的外侧不变部分。重复词不能任选一次定位；若所有可能位置的语言及显隐语义一致才可保留，否则最小可证歧义包络进入 pending。无法缩小时可整段复核。
- 组合附标或 ZWJ 等使端点进入新字素内部时，扩为整个受影响字素 pending。纯删除若无剩余文字，不制造零长度 pending；若连接仍可分割，保留两侧。
- 当前 confirmed／pending 始终互斥。新歧义覆盖旧 confirmed 时分割或收回受影响部分，并把其语种、显隐状态、原范围身份及原片段坐标写为依据。依据记录当时默认语言，后改默认不会改写历史事实。
- 修复选区可指定成员或明确恢复层默认；只移除所处理 pending 部分，其余分割保留。重编辑／重叠 pending 合并时保留所有来源依据，并去掉完全相同证据副本；依据只展示，不自动当成当前语种。
- 拆分按实际文字切点，跨切点的 confirmed 可拆成同语两条；保留来源映射。合并按实际片段、分隔符和目标层计算偏移；新增分隔符两侧语义不同时 pending。跨层成员不齐、原有形式／受话人冲突必须先解决；能明确保留的语言 pending 可以在预览中明确说明后提交。

## 5. 已核查的入口与接线要求

| 现有可达链路                                                                                                 | 当前行为／本片必须调整                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 编辑／草稿 → `units.updateText` → `units.ts`                                                                 | 已映射形式范围；空正文无附着对象时删行。改为稳定空行，正文／形式／语言同事务；卡片、纯文本、对读、Enter 续建共用基准                                                                                                                                                                                                                                                                                      |
| `units.prepareTextEdit` → `textSave.ts` → 草稿IPC／`useDesktopWorkspaceTextDraft`                            | 新显式准备入口物化空载体；现put/read/carry/finish仅按baseBody的路径补全新增持久基准，回执摘要同改。只读不准备，重开不补造原基准；失配可恢复rawInput                                                                                                                                                                                                                                                       |
| `unitNotes`／`unitCertainty`／`recordingClips`／`unitRecords`                                                | 四入口均有首建载体；备注撤销、确信度清除、录音分离、记录首写撤销存在删空行路径。改为共用身份入口，重放守卫适配保留行                                                                                                                                                                                                                                                                                      |
| `analysisRestore`／`unitTextClear`／`unitSpan`                                                               | 正文历史恢复、清空及结构恢复须携带语言快照；前者有删行分支，后者不能只恢复 body 而丢范围。恢复 ID 后领新版本                                                                                                                                                                                                                                                                                              |
| `unitSplit`／`unitMergeTexts`／`unitMergeFingerprint`                                                        | 直接插入或迁移文本且已有形式映射；加语言／依据、预览基准及 fingerprint。取消不写，过期预览拒绝                                                                                                                                                                                                                                                                                                            |
| `layerStructure`／`layerHistory`／`layerMetadata`                                                            | 结构迁移直接改 layer_id；两张新表须同事务迁移并核目标成员。默认切换复核方言／土语／bridge，旧绑定不静默保留不合法值                                                                                                                                                                                                                                                                                       |
| `layerMetadata.ts::readLayerMetadata.used` → `previewLayerMetadata.blocked`；`layerStructure.ts`目标槽位冲突 | 继续沿调用链核到used也通过文本行存在计入宿主unit，须对关联文本采用同一真实载荷谓词，层自有unit／point及草稿仍独立计入。迁移遇纯空目标槽位不能误当业务冲突：无载荷／草稿的空身份可按结构替换规则清理后迁移，双侧有真实载荷仍拒；记入历史以便恢复。唯一槽位检查、包重行拒绝、备份物理行数等是身份／完整性约束，不改为正文判断                                                                               |
| `layerHosts.ts::countRemoved` → `set/clearLayerHosts`；`layerHistory.ts::replayLayerChange` 的stranded守卫   | 两处原按行存在判断，改用同一业务载荷谓词：正文非空、来源、确信度、记录／形式、关联备注／录音或语言范围任一存在才算内容；草稿仍独立阻断。纯空行计0，不能误报，也不能只查body而放行有附着内容的行。宿主关系移除即槽位结构销毁：同事务清理无载荷且无草稿的空载体，不留下无法解析的孤槽；历史捕获这些空身份，先恢复宿主再恢复载体并取新修订。撤销新增宿主时，后来准备的纯空行可清理；后来真实内容／草稿仍阻断 |
| `manuscriptPurge.ts::removeOwnedRows` → 物理DELETE unit_texts；同类`unitSpan`／拆合结构删除                  | 文本→范围→依据按所有权两级CASCADE，覆盖共有物理删除入口，不在每个调用方重复手写清理。语言成员不级联，不能靠删成员消除使用证据。永久删稿仍由既有保留／确认／运行任务守卫授权，删除事务失败全回滚，其他稿件不受影响；可撤销结构操作必须先捕获范围／依据快照再删根行                                                                                                                                         |
| `unitFormEdits.ts` → 形式对照选区及`DesktopSegmentFormDialog`                                                | 复用修订守卫；新增语言-only修改使旧形式基准失效的明确回归，保用户未提交形式文字后重读确认                                                                                                                                                                                                                                                                                                                 |
| `modelRuns` → 候选采纳                                                                                       | 当前采纳新建 unit 和文本，不是覆盖既有正文；沿共用身份入口创建无显式范围文本，使用层默认，不伪造语种。未来覆盖入口才走保守映射                                                                                                                                                                                                                                                                            |
| `recordingTarget`／`unitUntimedCreate`／`foreignImport`                                                      | 经真实正文服务或结构创建路径取基准与版本；新文本走层默认，覆盖已有文本走统一映射，外来坐标不能借历史重放绕写入边界                                                                                                                                                                                                                                                                                        |
| `projectExchange` → `projectExchangePayload` → `projectIntegrity`；每日备份                                  | 全包自动枚举表，但单稿包显式过滤且载入会触发版本触发器；必须增加新表过滤／语言及正字法闭包，恢复版本见下一节                                                                                                                                                                                                                                                                                              |
| `corpusQuery`／`useDesktopModelCandidatesController`／`modelHost`                                            | 当前查询是正文／词形等匹配，无语言筛选；转写请求是音频任务，不把层多语言变成声学识别承诺。维持可用。新增文本语言投影统一输出 confirmed／implicit／pending；任何声明单一语种的文本消费只接可证范围，不把整段 pending 禁用                                                                                                                                                                                  |

上述表是本次源码核查结果和实施接线清单，不宣称新合同已经接入生产。实现后必须经注册业务入口写→重查→关闭重开，不能仅测 SQL 或 mock 次数。

## 6. 交换、备份与失败边界

- 完整包／独立目录恢复：先验证入包每行版本及项目计数器为安全整数，计数器不得小于任一行；它可以因已删除载体而**严格大于最大存活行版本**，不能降为某行或max。暂存库插入后逐行恢复包内版本，再恢复包内项目值并验完整性后发布。理由：保草稿原基准及失配状态，不能让触发器重编号使原本有效的草稿失效，也不能重写陈旧草稿让其有效。这明确改变当前仅触发器重编号的行为。触发器不关闭；仅验证后的独立暂存导入可恢复提交版本，新会话拒旧运行时请求。
- 导入现有项目：不回退目标计数器；身份冲突沿现有映射，每个新增／改变文本分配目标新版本，范围及依据同步映射。导入草稿保原rawInput和基准，**强制basis_needs_review=1**，即使同ID／修订数字／正文偶合也不自动保存；用户复核后再捕获目标基准。普通查询不能把旧草稿基准改为新值。
- 单稿过滤：按保留 textIds 取范围，再按 rangeIds 取依据；同一稿内保留所有关联语言成员及各自正字法，包含待复核旧依据。历史 source_range_id 不要求活范围存在。缺闭包整体拒绝。
- 开库、包导入、备份验证共用稳定完整性校验。拒绝错成员、悬空身份、越界、重叠、伪造复核依据、版本超上限／计数器小于行版本和缺表列；失败保源字节、不部分发布。
- 沿既定无旧材料兼容要求，旧格式拒绝且保留原文件，不提供隐式迁移。开关关闭只隐藏新写入口，格式／领域保护和既有 pending 提醒、详情及复核修复仍可读可达；不退回旧写语义。
- 当前桌面完整交换保留全部语言事实。接触只能输出纯文本的实际桌面出口时明确提示损失；不借本片新增 EAF 等完整映射或旧网页能力。

## 7. 本次验证与边界

`python3 scripts/probe-1d4-language-contract.py`：2026-12-12 审查修订后PASS，Python SQLite 3.54.1。保留原外键／UTF-16／事务／溢出检查；新增草稿基准真实落盘后A→空→A、关闭重连拒旧并保rawInput，缺失基准列拒绝，空槽位准备后别处自动保存不误拒，纯空宿主载体不阻断而真实载荷／草稿阻断、宿主恢复同ID新修订；旧无级联候选在COMMIT复现失败，新所有权级联完整提交且故障回滚、保其他稿件并关闭重连读回。包实验覆盖两行不同修订、项目计数器高于所有存活行、坏计数器拒绝、逐行及项目原值恢复、草稿有效／失配状态；选择性导入review标记拒数字偶合。

该探针是设计实验，不是生产服务、JS/Electron ICU 或 JYT/JYM 实际包验收。实施退出仍须原生 better-sqlite3 定向测试、真实 IPC／历史／回执失败测试、中英 Electron 流程和主线 CI。技术合同及精稿已获批准；本节探针证据不替代实施退出门。

## 8. 运行态与精稿修正（2026-12-12）

用户指出首版未考虑实际功能外观，首版额外语言标签页、自由浮层及正文旁标记按钮撤回。已从当前隐藏Electron采集层属性、右键菜单、形式对照、红／绿背景、形式复核；再据当前组件和DESIGN.md修订15张精稿，后续采用稿的准确节点与样式见[设计历史](https://github.com/Abe-Junwei/Jieyu/blob/db3727b38d724fdef3cf848541cc698e7fd5149d/docs/execution/specs/desktop-multilingual-text-marking/design.md#ui-精稿对照)及当前设计台账。

层属性保当前三标签页及单列；常规内扩成员及逐语正字法，保原默认下拉和方言／土语等字段。标记语言通过正文右键打开标准ModalPanel，内容自适应。语言范围用中性实线、pending用断续线，不占正文背景；与原形式背景、选区、复核入口分工，原点击动作保留。普通编辑和只读复核textarea沿原生选择，不造带标记的伪输入层。

本轮两次中文layer-records定向流程各1条通过；第一轮取当前外观，第二轮仅临时DOM样式预览text-decoration与实际13px形式背景共存。截图和临时spec不入git，产品源码及格式未改；该证据不等于多语言功能、语言选择交互、IPA／IME或三视图均已验收。

## 实施补充（2026-12-12）

正式schema/freeze已采用批准的格式48及同一摘要；随后主线推进到a55c1a96f，两个新合并未改格式47 DDL，本分支已整合其中出处复核保留与项目读取隔离修复。

正文保存复用现有edit_receipts的viewText事务结果保存完整textBasis。未知结果查证读取原操作结果，再推进该操作明确声明的后继草稿，不从当前正文或当前草稿拼出成功基准；两套回执同事务落盘。拆合重做用稳定结构身份派生范围／依据ID，保证后续语言步骤可连续重做。

完整包、单稿包及backup实际API往返已验证。当前包导入只创建新目录，没有“导入到既有项目”的可达入口；该项强制review仍为后续既有项目合并入口的约束，本片不新增入口。

## 实施验收与销账（2026-12-12）

[#768](https://github.com/Abe-Junwei/Jieyu/pull/768) 已合入主线，合入提交为 `db3727b38`。[主线 CI](https://github.com/Abe-Junwei/Jieyu/actions/runs/48970736957)和文件树一致的[分支 Chromium](https://github.com/Abe-Junwei/Jieyu/actions/runs/48959681312)通过。[主线 Electron](https://github.com/Abe-Junwei/Jieyu/actions/runs/48970736996)主套件 260 项、附加套件 34 项和三平台冒烟通过。[分支 Electron](https://github.com/Abe-Junwei/Jieyu/actions/runs/48959681259)另有 Windows 安装包验证。真实 macOS 验收及本地 Electron 开关两态均有证据。新 UI 默认关闭。

- D08 覆盖层语言集合与必选默认、原译独立的句内范围及局部复核。用户实测 macOS 中文输入法、选区和复核流程，退出重开读回范围。补验时间轴、待对齐和对读中实际／目标形式底色、语言实线／虚线、IPA 和两类复核入口共存。正文及结构编辑、回执、撤销重做、删稿回滚、草稿 ABA 和完整包恢复通过业务回归。
- D09 从层属性保存逐语言可选正字法。仅改绑定时，进程重开后各绑定及层默认正确读回。首次默认变化的历史回执匹配同次显式提交默认及绑定，具体操作手势未确定。完整语言和正字法编辑仍归 3b。

复测记录、性能数据及精稿对照见[任务历史](https://github.com/Abe-Junwei/Jieyu/blob/db3727b38d724fdef3cf848541cc698e7fd5149d/docs/execution/specs/desktop-multilingual-text-marking/tasks.md)和[设计历史](https://github.com/Abe-Junwei/Jieyu/blob/db3727b38d724fdef3cf848541cc698e7fd5149d/docs/execution/specs/desktop-multilingual-text-marking/design.md)。验收完成后按 ADR-0051 清退活动规格。

## 2026-12-21 手测修订

以 [ADR-0200](0200-desktop-fieldwork-review.md) 为准。拆分不切正文及范围，完整留左。合并与普通文字编辑规则不变。
