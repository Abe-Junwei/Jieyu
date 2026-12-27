// Group by disposition. The build checks that every scenario has an explicit decision.
export const exclusions = [
  [
    'LegacyProjectReadHarness 调用 moveBoundary，正式拖动走 units.moveSharedBoundary',
    'units.updateBoundary',
  ],
  ['正式切分只传预览基准及可选时间，未提供 cutIndex/rawInput，P4 复核', 'units.split#cut'],
  ['同一宿主内排序的按钮与拖放归并为 layers.place，不改变关联', 'layers.move'],
  [
    'desktopAssetMenu 仅触发回收，恢复和永久清理由 center 按项目授权计',
    'assets.restore assets.purge',
  ],
  ['文件名是普通导入参数，归并 standalone；预设消耗序号另计', 'assets.import#file'],
  [
    'DesktopSpeakerCatalogPanel 仅旧测试壳，目录新增与编辑按 participants.save 计。P2 保留最小创建合同对照，禁止扩权',
    'speakers.create speakers.patch',
  ],
  [
    '分析内部合同，正式标注页走 apply、segment 与候选审阅，P4 复核',
    'analysis.import analysis.merge analysis.split analysis.submit',
  ],
  [
    '候选或目录内部读取，随资料目录和文件选择核实，P5',
    'assets.candidate assets.inspect assets.list',
  ],
  [
    '预演或资源释放，归并资料回收及预览，P5',
    'assets.previewDelete assets.previewPurge assets.releasePreview',
  ],
  [
    '提交后清理或重投，不可独立发起',
    'attachments.finishCleanup media.finishCleanup sources.redeliver imports.reconcile',
  ],
  ['随语言目录、转换规则查询或建稿核实，P3', 'bridges.get catalog.ensureProjectDefinition'],
  [
    '分布服务，按 map 域及外发范围计',
    'catalog.getLanguage#tile catalog.getLanguage#search catalog.getLanguage#reverse',
  ],
  [
    '旧面板或内部合同，桌面正式入口未挂载，5b 复核',
    'conversations.create conversations.list conversations.patch messages.append messages.list',
  ],
  [
    '字段管理仅在旧读取测试壳挂载，字段表单随领域保存，P4 复核',
    'customFields.addOption customFields.createDefinition customFields.importDefinition customFields.locateValues customFields.migrateDefinition customFields.missingFields customFields.missingUnitFields customFields.previewMigration customFields.previewPurge customFields.previewUnitValue customFields.previewValue customFields.purgeDefinition customFields.removeUnitValue customFields.removeValue customFields.setUnitValue customFields.setValue customFields.updateDefinition customFields.updateOptionLabel',
  ],
  [
    '项目中心回收与提醒流程，按 center 域及具体对象计，P5',
    'deletion.listDue layers.restore manuscripts.listDeleted manuscripts.purge manuscripts.restore manuscripts.showReminder media.listDeleted media.restoreRegistered media.showReminder',
  ],
  [
    '已按 cli.exportJyt 与 cli.exportJym 计，旧交换面板不另计',
    'exchange.exportJym exchange.exportJyt',
  ],
  [
    'DesktopExchangePanel 仅旧读取壳挂载，P5 复核',
    'exchange.exportManuscript exchange.importFile#annotation exchange.importFile#lift exchange.importFile#sourceOnly exchange.previewImport exchange.releaseImport',
  ],
  [
    '宿主关闭检查与释放，按 session 域计',
    'history.readSummary#inspect history.readSummary#release',
  ],
  ['随全局历史状态、撤销和重做验证，P4', 'history.state units.undo units.redo units.undoText'],
  ['正式层菜单仅回收或迁移，保留永久清理限制，P5', 'layers.delete#purge'],
  [
    '内部键或预检，随层操作核对，P4',
    'layers.listDeleted layers.metadata.preview layers.previewHosts',
  ],
  ['纯展示偏好', 'layers.setHeight layers.setStyle'],
  [
    '旧词典或笔记合同，当前词义绑定走 replaceTokenLink，P4 复核',
    'lexicon.linkSense lexicon.removeSense notes.listLexeme notes.saveLexeme',
  ],
  [
    '归并挂接、解除、回收和完成对齐的预演，P5',
    'manuscripts.attachMediaPreview manuscripts.detachMediaPreview manuscripts.previewDelete manuscripts.previewSourceAlignmentCompletion',
  ],
  [
    '旧建稿或视图分派声明，建稿按 createConfigured 计，P4 复核',
    'manuscripts.create manuscripts.createText manuscripts.retime',
  ],
  ['旧录音入口，资料导入与重连按 assets 计，P5 复核', 'media.create media.reregister'],
  [
    '默认关闭的候选面板，5a 复核',
    'modelRuns.abandon modelRuns.accept modelRuns.listAcceptable modelRuns.preview modelRuns.readAcceptance',
  ],
  ['详情或内部读取随列表核实，P3', 'points.get units.get'],
  ['未装配独立来源与引用编辑页，P4 复核', 'references.listLinks sources.create sources.patch'],
  [
    '归并对应片段编辑的预演、准备与回执核实，P4',
    'units.clearAlignmentPreview units.deleteManyPreview units.deletePreview units.inspectEdit units.inspectTextSave units.mergePreview units.prepareTextEdit units.previewViewEdit units.splitPreview units.untimedInsertPreview',
  ],
  ['仅旧回执兼容', 'units.reorder'],
];
