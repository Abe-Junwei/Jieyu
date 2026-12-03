---
title: 1d-4 多语言文本标记 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-03
source_of_truth: desktop-multilingual-text-marking-spec
---

# Design — 1d-4（技术草案）

## 1. Research与复用

[W3C语言声明](https://www.w3.org/International/geo/html-tech/tech-lang.html)采用默认语言与局部语言改变；借鉴继承语义，不把HTML DOM属性当数据库真源。[Web Annotation Model](https://www.w3.org/TR/annotation-model/)的文本位置／引用选择器说明需明确来源及字符模型；适配既有文本身份和修订，不声称其编码等同仓库UTF-16偏移。
[Unicode UAX29](https://www.unicode.org/reports/tr29/)要求面向用户的字素边界处理，复用已安装平台文本分段能力和项目既有跨度模式，先核Electron兼容；不引语言检测库或自造分词识别语言。
已有layers.language_id／orthography_id是单引用，不能冒充多语言完整实现；项目languages稳定身份允许无ISO，引用其真实ID。范围变动借既有body版本／analysisRestore／unitSplit/merge的后改基准，领域规则按本片要求补。
反模式：字体／文字脚本判语言、把同字串当稳定锚点、只加绝对偏移、规范化改原文、字素和UTF-16混用、把pending筛掉后用default补成已确认。

## 2. 层语言与文本范围候选载荷

| 数据 | 技术候选（非已冻结DDL） |
| --- | --- |
| 层允许语言 | 复用1d-1的layer_languages及默认复合引用，默认languageId必须在集合，一种可预填；语言显示名／ISO变化不改身份 |
| 每语言正字法 | 复用1d-1的layer_languages.orthography_id对应可空正字法，校验目录归属及有效性；未选不猜／不转换 |
| 显式范围 | 稳定rangeId、unit_textId／层、languageId、文本基准修订、start/end及资格／修复信息；具体schema先审 |
| 隐式部分 | 不批量写重复默认范围，由层默认与当前未显式覆盖内容派生；已有显式标记不因默认值变化覆写 |
| 复核 | 保原判断／文本基准与受影响位置供对照，正式消费者可识别pending，不用清空标记来假装无歧义 |

默认与绑定属层研究数据，不放本机语言偏好。语言入口仅显示层集合；删除集合成员先枚举默认、范围和其他真实依赖，阻断有引用项，不静默改为另一语言。
范围应显式绑定当前body修订／摘要。偏移提案沿仓库UTF-16，但编辑边界检查按扩展字素；持久单位与导出标准分别映射，不能混用UAX版本导致已有范围漂移。空／重叠／越界／代理对断裂主进程拒绝。

## 3. 编辑、复核与拆合

同一已标语言内部可明确对应的输入／替换沿该语言，整范围删除移除标记；其他区域只按可证编辑映射调整，不用重复词启发式猜定位。边界插入／跨语言替换不能明确归属则保正文并留受影响标记待复核，局部修复后生效。
技术Plan须列插入在起点／终点、粘贴跨两语、选区替换、多段合并、重复字串、IME、undo/redo的确定性映射与修复例；这些是待核实现规则，不用“自动跟随”当算法已选型。
拆分按文本切点映射两侧，可明确拆开的语言范围分别保留语言；合并先重算有序正文及层关系，语言集合／默认不同或人工记录冲突进已有预览解决。未解决不提交，取消原数据不变；来源／旧新ID映射和历史随事务记录。
写→body版本／范围／复核事实／必要依赖资格／回执同事务，记稳定历史步骤，undo只恢复符合后改基准者。语言pending只影响依赖语言的用途；实际正文和无关分析不整份禁用，后续查询/AI/成果读取需用统一资格。

## 4. 消费者和准确落位

候选layerLanguages领域模块、textLanguageRanges纯映射与领域服务、useDesktopTextLanguageController（state/routing），沿desktopCall／operationContract；layers／unitTextLayers／projectRead投影、unitSpan快照、unitSplit/merge预览／fingerprint及sessionEdit恢复同片同步。UI不写SQL或依赖DOM私有range存储。
新增格式版本／载荷及受控重建，不向用户文件补列。1d-1多语言项目／稿件清单、1d-3记录宿主不改；1d-1已固定层集合／默认／每语言正字法，不再重塑单语言层；本片格式ADR只冻结新增范围／复核载荷，无值不凭界面语言造事实。
现完整项目交换／备份必须携带语言集合／绑定／范围／pending及修订；EAF等普通格式外部映射归6，不能表达时逐字段列损失，不把项目UUID塞标准lang标签。

## 5. UI准入与测试

Pixso需新层语言列表／默认／每语言正字法、正文选择范围入口（仅层语言）、重叠／移除阻断、复核对照与修复、中英明暗窄窗、IME及键盘。遵现文本卡／对读，不加常驻右栏；尚未新画，MCP读和截图确认后接线。
基础回归：`npx vitest run src/db/desktop/layerHosts.test.ts src/db/desktop/unitTextLayers.test.ts src/db/desktop/unitSplit.test.ts src/db/desktop/unitMerge.test.ts src/db/desktop/unitTextUndo.test.ts`；新增范围映射纯函数／层集合／注册写入／资格消费者测试同片。
Electron 1d-4：两语言切换／无ISO、默认回退、原译隔离、范围内部替换／跨界pending→修复、移除阻断、拆合undo→关闭重开→项目包往返；合成IPA附标／emoji／无空格与重复词，原音频不变。
顺序与D08/D09销账见[主路线图](../../plans/解语-主路线图-master-roadmap-2026-06-01.md#项目工作区五片执行与销账)／[账本](../../governance/project-workspace-forwarded-scope.md)；前移能力未验收不勾完成，完整语言目录与正字法编辑不被本片吞并。
