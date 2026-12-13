---
title: 桌面写入历史覆盖门禁 requirements
doc_type: execution-spec-requirements
status: active
owner: repo
last_reviewed: 2026-12-13
source_of_truth: desktop-history-coverage-spec
---

# Requirements — 桌面写入历史覆盖门禁

## 1. 目标与范围

1d-5 合并后立即另开分支和 PR，在大规模标注和词典开发前完成。覆盖桌面全部持久写者，包括项目、稿件、自动保存、后台清理、导入导出以及 CLI、IPC、AI 等路径。追到实际写者，共用业务写者复用场景，分别验证入口到写者的路由。

## 2. 用户场景与验收标准

- 用户主动修改持久业务数据默认可撤销。缺能力须补齐。一次意图及其派生修改作为一步，跨稿复合操作整体提交或回滚，连续输入沿用分组规则。撤销、重做与跳回后回读业务值，重开核验落盘结果。
- 不可逆操作须逐项获用户批准，执行前说明影响的历史范围。只移除失效步骤，无法整体回放的复合步骤整步移除，保留无关撤销与重做。通用备注在 1d-5 按宿主局部中断，后续逐项复核。
- 每个方法及行为不同的分支须有独立预期和真实场景。保留历史的写入逐项执行 [ADR-0183](../../../adr/0183-desktop-write-history-coverage.md)，不继承旧 keep 的批准。报告区分已验证、待迁移与例外。

## 3. 落位与限制

见[设计](./design.md)中的桌面契约、实际事务和测试边界。测试覆盖已登记场景，仍须审查新增入口、分支、文件和异步副作用。

## 4. 逐方法迁移与验收矩阵

施工快照取自 a66900875 的 desktopOperations。每个全名独立展开场景，组内共用夹具和检查点。† 表示基线 clear，正文为 replace-on-success，其余为 keep。批次字母对应[任务表](./tasks.md)。迁移后以独立测试登记为准，新增差异在开工时先补入登记。这里列的是目标与待核分支，尚无逐项运行结论。

- R 拟只读，U 默认可撤销，T 正文专用，H 历史控制。† 转 U 时保留原中断保护直到逆操作、重做和依赖测试一起通过。
- P 是待审的独立写入，X 是临时授权或外部副作用，L 是旧回执兼容。三者均非新增生产枚举。P 先验证是否真的写入，纯查询归 read，用户内容归 undoable，确需 preserve 时逐项取得决定。X 与 L 只有证明项目零写且历史不变才可按项目 read 登记，另列外部效果。若发现缓存或投递落库，重新分支审查。
- ! 标出优先审阅的破坏性分支。H 仅描述会话历史效果，不能据此豁免业务删除的审批。其他行发现不可逆效果同样适用 ADR-0183。无既有范围的独立对象先验证项目级回放和后改保护，未定归属留待迁移。
- 每项叠加[设计 §4](./design.md)通用分支。范围列是构造夹具的起点，跨稿分别设甲乙参与、丙无关。实际影响由夹具中的引用关系独立给出。

| 批 | 目标 | 契约方法 | 核对范围 | 该组各方法适用的专项场景 |
| --- | --- | --- | --- | --- |
| A | R | `metadata.varietyUses`、`metadata.languageUses` | 项目及稿件语言 | 被层引用及无引用，核对方言改名预览和引用基准 |
| A | R | `project.metadata.get`、`manuscripts.metadata.get`、`project.overview`、`project.get`、`project.location` | 项目及指定稿件 | 核对概览、位置、语言和自定义值，切稿后原范围不变 |
| A | U | `project.metadata.update`、`manuscripts.metadata.update` | 实际宿主及派生层 | 标题和语言变更、方言联动、旧版本拒绝，回放后重读绑定 |
| A | R | `history.state`、`history.readSummary` | 项目及甲乙栈 | 空栈不创建记录，共享帧与摘要版本一致 |
| A | H | `history.jump`、`history.drop`、`history.undo`、`history.redo`、`units.undoText`、`units.undo`、`units.redo`、`units.dropUndo`、`units.dropRedo` | 目标与共享栈 | 前进、后退、放弃按各入口方向验，错帧拒绝，多步中途失败整笔回滚 |
| A | R | `units.record.get`、`units.language.get`、`units.readTextDraft`、`units.inspectTextSave`、`units.get`、`units.list`、`units.inspectEdit`、`units.previewViewEdit`、`units.readTimeDraft` | 甲稿语段 | 查已存在与缺失值，核正文、语言、草稿、回执及视图限制 |
| A | U | `units.record.update`、`units.setSkipProcessing`、`units.setCertainty`、`units.setManySkipProcessing`、`units.language.mark` | 甲稿单段或多段 | 核受话人、跳过、确定性、语言跨度，批量混合旧值与全同值分测 |
| A | T | `units.updateText` | 甲稿正文 | 同组续写、切组、语言复核、迟到版本和草稿冲突 |
| A | P | `units.prepareTextEdit`、`units.putTextDraft`、`units.discardTextDraft`、`units.putTimeDraft`、`units.discardTimeDraft` | 甲稿草稿及编辑基准 | 首次准备可插入空正文，重复准备、写草稿、丢弃及过期拒绝分别查正文与草稿 |
| B | R | `assets.previewPurge`、`assets.previewDelete`、`assets.reminders`、`assets.candidate`、`assets.get`、`assets.targets`、`assets.uses`、`assets.manuscriptAttachments`、`assets.catalog`、`assets.list` | 项目资料 | 有无引用、已删除、候选及重复内容，核预览阻断与使用位置 |
| B | H! | `assets.purge` | 资料依赖的全部栈 | 共享字节与独占文件，清除成功只移除依赖帧，失败和未知查意图 |
| B | U | `assets.delete`、`assets.restore`、`assets.reconnect`、`assets.import`、`assets.patch`、`assets.link`、`assets.linkPatch`、`assets.unlink` | 项目及实际关联稿 | 删除恢复、重连、重复导入、改名和关联变更，核字节持有、链接顺序及共享范围 |
| B | P | `assets.reminder` | 项目资料 | 保留期限变化后回放旧编辑不得覆盖提醒 |
| B | X | `assets.inspect`、`assets.preview`、`assets.releasePreview`、`assets.cancelImport` | 窗口及资料授权 | 检查、预览、释放与取消，换窗或过期授权拒绝，核临时资源回收 |
| B | U | `attachments.publish`、`attachments.removeLink` | 附件宿主 | 发布及解绑，核重复字节、末次引用与历史持有 |
| B | R | `attachments.list`、`attachments.read` | 附件宿主 | 核文件身份、内容及缺失拒绝 |
| B | P! | `media.finishCleanup`、`attachments.finishCleanup` | 文件与依赖宿主 | 持有时阻止，已清、失败、未知及重试分别查文件与清理记录 |
| C | R | `layers.listLanguageMembers`、`layers.metadata.get`、`layers.metadata.preview`、`layers.list`、`layers.listLinks`、`layers.previewHosts`、`layers.listDeleted`、`layers.listLaneLocks` | 层所属稿 | 核默认语言、依赖预览、删除态、锁与层序 |
| C | U | `layers.metadata.update`、`layers.create`、`layers.setHosts`、`layers.clearHosts`、`layers.place`、`layers.rename`、`layers.setHeight`、`layers.setStyle`、`layers.move`、`layers.delete`、`layers.restore`、`layers.replaceLaneLocks`、`layers.clearLaneLocks` | 层及关联层 | 核元数据、宿主、外观、层序、恢复、锁定集合及非法依赖拒绝 |
| C | R | `points.get`、`points.list`、`units.splitPreview`、`units.mergePreview`、`units.previewFrameEdges`、`units.untimedInsertPreview`、`units.clearAlignmentPreview`、`units.deletePreview`、`units.deleteManyPreview` | 点层及语段 | 核时间、选择集、引用与不可拆合原因，预览后无写入 |
| C | U | `points.create`、`points.updateLabel`、`points.move`、`points.delete`、`units.create`、`units.autoSegment`、`units.split`、`units.merge`、`units.updateBoundary`、`units.moveEdge`、`units.saveAndNext`、`units.createUntimed`、`units.clearAlignment`、`units.assignTime`、`units.moveSharedBoundary`、`units.moveUnit`、`units.delete`、`units.deleteMany` | 甲稿及联动层 | 核身份、时间、正文、点标签、拆合分配及引用，批量中途失败全回滚 |
| C | L | `units.reorder` | 旧回执 | 旧同号查证，新调序拒绝，均不生成帧 |
| C | U | `notes.editUnits`、`speakers.patch`、`speakers.create`、`speakers.createAndAssign`、`speakers.assign`、`speakers.clear` | 稿件及人物引用 | 核备注、人物属性、创建并分配和清空，组合意图只回放一次 |
| C | R | `speakers.list` | 人物列表 | 有无分配分测，读回身份 |
| D | U | `media.create`、`recordings.createPair`、`recordings.attach`、`recordings.detach`、`recordings.transcribe`、`media.delete`†、`media.reregister`†、`media.restoreRegistered`† | 项目媒体及引用稿 | 登记、成对创建、挂接、分离、转写到已有或新段、删除恢复，核文件和迟到结果 |
| D | R | `recordings.read`、`recordings.list`、`recordings.listTargets`、`recordings.planTranscription`、`media.previewDelete`、`media.list`、`media.listDeleted`、`deletion.listDue` | 录音与媒体 | 查音轨、目标、转写计划、引用、回收及到期边界 |
| D | P | `media.showReminder`、`manuscripts.showReminder` | 媒体或稿件 | 提醒期限写入后撤销独立编辑仍保留期限 |
| D | U | `manuscripts.createConfigured`、`manuscripts.createText`、`manuscripts.create`、`manuscripts.delete`†、`manuscripts.restore`†、`manuscripts.retime`、`manuscripts.attachMedia`、`manuscripts.detachMedia`、`manuscripts.beginSourceAlignment`、`manuscripts.saveSourceAlignment`、`manuscripts.completeSourceAlignment`、`units.clearSourceRangeReview` | 项目及目标稿 | 创建配置、软删恢复、校时、换源、对齐与复核，核原帧修订、临时帧替换和媒体持有 |
| D | R | `manuscripts.list`、`manuscripts.listDeleted`、`manuscripts.previewDelete`、`manuscripts.attachMediaPreview`、`manuscripts.detachMediaPreview`、`manuscripts.readSourceAlignment`、`manuscripts.previewSourceAlignmentCompletion` | 稿件及媒体 | 查删除态、依赖、时长和待对齐状态，完成预览不得提交 |
| D | H | `manuscripts.cancelSourceAlignment` | 对齐稿 | 取消只退临时步骤，恢复原源与待处理状态 |
| D | H! | `manuscripts.purge`† | 被清稿及依赖 | 核阻断、共享失效步骤、独立稿和物理结果 |
| D | U | `exchange.importFile` | 导入项目及新稿 | 缺配置与有效配置、角色文件、同号重试，核导入身份和引用 |
| D | X | `exchange.releaseImport`、`exchange.exportJyt`、`exchange.exportJym`、`exchange.exportManuscript` | 会话授权及目标文件 | 释放、整项和单稿导出，核授权消费、输出可读与失败残留 |
| E | U | `catalog.ensureProjectDefinition`、`catalog.updateLanguage`†、`orthographies.create`、`orthographies.update`†、`bridges.create`、`bridges.update`† | 项目定义及绑定 | 新增与已存在、更新冲突，核语言、正字法、转换桥和引用 |
| E | R | `catalog.getLanguage`、`catalog.listLanguages`、`orthographies.list`、`bridges.get`、`bridges.list` | 项目目录 | 查定义、候选及绑定，缺失不隐式创建 |
| E | U | `customFields.createDefinition`、`customFields.updateDefinition`†、`customFields.addOption`、`customFields.updateOptionLabel`、`customFields.importDefinition`、`customFields.setUnitValue`†、`customFields.removeUnitValue`†、`customFields.setValue`†、`customFields.removeValue`†、`customFields.migrateDefinition`† | 字段定义及真实宿主 | 核选项、导入、设值、移除、迁移前后类型与跨宿主冲突 |
| E | U! | `customFields.purgeDefinition`† | 定义及全部引用 | 先评估完整恢复定义和值，确不可逆须逐项裁决 |
| E | R | `customFields.previewUnitValue`、`customFields.missingUnitFields`、`customFields.previewValue`、`customFields.missingFields`、`customFields.searchReferences`、`customFields.listDefinitions`、`customFields.locateValues`、`customFields.previewMigration`、`customFields.previewPurge` | 字段宿主 | 查缺项、引用、迁移或清除预览，分页核全量范围 |
| E | U | `lexicon.saveEntry`†、`lexicon.linkSense`†、`lexicon.removeSense`、`lexicon.replaceTokenLink`†、`lexicon.clearTokenLink`†、`lexicon.createLinkedEntry`†、`notes.saveLexeme` | 词条及关联稿 | 核义项、词或语素链接、词条备注，创建并链接整体回放 |
| E | R | `lexicon.getEntry`、`lexicon.listLinkCandidates`、`lexicon.matchLink`、`lexicon.listTokenLinks`、`notes.listLexeme`、`corpus.query`、`references.listLinks` | 词条及语料 | 查匹配、链接、备注和查询结果，独立词条不带入稿件 |
| E | U | `notes.create`†、`notes.update`†、`notes.delete`† | 备注实际宿主 | 创建、修改、删除，先查原宿主，核非稿件及共享对象 |
| F | U | `sources.create`、`sources.patch`、`conversations.create`、`conversations.patch`、`messages.append`、`messages.update`、`messages.clear`、`bibliography.patch` | 来源、会话、文献及引用 | 核创建、修改、消息顺序与清空恢复，回放甲稿保留独立写入 |
| F | P | `sources.redeliver`、`speakers.redeliver`、`conversations.redeliver`、`bibliography.redeliver` | 投递记录 | 查原操作、重复投递和缺失回执，禁止重新执行业务 |
| F | R | `notes.list`、`modelRuns.listAcceptable`、`modelRuns.get`、`modelRuns.readAcceptance`、`conversations.list`、`messages.list`、`analysis.readState`、`analysis.listCandidates`、`analysis.listWords`、`analysis.listMorphemes` | 备注、候选、对话及分析 | 查宿主、轮次、采纳状态与词素，核空集及过期引用 |
| F | P | `modelRuns.start`、`modelRuns.finish`、`modelRuns.preview`、`modelRuns.abandon`、`modelRuns.interrupt`、`modelRuns.stopManuscript`、`modelRuns.stopRecording`、`analysis.submit` | 任务与候选 | 核启动、候选实际落库、终止与迟到结果，不得暗改正式内容 |
| F | U | `modelRuns.accept`†、`analysis.apply`†、`analysis.segmentWords`†、`analysis.segmentMorphemes`†、`analysis.import`†、`analysis.accept`†、`analysis.restore`†、`analysis.split`†、`analysis.merge`† | 分析图及所属稿 | 核采纳、导入、分词、语素、拆合、恢复及派生投影，旧候选拒绝 |
