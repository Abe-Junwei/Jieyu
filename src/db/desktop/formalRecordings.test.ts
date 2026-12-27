import { expect, it } from 'vitest';
import { formalRecordings } from './formalRecordings';
import { InvalidReadScope } from './formalRead';
import { fixture } from './historyCoverage.fixture';
import { closeDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';
import type { RecordingClipRef } from './recordingClips';
import type { TranscriptionPlan, TranscriptionTargetList } from './recordingTarget';
import type { UnitTextBasis } from './unitTextIdentity';

const list = 'recordings.list';
const targetsQuery = 'recordings.listTargets';
const plan = 'recordings.planTranscription';

async function project() {
  const f = fixture();
  const hostLayerId = f.a.unit.layerId;
  const unitId = f.a.unit.id;
  const { audioLayerId: layerId } = f.call<{ audioLayerId: string }>('recordings.createPair', {
    hostLayerId,
    kind: 'voice',
    audioName: { und: 'Voice' },
    textName: { und: 'Text' },
  });
  const scope = { manuscriptId: f.a.scope.slice(11), layerId };
  const { fileId } = await f.call<Promise<{ fileId: string }>>('recordings.attach', {
    unitId,
    layerId,
    mimeType: 'audio/wav',
    bytes: Buffer.from('private-audio'),
    operationId: 'clip',
  });
  return {
    f,
    scope,
    unitId,
    hostLayerId,
    fileId,
    request: { ...scope, unitId, targetLayerId: hostLayerId },
  };
}

it('matches desktop clip order, targets and placement after reopening without disclosing audio', async () => {
  const { f, scope, unitId, hostLayerId, fileId, request } = await project();
  const { layerId } = scope;
  await f.call('recordings.attach', {
    unitId,
    layerId,
    mimeType: 'audio/wav',
    bytes: Buffer.from('private-other'),
    operationId: 'second',
  });
  f.reopen();
  const expected = f
    .call<RecordingClipRef[]>(list, { layerId })
    .map(({ id, unitId }) => ({ ...scope, id, unitId, hostLayerId }));
  const targets = f.call<TranscriptionTargetList>(targetsQuery, { layerId });
  const desktop = f.call<TranscriptionPlan>(plan, { unitId, layerId, targetLayerId: hostLayerId });
  expect(desktop).toMatchObject({ action: 'write', host: true, hasBody: true });
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    const rows = formalRecordings(db, list, scope);
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(expected);
    const choices = formalRecordings(db, targetsQuery, scope);
    expect(choices).toMatchObject(targets.targets);
    const plans = formalRecordings(db, plan, request);
    expect(plans).toMatchObject([desktop]);
    const json = JSON.stringify([rows, choices, plans]);
    expect(json).not.toContain(fileId);
    expect(json).not.toMatch(/private-|fileId|sha256|bytes|relpath|rawInput/);
  });
});

it('reports create, longer and ambiguous placements without running transcription', async () => {
  const { f, scope, unitId, request } = await project();
  const { id: targetLayerId } = f.call<{ id: string }>('layers.create', {
    manuscriptId: scope.manuscriptId,
    key: 'other',
    name: { und: 'Other' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  const read = () => formalRecordings(f.db, plan, { ...request, targetLayerId });
  expect(read()).toMatchObject([{ action: 'create', empty: true, startMs: 0, endMs: 1000 }]);
  expect(f.call('units.list', { layerId: targetLayerId })).toEqual([]);
  const create = (name: string) => {
    const { id: speakerId } = f.call<{ id: string }>('speakers.create', {
      operationId: 'speaker-' + name,
      name,
    });
    return f.call<{ id: string }>('units.create', {
      layerId: targetLayerId,
      startMs: 0,
      endMs: 1200,
      speakerId,
      text: 'private-target',
    });
  };
  const first = create('One');
  expect(read()).toMatchObject([
    { action: 'write', unitId: first.id, sourceUnitId: unitId, longer: true, host: false },
  ]);
  create('Two');
  const desktop = f.call<TranscriptionPlan>(plan, {
    unitId,
    layerId: scope.layerId,
    targetLayerId,
  });
  expect(desktop.action).toBe('choose');
  expect(read()).toMatchObject([desktop]);
  expect(JSON.stringify(read())).not.toContain('private-target');
});

it('rejects stale and foreign scopes and plans blocked by unsaved drafts', async () => {
  const { f, scope, request, unitId, hostLayerId } = await project();
  const reject = (command: string, args: Record<string, string>) =>
    expect(() => formalRecordings(f.db, command, args)).toThrow(InvalidReadScope);
  reject(list, { ...scope, manuscriptId: f.b.scope.slice(11) });
  reject(list, { ...scope, layerId: hostLayerId });
  reject(targetsQuery, { ...scope, unitId });
  reject(plan, { ...request, targetLayerId: f.b.unit.layerId });
  reject(plan, { ...request, unitId: f.b.unit.id });
  reject(plan, { ...request, targetLayerId: ' ' });
  reject(plan, { ...request, confirmHost: 'true' });
  const basis = f.call<UnitTextBasis>('units.prepareTextEdit', { unitId });
  f.call('units.putTextDraft', { unitId, ...basis, rawInput: 'private-draft' });
  expect(() => formalRecordings(f.db, plan, request)).toThrow(InvalidReadScope);
  f.db
    .prepare("UPDATE layers SET deleted_at='2026-01-01',retain_until='2026-01-08' WHERE id=?")
    .run(hostLayerId);
  reject(targetsQuery, scope);
  reject(list, scope);
});

it('suppresses sensitive recording aliases even when cataloged in another store', async () => {
  const { f, fileId, scope, request } = await project();
  f.db
    .prepare('UPDATE media SET sha256=(SELECT sha256 FROM attachment_files WHERE id=?) WHERE id=?')
    .run(fileId, f.media.id);
  f.db
    .prepare(
      "INSERT INTO asset_sensitivity(asset_id,category) SELECT id,'identity' FROM project_assets WHERE media_id=?",
    )
    .run(f.media.id);
  expect(formalRecordings(f.db, list, scope)).toEqual([]);
  expect(() => formalRecordings(f.db, plan, request)).toThrow(InvalidReadScope);
});
