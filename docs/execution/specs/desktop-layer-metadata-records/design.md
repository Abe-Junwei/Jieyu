---
title: 1d-3 层元数据与语段记录 design
doc_type: execution-spec-design
status: draft
owner: repo
last_reviewed: 2026-12-03
source_of_truth: desktop-layer-metadata-records-spec
---

# Design — 1d-3（技术草案）

## 1. Research与既有链

旧handleSaveMetadata→useTranscriptionLayerMetadataController→LayerMetadataAppService→storagePortServiceLayerMetadataUpdate，Dexie事务同时改层／链接／tier再读回；适配职责，不搬整表单覆盖及omit清字段。桌面desktopCall→layers/layerStructure/layerHosts当前直接委托，没有层SessionEdit。
[ELAN层属性](https://www.mpi.nl/corpus/html/elan/ch05s04.html)和[结构更改限制](https://www.mpi.nl/corpus/html/elan/ch02s04s04.html)仅参考属性与结构分离／数据损失风险；实际采用既有桌面影响预览、单库事务与后改校验，不新增依赖。
旧UnitRecordFields→saveAnnotationUnitTurn→saveBatch→requery比对→workspace事件，四字段都在旧unit；本片按已接受新宿主重写桌面合同，不称原样复用。UI复用ModalPanel等现组件，业务下沉服务／controller。

## 2. 18字段对账起点

第一手为src/types/layerMetadata.ts共18项；下表合并显示相关项，不以行数当字段数。字段／版本及不改与清除编码在实施Plan锁定。

| 字段 | 当前桌面事实／适配边界 |
| --- | --- |
| dialect / vernacular | 层无专列，各可选文字，标签准确含义核旧表单，不当语言身份 |
| alias | 旧版联动name；沿多语显示名，不造冲突的第二名称真源 |
| languageId / orthographyId | 当前代码层单引用；1d-1先交layer_languages及默认成员读写，本片沿用该形状，不建第二套单引用；完整设置／范围归1d-4 |
| modality | text/audio/mixed已存；不能改枚举让不兼容内容变合法 |
| constraint / parentLayerId | tier_type／parent_id；映射旧约束，父层与文本宿主分开，结构影响完整校验 |
| bridgeId | 层无专列，项目有桥；旧自由字符串语义先核，再选有效引用，不执行任意脚本 |
| participantId | 层无专列，互通标记候选；不替代speaker_id、不按人复制层 |
| dataCategory / delimiter | 层无专列，保类别与分隔原义，不自动切分正文；外部格式去向归6验证 |
| sortOrder | 层及layer_links已有，沿move/place维护同级顺序，不开放任意数字破坏结构 |
| accessRights | 层无专列；open/restricted/confidential，缺失不默认公开；不是加密／权限系统 |
| isDefault | 层无专列；现读模型首个匹配不等于用户指定；层默认对象与1d-4默认语言不是一回事 |
| hostTranscriptionLayerIds | layer_links已有；previewHosts/setHosts，旧移除有正文／草稿宿主会阻断 |
| preferredHostTranscriptionLayerId | is_preferred＋唯一索引，须在所选宿主内，不因排序隐换 |
| linkType | direct/free/literal/pedagogical，按链接保留，不照旧表单统一覆盖所有链接 |

旧省略dialect/vernacular也清除的实现不能搬。单项patch明示不改／清除，身份／归属只读；层名、创建、样式／层高已有入口需纳相同字段保护与允许的undo。

## 3. 记录与层操作

受话人按unit；标签与实际／目标形式按稳定unit_text／层范围，空文本载体按需保留。标签是内建不合语法成员，不是把未声明布尔false当missing。实际／目标形式不自动同步原文；拆合提交带人工分配与完整影响摘要。
层rename/move/place/setHosts/clearHosts及新增属性、create/soft-delete/restore都补可逆载荷；删除涉及全部后代／链接／字段／文本，undo保护后改，migrate也需完整引用前后态；purge永久清除不伪装可逆，持有依赖未解决阻断。
记稳定frameId／stack revision、operationId与历史归属，复用跨片基础；项目／稿件相关步骤共享记录，事务提交后再发布候选内存状态。最终历史列表归1d-5，本片就有快捷撤销／重做和重开结果验证。

## 4. 全链消费者与验证

| 写／读取链 | 必须同步与最小业务证据 |
| --- | --- |
| unitSpan readRemovedUnit/insertRemovedUnit、RemovedUnit | 字段／标签／空载体随删恢复，扩unitSpan.test.ts与unitTextLayers.test.ts |
| unitSplit／unitSplitTextPlan、fingerprintOf | 预览／左右分配／快照／undo-redo同拍，copyUnitFields只管unit自定义值不能代按层记录；unitSplit.test.ts核两层异值／取消零写／预览后变更 |
| unitMerge／unitMergeTexts／unitMergeFingerprint | mergeBaseline／textsOf／afterFingerprint、载体与引用、redoMerge包含新字段；unitMerge.test.ts核冲突／失败全回滚／后改拒撤 |
| editReceipts／operationContract／desktopCall | digest纳目标层、标签和清除／分配选择，重放不重复压历史；editReceipts.test.ts核同号换层冲突，不混正文textSaveDigest |
| unitTextClear／unitTextLayers／unitNotes／projectRead | 普通正文与清空保记录载体，notes仍稳定锚点；unitTextUndo.test.ts、notes.test.ts核后改不被恢复覆盖 |
| layers/layerStructure/layerHosts＋序列化 | 结构及记录接现有交换／备份、层快照、字段基准；layerStructure.test.ts、layerHosts.test.ts及新增注册入口测试 |

[0092-desktop-note-anchors.md](../../../adr/0092-desktop-note-anchors.md)、[0149-text-edits-preserve-transcriber-certainty.md](../../../adr/0149-text-edits-preserve-transcriber-certainty.md)保留。stale遵[0129-edit-receipts-and-undo-guard.md](../../../adr/0129-edit-receipts-and-undo-guard.md)，无自动跳过；正文保存计时器实际在src/desktop/useDesktopDraftTimers.ts，不能把保存节流当历史分组。

## 5. 落位与UI精稿对照

候选useDesktopLayerMetadataController／useDesktopUnitRecordController分管state/routing，layerMetadata／unitRecordFields领域模块管actions/effect；layerStructure/Hosts、sessionEdit与desktopCall共用合同，页面只装配，每hook<300行／≤12hooks。
Pixso已通过eval_script读140:564、143:349、140:576，截图143:353／143:445／81:4726；仅现层／备注参考，query_nodes曾返回错范围，新表单／错误／混合／冲突／亮暗窄窗尚未设计确认，不标UI准入。备注保阅读＋添加、更多、编辑取消／保存；175:38606已取消详情稿不得恢复，不加常驻右栏。
定向：`npx vitest run src/db/desktop/layerStructure.test.ts src/db/desktop/layerHosts.test.ts src/db/desktop/unitSplit.test.ts src/db/desktop/unitMerge.test.ts src/db/desktop/unitTextUndo.test.ts src/db/desktop/editReceipts.test.ts src/pages/useDesktopTranscriptionMetadataController.test.tsx`；新增层／记录注册测试同片补。
Electron 1d-3：两层记录隔离、空文本载体、拆合人工分配／取消、层创建删恢复／后改拒撤→关会话重开；1c原译对读及搜索隐藏目标操作回归。顺序与D06/D07销账见[队列](../../plans/解语-主路线图-master-roadmap-2026-06-01.md#项目工作区五片执行与销账)／[账本](../../governance/project-workspace-forwarded-scope.md)。
