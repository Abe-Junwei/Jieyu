---
title: 1d-4 多语言文本标记 design
doc_type: execution-spec-design
status: proposed
owner: repo
last_reviewed: 2026-12-12
source_of_truth: desktop-multilingual-text-marking-spec
---

# Design — 1d-4 实施 Plan（待用户确认）

## 1. 成熟方案扫描 / Research

- 复用当前 `layer_languages`、`unit_texts`、form_revision 触发器、`withEditReceipt`、会话历史及现有输入框。基线主线 `82df707bc`、格式 47；1d-3 已合并及默认开放，最新主线完整 desktop-flow 通过。
- [HTML lang](https://html.spec.whatwg.org/multipage/dom.html#the-lang-and-xml:lang-attributes)／[TEI foreign](https://tei-c.org/release/doc/tei-p5-doc/en/html/ref-foreign.html)提供默认继承＋显式局部的成熟语义；目录 ID 才是身份，不拿名称／ISO 代替。
- [ProseMirror StepMap](https://github.com/ProseMirror/prosemirror-transform/blob/master/src/map.ts)提供替换位置映射参考；借鉴规则，不引新编辑器或 diff 依赖。无坐标／重复词仅保留可证明外侧，不全文搜词重锚。
- [SQLite 复合／延迟外键](https://www.sqlite.org/foreignkeys.html)约束同层身份、成员与迁移；[UAX #29](https://www.unicode.org/reports/tr29/)约束新端点。存储采用编辑器原生 UTF-16，外部码点格式以后显式换算。
- 拒绝只存偏移、按时间比例拆文字、按字形猜语言、正文规范化、复制平行计数器。坑是空载体 ABA、历史恢复 ID、包插入触发器、跨 ICU、显式默认与隐式默认混淆。
- 决定：适配现有存储与编辑体系；新增共用身份／语言写入口、当前范围和关系化旧依据，不新增依赖。完整取舍、精确候选 DDL 及逐入口核查见[技术合同](../../plans/desktop-multilingual-text-contract-2026-12-12.md)。

## 2. 技术合同

- 共用 form_revision：正文／形式／语言事实改变后推进；语言独立修改显式分配，正文触发器已推进时不重复分配。附着字段无关修改、空操作、回执重复不推进。
- 物化后的存活文本槽位保留 ID；清空、最后附着对象撤除和首次写入撤销不删行。结构恢复沿原 ID 但领新修订；后改及旧草稿拒绝。
- 选区提交带 textId、formRevision、baseBody、槽位和层语言摘要；空槽位另带项目计数器。可选 replacement 必须重建同一个最终正文。草稿不自动换基准。
- confirmed／pending 当前区间统一互斥；旧依据记录当时语种、显隐、旧片段和来源身份，不参与当前语言投影；依据引用也阻断语言移除。
- 开库／导入验稳定 UTF-16 结构，新写端点验当次字素；复用旧端点不能当作外来坐标绕校验。正文不作规范化。
- 关系表候选为 `unit_text_language_ranges` 和 `unit_text_language_evidence`，加文本身份／层唯一索引；收紧共享修订安全整数。候选 48 不预占；批准时从实际主线重新协调。
- 全包恢复暂存插入后恢复包内版本再验完整性；导入现有项目只分配目标新版本。JYT/JYM 单稿过滤及语言／正字法闭包同片完成。
- flags 只控制新写入口。关闭时保留读回、已有待复核提醒／修复及全部格式／领域保护；只读会话不开放任何写入口。

## 3. 落位与实施顺序

| 顺序／类别 | 具体文件及职责 | 验证 |
| --- | --- | --- |
| A 格式 actions | `src/db/desktop/schema.ts`、`formatFreeze.record.json`、`projectIntegrity.ts`、`projectExchangePayload.ts`；批准新格式、稳定边界、完整导入修订恢复 | 原生 schema／坏载荷／溢出与失败保源 |
| B 身份 actions | 新 `src/db/desktop/unitTextIdentity.ts`；接 `units.ts`、`unitNotes.ts`、`unitCertainty.ts`、`recordingClips.ts`、`unitRecords.ts`、`analysisRestore.ts` | 四附着入口、清空→撤销→重做、旧基准、同 ID 恢复、重开 |
| C 语言 derived/actions | 新 `src/db/desktop/textLanguageRanges.ts`（纯映射／校验）、`textLanguageWrite.ts`（基准／事务／历史）、`textLanguageRead.ts`（投影／引用）；接 `layerLanguages.ts`、`layerMetadata.ts`、`unitTextLayers.ts` | 可信替换、重复词、IME、边界、复核分块、原译隔离 |
| D 结构 actions | `unitSplit.ts`、`unitSplitTextPlan.ts`、`unitMergeTexts.ts`、`unitMergeFingerprint.ts`、`unitSpan.ts`、`layerStructure.ts`、`layerHistory.ts`、`sessionEdit.ts` | 真实拆合、迁移成员、连续历史、取消零写、后改拒绝 |
| E 完整链 actions | `unitTextClear.ts`、`unitUntimedCreate.ts`、`modelRuns.ts`、`recordingTarget.ts`、`foreignImport.ts`、`projectExchange.ts`、`dailyBackup.ts`、IPC `operationContract`／`desktopCall`／client | 首建沿默认、覆盖统一映射、包完整与单稿闭包、恢复版本及字节保护 |
| F 桌面 state/routing | 新 `src/pages/useDesktopTextLanguageController.ts`（<250行／<10 hooks）及 `DesktopTextLanguageDialog.tsx`（纯渲染）；接 `DesktopLayerMetadataDialog.tsx`、`useDesktopLayerMetadata.tsx`、正文／对读选区、`useDesktopWorkspaceTextDraft.ts` | 当前会话／选区失效、焦点返回、草稿守卫、保存失败和未知回执 |
| G 派生 effect | `projectRead.ts`、`corpusQuery.ts` 与实际桌面出口；`src/ai/config/featureFlags.ts` 新 `desktopTextLanguagesEnabled=false`；`src/i18n/dictKeys.ts` 与双语字典、使用说明 | 语种资格投影、普通正文可用、既有查询不误禁、两态及文案 |

不改目录体系；纯映射不包 hook，数据库操作不进页面。单模块趋近300行即按身份／读／写／映射职责拆；已有 hotspot 不在同文件继续堆。页面只组装，交互 controller 不持有 SQLite。

## UI 精稿对照

Pixso 文件 `va44BZLBUSYRQ7KoiO3PJw`，[本片画板页](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=263:1)，页名「1d-4 · 运行态对齐修订 · 待确认」。**首版额外语言标签页、宽分栏及自由浮层方案已撤回**。本版先取当前 Electron 层属性、正文右键、形式对照、红／绿标记和复核的实跑截图，再依当前组件／CSS修订15张静态稿；静态稿及临时CSS预览都不代表功能实现。

| 画板 | 节点 | 行为／既有对照 |
| --- | --- | --- |
| 层属性·当前三标签页与单列表单 | `263:2` | 560px标准壳，保留常规／结构／互通、改名和默认下拉；本层语言及逐语正字法在常规内，不新增标签页；默认正字法并入成员行，避免重复编辑 |
| 层属性·同一表单内成员移除受阻 | `263:56` | 同表单滚到在用引用提示，定位后再移除；切默认同时复核方言／桥 |
| 层属性·英文暗窄·实际结构 | `263:114` | 486窗口／454面板；保单列、真实字号，长正文超过85vh才滚动 |
| 层属性·滚动后保留列表来源／方言／土语 | `263:1249` | 原有字段、文稿默认转写层复选框及底部保存保留，不借本片重新设计其他属性 |
| 右键选区菜单·新动作沿既有菜单 | `263:168` | 在实际／目标形式旁加「标记语言…」；保原菜单项、264px壳、32px行和已有分组；无正文旁常驻标记按钮 |
| 右键标记语言·标准ModalPanel及覆盖预览 | `263:193` | 右键动作打开标准模态；选中文字、层内语言下拉、覆盖影响、清除／取消／保存 |
| 标记语言·未知结果·内容撑高 | `263:219` | 同一ModalPanel，未知期间禁改，原操作ID查结果；不留空反馈槽 |
| 语言待复核·标准ModalPanel与局部选择 | `263:248` | 当前正文用现有只读选区输入方式；旧依据单列，局部指定或明确随默认，余下pending保留 |
| 语言待复核·英文暗窄·自适应高度 | `263:274` | 复用现有复核表单结构和焦点规则；无定高空白 |
| 合并预览·沿当前确认框保留语言样式 | `263:300` | 保原生正文输入；下方独立只读预览显示形式背景＋语言细线，原有记录冲突仍先处理 |
| 被标记文字·实际背景／选区／IPA共存 | `263:317` | 普通文字、实际形式红背景、目标形式绿背景、原生选区、语言pending、组合附标与跨行范围 |
| 被标记文字·暗窄共存 | `263:1143` | 暗色不反转正文背景，不给语种分配颜色，细线／虚线保持可辨 |
| 编辑态·保留输入框／悬停合并详情 | `263:1212` | 编辑沿现有输入框，不造镜像选区；重叠处tooltip合并形式与语言信息，原形式点击行为保留 |
| 标记语言·已知保存失败·标准壳 | `263:336` | 保留当前选择，确定失败才可重试；状态正文自然撑高 |
| 标记语言·后改拒绝·标准壳 | `263:365` | 拒旧坐标，回正文重新选择，不能盲重试 |

运行态依据：`DesktopLayerMetadataDialog.tsx`、`ModalPanel.tsx`／`dialog-shell.css`、`desktop-transcription-workspace.css`、`TimelineSegmentForms.tsx`、`.desktop-tx-context-menu`。层属性宽560／窄窗减32，单列；当前标签墨色底线，标题16px、正文14/22、控件32px、正文padding20和gap16、页脚padding12/16/14。自定义正文槽采用纵向AUTO，header/body/footer同一壳内，只有长表单的85vh视口固定且滚动。Modal发丝边／shadow-modal／scrim，菜单popover-border／shadow-popover，遵守DESIGN.md「浮层与贴边抽屉」及两层边框规则。沿当前控件和语义token，不修改全局设计系统来迁就本稿。

语言范围外观：**不增加文字背景色**。已确认显式范围用1px中性细实线（`--text-tertiary`），待复核用1px断续线（`--state-warning-text`）；正文颜色不改，未显式标记部分无语言线，语言名／正字法按需显示。线条采用text-decoration、offset约0.18em、skip-ink，换行按实际文字片段延续；不向正文插入括号或标签，不依靠逐语种色谱。临时Electron预览已检查13px实际形式背景上的实线／虚线；IPA、跨行及多视图仍须实施时实跑复核。

共存优先级：原生选区、实际／目标形式背景和既有搜索／选中状态保持；语言只用下划线通道。重叠处合并tooltip，原形式对照点击／键盘动作保留，语言修改统一走右键；不得加透明覆盖层拦截选择。语言pending使用Languages图标＋数量／可读名称，形式pending仍保原「!」入口；共用挂件槽分组，不能把两个复核混为一类。原文／译文独立。

键盘与编辑：正文已有选区后右键或键盘上下文菜单进入「标记语言…」；无新增常驻正文按钮、不占新快捷键。模态锁焦点，Tab／原生下拉、Esc／取消返回原选区；不能宣称模态打开后工作面仍可编辑。普通编辑与IME沿现有输入框，期间不在原生textarea内绘制伪标记／伪选区，保存退出恢复范围线；复核只读textarea也保留原生选区。只读只看详情，IME组合期不启动标记。

状态：无选区时标记禁用并说明原因；加载禁止提交；无额外成员引导层属性；已知失败可重试，未知先查证；正文／层／会话变动使预览失效并重选。未保存草稿先处理，关闭不能丢草稿或把pending算已处理。

## 4. 验证矩阵与准入证据

- 本次可复跑：`python3 scripts/probe-1d4-language-contract.py`；仅候选 SQL、UTF-16、事务及包表行恢复实验。原生服务、真实包、ICU／IME和桌面交付仍属实施验收。
- 实施定向：`npx vitest run src/db/desktop/{schema,formatFreeze,layerHosts,layerStructure,unitTextLayers,unitSplit,unitMerge,unitTextUndo,projectExchangePayload,dailyBackup,sessionHistory}.test.ts`；新增 identity／language read/write/ranges 领域用例与真实注册入口、controller选区失效用例。
- `npm run typecheck`、`npm run check:changed -- --base HEAD`、架构／选择器／文档／工作流、Agent smoke；flag注册触及AI配置时按仓库要求full eval。
- 实施 Electron：中英、明暗、窄窗、键盘、真实IME、开关两态，保存→进程重开；CI完整desktop-flow及仍有效Chromium门。操作失败／取消／查证、坏包保源逐项有业务断言。
- 批量读按文稿和索引；长段、多语范围、重复选择及大稿回放专项验证，不在事务内扫全库。完成后销账D08/D09，原第二程其余及1d-5保留。
