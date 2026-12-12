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
| F 桌面 state/routing | 新 `src/pages/useDesktopTextLanguageController.ts`（<250行／<10 hooks）及 `DesktopTextLanguagePanel.tsx`（纯渲染）；接 `DesktopLayerMetadataDialog.tsx`、`useDesktopLayerMetadata.tsx`、正文／对读选区、`useDesktopWorkspaceTextDraft.ts` | 当前会话／选区失效、焦点返回、草稿守卫、保存失败和未知回执 |
| G 派生 effect | `projectRead.ts`、`corpusQuery.ts` 与实际桌面出口；`src/ai/config/featureFlags.ts` 新 `desktopTextLanguagesEnabled=false`；`src/i18n/dictKeys.ts` 与双语字典、使用说明 | 语种资格投影、普通正文可用、既有查询不误禁、两态及文案 |

不改目录体系；纯映射不包 hook，数据库操作不进页面。单模块趋近300行即按身份／读／写／映射职责拆；已有 hotspot 不在同文件继续堆。页面只组装，交互 controller 不持有 SQLite。

## UI 精稿对照

Pixso 文件 `va44BZLBUSYRQ7KoiO3PJw`，[本片画板页](https://pixso.cn/app/design/va44BZLBUSYRQ7KoiO3PJw?item-id=263:1)，页名「1d-4 · 多语言文本标记 · 待确认 · 2026-12-12」。本次经 MCP 读取既有1d-3及组件、创建画板并导图目视检查；静态精稿，不是产品实跑或已连线原型。

| 画板 | 节点 | 行为／既有对照 |
| --- | --- | --- |
| 层语言·三语言及可选正字法 | `263:2` | 既有层属性加语言页；常规页不重复语言编辑。单选默认、逐语正字法、项目语言添加 |
| 层语言·移除在用语言受阻 | `263:56` | 就近列显式标记与复核引用，定位后再移除；切默认同时复核方言／桥 |
| 层语言·英文暗窄 | `263:114` | 486宽，字段纵排；控件重排，不缩字 |
| 选区语言·保留选区后应用 | `263:168` | 层内成员，下拉选择后显式应用；无显式标记时不显示清除 |
| 选区语言·覆盖已有标记预览 | `263:193` | 展示覆盖片段和新语种，选区外保留；清除回默认 |
| 选区语言·丢回执后查证 | `263:219` | 未知期间锁定编辑动作，复用操作 ID 查结果；可稍后检查但保留持久入口 |
| 局部复核·旧依据与当前选区 | `263:248` | 只处理选区，剩余继续pending；旧依据与当前文字分开 |
| 局部复核·英文暗窄 | `263:274` | 分块处理／明确随默认／稍后处理；不把稍后当修复完成 |
| 合并预览·语言边界局部待复核 | `263:300` | 复用1d-3 `200:2625`；已有记录冲突先解决，语言pending可明确保留 |
| 正文入口·按需详情及常驻复核提醒 | `263:317` | 用户已确认按需详情；三视图共用入口，pending提醒常驻，不全段彩色铺底 |
| 选区语言·已知保存失败及重试 | `263:336` | 保所选语言及选区，明确失败后同操作重试，不假报保存 |
| 选区语言·正文后改拒绝及重新选择 | `263:365` | 不写旧坐标；回正文重选，不能盲重试覆盖新正文 |

视觉沿 DESIGN.md「颜色角色／文字与字体／浮层与贴边抽屉／数据表格与字段组／反馈与阻断」。主件复用 Button `11:29133/11:29159/11:29211`、Select `11:29554`、Radio `11:29684/11:29671`，色彩绑定语义变量；无按语言自创色谱。原文／译文按独立文本身份展示，明暗两态，字体替身按设计规范。两层边框上限。

键盘：正文已有选区后通过上下文菜单或可聚焦「语言标记…」进入；不占用未经登记的快捷键。Tab遍历、下拉／单选用原生键盘行为，Esc取消返回原选区；复核面板Esc只关闭，不清pending。只读只看详情。IME组合期不启动标记。窄窗面板限视口、正文滚动而操作可达，不锁播放。

状态：加载时保上下文、禁止提交；无选区时标记动作禁用并说明需选文字；无额外成员引导层设置；新增语言未保存不进入正文列表；已知失败可重试；未知回执先查证；正文／层／会话变动使预览失效，重读并重选。草稿未提交先沿现有守卫处理，不能静默丢草稿。保留态层只读使用位置也需计入移除阻断。

## 4. 验证矩阵与准入证据

- 本次可复跑：`python3 scripts/probe-1d4-language-contract.py`；仅候选 SQL、UTF-16、事务及包表行恢复实验。原生服务、真实包、ICU／IME和桌面交付仍属实施验收。
- 实施定向：`npx vitest run src/db/desktop/{schema,formatFreeze,layerHosts,layerStructure,unitTextLayers,unitSplit,unitMerge,unitTextUndo,projectExchangePayload,dailyBackup,sessionHistory}.test.ts`；新增 identity／language read/write/ranges 领域用例与真实注册入口、controller选区失效用例。
- `npm run typecheck`、`npm run check:changed -- --base HEAD`、架构／选择器／文档／工作流、Agent smoke；flag注册触及AI配置时按仓库要求full eval。
- 实施 Electron：中英、明暗、窄窗、键盘、真实IME、开关两态，保存→进程重开；CI完整desktop-flow及仍有效Chromium门。操作失败／取消／查证、坏包保源逐项有业务断言。
- 批量读按文稿和索引；长段、多语范围、重复选择及大稿回放专项验证，不在事务内扫全库。完成后销账D08/D09，原第二程其余及1d-5保留。
