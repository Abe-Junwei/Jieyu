// @vitest-environment node
// Production format 50 control. No schema or handler mocks, only synthetic projects.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { expect, it, vi } from 'vitest';
import { createDesktopClient } from '../src/db/desktop/client';
import { callDesktopSessionWithVerifiedFiles as invoke } from '../src/db/desktop/desktopCall';
import { fixture, tempFolder } from '../src/db/desktop/historyCoverage.fixture';
import { speakerAssignmentBasis } from '../src/desktop/speakerAssignmentBasis';
import { manuscriptScope } from '../src/db/desktop/sessionHistory';
import { exportDesktopJym, importDesktopJym } from '../src/db/desktop/projectExchange';
import { openProject } from '../src/db/desktop/openProject';
import { createSpeaker } from '../src/db/desktop/speakers';
import type { UnitRecord } from '../src/db/desktop/unitRecords';
import { annotationFixtureFields } from '../src/test/desktopAnnotationFixture';
import { grantExchangePath } from '../src/desktop/exchangePathGrant';
import { transcriptionRole } from '../src/db/desktop/__tests__/historyFixtures';
import { trialDdl } from './project-people-round2.schema';

function setup() {
  const f = fixture();
  expect(f.db.pragma('user_version', { simple: true })).toBe(50);
  const calls: string[] = [];
  let drop = '';
  const api = createDesktopClient({
    desktopCall: async (id, method, args) => {
      calls.push(method);
      const result = await invoke(id, method, args);
      if (drop === method) {
        drop = '';
        throw Error('reply lost after commit');
      }
      return result;
    },
  });
  return {
    f,
    api,
    calls,
    lose: (method: string) => {
      drop = method;
    },
  };
}

it('traces the production profile, assignment, record, history and backup paths through real contract checks', async () => {
  const { f, api, calls, lose } = setup();
  const sid = f.sessionId;
  const prepare = vi.spyOn(f.db, 'prepare');
  const first = await api.createSpeaker(sid, { name: 'Same' });
  const second = await api.createSpeaker(sid, { name: 'Same' });
  expect(first.id).not.toBe(second.id);
  const unit = await api.getUnit(sid, f.a.unit.id);
  if (!unit) throw Error('missing control unit');
  const unitIds = [unit.id];
  const select = (person: typeof first) => ({
    unitIds,
    speakerId: person.id,
    assignmentBasis: speakerAssignmentBasis(
      f.a.scope.slice('manuscript/'.length),
      unitIds,
      [unit],
      person,
    ),
  });
  const stale = select(first);
  const patch = {
    id: first.id,
    operationId: 'profile',
    role: { expectedRevision: 0, value: 'speaker' },
    languageIds: { expectedRevision: 0, value: ['synthetic-fixture-language'] },
  };
  await expect(api.patchSpeaker(sid, { ...patch, projectRoles: ['speaker'] })).rejects.toThrow(
    'field projectRoles is not supported',
  );
  await api.patchSpeaker(sid, patch);
  const changed = (await api.listSpeakers(sid)).find((p) => p.id === first.id)!;
  expect(changed).toMatchObject({
    role: 'speaker',
    languageIds: patch.languageIds.value,
    revisions: { role: 1, languageIds: 1 },
  });
  const before = f.histories();
  await expect(api.assignSpeaker(sid, stale)).rejects.toThrow('stale');
  expect(f.histories()).toEqual(before);
  expect(await api.getUnit(sid, unit.id)).toMatchObject({ speakerId: null });
  lose('speakers.assign');
  const start = calls.length;
  const result = await api.assignSpeaker(sid, select(changed));
  expect(calls.slice(start)).toEqual(['speakers.assign', 'units.inspectEdit']);
  expect(result).toMatchObject([{ id: unit.id, speakerId: first.id }]);
  const target = { unitId: unit.id, textLayerId: unit.layerId };
  const baseline = (await invoke(sid, 'units.record.get', target)) as UnitRecord;
  const request = {
    ...target,
    operationId: 'listener',
    baseline,
    patch: { addressee: second.name },
  };
  const saved = f.histories();
  await expect(
    invoke(sid, 'units.record.update', {
      ...request,
      patch: { ...request.patch, recipients: [second.id] },
    }),
  ).rejects.toThrow('field recipients is not supported');
  expect(f.histories()).toEqual(saved);
  expect(await invoke(sid, 'units.record.get', target)).toEqual(baseline);
  await api.updateUnitRecord(sid, request);
  const view = async () => {
    const row = await api.getUnit(f.sessionId, unit.id);
    if (!row) throw Error('unit did not survive replay');
    return [row.speakerId, row.addressee ?? null];
  };
  expect(await view()).toEqual([first.id, 'Same']);
  const move = async (action: 'undo' | 'redo', id: string) => {
    const { operationId, ...req } = f.request(f.a.scope, action, id);
    await (action === 'undo' ? api.undoHistory : api.redoHistory)(sid, req, operationId);
  };
  await move('undo', 'undo-record');
  expect(await view()).toEqual([first.id, null]);
  await move('undo', 'undo-assign');
  expect(await view()).toEqual([null, null]);
  await move('redo', 'redo-assign');
  await move('redo', 'redo-record');
  expect(await view()).toEqual([first.id, 'Same']);
  const statements = [...new Set(prepare.mock.calls.map(([sql]) => sql))];
  prepare.mockRestore();
  const dest = tempFolder('people-backup-');
  importDesktopJym(dest, exportDesktopJym(f.db, f.folder, 'backup'));
  f.reopen();
  expect(await view()).toEqual([first.id, 'Same']);
  const history = f.histories();
  await api.updateUnitRecord(f.sessionId, request);
  await api.patchSpeaker(f.sessionId, patch);
  expect(f.histories()).toEqual(history);
  const copy = openProject(dest);
  try {
    for (const db of [f.db, copy.db]) {
      expect(
        db
          .prepare(
            'SELECT s.id, s.role,s.language_ids_json,u.addressee FROM speakers s JOIN units u ON s.id=u.speaker_id WHERE u.id=?',
          )
          .get(unit.id),
      ).toEqual({
        id: first.id,
        role: 'speaker',
        language_ids_json: JSON.stringify(patch.languageIds.value),
        addressee: 'Same',
      });
      expect(
        db
          .prepare(
            "SELECT kind FROM edit_receipts WHERE kind IN ('assign','unitRecord') ORDER BY kind",
          )
          .all(),
      ).toEqual([{ kind: 'assign' }, { kind: 'unitRecord' }]);
      expect(
        db
          .prepare("SELECT operation_id FROM diagnostic_deliveries WHERE operation_id='profile'")
          .all(),
      ).toEqual([{ operation_id: 'profile' }]);
    }
  } finally {
    copy.close();
  }
  // Prepare recorded SQL, never run production DML on a real project with a different schema.
  const trial = new Database(':memory:');
  try {
    trial.exec(trialDdl);
    const failures = new Set<string>();
    for (const sql of statements) {
      try {
        trial.prepare(sql);
      } catch (err) {
        if (
          !(err instanceof Error) ||
          !/no such column: (units\.)?(addressee|language_ids_json|role)/.test(err.message)
        )
          throw err;
        failures.add(
          sql.match(/^\s*(\w+)/)![1] + ' ' + (sql.includes('addressee') ? 'units' : 'speakers'),
        );
      }
    }
    expect([...failures].sort()).toEqual([
      'SELECT speakers',
      'SELECT units',
      'UPDATE speakers',
      'UPDATE units',
    ]);
    expect(() => createSpeaker(trial, { name: 'Same' })).toThrow('speakers.code');
    expect(trial.prepare('SELECT id FROM speakers').all()).toEqual([]);
  } finally {
    trial.close();
  }
});

it('traces a named EAF participant through file grants, history and session reopen', async () => {
  const { f, api, calls, lose } = setup();
  const dir = tempFolder('people-eaf-'),
    file = join(dir, 'one.eaf'),
    roles = join(dir, 'roles.txt');
  const original = await api.createSpeaker(f.sessionId, { name: 'Same' });
  writeFileSync(
    file,
    `<?xml version="1.0" encoding="UTF-8"?>
<ANNOTATION_DOCUMENT>
<HEADER MEDIA_FILE="" TIME_UNITS="milliseconds">
<MEDIA_DESCRIPTOR MEDIA_URL="test.wav" MIME_TYPE="audio/x-wav"/>
<PROPERTY NAME="jieyu:layer-meta:transcription">{"role":"transcription"}</PROPERTY></HEADER>
<TIME_ORDER><TIME_SLOT TIME_SLOT_ID="ts1" TIME_VALUE="0"/><TIME_SLOT TIME_SLOT_ID="ts2" TIME_VALUE="1000"/></TIME_ORDER>
<TIER TIER_ID="transcription" PARTICIPANT="Same" LINGUISTIC_TYPE_REF="default-lt">
<ANNOTATION><ALIGNABLE_ANNOTATION ANNOTATION_ID="a1" TIME_SLOT_REF1="ts1" TIME_SLOT_REF2="ts2">
<ANNOTATION_VALUE>spoken</ANNOTATION_VALUE></ALIGNABLE_ANNOTATION></ANNOTATION></TIER>
<LINGUISTIC_TYPE LINGUISTIC_TYPE_ID="default-lt" TIME_ALIGNABLE="true"/></ANNOTATION_DOCUMENT>`,
  );
  writeFileSync(roles, transcriptionRole);
  writeFileSync(join(dir, 'test.wav'), 'synthetic');
  const input = {
    grantId: grantExchangePath(f.sessionId, file, 'import'),
    rolesGrantId: grantExchangePath(f.sessionId, roles, 'import-roles'),
    configuration: annotationFixtureFields(f.db, 'EAF'),
  };
  const before = f.histories();
  await expect(
    invoke(f.sessionId, 'exchange.importFile', {
      ...input,
      operationId: 'file',
      people: [{ source: 'Same', existing: original.id }],
    }),
  ).rejects.toThrow('field people is not supported');
  expect(f.histories()).toEqual(before);
  expect(
    f.db.prepare("SELECT operation_id FROM edit_receipts WHERE operation_id='file'").get(),
  ).toBeUndefined();
  const start = calls.length;
  lose('exchange.importFile');
  const imported = await api.importFile(f.sessionId, input, 'file');
  expect(calls.slice(start)).toEqual(['exchange.importFile', 'units.inspectEdit']);
  expect(imported).toMatchObject({ written: 1 });
  const read = () =>
    f.db
      .prepare(
        `SELECT m.id AS mid,u.speaker_id AS person,t.body FROM manuscripts m JOIN layers l ON l.manuscript_id=m.id JOIN units u ON u.layer_id=l.id JOIN unit_texts t ON t.unit_id=u.id WHERE t.body='spoken'`,
      )
      .get() as { mid: string; person: string; body: string };
  const row = read();
  expect(row.person).toBeTruthy();
  expect(row.person).not.toBe(original.id);
  const list = async () => {
    const people = await api.listSpeakers(f.sessionId);
    expect(people.map((p) => p.name)).toEqual(['Same', 'Same']);
    return people.map((p) => p.id).sort();
  };
  expect(await list()).toEqual([original.id, row.person].sort());
  const undo = f.request(f.projectScope, 'undo', 'undo-file');
  await api.undoHistory(f.sessionId, undo, undo.operationId);
  expect((await api.listManuscripts(f.sessionId)).some((x) => x.id === row.mid)).toBe(false);
  // Format 50 retains the material for soft restore. A directory row survives this undo.
  expect(await list()).toEqual([original.id, row.person].sort());
  expect(read()).toEqual(row);
  expect(f.db.prepare('SELECT deleted_at FROM manuscripts WHERE id=?').get(row.mid)).toMatchObject({
    deleted_at: expect.any(String),
  });
  const redo = f.request(manuscriptScope(row.mid), 'redo', 'redo-file');
  await api.redoHistory(f.sessionId, redo, redo.operationId);
  f.reopen();
  expect((await api.listManuscripts(f.sessionId)).some((x) => x.id === row.mid)).toBe(true);
  expect(f.db.prepare('SELECT deleted_at FROM manuscripts WHERE id=?').get(row.mid)).toEqual({
    deleted_at: null,
  });
  expect(read()).toEqual(row);
  expect(await list()).toEqual([original.id, row.person].sort());
  expect(await api.importFile(f.sessionId, input, 'file')).toEqual(imported);
  expect(f.db.prepare("SELECT id FROM unit_texts WHERE body='spoken'").all()).toHaveLength(1);
});
