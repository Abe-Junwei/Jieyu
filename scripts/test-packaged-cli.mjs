// Run only on a disposable project produced by projectFlowSeed.test.ts.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createSyntheticDir, syntheticWriteFile } from './lib/synthetic-write-target.mjs';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  copyFileSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  statSync,
  existsSync,
  utimesSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import fuses from '@electron/fuses';

const [exe, seedFile, electron] = process.argv.slice(2);
const project = readFileSync(seedFile, 'utf8').trim();
const wire = await fuses.getCurrentFuseWire(resolve(electron));
assert.equal(wire[fuses.FuseV1Options.RunAsNode], 48);
const root = createSyntheticDir('jieyu cli-');
const hash = () =>
  createHash('sha256')
    .update(readFileSync(join(project, 'project.sqlite')))
    .digest('hex');
const before = hash();
function invoke(code, ...args) {
  const start = performance.now();
  const result = spawnSync(exe, args, {
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', JIEYU_DESKTOP_USER_DATA: root },
  });
  if (result.error) throw result.error;
  assert.equal(result.status, code, result.stderr);
  console.log(args[0], code, Math.round(performance.now() - start) + 'ms');
  return result;
}
function run(code, ...args) {
  const result = invoke(code, ...args, '--json');
  assert.equal(result.stdout[0], '{', 'stdout must start with the JSON result');
  // Electron may add platform diagnostics on stderr but application JSON belongs on stdout.
  assert.doesNotMatch(result.stderr, /"schemaVersion"/);
  if (args[0] === 'capabilities' || args[0] === 'schema') {
    assert.doesNotMatch(
      result.stdout + result.stderr,
      /private-cli-sentinel|speakers\.patch|naming\.previewFile/,
    );
    assert.ok(!result.stdout.includes(JSON.stringify(project).slice(1, -1)));
  }
  const data = JSON.parse(result.stdout);
  assert.equal(data.schemaVersion, 1);
  return data;
}
function discovery() {
  const domains = {
    'cli.asset': 'assets',
    'cli.assetAttachments': 'assets',
    'cli.assetCatalog': 'assets',
    'cli.assetLanguages': 'assets',
    'cli.assetLink': 'assets',
    'cli.assetReminder': 'assets',
    'cli.assetReminders': 'assets',
    'cli.assetTargets': 'assets',
    'cli.assetUses': 'assets',
    'cli.backups': 'center',
    'cli.basemapSummary': 'map',
    'cli.bridgeCreate': 'bridges',
    'cli.bridgeUpdate': 'bridges',
    'cli.bridges': 'bridges',
    'cli.clearRangeReview': 'units',
    'cli.conversionOptions': 'layers',
    'cli.creationCatalog': 'creation',
    'cli.diagnosePreview': 'diagnostics',
    'cli.diagnoseWrite': 'diagnostics',
    'cli.doctor': 'project',
    'cli.editUnitNotes': 'notes',
    'cli.exportJym': 'exchange',
    'cli.exportJyt': 'exchange',
    'cli.fieldDefinitions': 'customFields',
    'cli.fieldReferences': 'customFields',
    'cli.fieldwork': 'fieldwork',
    'cli.filterSegments': 'workspace',
    'cli.frameEdges': 'units',
    'cli.inspect': 'project',
    'cli.laneLocks': 'layers',
    'cli.language': 'catalog',
    'cli.languageRemoval': 'metadata',
    'cli.languageUses': 'metadata',
    'cli.languages': 'catalog',
    'cli.layerClearHosts': 'layers',
    'cli.layerCreate': 'layers',
    'cli.layerLanguages': 'layers',
    'cli.layerLinks': 'layers',
    'cli.layerLockSpeaker': 'layers',
    'cli.layerMetadata': 'layers',
    'cli.layerMetadataUpdate': 'layers',
    'cli.layerPlace': 'layers',
    'cli.layerRename': 'layers',
    'cli.layerSetHosts': 'layers',
    'cli.layerUnlockSpeaker': 'layers',
    'cli.layers': 'layers',
    'cli.manuscriptMetadata': 'manuscripts',
    'cli.manuscriptMetadataUpdate': 'manuscripts',
    'cli.manuscriptPreview': 'naming',
    'cli.manuscripts': 'manuscripts',
    'cli.markLanguage': 'units',
    'cli.materialOptions': 'material',
    'cli.media': 'media',
    'cli.namingEdit': 'naming',
    'cli.namingPresets': 'naming',
    'cli.namingPreview': 'naming',
    'cli.noteCreate': 'notes',
    'cli.noteUpdate': 'notes',
    'cli.notes': 'notes',
    'cli.orthographies': 'orthographies',
    'cli.orthographyCreate': 'orthographies',
    'cli.orthographyUpdate': 'orthographies',
    'cli.participant': 'participants',
    'cli.participantCreate': 'participants',
    'cli.participants': 'participants',
    'cli.pointCreate': 'points',
    'cli.pointLabel': 'points',
    'cli.pointMove': 'points',
    'cli.points': 'points',
    'cli.previewConversion': 'layers',
    'cli.project': 'project',
    'cli.projectMetadata': 'project',
    'cli.projectMetadataUpdate': 'project',
    'cli.projectOverview': 'project',
    'cli.providerSummary': 'map',
    'cli.recentProjects': 'recent',
    'cli.recordingPlan': 'recordings',
    'cli.recordingTargets': 'recordings',
    'cli.recordings': 'recordings',
    'cli.recycle': 'center',
    'cli.skipUnit': 'units',
    'cli.skipUnits': 'units',
    'cli.sourceAlignment': 'manuscripts',
    'cli.speakerCreate': 'speakers',
    'cli.speakers': 'speakers',
    'cli.unitCertainty': 'units',
    'cli.unitLanguage': 'units',
    'cli.unitRecord': 'units',
    'cli.units': 'units',
    'cli.updateRecord': 'units',
  };
  const marker = 'private-cli-sentinel';
  const list = run(0, 'capabilities');
  assert.equal(list.command, 'capabilities');
  assert.deepEqual(
    list.capabilities.map((c) => c.id),
    Object.keys(domains),
  );
  for (const { id, domain } of list.capabilities) {
    assert.equal(domain, domains[id]);
    const detail = run(0, 'schema', id);
    assert.equal(detail.command, 'schema');
    assert.equal(detail.capability.id, id);
    if (id === 'cli.namingEdit' || id === 'cli.noteUpdate')
      assert.equal(
        detail.capability.inputSchema.oneOf?.length ?? detail.capability.inputSchema.anyOf?.length,
        2,
      );
    else if (id === 'cli.editUnitNotes')
      assert.equal(detail.capability.inputSchema.anyOf.length, 3);
    else assert.equal(detail.capability.inputSchema.type, 'object');
    if (id === 'cli.speakerCreate') {
      assert.equal(detail.capability.command, 'speakers.create');
      assert.equal(detail.capability.projectWrite, true);
      assert.equal(detail.capability.preview, 'default');
      assert.equal(detail.capability.authorization, 'explicitConfirmation');
      assert.equal(detail.capability.receipt, 'speakerCreate');
      assert.ok(detail.capability.outputSchema.anyOf.length);
    } else if (detail.capability.projectWrite === true && id !== 'cli.participantCreate') {
      assert.equal(detail.capability.preview, 'default');
      assert.equal(
        detail.capability.receipt,
        {
          'cli.projectMetadataUpdate': 'projectMetadata',
          'cli.manuscriptMetadataUpdate': 'manuscriptMetadata',
          'cli.layerMetadataUpdate': 'layerMetadata',
          'cli.assetLink': 'assets.link',
          'cli.assetLanguages': 'assets.patch',
          'cli.assetReminder': 'assets.reminder',
          'cli.editUnitNotes': 'notes',
          'cli.layerLockSpeaker': 'layers.replaceLaneLocks',
          'cli.layerUnlockSpeaker': 'layers.clearLaneLocks',
          'cli.layerSetHosts': 'layers.setHosts',
          'cli.layerClearHosts': 'layers.clearHosts',
          'cli.layerPlace': 'layers.place',
          'cli.markLanguage': 'textLanguage',
          'cli.updateRecord': 'unitRecord',
          'cli.clearRangeReview': 'sourceRangeReviewClear',
          'cli.skipUnit': 'skip',
          'cli.skipUnits': 'skipMany',
          'cli.unitCertainty': 'certainty',
          'cli.namingEdit': 'naming.edit',
          'cli.layerRename': 'layers.rename',
        }[id] ?? id.slice(4),
      );
      assert.ok(detail.capability.outputSchema.anyOf.length);
    } else if (id === 'cli.participantCreate') {
      assert.equal(detail.capability.receipt, 'participantSave');
      assert.ok(detail.capability.outputSchema.anyOf.length);
    } else assert.equal(detail.capability.outputSchema.type, 'object');
  }
  for (const domain of new Set(Object.values(domains))) {
    const filtered = run(0, 'capabilities', '--domain', domain);
    assert.deepEqual(
      filtered.capabilities,
      list.capabilities.filter((c) => c.domain === domain),
    );
  }
  for (const [error, ...args] of [
    ['unknownDomain', 'capabilities', '--domain', marker],
    ['unknownCapability', 'schema', 'speakers.create'],
    ['usage', 'schema'],
  ]) {
    const rejected = run(2, ...args);
    assert.equal(rejected.error, error);
    assert.equal(rejected.retryable, false);
    assert.ok(typeof rejected.recovery === 'string' && rejected.recovery.length);
  }
  for (const [locale, heading] of [
    ['zh-CN', '可用命令'],
    ['en-US', 'Available commands'],
  ]) {
    writeFileSync(join(root, 'cli-locale'), locale);
    const text = invoke(0, 'capabilities', '--domain', 'project');
    assert.ok(text.stdout.includes(heading));
    assert.match(text.stdout, /cli\.inspect/);
    assert.doesNotMatch(text.stdout, /cli\.exportJyt/);
    const detail = invoke(0, 'schema', 'cli.inspect');
    assert.match(detail.stdout, /cli\.inspect/);
    const invalid = invoke(2, 'schema', marker);
    assert.equal(invalid.stdout, '');
    assert.match(invalid.stderr, /jieyu capabilities/);
    assert.ok(!invalid.stderr.includes(marker));
    assert.deepEqual(run(0, 'capabilities'), list);
  }
}
try {
  assert.equal(run(0, 'inspect', project).manuscripts, 2);
  const first = run(0, 'manuscripts.list', project, '--limit', '1');
  assert.equal(first.total, 2);
  const identity = ['--project-id', first.source.projectId];
  const second = run(
    0,
    'manuscripts.list',
    project,
    ...identity,
    '--limit',
    '1',
    '--cursor',
    first.nextCursor,
  );
  assert.equal(second.nextCursor, null);
  assert.equal(first.revision, second.revision);
  const documents = [...first.items, ...second.items];
  assert.deepEqual(documents.map((m) => m.title.und).sort(), ['Clip', 'Take']);
  const scope = [...identity, '--manuscript', documents.find((m) => m.title.und === 'Clip').id];
  assert.equal(run(0, 'creation.catalog', '--query', 'eng').items[0].iso6393, 'eng');
  assert.deepEqual(run(0, 'manuscripts.readSourceAlignment', project, ...scope).items, []);
  assert.deepEqual(run(0, 'layers.listLaneLocks', project, ...scope).items, []);
  const segments = run(0, 'workspace.filterSegments', project, ...scope);
  assert.ok(segments.total > 0);
  const misses = run(
    0,
    'workspace.filterSegments',
    project,
    ...scope,
    '--query',
    'absent-synthetic-token',
  );
  assert.deepEqual(misses.items, []);
  assert.equal(misses.hitCount, 0);
  assert.ok(misses.totalCount >= segments.totalCount);
  const options = run(
    0,
    'material.options',
    project,
    ...identity,
    '--kind',
    'manuscript',
    '--id',
    scope.at(-1),
  );
  assert.ok(options.items[0].terms.some((term) => term.id === 'speaker'));
  const presets = () => run(0, 'naming.list', project, ...identity).items;
  const preset = presets().find((p) => p.prefix === 'pic');
  assert.equal(
    run(
      0,
      'naming.preview',
      project,
      ...identity,
      '--preset',
      preset.id,
      '--filename',
      'Test.PNG',
      '--description',
      'Hello',
    ).items[0].displayName,
    'pic0009_hello.png',
  );
  assert.equal(presets().find((p) => p.id === preset.id).nextNumber, 9);
  assert.equal(
    run(0, 'naming.previewManuscript', project, ...identity, '--name', 'Test').items[0].name,
    'Test',
  );
  const overview = run(0, 'project.overview', project, ...identity).items[0];
  assert.equal(overview.manuscripts.length, 2);
  assert.ok(overview.progress.counts.total > 0);
  const media = run(0, 'media.list', project, ...identity);
  assert.ok(media.items.some((row) => row.duration === 2));
  assert.doesNotMatch(JSON.stringify(media), /"relpath"|"sha256"/);
  const take = [...identity, '--manuscript', documents.find((m) => m.title.und === 'Take').id];
  const markers = run(0, 'points.list', project, ...take);
  assert.deepEqual(
    markers.items.map((row) => row.timeMs),
    [400, 500],
  );
  const voice = run(0, 'layers.list', project, ...take).items.find(
    (row) => row.name.und === 'CLI voice',
  );
  const audio = [...take, '--layer', voice.id];
  const clips = run(0, 'recordings.list', project, ...audio);
  assert.equal(clips.total, 1);
  assert.doesNotMatch(JSON.stringify(clips), /"fileId"|"bytes"/);
  const { unitId, hostLayerId } = clips.items[0];
  const targets = run(0, 'recordings.listTargets', project, ...audio);
  assert.ok(targets.items.some((row) => row.host && row.id === hostLayerId));
  const plan = run(
    0,
    'recordings.planTranscription',
    project,
    ...audio,
    '--unit',
    unitId,
    '--target-layer',
    hostLayerId,
  );
  assert.equal(plan.items[0].action, 'write');
  assert.equal(plan.items[0].hasBody, true);
  const note = [...take, '--layer', hostLayerId, '--unit', unitId];
  assert.equal(run(0, 'notes.list', project, ...note).items[0].content.und, 'Unit note');
  assert.equal(
    run(0, 'notes.list', project, ...note, '--kind', 'body').items[0].content.und,
    'Body note',
  );
  assert.equal(run(2, 'notes.list', project, ...note, '--kind', 'token').error, 'usage');
  const assets = run(0, 'assets.catalog', project, ...identity);
  assert.ok(assets.items.length > 0);
  const asset = assets.items[0].id;
  assert.equal(run(0, 'assets.get', project, '--asset', asset).items[0].id, asset);
  assert.ok(run(0, 'assets.uses', project, '--asset', asset).totalExact);
  assert.ok(run(0, 'assets.manuscriptAttachments', project, ...scope).totalExact);
  assert.equal(run(0, 'assets.targets', project, '--kind', 'manuscript').total, 2);
  assert.equal(run(0, 'assets.reminders', project).total, 0);
  const ids = documents.map((m) => m.id);
  const batch = run(0, 'fieldwork.read', project, '--kind', 'manuscript', '--ids', ids.join(','));
  assert.deepEqual(batch.items.map((m) => m.id).sort(), ids.sort());
  assert.ok(run(0, 'customFields.listDefinitions', project).totalExact);
  assert.equal(
    run(2, 'customFields.searchReferences', project, '--definition', 'missing').error,
    'invalidScope',
  );
  const languages = run(0, 'catalog.listLanguages', project, ...identity);
  const lang = languages.items.find((row) => row.name.und === 'Synthetic language').id;
  assert.equal(run(0, 'catalog.getLanguage', project, '--language', lang).items[0].id, lang);
  assert.ok(run(0, 'orthographies.list', project, '--language', lang).totalExact);
  assert.ok(run(0, 'bridges.list', project).totalExact);
  assert.equal(run(0, 'metadata.languageRemoval', project, '--ids', lang).items[0].id, lang);
  assert.equal(
    run(0, 'metadata.languageUses', project, ...scope, '--ids', lang, '--role', 'object').items[0]
      .languageId,
    lang,
  );
  assert.ok(run(0, 'layers.listLinks', project, ...scope).totalExact);
  const layers = run(0, 'layers.list', project, ...scope);
  assert.equal(run(0, 'project.get', project, ...identity).items[0].id, first.source.projectId);
  assert.equal(
    run(0, 'project.metadata.get', project, ...identity).items[0].id,
    first.source.projectId,
  );
  assert.equal(run(0, 'manuscripts.metadata.get', project, ...scope).items[0].title.und, 'Clip');
  const texts = layers.items.flatMap((layer) => {
    const target = [...scope, '--layer', layer.id];
    assert.equal(run(0, 'layers.metadata.get', project, ...target).items[0].metadata.id, layer.id);
    const units = run(0, 'units.list', project, ...target).items;
    const one = units.find((unit) => unit.text === 'one');
    if (one) {
      const frame = run(
        0,
        'units.previewFrameEdges',
        project,
        ...scope,
        '--unit',
        one.id,
        '--time-ms',
        '500',
      );
      assert.equal(typeof frame.items[0].end, 'boolean');
      assert.equal(
        run(
          2,
          'layers.previewConversion',
          project,
          ...target,
          '--name',
          'Test',
          '--targets',
          JSON.stringify([{ languageId: lang, targetId: 'missing' }]),
        ).error,
        'invalidScope',
      );
      assert.equal(
        run(0, 'layers.listLanguageMembers', project, ...target).items[0].languageId,
        lang,
      );
      assert.equal(
        run(0, 'layers.conversionOptions', project, ...target).items[0].layerId,
        layer.id,
      );
      assert.equal(
        run(0, 'units.language.get', project, ...target, '--unit', one.id).items[0].unitId,
        one.id,
      );
      assert.equal(
        run(2, 'units.language.get', project, ...target, '--unit', 'unknown').error,
        'invalidScope',
      );
      const record = run(0, 'units.record.get', project, ...target, '--unit', one.id).items[0];
      assert.equal(record.unitId, one.id);
      assert.equal(record.textLayerId, layer.id);
      assert.equal(record.forms.body, 'one');
      assert.ok(!('items' in run(2, 'units.record.get', project, ...target, '--unit', 'missing')));
    }
    return units.map((unit) => unit.text);
  });
  assert.ok(texts.includes('one') && texts.includes('two'));
  assert.equal(run(0, 'speakers.list', project, ...scope).totalExact, true);
  assert.equal(run(2, 'speakers.list', project, '--project-id', 'wrong').error, 'denied');
  assert.equal(run(0, 'doctor', project).report.ok, true);
  assert.equal(run(2, 'unknown', project).error, 'usage');
  assert.equal(run(4, 'doctor', join(root, 'missing')).error, 'invalid');
  const broken = join(root, 'broken');
  mkdirSync(broken);
  const file = join(broken, 'project.sqlite');
  copyFileSync(join(project, 'project.sqlite'), file);
  const db = new DatabaseSync(syntheticWriteFile(file));
  try {
    db.exec("PRAGMA foreign_keys=OFF; UPDATE project_languages SET project_id='missing'");
  } finally {
    db.close();
  }
  assert.equal(run(5, 'doctor', broken).report.ok, false);
  const report = join(root, '诊断 report.json');
  const preview = run(0, 'diagnose', project);
  assert.deepEqual(run(0, 'diagnose', project, '--out', report), preview);
  assert.deepEqual(JSON.parse(readFileSync(report, 'utf8')), preview);
  for (const ext of ['jyt', 'jym']) {
    const refused = join(root, 'broken.' + ext);
    assert.equal(run(5, 'export', broken, '--out', refused).error, 'inconsistent');
    assert.equal(existsSync(refused), false);
    const file = join(root, '项目 export.' + ext);
    assert.equal(run(0, 'export', project, '--out', file).bytes, statSync(file).size);
    run(2, 'export', project, '--out', file);
  }
  const lock = join(project, '.jieyu.lock');
  mkdirSync(lock);
  try {
    writeFileSync(join(lock, 'owner'), 'fixture');
    // Even while a project is busy, discovery must not require or disturb it.
    discovery();
    assert.equal(run(3, 'inspect', project).error, 'busy');
    const stale = new Date(Date.now() - 60000);
    utimesSync(lock, stale, stale);
    assert.equal(run(3, 'inspect', project).error, 'busy');
    assert.equal(readFileSync(join(lock, 'owner'), 'utf8'), 'fixture');
  } finally {
    rmSync(lock, { recursive: true });
  }
  assert.equal(hash(), before);
  // Exercise independent writes only on a disposable, closed copy.
  let copy = join(root, 'point-copy');
  cpSync(project, copy, { recursive: true, errorOnExist: true, force: false });
  const request = join(root, 'point.json');
  const writeEdit = (command, fields) => {
    const args = [command, copy, '--input', request];
    writeFileSync(
      request,
      JSON.stringify({
        projectId: first.source.projectId,
        operationId: command.replace('.', '-') + (fields.action ?? ''),
        ...fields,
      }),
    );
    const preview = run(0, ...args);
    assert.equal(preview.status, 'preview');
    const committed = run(0, ...args, '--confirm', preview.confirmation);
    assert.equal(committed.status, 'committed');
    assert.deepEqual(run(0, ...args, '--verify'), committed);
    return (
      committed.noteIds ??
      committed.participantId ??
      committed.metadataId ??
      committed.orthographyId ??
      committed.bridgeId ??
      committed.assetId ??
      committed.unitIds ??
      committed.unitId ??
      committed.pointId ??
      committed.noteId ??
      committed.presetId ??
      committed.layerId
    );
  };
  const id = writeEdit('points.create', {
    layerId: markers.items[0].layerId,
    timeMs: 610,
    label: 'test',
  });
  assert.equal(writeEdit('points.move', { id, timeMs: 620 }), id);
  assert.equal(writeEdit('points.updateLabel', { id, label: '/ŋ/' }), id);
  const saved = run(0, 'points.list', copy, ...take).items.find((p) => p.id === id);
  assert.equal(saved.label, '/ŋ/');
  assert.equal(saved.timeMs, 620);
  const noteId = writeEdit('notes.create', {
    anchor: { kind: 'unit', unitId },
    content: { und: 'test' },
  });
  assert.equal(writeEdit('notes.update', { id: noteId, content: { und: 'updated' } }), noteId);
  assert.equal(
    run(0, 'notes.list', copy, ...note).items.find((n) => n.id === noteId).content.und,
    'updated',
  );
  const bodyScope = { unitIds: [unitId], textLayerId: hostLayerId };
  const [bodyNote] = writeEdit('notes.editUnits', {
    ...bodyScope,
    action: 'add',
    content: { und: 'Review body' },
  });
  assert.deepEqual(
    writeEdit('notes.editUnits', {
      ...bodyScope,
      action: 'update',
      noteId: bodyNote,
      content: { und: 'Edited body' },
    }),
    [bodyNote],
  );
  assert.equal(
    run(0, 'notes.list', copy, ...note, '--kind', 'body').items.find((x) => x.id === bodyNote)
      .content.und,
    'Edited body',
  );
  const [segmentNote] = writeEdit('notes.editUnits', {
    operationId: 'segment-note',
    unitIds: [unitId],
    action: 'add',
    content: { und: 'Check segment' },
  });
  assert.equal(
    run(0, 'notes.list', copy, ...note).items.find((x) => x.id === segmentNote).content.und,
    'Check segment',
  );
  const presetId = writeEdit('naming.edit', {
    action: 'create',
    name: 'Test',
    prefix: 'cli',
    nextNumber: 3,
  });
  assert.equal(
    writeEdit('naming.edit', {
      action: 'update',
      id: presetId,
      expectedRevision: 1,
      name: 'Test2',
      prefix: 'cli',
    }),
    presetId,
  );
  assert.equal(
    run(0, 'naming.list', copy, ...identity).items.find((p) => p.id === presetId).name,
    'Test2',
  );
  assert.equal(
    writeEdit('layers.rename', { id: hostLayerId, name: { und: 'New name' } }),
    hostLayerId,
  );
  assert.equal(
    run(0, 'layers.list', copy, ...take).items.find((l) => l.id === hostLayerId).name.und,
    'New name',
  );
  const single = { unitId, layerId: hostLayerId, skip: true };
  const many = { unitIds: [unitId], layerId: hostLayerId, skip: false };
  const certainty = {
    unitIds: [unitId],
    layerId: hostLayerId,
    textLayerId: hostLayerId,
    value: 'certain',
  };
  for (const [method, input] of [
    ['units.setSkipProcessing', single],
    ['units.setManySkipProcessing', many],
    ['units.setCertainty', certainty],
  ]) {
    assert.deepEqual(writeEdit(method, input), [unitId]);
    writeFileSync(
      request,
      JSON.stringify({
        ...input,
        projectId: first.source.projectId,
        operationId: method.replace('.', '-') + '-readback',
      }),
    );
    const check = run(0, method, copy, '--input', request);
    assert.equal(check.status, 'preview');
    assert.equal(check.changes[0].before, input.value ?? input.skip);
    assert.equal(check.changes[0].changed, false);
  }
  const selected = { unitId, textLayerId: hostLayerId };
  const record = () => run(0, 'units.record.get', copy, ...note).items[0];
  const { textId, ungrammatical, actualForm, targetForm } = record();
  assert.equal(
    writeEdit('units.record.update', {
      ...selected,
      baseline: { textId, ungrammatical, actualForm, targetForm },
      patch: { ungrammatical: 'suspect' },
    }),
    unitId,
  );
  assert.equal(record().ungrammatical, 'suspect');
  const language = () => run(0, 'units.language.get', copy, ...note).items[0];
  const { revision, defaultId } = language();
  assert.equal(
    writeEdit('units.language.mark', {
      ...selected,
      textId,
      revision,
      start: 0,
      end: 1,
      languageId: defaultId,
    }),
    unitId,
  );
  assert.ok(
    language().ranges.some((r) => r.start === 0 && r.end === 1 && r.languageId === defaultId),
  );
  const dbCopy = new DatabaseSync(syntheticWriteFile(join(copy, 'project.sqlite')));
  try {
    dbCopy.prepare('UPDATE units SET source_range_review_required=1 WHERE id=?').run(unitId);
  } finally {
    dbCopy.close();
  }
  assert.equal(writeEdit('units.clearSourceRangeReview', { unitId }), unitId);
  writeFileSync(
    request,
    JSON.stringify({ projectId: first.source.projectId, operationId: 'review-readback', unitId }),
  );
  assert.equal(
    run(0, 'units.clearSourceRangeReview', copy, '--input', request).reviewRequired,
    false,
  );
  const reader = new DatabaseSync(join(copy, 'project.sqlite'), { readOnly: true });
  try {
    assert.equal(
      reader
        .prepare('SELECT source_range_review_required AS flag FROM units WHERE id=?')
        .get(unitId).flag,
      0,
    );
  } finally {
    reader.close();
  }
  const projectInfo = () => run(0, 'project.metadata.get', copy, ...identity).items[0];
  const manuscriptInfo = () => run(0, 'manuscripts.metadata.get', copy, ...take).items[0];
  const layerInfo = () =>
    run(0, 'layers.metadata.get', copy, ...take, '--layer', hostLayerId).items[0];
  const info = projectInfo();
  assert.equal(
    writeEdit('project.metadata.update', {
      id: info.id,
      expectedRevision: info.revision,
      patch: { description: 'Field notes' },
    }),
    info.id,
  );
  assert.equal(projectInfo().description, 'Field notes');
  const doc = manuscriptInfo();
  assert.equal(
    writeEdit('manuscripts.metadata.update', {
      id: doc.id,
      expectedRevision: doc.revision,
      expectedGeneration: doc.lifecycleGeneration,
      patch: { description: 'Audio' },
    }),
    doc.id,
  );
  assert.equal(manuscriptInfo().description, 'Audio');
  assert.equal(
    writeEdit('layers.metadata.update', {
      id: hostLayerId,
      editRevision: layerInfo().editRevision,
      patch: { dataCategory: 'Field' },
    }),
    hostLayerId,
  );
  assert.equal(layerInfo().metadata.dataCategory, 'Field');
  const scheme = { languageId: defaultId, scriptTag: 'Latn', sourceType: 'user-custom' };
  const sourceOrthographyId = writeEdit('orthographies.create', {
    ...scheme,
    name: { und: 'Alpha' },
  });
  const targetOrthographyId = writeEdit('orthographies.create', {
    ...scheme,
    name: { und: 'Beta' },
    operationId: 'second-scheme',
  });
  assert.equal(
    writeEdit('orthographies.update', {
      id: targetOrthographyId,
      expectedRevision: 0,
      name: { und: 'Gamma' },
      scriptTag: 'Latn',
    }),
    targetOrthographyId,
  );
  assert.equal(
    run(0, 'orthographies.list', copy, ...identity, '--language', defaultId).items.find(
      (x) => x.id === targetOrthographyId,
    ).name.und,
    'Gamma',
  );
  const bridge = {
    sourceOrthographyId,
    targetOrthographyId,
    sourceRevision: 0,
    targetRevision: 1,
    status: 'active',
    engine: 'table-map',
    rules: { mappings: [{ from: 'a', to: 'b' }] },
  };
  const bridgeId = writeEdit('bridges.create', bridge);
  assert.equal(
    writeEdit('bridges.update', {
      ...bridge,
      id: bridgeId,
      expectedRevision: 0,
      rules: { mappings: [{ from: 'sh', to: 'ʃ' }] },
    }),
    bridgeId,
  );
  assert.equal(
    run(0, 'bridges.list', copy, ...identity).items.find((r) => r.id === bridgeId).revision,
    1,
  );
  const other = run(0, 'assets.catalog', copy, ...identity).items.find(
    (x) => x.displayName === 'clip.wav',
  );
  const readAsset = () => run(0, 'assets.get', copy, ...identity, '--asset', other.id).items[0];
  const nextLanguages = readAsset().languages.length
    ? []
    : [{ languageId: defaultId, orthographyId: null }];
  assert.equal(
    writeEdit('assets.patch', {
      assetId: other.id,
      assetExpectedRevision: other.revision,
      assetExpectedGeneration: other.lifecycleGeneration,
      patch: { languages: nextLanguages },
    }),
    other.id,
  );
  assert.deepEqual(readAsset().languages, nextLanguages);
  assert.equal(
    writeEdit('assets.link', {
      assetId: other.id,
      assetExpectedRevision: readAsset().revision,
      target: { kind: 'manuscript', id: doc.id },
    }),
    other.id,
  );
  assert.ok(
    run(0, 'assets.manuscriptAttachments', copy, ...take).items.some(
      (x) => x.asset.id === other.id,
    ),
  );
  const patchAsset = (operationId, patch) =>
    assert.equal(
      writeEdit('assets.patch', {
        operationId,
        assetId: other.id,
        assetExpectedRevision: readAsset().revision,
        assetExpectedGeneration: other.lifecycleGeneration,
        patch,
      }),
      other.id,
    );
  patchAsset('shared-info', { displayName: 'Renamed.wav', capturePeriod: { startTime: '09:30' } });
  assert.equal(readAsset().displayName, 'Renamed.wav');
  const personId = writeEdit('participants.create', { fields: { name: 'Synthetic contributor' } });
  const people = [{ personId, roles: ['translator'] }];
  patchAsset('roster', {
    material: { people, genres: [], keywords: [], termRevisions: { translator: 0 } },
  });
  assert.deepEqual(readAsset().relations.people, people);
  const laneTarget = { manuscriptId: doc.id, layerId: hostLayerId, speakerId: personId };
  const locks = () => run(0, 'layers.listLaneLocks', copy, ...take).items;
  const previousLocks = locks();
  assert.equal(writeEdit('layers.replaceLaneLocks', { ...laneTarget, laneIndex: 3 }), hostLayerId);
  assert.ok(
    locks().some((l) => l.layerId === hostLayerId && l.speakerId === personId && l.laneIndex === 3),
  );
  assert.equal(writeEdit('layers.clearLaneLocks', laneTarget), hostLayerId);
  assert.deepEqual(locks(), previousLocks);
  const createTextLayer = (key, extra = {}) =>
    writeEdit('layers.create', {
      operationId: key,
      manuscriptId: doc.id,
      key,
      name: { und: key },
      tierType: 'time-aligned',
      contentType: 'transcription',
      languageId: defaultId,
      ...extra,
    });
  const newRoot = createTextLayer('tx-cli-nine');
  const order = () => run(0, 'layers.list', copy, ...take).items.map((l) => l.id);
  assert.ok(order().includes(newRoot));
  assert.equal(writeEdit('layers.place', { layerId: newRoot, beforeId: hostLayerId }), newRoot);
  const placed = order();
  assert.ok(placed.indexOf(newRoot) < placed.indexOf(hostLayerId));
  const child = createTextLayer('orth-cli-nine', {
    tierType: 'symbolic-association',
    hosts: [{ hostLayerId: newRoot, preferred: true }],
  });
  const linksFor = (layerId) =>
    run(0, 'layers.listLinks', copy, ...take).items.filter((l) => l.layerId === layerId);
  assert.equal(linksFor(child)[0].hostLayerId, newRoot);
  assert.equal(
    writeEdit('layers.setHosts', {
      layerId: child,
      hostLayerIds: [hostLayerId],
      preferredHostLayerId: hostLayerId,
      linkType: 'direct',
    }),
    child,
  );
  assert.equal(linksFor(child)[0].hostLayerId, hostLayerId);
  // Only legacy time-aligned transcription layers can be detached.
  const legacy = new DatabaseSync(syntheticWriteFile(join(copy, 'project.sqlite')));
  try {
    legacy
      .prepare(
        "INSERT INTO layer_links (id,manuscript_id,layer_id,host_layer_id,link_type,is_preferred,sort_order,created_at) VALUES (?,?,?,?,'direct',1,0,?)",
      )
      .run('legacy-fixture', doc.id, newRoot, hostLayerId, new Date().toISOString());
  } finally {
    legacy.close();
  }
  assert.equal(linksFor(newRoot)[0].hostLayerId, hostLayerId);
  assert.equal(writeEdit('layers.clearHosts', { layerId: newRoot, sortOrder: 0 }), newRoot);
  assert.deepEqual(linksFor(newRoot), []);
  assert.equal(order()[0], newRoot);
  // Backdate a recycled row only in the disposable fixture. No system clock changes.
  copy = join(root, 'reminder-copy');
  cpSync(project, copy, { recursive: true, errorOnExist: true, force: false });
  const trashCopy = new DatabaseSync(syntheticWriteFile(join(copy, 'project.sqlite')));
  try {
    trashCopy
      .prepare(
        "UPDATE project_assets SET deleted_at='2025-01-01T00:00:00.000Z',retain_until='2025-01-31T00:00:00.000Z',metadata_revision=metadata_revision+1,lifecycle_generation=lifecycle_generation+1 WHERE id=?",
      )
      .run(other.id);
  } finally {
    trashCopy.close();
  }
  const reminder = () =>
    run(0, 'assets.reminders', copy, ...identity).items.find((x) => x.id === other.id);
  const due = reminder();
  assert.equal(due.reminderShownAt, null);
  assert.equal(
    writeEdit('assets.reminder', {
      assetId: other.id,
      assetExpectedGeneration: due.generation,
      assetExpectedRevision: due.revision,
      acknowledged: true,
    }),
    other.id,
  );
  assert.ok(reminder().reminderShownAt);
  assert.equal(reminder().retainUntil, due.retainUntil);
  assert.equal(hash(), before);
} finally {
  rmSync(root, { recursive: true, force: true });
}
