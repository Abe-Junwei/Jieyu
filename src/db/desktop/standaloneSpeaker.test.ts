import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import {
  callStandaloneSpeaker as call,
  SpeakerRequestError,
  SpeakerApprovalError,
} from './desktopCall';
import { InvalidLibrary, ProjectBusy, withReadOnlyProject } from './readOnlyProject';
import { desktopOperations } from './operationContract';
import { receiptOf } from './editReceipts';
import { listSpeakers } from './speakers';

const request = { operationId: 'create-1', name: 'Synthetic' };
function setup() {
  const folder = mkdtempSync(join(tmpdir(), 'standalone-speaker-'));
  openConfiguredFixture(folder).close();
  return folder;
}
function files(folder: string) {
  return [
    readdirSync(folder),
    createHash('sha256')
      .update(readFileSync(join(folder, 'project.sqlite')))
      .digest('hex'),
  ];
}
function approve(folder: string) {
  const preview = call(folder, request, 'preview');
  if (preview.status !== 'preview') throw Error('missing preview');
  expect(preview.code).toBe('P001');
  return (basis: string) => basis === preview.basis;
}
it('requires explicit independent write contracts, an id and matching approval', () => {
  const folder = setup(),
    before = files(folder);
  expect(
    Object.entries(desktopOperations)
      .filter(([, s]) => s.standaloneWrite)
      .map(([k]) => k)
      .sort(),
  ).toEqual([
    'assets.link',
    'assets.patch',
    'assets.reminder',
    'bridges.create',
    'bridges.update',
    'layers.clearHosts',
    'layers.clearLaneLocks',
    'layers.create',
    'layers.metadata.update',
    'layers.place',
    'layers.rename',
    'layers.replaceLaneLocks',
    'layers.setHosts',
    'manuscripts.metadata.update',
    'naming.edit',
    'notes.create',
    'notes.editUnits',
    'notes.update',
    'orthographies.create',
    'orthographies.update',
    'participants.save',
    'points.create',
    'points.move',
    'points.updateLabel',
    'project.metadata.update',
    'speakers.create',
    'units.clearSourceRangeReview',
    'units.language.mark',
    'units.record.update',
    'units.setCertainty',
    'units.setManySkipProcessing',
    'units.setSkipProcessing',
  ]);
  for (const invalid of [
    { operationId: 'A\ud800' },
    { name: '\udfff' },
    { code: 'A\udbff' },
    { operationId: '' },
    { operationId: ' ' },
    { name: ' ' },
    { code: ' ' },
    { unitIds: ['a'] },
    { consentStatus: 'granted' },
    { viewScope: { kind: 'all', manuscriptId: 'id' } },
  ])
    expect(() => call(folder, { ...request, ...invalid }, 'commit', () => true)).toThrow(
      SpeakerRequestError,
    );
  const confirm = approve(folder);
  expect(() => call(folder, request, 'commit')).toThrow(SpeakerApprovalError);
  expect(() => call(folder, request, 'commit', () => false)).toThrow(SpeakerApprovalError);
  expect(() => call(folder, { ...request, name: 'Other' }, 'commit', confirm)).toThrow(
    SpeakerApprovalError,
  );
  expect(() => call(setup(), request, 'commit', confirm)).toThrow(SpeakerApprovalError);
  expect(call(folder, request, 'verify').status).toBe('not-submitted');
  expect(files(folder)).toEqual(before);
});
it('commits exactly once, recovers the original result and rejects stale approval and duplicate codes', () => {
  const folder = setup(),
    confirm = approve(folder);
  const other = { ...request, operationId: 'other' };
  const old = call(folder, other, 'preview');
  if (old.status !== 'preview') throw Error('missing preview');
  const result = call(folder, request, 'commit', confirm);
  expect(result).toMatchObject({ status: 'committed', speakerId: expect.any(String) });
  const before = files(folder);
  expect(call(folder, request, 'verify')).toEqual(result);
  expect(call(folder, request, 'commit', () => false)).toEqual(result);
  expect(call(folder, { ...request, name: 'different' }, 'commit', confirm).status).toBe(
    'conflict',
  );
  expect(() => call(folder, other, 'commit', (basis) => basis === old.basis)).toThrow(
    SpeakerApprovalError,
  );
  expect(call(folder, { ...other, code: 'ｐ001' }, 'preview').status).toBe('conflict');
  expect(files(folder)).toEqual(before);
  withReadOnlyProject(folder, (db) => {
    expect(listSpeakers(db)).toMatchObject([{ code: 'P001', name: 'Synthetic' }]);
    expect(receiptOf(db, request.operationId)).toMatchObject({
      kind: 'speakerCreate',
      project_id: result.projectId,
    });
    expect(receiptOf(db, other.operationId)).toBeUndefined();
  });
});
it('rejects a busy project, a missing receipt table and an interrupted receipt insert', () => {
  const folder = setup(),
    confirm = approve(folder);
  const project = openConfiguredFixture(folder);
  expect(() => call(folder, request, 'commit', confirm)).toThrow(ProjectBusy);
  project.close();
  const before = files(folder);
  const stringify = JSON.stringify;
  const fault = vi.spyOn(JSON, 'stringify').mockImplementation(function (value) {
    if (
      value !== null &&
      typeof value === 'object' &&
      Object.keys(value).join() === 'id' &&
      typeof value.id === 'string'
    )
      throw Error('synthetic receipt fault');
    return stringify(value);
  });
  try {
    expect(() => call(folder, request, 'commit', confirm)).toThrow('synthetic receipt fault');
  } finally {
    fault.mockRestore();
  }
  expect(files(folder)).toEqual(before);
  withReadOnlyProject(folder, (db) => {
    expect(listSpeakers(db)).toEqual([]);
    expect(receiptOf(db, request.operationId)).toBeUndefined();
  });
  const bad = openConfiguredFixture(folder);
  bad.db.exec('DROP TABLE edit_receipts');
  bad.close();
  expect(() => call(folder, request, 'commit', confirm)).toThrow(InvalidLibrary);
});

it('refuses concurrent entry for the same id and protects the committed result from a second execution', () => {
  const folder = setup();
  const manual = { ...request, operationId: 'valid-🎙', code: 'P007' };
  const preview = call(folder, manual, 'preview');
  if (preview.status !== 'preview') throw Error('missing preview');
  expect(preview.code).toBe('P007');
  const result = call(folder, manual, 'commit', (basis) => {
    expect(() => call(folder, manual, 'commit', () => true)).toThrow(ProjectBusy);
    return basis === preview.basis;
  });
  expect(call(folder, manual, 'commit')).toEqual(result);
  withReadOnlyProject(folder, (db) => {
    expect(listSpeakers(db)).toMatchObject([{ code: 'P007' }]);
    expect(db.prepare('SELECT serial, automatic FROM person_serials').all()).toEqual([
      { serial: 7, automatic: 0 },
    ]);
  });
});

it.each(['DELETE FROM speakers', "UPDATE edit_receipts SET kind='other'"])(
  'refuses to replay an inconsistent committed receipt after %s',
  (sql) => {
    const folder = setup();
    const result = call(folder, request, 'commit', approve(folder));
    expect(result.status).toBe('committed');
    const project = openConfiguredFixture(folder);
    project.db.exec(sql);
    project.close();
    const before = files(folder);
    expect(call(folder, request, 'verify').status).toBe('conflict');
    expect(call(folder, request, 'commit', () => true).status).toBe('conflict');
    expect(files(folder)).toEqual(before);
  },
);
