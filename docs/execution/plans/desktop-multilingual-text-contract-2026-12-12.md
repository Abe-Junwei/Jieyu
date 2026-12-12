---
title: 1d-4 多语言正文技术合同与准入验证
doc_type: execution-plan
status: proposed
owner: repo
last_reviewed: 2026-12-12
source_of_truth: desktop-multilingual-text-marking-technical-proposal
depends_on:
  - ../../adr/0153-project-workspace-five-slices-and-multilingual-assets.md
  - ../../adr/0154-workspace-foundation-format-and-coordination.md
  - ../../adr/0165-transcription-form-ranges-format.md
---

# 1d-4 多语言正文技术合同与准入验证（待批准）

本篇是技术定稿提案，不是格式已冻结或产品已经实现。用户已授权技术验证和 Pixso 精稿；实施仍待本提案及精稿确认。产品语义沿 ADR-0153；2026-12-12 用户选择按需显示语言详情。批准后物理格式写入新的 accepted ADR；实施接线归[规格任务表](../specs/desktop-multilingual-text-marking/tasks.md)。本计划在合同转入正式 ADR 后删除，不保留第二份权威合同。

## 1. 基线与选择

核查基线为主线 `82df707bc36293cf788d174aa2164b115c5ebb59`，格式 47，schema SHA-256 `d9dad1abc19002dafc5b5337e388147bdf7f5e560f434ba974bf21c9a111d67d`。1d-3 已合并且默认开放；不再保留额外观察期或“待提交”前置。

- 复用 `layer_languages` 及默认成员外键，不建立第二份语言目录。项目对象／工作语言同一 ID 在层内去重；保留成员顺序。每成员独立绑定本语言正字法，不自动转换正文。
- **复用 `project.form_revision`／`unit_texts.form_revision`，不新增 language_revision。** 正文及语言范围共享过期判断，避免两套计数器和交叉比较。形式对照仍有自己的范围语义，不把 `segmentFormRanges` 直接当语言映射器。
- **一个当前范围表，同时表达 confirmed／pending；一个关系化旧依据表。** 两种当前区间统一检查互斥，旧依据不参加当前语言投影。相比两个范围表减少跨表重叠漏检；相比 JSON 依据，外键、语言移除和包闭包可直接追踪全部语言引用。
- 沿用输入框／文本域、选区及 IME 守卫；不换富文本编辑器、不引依赖。操作位置映射借鉴 [ProseMirror StepMap](https://github.com/ProseMirror/prosemirror-transform/blob/master/src/map.ts)，复合／延迟外键沿 [SQLite 合同](https://www.sqlite.org/foreignkeys.html#composite_foreign_key_constraints)。[Unicode UAX #29](https://www.unicode.org/reports/tr29/)约束本次新写端点，不决定旧库存能否打开。

## 2. 候选物理格式

完整、可执行的精确增量见 [`scripts/probe-1d4-language-contract.py`](../../../scripts/probe-1d4-language-contract.py) 的 `DELTA`；`SAFE_BASE` 只把项目及文本行两个 form_revision 的 CHECK 收紧为 JS 安全整数。其余格式 47 DDL 逐字保留。

| 变更 | 精确字段／约束 |
| --- | --- |
| 项目／文本修订 | INTEGER，0…9007199254740991；INSERT 和正文／形式／归属 UPDATE 继续沿既有触发器 |
| `unit_texts_identity_layer` | 新唯一索引 `(id,layer_id)`，供范围归属复合外键 |
| `unit_text_language_ranges` | `id,text_id,layer_id,start_utf16,end_utf16,state,language_id,reason`；confirmed 必有语言且无原因，pending 无已确认语言且必有原因；`(id,layer_id)` 唯一；延迟外键指文本身份／层及层语言成员 |
| `unit_text_language_evidence` | `id,range_id,layer_id,language_id,source_range_id,was_explicit,source_body,source_start_utf16,source_end_utf16`；语言必填，包括当时的隐式默认；延迟外键指范围／层及成员；`source_range_id` 是历史来源身份，允许原范围已删除，故不是活表外键 |
| 索引 | 范围按文本／起点、按层／语言；依据按范围、按层／语言。只按当前文稿批量读，不逐段全库扫描 |

新增 **2 张表**，基线表集加这两张即候选完整表集；application ID、DELETE journal、无迁移器策略不变。候选完整 DDL SHA-256 为 `fa6ef0894f2590a125ede983064a4e44f390bf1f8a87e9cf8bf6ad3eed4b16c0`；增量 SHA-256 为 `1a99e1bc650682e5eef8558a3ccb8c61badcefd0e2d6faf8048062c89cb831d6`。若基线不变，下一个候选版本为 48，**本次不占用版本号、不修改生产 freeze**。实施第一步重核主线，再接受准确版本、完整表清单及 schema 摘要；基线漂移必须重跑探针并重新协调。

SQL 只保证类型、状态和引用。领域写入与公开打开／导入边界还必须验证：仅文本能力层可有语言范围，范围在正文内、UTF-16 代理对完整、非空、confirmed 与 pending 合起来互斥；pending 至少有一条有效旧依据，confirmed 不带依据；旧依据坐标在各自 source_body 内，语言归属同层；形式与语言范围彼此独立，允许相互覆盖。source_body 只保留受影响片段及必要上下文，坐标相对这个片段，不为每条依据复制整篇正文。SQL `length()` 不是 UTF-16 长度，不能充当端点校验。

## 3. 文本身份、版本与写入基准

1. 槽位为 `(unit_id,layer_id,role)`。未物化槽位无文本行；首次正文／备注／确信度／录音／记录需要载体时创建稳定 ID，沿 INSERT 触发器领新版本。只改整段受话人不物化文本。
2. 存活槽位物化后，正文清空、清最后一项附着对象、撤销首次写入均保留原空行和 ID。UI 完成度、导出正文和空段判断以业务内容为准，不能以行存在判断有正文。结构销毁／替换槽位才物理删除，关联清理在同事务完成。
3. 领域写入共用 `unitTextIdentity.ts` 和 `textLanguageWrite.ts`：先检查基准，再写正文及两类范围。若现有触发器已经推进该行版本，语言步骤不再二次分配；仅语言／复核变更时显式推进共享计数器并写回该行。实际改变的每行至少推进一次。附着对象普通字段变更、空操作和回执重复不推进正文版本；事务失败整体回滚，溢出拒写。
4. `languageBasis` 带会话、槽位、textId、formRevision、baseBody，以及该层语言集合／默认／正字法的内容摘要 `layerLanguageBasis`。摘要从有序成员、默认及绑定生成，避免复用含所有正文内容的巨大层元数据 baseline。事务内重新核对；层语言变化即使正文未变也能拒旧请求。
5. 空槽位基准另带读取时项目 form_revision；首次物化前检查槽位仍空、计数器未变、层及宿主仍有效。允许其他槽位写入导致首次物化需刷新，以小实现拒绝“出现又消失”的 ABA。
6. `units.updateText` 继续提交最终 text；可选 `replacement={start,end,insertedText}` 坐标相对 baseBody。主进程验证基准、字素／UTF-16 端点，并重建出完全相同最终正文。草稿存原基准，不因查询、包导入或正文回到旧值自动换基准。无基准旧草稿先显式复核获取新基准。
7. 撤销／重做快照保留文本／范围／依据身份和实际前后态，恢复内容时重新领更大修订；连续重放比较业务前后态，不能拿旧数字版本作为下一步的唯一历史守卫。后改、增加新关联和跨对象共享历史仍沿既有拒绝与原子回滚规则。

## 4. 映射与复核规则

- UTF-16 半开区间；新选区、受影响重算端点按当次 `Intl.Segmenter` 字素边界检查。打开／导入和已提交历史快照只验稳定结构。仅整体平移且邻域未改的旧端点沿用，不因 ICU 升级拒绝旧项目；不规范化正文。
- 可证明的区间内部替换继承原显式／隐式语义。纯删除移除被删除范围；首尾仅有一侧时沿该侧。两种语义的边界插入进入 pending，显式与隐式即使当前语言相同也算不同语义。
- 无坐标时，取所有可能最小替换共同保证的外侧不变部分。重复词不能任选一次定位；若所有可能位置的语言及显隐语义一致才可保留，否则最小可证歧义包络进入 pending。无法缩小时可整段复核。
- 组合附标或 ZWJ 等使端点进入新字素内部时，扩为整个受影响字素 pending。纯删除若无剩余文字，不制造零长度 pending；若连接仍可分割，保留两侧。
- 当前 confirmed／pending 始终互斥。新歧义覆盖旧 confirmed 时分割或收回受影响部分，并把其语种、显隐状态、原范围身份及原片段坐标写为依据。依据记录当时默认语言，后改默认不会改写历史事实。
- 修复选区可指定成员或明确恢复层默认；只移除所处理 pending 部分，其余分割保留。重编辑／重叠 pending 合并时保留所有来源依据，并去掉完全相同证据副本；依据只展示，不自动当成当前语种。
- 拆分按实际文字切点，跨切点的 confirmed 可拆成同语两条；保留来源映射。合并按实际片段、分隔符和目标层计算偏移；新增分隔符两侧语义不同时 pending。跨层成员不齐、原有形式／受话人冲突必须先解决；能明确保留的语言 pending 可以在预览中明确说明后提交。

## 5. 已核查的入口与接线要求

| 现有可达链路 | 当前行为／本片必须调整 |
| --- | --- |
| 编辑／草稿 → `units.updateText` → `units.ts` | 已映射形式范围；空正文无附着对象时删行。改为稳定空行，正文／形式／语言同事务；卡片、纯文本、对读、Enter 续建共用基准 |
| `unitNotes`／`unitCertainty`／`recordingClips`／`unitRecords` | 四入口均有首建载体；备注撤销、确信度清除、录音分离、记录首写撤销存在删空行路径。改为共用身份入口，重放守卫适配保留行 |
| `analysisRestore`／`unitTextClear`／`unitSpan` | 正文历史恢复、清空及结构恢复须携带语言快照；前者有删行分支，后者不能只恢复 body 而丢范围。恢复 ID 后领新版本 |
| `unitSplit`／`unitMergeTexts`／`unitMergeFingerprint` | 直接插入或迁移文本且已有形式映射；加语言／依据、预览基准及 fingerprint。取消不写，过期预览拒绝 |
| `layerStructure`／`layerHistory`／`layerMetadata` | 结构迁移直接改 layer_id；两张新表须同事务迁移并核目标成员。默认切换复核方言／土语／bridge，旧绑定不静默保留不合法值 |
| `modelRuns` → 候选采纳 | 当前采纳新建 unit 和文本，不是覆盖既有正文；沿共用身份入口创建无显式范围文本，使用层默认，不伪造语种。未来覆盖入口才走保守映射 |
| `recordingTarget`／`unitUntimedCreate`／`foreignImport` | 经真实正文服务或结构创建路径取基准与版本；新文本走层默认，覆盖已有文本走统一映射，外来坐标不能借历史重放绕写入边界 |
| `projectExchange` → `projectExchangePayload` → `projectIntegrity`；每日备份 | 全包自动枚举表，但单稿包显式过滤且载入会触发版本触发器；必须增加新表过滤／语言及正字法闭包，恢复版本见下一节 |
| `corpusQuery`／`useDesktopModelCandidatesController`／`modelHost` | 当前查询是正文／词形等匹配，无语言筛选；转写请求是音频任务，不把层多语言变成声学识别承诺。维持可用。新增文本语言投影统一输出 confirmed／implicit／pending；任何声明单一语种的文本消费只接可证范围，不把整段 pending 禁用 |

上述表是本次源码核查结果和实施接线清单，不宣称新合同已经接入生产。实现后必须经注册业务入口写→重查→关闭重开，不能仅测 SQL 或 mock 次数。

## 6. 交换、备份与失败边界

- 完整包／独立目录恢复：先验证入包载体版本均为安全整数且不高于项目计数器；暂存库插入所有行后，将每行 form_revision 和项目计数器恢复为包内提交值，再校验全部引用及业务规则后发布。不是关闭生产触发器；仅可信暂存导入流程可回写计数器。新会话使原会话请求失效。
- 导入现有项目：不回退目标计数器；身份冲突沿现有映射，每个新增／改变文本分配目标新版本，范围及依据同步映射。普通查询不能把旧草稿基准改为新值。
- 单稿过滤：按保留 textIds 取范围，再按 rangeIds 取依据；同一稿内保留所有关联语言成员及各自正字法，包含待复核旧依据。历史 source_range_id 不要求活范围存在。缺闭包整体拒绝。
- 开库、包导入、备份验证共用稳定完整性校验。拒绝错成员、悬空身份、越界、重叠、伪造复核依据、版本超上限／计数器小于行版本和缺表列；失败保源字节、不部分发布。
- 沿既定无旧材料兼容要求，旧格式拒绝且保留原文件，不提供隐式迁移。开关关闭只隐藏新写入口，格式／领域保护和既有 pending 提醒、详情及复核修复仍可读可达；不退回旧写语义。
- 当前桌面完整交换保留全部语言事实。接触只能输出纯文本的实际桌面出口时明确提示损失；不借本片新增 EAF 等完整映射或旧网页能力。

## 7. 本次验证与边界

`python3 scripts/probe-1d4-language-contract.py`：2026-12-12 PASS，Python SQLite 3.54.1。在当前完整 schema 上叠候选，验证同层复合外键、default 改选、confirmed／pending 状态、旧依据阻断移除、UTF-16 代理对／互斥反例、语言独立变更显式领版本、溢出拒写、回滚、保留身份的清空与恢复、包表行恢复版本及范围／依据读回、关闭重开。

该探针是设计实验，不是生产服务、JS/Electron ICU 或 JYT/JYM 实际包验收。实施退出仍须原生 better-sqlite3 定向测试、真实 IPC／历史／回执失败测试、中英 Electron 流程和主线 CI。技术方案在本篇收敛；物理格式接受和精稿批准保留为实施前最后确认。

## 8. 运行态与精稿修正（2026-12-12）

用户指出首版未考虑实际功能外观，首版额外语言标签页、自由浮层及正文旁标记按钮撤回。已从当前隐藏Electron采集层属性、右键菜单、形式对照、红／绿背景、形式复核；再据当前组件和DESIGN.md修订15张精稿，准确节点与样式合同只在[design的UI精稿对照](../specs/desktop-multilingual-text-marking/design.md#ui-精稿对照)维护。

层属性保当前三标签页及单列；常规内扩成员及逐语正字法，保原默认下拉和方言／土语等字段。标记语言通过正文右键打开标准ModalPanel，内容自适应。语言范围用中性实线、pending用断续线，不占正文背景；与原形式背景、选区、复核入口分工，原点击动作保留。普通编辑和只读复核textarea沿原生选择，不造带标记的伪输入层。

本轮两次中文layer-records定向流程各1条通过；第一轮取当前外观，第二轮仅临时DOM样式预览text-decoration与实际13px形式背景共存。截图和临时spec不入git，产品源码及格式未改；该证据不等于多语言功能、语言选择交互、IPA／IME或三视图均已验收。
