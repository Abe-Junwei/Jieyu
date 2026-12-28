// Exact counts for operations outside project undo. New calls still require review.
import { historyTestProtection } from './desktop-history-inventory.mjs';
const logs = {
  'electron/main.ts#<module>|domain-call:startTechLog': 1,
  'src/desktop/cli/logRecords.ts#record.method|domain-call:isDesktopOperation': 1,
  'electron/techLog.ts#startTechLog|file:renameSync': 2,
  'electron/techLog.ts#startTechLog|domain-call:setOperationSink': 1,
  'src/db/desktop/operationTelemetry.ts#observeOperation|domain-call:isDesktopOperation': 1,
  'src/db/desktop/operationTelemetry.ts#observeOperation|commit:run': 1,
  'src/db/desktop/operationTelemetry.ts#observeOperation.value|commit:run': 1,
  'src/db/desktop/projectSession.ts#observedOpenDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/projectSession.ts#observedOpenDesktopSession|boundary:openDesktopSession': 1,
  'src/db/desktop/projectSession.ts#openDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/projectSession.ts#observedOpenPreparedDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/projectSession.ts#observedOpenPreparedDesktopSession|boundary:openPreparedDesktopSession': 1,
  'src/db/desktop/projectSession.ts#openPreparedDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/projectSession.ts#abandonDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/projectSession.ts#closeDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/desktopCall.ts#observedCallDesktopSession|domain-call:observeOperation': 1,
  'src/db/desktop/desktopCall.ts#observedCallDesktopSession|boundary:callDesktopSession': 1,
  'src/db/desktop/desktopCall.ts#observedCallDesktopSessionWithVerifiedFiles|domain-call:observeOperation': 1,
};
const groups = [
  {
    test: 'src/desktop/cli/queryPrivacy.test.ts',
    required: [
      "expect(result.stdout).not.toContain('path-sentinel')",
      "expect(find('path-sentinel')).toMatchObject({ items: [], total: 0, totalExact: true })",
      "expect(result.data).not.toHaveProperty('items')",
      'expect(bytes().equals(before)).toBe(true)',
    ],
    points: {
      'src/db/desktop/formalDetails.ts#metadataDetail.common.title|domain-call:publicTitle': 1,
      'src/db/desktop/formalDetails.ts#formalDetails.title|domain-call:publicTitle': 1,
      'src/db/desktop/formalOverview.ts#formalOverview|domain-call:publicTitle': 2,
      'src/db/desktop/formalAssets.ts#targets|domain-call:publicSearchMatch': 1,
      'src/db/desktop/formalFields.ts#references|domain-call:publicSearchMatch': 1,
    },
  },
  {
    test: 'src/desktop/cli/presetQuery.test.ts',
    required: [
      'expect(result.items, command).toMatchObject(expected)',
      'expect(state()).toEqual(initial)',
    ],
    points: {
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalMaterial': 1,
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalNaming': 1,
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalOverview': 1,
    },
  },
  {
    test: 'src/db/desktop/formalOverview.test.ts',
    required: [
      'expect(item.progress).toEqual(desktop.progress)',
      'expect(item.recordings).toEqual(desktop.recordings)',
      'expect(json).not.toContain(desktop.manuscripts[0]!.recording!.id)',
    ],
    points: {
      'src/db/desktop/formalOverview.ts#formalOverview.{\n    project,\n    manuscripts,\n    progress,\n    recordings,\n    contentCounts,\n    languageDirectory,\n    attachmentCount,\n  }|domain-call:readProjectOverview': 1,
    },
  },
  {
    test: 'src/db/desktop/formalNaming.test.ts',
    required: [
      "expect(formalNaming(db, 'naming.list', {})).toEqual(list)",
      "expect(formalNaming(db, 'naming.previewManuscript', { assetId })).toEqual([manuscript])",
      "expect(preview.displayName).toBe('img0007_field_visit.png')",
    ],
    points: {
      'src/db/desktop/formalNaming.ts#formalNaming.presets|domain-call:listNamingPresets': 1,
      'src/db/desktop/formalNaming.ts#formalNaming.result|domain-call:previewManuscriptName': 1,
      'src/db/desktop/formalNaming.ts#formalNaming.result|domain-call:checkManuscriptPreview': 1,
      'src/db/desktop/formalNaming.ts#formalNaming.{ number, expectedRevision, displayName }|domain-call:previewPresetFilename': 1,
      'src/db/desktop/namingPresetImport.ts#previewPresetFilename.preset|domain-call:getNamingPreset': 1,
      'src/db/desktop/namingPresetImport.ts#previewPresetFilename|domain-call:namingKey': 1,
    },
  },
  {
    test: 'src/db/desktop/formalMaterial.test.ts',
    required: [
      'expect(rows).toEqual([{ ...manuscript, ...expected }])',
      'expect(JSON.stringify(rows)).not.toContain(assetId)',
    ],
    points: {
      'src/db/desktop/formalMaterial.ts#formalMaterial.sensitive|domain-call:readAssetSensitivity': 1,
      'src/db/desktop/formalMaterial.ts#formalMaterial|domain-call:materialOptions': 1,
    },
  },
  {
    test: 'src/desktop/cli/mediaQuery.test.ts',
    required: [
      'expect(result.items, command).toMatchObject(expected)',
      "expect(rejected).not.toHaveProperty('items')",
      'expect(state()).toEqual(initial)',
    ],
    points: {
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalNotes': 1,
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalRecordings': 1,
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalMedia': 1,
    },
  },
  {
    test: 'src/db/desktop/formalRecordings.test.ts',
    required: [
      'expect(rows).toEqual(expected)',
      'expect(choices).toMatchObject(targets.targets)',
      'expect(plans).toMatchObject([desktop])',
      'expect(json).not.toContain(fileId)',
      'expect(() => formalRecordings(f.db, command, args)).toThrow(InvalidReadScope)',
    ],
    points: {
      'src/db/desktop/formalRecordings.ts#clips|domain-call:listRecordings': 1,
      'src/db/desktop/formalRecordings.ts#formalRecordings|domain-call:getManuscript': 1,
      'src/db/desktop/formalRecordings.ts#formalRecordings.layers|domain-call:listLayers': 1,
      'src/db/desktop/formalRecordings.ts#formalRecordings|domain-call:listTranscriptionTargets': 1,
      'src/db/desktop/formalRecordings.ts#formalRecordings.result|domain-call:planTranscription': 1,
    },
  },
  {
    test: 'src/db/desktop/formalNotes.test.ts',
    required: [
      "expect(unit[0]).not.toHaveProperty('provenance')",
      'expect(points).toEqual(desktop)',
      'expect(() => formalNotes(f.db, command, args)).toThrow(InvalidReadScope)',
    ],
    points: {
      'src/db/desktop/formalNotes.ts#formalNotes|domain-call:getManuscript': 1,
      'src/db/desktop/formalNotes.ts#formalNotes.layers|domain-call:listLayers': 1,
      'src/db/desktop/formalNotes.ts#formalNotes.points|domain-call:listPoints': 1,
      'src/db/desktop/formalNotes.ts#formalNotes|domain-call:resolveUnitTextContext': 1,
      'src/db/desktop/formalNotes.ts#formalNotes.unitTextId|domain-call:readUnitTextBody': 1,
      'src/db/desktop/formalNotes.ts#formalNotes|domain-call:listContentNotes': 1,
    },
  },
  {
    test: 'src/db/desktop/formalMedia.test.ts',
    required: [
      'expect(rows).toEqual(expected)',
      'expect(ids).toEqual([f.media.id])',
      'expect(JSON.stringify(rows)).not.toContain(visible.sha256)',
    ],
    points: { 'src/db/desktop/formalMedia.ts#formalMedia|domain-call:listActiveMedia': 1 },
  },
  {
    test: 'src/desktop/cli/languageQuery.test.ts',
    required: [
      'expect(result.items, command).toMatchObject(expected)',
      "expect(rejected).not.toHaveProperty('items')",
      'expect(state()).toEqual(initial)',
    ],
    points: {
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalLanguageUses': 1,
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalLayerLanguages': 1,
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalCatalog': 1,
    },
  },
  {
    test: 'src/db/desktop/formalLayerLanguages.test.ts',
    required: [
      'expect(rows).toEqual(members)',
      'expect(edges).toEqual(links)',
      'expect(choices.directions).toEqual(options.directions)',
      'expect(saved.ranges).toEqual(record.ranges)',
      "expect(JSON.stringify(pending)).not.toContain('private-evidence')",
    ],
    points: {
      'src/db/desktop/formalLayerLanguages.ts#activeLinks.links|domain-call:listLayerLinks': 1,
      'src/db/desktop/formalLayerLanguages.ts#options.{ members, directions, inputName, hostName, updatedAt }|domain-call:conversionOptions': 1,
      'src/db/desktop/formalLayerLanguages.ts#state|domain-call:resolveUnitTextContext': 1,
      'src/db/desktop/formalLayerLanguages.ts#state|domain-call:readTextLanguageState': 1,
      'src/db/desktop/formalLayerLanguages.ts#state.members|domain-call:readLayerLanguageMembers': 1,
      'src/db/desktop/formalLayerLanguages.ts#state|domain-call:validateLanguageRanges': 1,
      'src/db/desktop/formalLayerLanguages.ts#formalLayerLanguages|domain-call:getManuscript': 1,
      'src/db/desktop/formalLayerLanguages.ts#formalLayerLanguages.layers|domain-call:listLayers': 1,
      'src/db/desktop/formalLayerLanguages.ts#formalLayerLanguages|domain-call:readLayerLanguageMembers': 1,
    },
  },
  {
    test: 'src/db/desktop/formalLanguageUses.test.ts',
    required: [
      'expect(counts).toHaveLength(1)',
      "expect(JSON.stringify(previews)).not.toContain('token')",
      'expect(JSON.stringify(preview)).not.toContain(manuscriptId)',
      'expect(() => formalLanguageUses(db, command, args)).toThrow(InvalidReadScope)',
    ],
    points: {
      'src/db/desktop/formalLanguageUses.ts#formalLanguageUses|domain-call:getProjectLanguage': 1,
      'src/db/desktop/formalLanguageUses.ts#formalLanguageUses.uses|domain-call:readLanguageRemoval': 1,
      'src/db/desktop/formalLanguageUses.ts#formalLanguageUses|domain-call:getManuscript': 1,
      'src/db/desktop/formalLanguageUses.ts#formalLanguageUses.id|domain-call:getProjectIdentity': 1,
      'src/db/desktop/formalLanguageUses.ts#formalLanguageUses.snapshot|domain-call:readMetadata': 1,
      'src/db/desktop/formalLanguageUses.ts#formalLanguageUses|domain-call:metadataLanguageRemovalUses': 1,
    },
  },
  {
    test: 'src/db/desktop/formalCatalog.test.ts',
    required: [
      'expect(bridges).toHaveLength(1)',
      "expect(json).not.toContain('private-')",
      'expect(() => formalCatalog(db, command, args)).toThrow(InvalidReadScope)',
    ],
    points: {
      'src/db/desktop/formalCatalog.ts#formalCatalog|domain-call:listProjectLanguages': 1,
      'src/db/desktop/formalCatalog.ts#formalCatalog|domain-call:listBridges': 1,
      'src/db/desktop/formalCatalog.ts#formalCatalog.row|domain-call:getProjectLanguage': 1,
      'src/db/desktop/formalCatalog.ts#formalCatalog|domain-call:listOrthographies': 1,
    },
  },
  {
    test: 'src/desktop/cli/filteredQuery.test.ts',
    required: [
      'expect(Object.values(schema.options)).toContain(flag)',
      "expect(stale.error).toBe('staleCursor')",
      'expect(result.items, command).toContainEqual(expect.objectContaining(item))',
      'expect(state()).toEqual(initial)',
    ],
    points: {
      'src/desktop/cli/queryCommand.ts#queryDetail.options|domain-call:flags': 1,
      'src/desktop/cli/queryCommand.ts#parse.selectors|domain-call:flags': 1,
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalAssets': 1,
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalPeople': 1,
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalFields': 1,
    },
  },
  {
    test: 'src/db/desktop/formalFields.test.ts',
    required: [
      'expect(results).toEqual(expected)',
      'expect(read()).toMatchObject([{ fieldValues: [] }])',
      "expect(JSON.stringify([fields, rows])).not.toContain('private-')",
      "expect(() => formalFields(f.db, 'fieldwork.read', args)).toThrow(InvalidReadScope)",
    ],
    points: {
      'src/db/desktop/formalFields.ts#definitions|domain-call:listDefinitions': 1,
      'src/db/desktop/formalFields.ts#references.page|domain-call:searchReferenceCandidates': 1,
      'src/db/desktop/formalFields.ts#manuscriptValues.{ fieldValues }|domain-call:readMetadata': 1,
      'src/db/desktop/formalFields.ts#manuscriptValues|domain-call:assertDefinitionValue': 1,
      'src/db/desktop/formalFields.ts#manuscriptValues.refs|domain-call:parseCustomFieldReferences': 1,
      'src/db/desktop/formalFields.ts#batch.projectId|domain-call:getProjectIdentity': 1,
      'src/db/desktop/formalFields.ts#batch.sensitive|domain-call:readAssetSensitivity': 1,
      'src/db/desktop/formalFields.ts#batch.{ targets }|domain-call:readFieldworkBatch': 1,
      'src/db/desktop/formalFields.ts#manuscriptValues.selected|domain-call:searchReferenceCandidates': 1,
    },
  },
  {
    test: 'src/db/desktop/formalPeople.test.ts',
    required: [
      'expect(rows).toEqual(directory)',
      "expect(redacted).toHaveProperty('profile', null)",
      'expect(json).not.toContain(asset.id)',
    ],
    points: {
      'src/db/desktop/formalPeople.ts#profile.{ data, materials, durationMs }|domain-call:participantDetail': 1,
      'src/db/desktop/formalPeople.ts#profile.sensitive|domain-call:readAssetSensitivity': 1,
      'src/db/desktop/formalPeople.ts#formalPeople|domain-call:participantDirectory': 1,
      'src/db/desktop/formalPeople.ts#formalPeople.row|domain-call:participantDirectory': 1,
    },
  },
  {
    test: 'src/db/desktop/formalAssets.test.ts',
    required: [
      'expect(references).toHaveLength(2)',
      'expect(() => formalAssets(db, command, args, f.folder)).toThrow(InvalidReadScope)',
      "expect(f.call('assets.reminders')).toEqual(desktop)",
    ],
    points: {
      'src/db/desktop/formalAssets.ts#targets.page|domain-call:searchAssetTargets': 1,
      'src/db/desktop/formalAssets.ts#formalAssets.sensitive|domain-call:readAssetSensitivity': 1,
      'src/db/desktop/formalAssets.ts#formalAssets|domain-call:listAssetReminders': 1,
      'src/db/desktop/formalAssets.ts#formalAssets|domain-call:readAssetCatalog': 1,
      'src/db/desktop/formalAssets.ts#formalAssets|domain-call:getManuscript': 1,
      'src/db/desktop/formalAssets.ts#formalAssets|domain-call:readManuscriptAttachments': 1,
      'src/db/desktop/formalAssets.ts#formalAssets|domain-call:readProjectAssetDetails': 1,
      'src/db/desktop/formalAssets.ts#formalAssets|domain-call:readAssetUses': 1,
    },
  },
  {
    test: 'src/desktop/cli/detailQuery.test.ts',
    required: [
      "expect(rejected).not.toHaveProperty('items')",
      'expect(result.items[0]).toMatchObject(expected)',
      'expect(state()).toEqual(initial)',
    ],
    points: { 'src/db/desktop/formalPage.ts#formalPage|domain-call:formalDetails': 1 },
  },
  {
    test: 'src/db/desktop/formalDetails.test.ts',
    required: [
      "expect(result).toHaveProperty('forms.ranges', [range])",
      "expect(formalDetails(db, { command: 'project.get' })).toEqual(identity)",
      'expect(() => formalDetails(f.db, input as DetailScope)).toThrow(InvalidReadScope)',
    ],
    points: {
      'src/db/desktop/formalDetails.ts#metadataDetail.snapshot|domain-call:publicMetadata': 1,
      'src/db/desktop/formalDetails.ts#metadataDetail.snapshot|domain-call:readMetadata': 1,
      'src/db/desktop/formalDetails.ts#layerDetail.{ metadata: m, members, hosts, languageUses }|domain-call:readLayerMetadata': 1,
      'src/db/desktop/formalDetails.ts#recordDetail|domain-call:resolveUnitTextContext': 1,
      'src/db/desktop/formalDetails.ts#recordDetail.{ textId, ungrammatical, actualForm, targetForm, forms }|domain-call:readUnitRecord': 1,
      'src/db/desktop/formalDetails.ts#recordDetail|domain-call:assertFormRanges': 1,
      'src/db/desktop/formalDetails.ts#formalDetails.identity|domain-call:getProjectIdentity': 1,
      'src/db/desktop/formalDetails.ts#formalDetails|domain-call:getManuscript': 1,
      'src/db/desktop/formalDetails.ts#formalDetails.layers|domain-call:listLayers': 1,
    },
  },
  {
    test: 'src/db/desktop/formalRead.test.ts',
    required: [
      'expect(members).toEqual(roster.map(pick))',
      'expect(documents).toHaveLength(2)',
      "expect(JSON.stringify(page)).not.toContain('private-draft')",
      'expect(query).toThrow(InvalidReadScope)',
    ],
    points: {
      'src/db/desktop/formalRead.ts#formalRows|domain-call:listManuscripts': 1,
      'src/db/desktop/formalRead.ts#formalRows|domain-call:getManuscript': 1,
      'src/db/desktop/formalRead.ts#formalRows|domain-call:listSpeakers': 1,
      'src/db/desktop/formalRead.ts#formalRows.layers|domain-call:listLayers': 1,
      'src/db/desktop/formalRead.ts#formalRows|domain-call:listUnits': 1,
    },
  },
  {
    test: 'src/desktop/cli/formalQuery.test.ts',
    required: [
      "expect(stale).not.toHaveProperty('items')",
      'expect(state()).toEqual(initial)',
      'expect(() => formalPage(folder, request, () => null)).toThrow(ReadDenied)',
      'expect(items.map((row) => row.id)).toEqual(rows.map((row) => row.id))',
    ],
    points: {
      'src/db/desktop/formalPage.ts#formalPage|domain-call:withReadOnlyProject': 1,
      'src/db/desktop/formalPage.ts#formalPage|commit:transaction': 1,
      'src/db/desktop/formalPage.ts#formalPage.projectId|domain-call:getProjectIdentity': 1,
      'src/db/desktop/formalPage.ts#formalPage|domain-call:formalRows': 1,
      'src/desktop/cli/queryCommand.ts#queryCommand.dict|domain-call:cliLocale': 1,
      'src/desktop/cli/queryCommand.ts#queryCommand.page|domain-call:formalPage': 1,
      'src/desktop/cli/discovery.ts#query.results|domain-call:querySummary': 1,
      'src/desktop/cli/discovery.ts#query.capability|domain-call:queryDetail': 1,
      'src/desktop/cli/runCli.ts#runCli|domain-call:queryCommand': 1,
    },
  },
  {
    test: 'src/db/desktop/standaloneSpeaker.test.ts',
    required: [
      "expect(call(folder, request, 'verify')).toEqual(result)",
      'expect(files(folder)).toEqual(before)',
      'expect(receiptOf(db, request.operationId)).toBeUndefined()',
      "expect(() => call(folder, request, 'commit')).toThrow(SpeakerApprovalError)",
    ],
    points: {
      'src/db/desktop/standaloneSpeaker.ts#checked|domain-call:codeKey': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker|domain-call:withReadOnlyProject': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker.lease|domain-call:projectLease': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker.execute.projectId|domain-call:getProjectIdentity': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker.execute.row|domain-call:receiptOf': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker.execute.existing|domain-call:inspectEditReceipt': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker.execute|domain-call:assertProjectBusinessIntegrity': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker.execute.{ code }|domain-call:planCode': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker.execute|domain-call:requiredDefinitionIds': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker.execute|domain-call:codeKey': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker.execute.person|domain-call:createDirectorySpeaker': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker|commit:transaction': 2,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker|domain-call:assertDatabaseInsideFolder': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker.writer|connection:Database': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker|sql:pragma:f43cf5f5bdf7': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker|domain-call:guardProjectWrites': 1,
      'src/db/desktop/standaloneSpeaker.ts#callStandaloneSpeaker|domain-call:acceptedSchema': 1,
    },
  },
  {
    test: 'src/desktop/cli/cli.process.test.ts',
    required: [
      "expect(killed.stdout).toBe('')",
      'expect(run(0, ...commit)).toEqual(receipt)',
      'expect(state()).toEqual(initial)',
    ],
    points: {
      'src/desktop/cli/speakerCommand.ts#key|file:writeFileSync': 1,
      'src/desktop/cli/speakerCommand.ts#speakerCommand.result|domain-call:callStandaloneSpeaker': 1,
      'src/desktop/cli/runCli.ts#runCli|domain-call:speakerCommand': 1,
    },
  },
  {
    test: 'src/desktop/cli/discovery.test.ts',
    required: [
      'expect(emits(committed)).toBe(true)',
      "expect(call(other, ...confirm).error).toBe('invalidConfirmation')",
    ],
    points: {
      'src/desktop/cli/discovery.ts#query.results|domain-call:speakerSummary': 1,
      'src/desktop/cli/discovery.ts#query.capability|domain-call:speakerDetail': 1,
    },
  },
  {
    test: 'src/desktop/cli/cli.process.test.ts',
    required: [
      'expect(files()).toEqual(initial)',
      "expect(readFileSync(recent, 'utf8')).toBe(state)",
      "expect(json(0, 'schema', 'cli.inspect')).toEqual(schema)",
    ],
    points: {
      'src/desktop/cli/runCli.ts#runCli|domain-call:discover': 1,
      'src/desktop/cli/discovery.ts#discover.dict|domain-call:cliLocale': 1,
    },
  },
  {
    test: 'src/desktop/cli/discovery.test.ts',
    required: [
      'expect(network).not.toHaveBeenCalled()',
      'expect(accepts(spec.examples.valid)).toBe(true)',
      'expect(accepts(spec.examples.invalid)).toBe(false)',
      "expect(accepts({ ...spec.examples.valid, entry: 'mcp' })).toBe(false)",
      'expect(emits(value), JSON.stringify(emits.errors)).toBe(true)',
      "expect(emits({ ...value, sensitive: 'leak' })).toBe(false)",
    ],
    points: {
      'src/desktop/cli/discovery.ts#detail.{ input, output, extension }|domain-call:resultSchemas': 1,
      'src/desktop/cli/discovery.ts#query.spec|domain-call:resolveCliResult': 1,
      'src/desktop/cli/commands.ts#argumentsFor.spec|domain-call:invocationResult': 1,
    },
  },
  {
    test: 'electron/cliInstall.test.ts',
    required: [
      'expect(readlinkSync(command.file)).toBe(target)',
      'expect(existsSync(command.file)).toBe(false)',
      "expect(readFileSync(command.file, 'utf8')).toBe('user')",
      'expect(() => other.uninstall()).toThrow()',
    ],
    points: {
      'electron/main.ts#installAppMenu|domain-call:insertCliMenu': 1,
      'electron/cliInstall.ts#commandLink.install|file:mkdirSync': 1,
      'electron/cliInstall.ts#commandLink.install|file:symlinkSync': 1,
      'electron/cliInstall.ts#commandLink.uninstall|file:unlinkSync': 1,
      'electron/cliInstall.ts#insertCliMenu.messages|domain-call:cliLocale': 1,
    },
  },
  {
    test: 'src/desktop/cli/runCli.test.ts',
    required: [
      'expect(readFileSync(out).equals(bytes)).toBe(true)',
      'expect(preview.stdout).not.toContain(secret)',
      "expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual(JSON.parse(preview.stdout))",
      "expect(run('inspect', dir).stdout).toContain('格式版本')",
      'expect(readdirSync(target)).toEqual([])',
      'expect(readdirSync(dest)).toEqual([])',
      'expect(readdirSync(collisionDest)).toEqual([])',
      "expect(result.exitCode).toBe(problem === 'expanded size' ? 2 : 5)",
      'expect(readdirSync(dir, { recursive: true })).toEqual(before)',
      'expect(withReadOnlyProject(copy, (db) => getProjectIdentity(db)?.id)).toBe(id)',
    ],
    points: {
      "electron/main.ts#registerIpc|ipc:'desktop:cli-locale'": 1,
      'electron/main.ts#registerIpc|domain-call:rememberCliLocale': 1,
      'src/desktop/cli/commands.ts#publish|domain-call:assertExportTarget': 1,
      'src/desktop/cli/commands.ts#publish|file:writeFileSync': 1,
      'src/desktop/cli/commands.ts#publish|file:linkSync': 1,
      'src/desktop/cli/commands.ts#publish|file:unlinkSync': 1,
      'src/desktop/cli/commands.ts#executeCli.result|domain-call:withReadOnlyProject': 1,
      'src/desktop/cli/commands.ts#executeCli.result.overview|domain-call:readProjectOverview': 1,
      'src/desktop/cli/commands.ts#executeCli.result.bytes|domain-call:exportDesktopJyt': 1,
      'src/desktop/cli/commands.ts#executeCli.result.bytes|domain-call:exportDesktopJym': 1,
      'src/desktop/cli/commands.ts#executeCli.result|domain-call:assertImportableExchange': 1,
      'src/db/desktop/projectExchange.ts#validateInstallationPayload|domain-call:assertCurrentProjectPayload': 1,
      'src/desktop/cli/commands.ts#executeCli.result.report|domain-call:projectDoctor': 1,
      'src/desktop/cli/commands.ts#executeCli.result.bundle.logs|domain-call:recentTechLog': 1,
      'src/desktop/cli/locale.ts#rememberCliLocale|file:writeFileSync': 1,
      'src/desktop/cli/locale.ts#rememberCliLocale|file:renameSync': 1,
      'src/desktop/cli/locale.ts#rememberCliLocale|file:rmSync': 1,
      'src/desktop/cli/runCli.ts#runCli.locale|domain-call:cliLocale': 1,
      'src/desktop/cli/runCli.ts#runCli.input|domain-call:argumentsFor': 1,
      'src/desktop/cli/runCli.ts#runCli.result|domain-call:executeCli': 1,
      'src/desktop/cli/runCli.ts#runCli.stdout|domain-call:renderCli': 1,
      'src/desktop/cli/runCli.ts#runCli.text|domain-call:renderCli': 1,
    },
  },
  {
    test: 'src/db/desktop/readOnlyProject.test.ts',
    required: [
      'expect(hash(dir)).toBe(before)',
      'expect(readFileSync(journal)).toEqual(bytes)',
      'expect(() => withReadOnlyProject(dir, () => 0)).toThrow(ProjectBusy)',
      'expect(readdirSync(dir)).toEqual([])',
    ],
    points: {
      'src/db/desktop/readOnlyProject.ts#connect|domain-call:assertDatabaseInsideFolder': 1,
      'src/db/desktop/readOnlyProject.ts#connect|domain-call:projectLibraryHeaderMatches': 1,
      'src/db/desktop/readOnlyProject.ts#connect|connection:Database': 1,
      'src/db/desktop/readOnlyProject.ts#connect|domain-call:acceptedSchema': 1,
      'src/db/desktop/readOnlyProject.ts#withReadOnlyProject|domain-call:tryAcquireProjectLock': 1,
      'src/db/desktop/readOnlyProject.ts#withReadOnlyProject.lease|domain-call:projectLease': 1,
    },
  },
  {
    points: logs,
    test: 'electron/techLog.test.ts',
    required: [
      "expect(readFileSync(file, 'utf8')).not.toContain(secret)",
      'expect(JSON.stringify(recentTechLog(dir))).not.toContain(secret)',
      "expect(recentTechLog(dir).map((e) => e.outcome)).toEqual(['blocked', 'ok'])",
      "expect(readdirSync(dir).sort()).toEqual([ 'operations.jsonl', 'operations.jsonl.1', 'operations.jsonl.2', ])",
    ],
  },
];
export const cliEvidenceTests = groups.map((g) => g.test);
export function verifiedCliPoints(files) {
  const verified = new Map();
  for (const { test, required, points } of groups) {
    const evidence = historyTestProtection(files[test] ?? '', test);
    if (!evidence.skipped.length && required.every((key) => evidence.assertions[key]))
      for (const [key, count] of Object.entries(points)) verified.set(key, count);
  }
  return verified;
}
