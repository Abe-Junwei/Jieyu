import { existsSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { finishAttachmentCleanup } from './attachments';
import { expireAndSweepAttachments } from './projectSession';
import { recordingAudioName, recordingTextName } from './__tests__/historyFixtures';
import { setFieldValue, removeFieldValue } from './customFields';
import { expect, it, vi } from 'vitest';
import { conversionFixture } from './historyCoverage.conversion';
import type { readHistorySummary } from './historyJump';
import { assertProjectBusinessIntegrity } from './projectIntegrity';
import { createContentNote } from './notes';

function setup(required = false) {
  const { f, input, commit } = conversionFixture();
  const draft = { ...input };
  if (required) {
    const { id } = f.call<{ id: string }>('customFields.createDefinition', {
      name: { und: 'Count' },
      targetType: 'layer',
      fieldType: 'number',
      required: true,
    });
    draft.fieldValues = { [id]: 0 };
  }
  const frameId = f.state(f.a.scope).undo.at(-1)!.frameId;
  const { layerId: id } = f.call<{ layerId: string }>('layers.convert', commit('generate', draft));
  const rows = () => f.call<{ id: string; text: string }[]>('units.list', { layerId: id });
  const hide = () => f.call('layers.delete', { id, mode: 'soft', operationId: 'hide' });
  const restore = () => f.call('layers.restore', { id, operationId: 'restore' });
  const purge = () => f.call('layers.delete', { id, mode: 'purge', operationId: 'purge' });
  const snapshot = () => [
    f.histories(),
    ...['layers', 'layer_links', 'units', 'unit_texts', 'custom_field_values', 'edit_receipts'].map(
      (t) => f.db.prepare('SELECT * FROM ' + t + ' ORDER BY rowid').all(),
    ),
  ];
  const jump = () => {
    const scopeId = f.a.scope;
    const summary = f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', {
      scopeId,
    });
    return f.call('history.jump', {
      scopeId,
      epoch: summary.epoch,
      revisions: { [scopeId]: summary.revisions[scopeId] },
      target: { kind: 'after', frameId },
      operationId: 'jump',
    });
  };
  return { f, id, rows, hide, restore, purge, snapshot, jump, input };
}
it('keeps the recycled writing on its host across split, merge and restore', () => {
  const { f, rows, hide, restore, input } = setup();
  hide();
  const split = f.call<{ left: { id: string }; right: { id: string } }>('units.split', {
    unitId: f.a.unit.id,
    time: 500,
    textLayerId: input.inputLayerId,
    cutIndex: 1,
    rawInput: 'A',
  });
  const pair = { keepId: split.left.id, removeId: split.right.id };
  const { baseline } = f.call<{ baseline: string }>('units.mergePreview', pair);
  const merged = f.call<{ id: string }>('units.merge', { ...pair, baseline, separator: '' });
  restore();
  f.reopen();
  expect(rows()).toMatchObject([{ id: merged.id, text: 'Aʃ' }]);
  assertProjectBusinessIntegrity(f.db);
});
it('refuses restoration if a recycled spelling no longer has a valid host', () => {
  const { f, id, hide, restore, snapshot } = setup();
  hide();
  f.db.prepare('DELETE FROM layer_links WHERE layer_id=?').run(id);
  const before = snapshot();
  expect(restore).toThrow('conversion host');
  expect(snapshot()).toEqual(before);
});
it('protects empty generated layers and requires the host before recovery', () => {
  const { f, id, input, hide, restore } = setup();
  f.db.prepare("UPDATE unit_texts SET body='' WHERE layer_id=?").run(id);
  const target = f.call<{ id: string }>('layers.create', {
    manuscriptId: input.manuscriptId,
    key: 'other',
    name: { und: 'Other' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  for (const mode of ['soft', 'migrate'])
    expect(() =>
      f.call('layers.delete', { id: input.inputLayerId, mode, targetLayerId: target.id }),
    ).toThrow('orthography dependents');
  hide();
  f.call('layers.delete', { id: input.inputLayerId, mode: 'soft' });
  expect(restore).toThrow('host is deleted');
  f.call('layers.restore', { id: input.inputLayerId });
  restore();
  f.reopen();
  assertProjectBusinessIntegrity(f.db);
});
it('checks retention, history and removes the layer field bag when purging', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const { f, id, input, hide, purge } = setup(true);
  hide();
  expect(purge).toThrow('retention');
  vi.setSystemTime(new Date(Date.now() + 180 * 86400000));
  expect(purge).toThrow('history');
  f.reopen();
  expect(purge()).toEqual({ id });
  f.reopen();
  expect(f.db.prepare('SELECT * FROM custom_field_values WHERE target_id=?').all(id)).toEqual([]);
  expect(f.call('units.list', { layerId: input.inputLayerId })).toMatchObject([
    { id: f.a.unit.id, text: 'A' },
  ]);
  assertProjectBusinessIntegrity(f.db);
});
it('aborts the entire jump on a later note, then retries after the pin is removed', () => {
  const { f, id, jump, snapshot } = setup();
  f.call('units.setSkipProcessing', { unitId: f.a.unit.id, skip: true, operationId: 'skip' });
  createContentNote(f.db, {
    id: 'late',
    anchor: { kind: 'layer', layerId: id },
    content: { und: 'private' },
  });
  const before = snapshot();
  expect(jump()).toMatchObject({ status: 'blocked', safeSteps: 1, reason: 'stale' });
  expect(snapshot()).toEqual(before);
  f.db.prepare("DELETE FROM notes WHERE id='late'").run();
  expect(jump()).toMatchObject({ status: 'committed', moved: 2 });
  f.reopen();
  expect(f.db.prepare('SELECT id FROM layers WHERE id=?').get(id)).toBeUndefined();
  expect(f.call('units.get', { id: f.a.unit.id })).toMatchObject({ skipProcessing: false });
});
it.each(['language', 'manuscript'])(
  'holds a layer for a %s field across rollback and purge',
  (targetType) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { f, id, input, hide, jump, snapshot, purge } = setup(true);
    const d = f.call<{ id: string; revision: number }>('customFields.createDefinition', {
      name: { und: 'Ref' },
      targetType,
      fieldType: 'ref',
      targetTypes: ['layer'],
      cardinality: 'one',
    });
    const target = {
      definitionId: d.id,
      targetType,
      targetId: targetType === 'language' ? input.targets[0]!.languageId : f.b.scope.slice(11),
    };
    setFieldValue(f.db, {
      ...target,
      expectedRevision: d.revision,
      value: { targetType: 'layer', targetId: id },
    });
    const before = snapshot();
    expect(jump()).toMatchObject({ status: 'blocked', safeSteps: 0, reason: 'stale' });
    expect(snapshot()).toEqual(before);
    hide();
    vi.setSystemTime(new Date(Date.now() + 180 * 86400000));
    f.reopen();
    const held = snapshot();
    expect(purge).toThrow('referenced by custom fields');
    expect(snapshot()).toEqual(held);
    removeFieldValue(f.db, target);
    expect(purge()).toEqual({ id });
    f.reopen();
    assertProjectBusinessIntegrity(f.db);
  },
);
it('holds a sibling recording across generation and replay and releases after history expires', async () => {
  const { f, input, commit } = conversionFixture();
  const { audioLayerId: layerId } = f.call<{ audioLayerId: string }>('recordings.createPair', {
    hostLayerId: input.inputLayerId,
    kind: 'voice',
    audioName: recordingAudioName,
    textName: recordingTextName,
  });
  const unitId = f.a.unit.id;
  const { audioId, fileId } = await f.call<{ audioId: string; fileId: string }>(
    'recordings.attach',
    { unitId, layerId, mimeType: 'audio/wav', bytes: Buffer.from('clip'), operationId: 'audio' },
  );
  const row = f.db.prepare('SELECT relpath FROM attachment_files WHERE id=?').get(fileId) as {
    relpath: string;
  };
  const path = join(f.folder, row.relpath);
  const generated = f.call<{ layerId: string }>('layers.convert', commit('generate'));
  for (const dir of ['undo', 'redo'] as const) {
    f.call('history.' + dir, f.request(f.a.scope, dir, dir));
    expect(existsSync(path)).toBe(true);
    expect(f.db.prepare('SELECT id FROM unit_text_audios WHERE file_id=?').get(fileId)).toEqual({
      id: audioId,
    });
  }
  await f.call('recordings.detach', { unitId, layerId, audioId, operationId: 'detach' });
  const trash = async (absolute: string) => {
    expect(realpathSync(absolute)).toBe(realpathSync(path));
    rmSync(absolute);
    return 'moved' as const;
  };
  expect((await finishAttachmentCleanup(f.db, f.folder, fileId, trash)).state).toBe(
    'cleanup_pending',
  );
  expect(existsSync(path)).toBe(true);
  await expireAndSweepAttachments(trash);
  expect(existsSync(path)).toBe(false);
  f.reopen();
  expect(f.call('units.list', generated)).toMatchObject([{ id: unitId, text: 'Aʃ' }]);
});

it('undoes a language mark before its generated layer and restores both in order', () => {
  const { f, id, input } = setup();
  const step = (dir: 'undo' | 'redo', op: string) =>
    f.call('history.' + dir, f.request(f.a.scope, dir, op));
  const target = { unitId: f.a.unit.id, textLayerId: id };
  f.call('units.language.mark', {
    ...target,
    basis: f.call('units.prepareTextEdit', target),
    start: 0,
    end: 1,
    languageId: input.targets[0]!.languageId,
    operationId: 'mark',
  });
  const { ranges } = f.call<{ ranges: unknown[] }>('units.language.get', target);
  expect(ranges).toHaveLength(1);
  step('undo', 'undo-mark');
  step('undo', 'undo-generate');
  step('redo', 'redo-generate');
  step('redo', 'redo-mark');
  f.reopen();
  expect(f.call('units.language.get', target)).toMatchObject({ ranges });
});

it('rolls back a history jump when an extra language mark would be lost', () => {
  const { f, id, input, snapshot, jump } = setup();
  f.call('units.setSkipProcessing', { unitId: f.a.unit.id, skip: true, operationId: 'skip' });
  f.db
    .prepare(
      `INSERT INTO unit_text_language_ranges(id,text_id,layer_id,start_utf16,end_utf16,state,language_id)
      SELECT 'late',id,layer_id,0,1,'confirmed',? FROM unit_texts WHERE layer_id=?`,
    )
    .run(input.targets[0]!.languageId, id);
  const before = snapshot();
  expect(jump()).toMatchObject({ status: 'blocked', safeSteps: 1, reason: 'stale' });
  expect(snapshot()).toEqual(before);
  f.reopen();
  expect(
    f.db.prepare("SELECT layer_id FROM unit_text_language_ranges WHERE id='late'").get(),
  ).toEqual({ layer_id: id });
});

it('does not describe a voice recording alone as another spelling', () => {
  const { f, input } = conversionFixture();
  const { id } = f.call<{ id: string }>('units.create', {
    layerId: input.inputLayerId,
    startMs: 1000,
    endMs: 1850,
    text: 'second',
  });
  f.call('recordings.createPair', {
    hostLayerId: input.inputLayerId,
    kind: 'voice',
    audioName: recordingAudioName,
    textName: recordingTextName,
  });
  expect(f.call('units.deletePreview', { unitId: id })).not.toHaveProperty('sharedSpelling');
  expect(f.call('units.deleteManyPreview', { unitIds: [id, f.a.unit.id] })).not.toHaveProperty(
    'sharedSpelling',
  );
});
