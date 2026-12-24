import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { registrationProject } from './projectAssetRegistration.fixture';
import { hashAssetFileSync } from './projectAssetFiles';
import { prepareAssetCandidate, resetAssetCandidates } from './projectAssetCandidates';
import { bindSessionEdit, expireSessionEdit } from './sessionEdit';
import { replaySessionHistory } from './historyCommands';
import { historyState, withHistoryTransaction } from './sessionHistory';
import { prepareImportTicket, inspectImportTicket } from './importOutcome';
import { importProjectAsset, type AssetImport } from './projectAssetImport';
import { registerProjectAsset } from './projectAssets';
import { storeAttachmentFile } from './attachments';
import { getNamingPreset } from './namingPresets';
import { editNamingPreset } from './namingPresetEdits';
import { previewFileImport, previewPresetImport } from './namingPresetImport';

afterEach(() => {
  resetAssetCandidates();
  expireSessionEdit();
});

function fixture(nextNumber = 39) {
  const f = registrationProject();
  const sessionId = randomUUID();
  const scope = { sessionId, folder: f.folder, epoch: 1, ownerId: 1 };
  bindSessionEdit(sessionId);
  const source = join(f.folder, 'PRIVATE_SOURCE.TXT');
  writeFileSync(source, 'synthetic');
  const presetId = editNamingPreset(f.db, sessionId, {
    operationId: randomUUID(),
    action: 'create',
    name: 'Words',
    prefix: 'KLyF',
    nextNumber,
  })!.id;
  const prepare = (ownerId = 1) => prepareAssetCandidate({ ...scope, ownerId }, source, () => true);
  const preview = (candidateId: string, description = '', ownerId = 1) =>
    previewPresetImport(f.db, { ...scope, ownerId }, { candidateId, presetId, description });
  const request = (candidateId: string, description = '', ownerId = 1) => {
    const { displayName, ...naming } = preview(candidateId, description, ownerId);
    return {
      operationId: randomUUID(),
      candidateId,
      naming,
      association: null,
      choice: {
        kind: 'new',
        information: {
          displayName,
          description: null,
          sourceText: null,
          licenseText: null,
          accessText: null,
        },
      },
    } satisfies AssetImport;
  };
  const save = (input: AssetImport, ownerId = 1) =>
    importProjectAsset(f.db, { ...scope, ownerId }, input);
  const read = () => getNamingPreset(f.db, presetId);
  const occupy = (name: string) => {
    const { fileId } = storeAttachmentFile(f.db, f.folder, {
      bytes: Buffer.from('conflicting'),
      operationId: randomUUID(),
      mimeType: 'text/plain',
      kind: 'document',
    });
    return registerProjectAsset(f.db, { kind: 'attachment', id: fileId }, name);
  };
  const replay = (direction: 'undo' | 'redo') => {
    const { scopeId } = f;
    const state = historyState(sessionId, scopeId);
    const frameId = state[direction].at(-1)!.frameId;
    withHistoryTransaction(f.db, () =>
      replaySessionHistory(
        f.db,
        sessionId,
        {
          scopeId,
          frameId,
          revisions: { [scopeId]: state.revision },
          operationId: randomUUID(),
        },
        direction,
      ),
    );
  };
  return { f, scope, prepare, preview, request, save, read, source, occupy, replay };
}

it('keeps preview read-only, skips NFC and case collisions, and binds the full name to the receipt', async () => {
  const { f, scope, read, prepare, request, occupy, save } = fixture();
  const description = '  ÉCOLE  /  三个孩子    Ж ';
  const id = await prepare();
  occupy('KLYF0039_E\u0301cole_三个孩子_Ж.txt');
  const input = request(id, description);
  expect(input.choice.information.displayName).toBe('klyf0040_école_三个孩子_Ж.txt');
  expect(read()).toMatchObject({ usedHigh: 0, nextNumber: 39, revision: 1 });
  expect(() => save({ ...input, naming: { ...input.naming, number: 41 } })).toThrow(
    'naming preview stale',
  );
  expect(() =>
    save({
      ...input,
      choice: {
        ...input.choice,
        information: { ...input.choice.information, displayName: 'forged' },
      },
    }),
  ).toThrow('naming preview stale');
  const ticket = prepareImportTicket(f.db, scope, 'assets.import', input);
  const changed = prepareImportTicket(f.db, scope, 'assets.import', {
    ...input,
    naming: { ...input.naming, description: 'other' },
  });
  const saved = save(input);
  expect(save(input)).toEqual(saved);
  expect(() => save({ ...input, naming: { ...input.naming, description: 'other' } })).toThrow(
    'operation id conflict',
  );
  expect(read()).toMatchObject({ usedHigh: 40, nextNumber: 41, revision: 2 });
  expect(inspectImportTicket(f.reopen(), ticket)).toEqual({
    status: 'committed',
    items: [{ kind: 'asset', id: saved.asset.id, name: saved.asset.display_name }],
  });
  expect(inspectImportTicket(f.db, changed)).toEqual({ status: 'conflict' });
  expect(read()).toMatchObject({ usedHigh: 40, nextNumber: 41, revision: 2 });
  expect(save(input)).toEqual(saved);
});

it('rejects a second owner stale preview and accepts the new confirmed number only once', async () => {
  const { f, scope, prepare, read, request, save, preview } = fixture();
  const first = request(await prepare());
  const second = request(await prepare(2), '', 2);
  expect(() => preview(second.candidateId)).toThrow('asset candidate expired');
  const other = new Database(join(f.folder, 'project.sqlite'), { fileMustExist: true });
  try {
    const secondScope = { ...scope, ownerId: 2 };
    const check = () =>
      previewPresetImport(other, secondScope, {
        candidateId: second.candidateId,
        presetId: read().id,
        description: '',
      });
    expect(check().number).toBe(first.naming.number);
    other.pragma('busy_timeout=0');
    f.db.exec('BEGIN IMMEDIATE');
    try {
      expect(() => importProjectAsset(other, secondScope, second)).toThrow(/locked/);
    } finally {
      f.db.exec('ROLLBACK');
    }
    expect(read().usedHigh).toBe(0);
    save(first);
    expect(() => importProjectAsset(other, secondScope, second)).toThrow('naming preview stale');
    expect(check().number).toBe(40);
    expect(
      other.prepare("SELECT operation_id FROM edit_receipts WHERE kind='assets.import'").all(),
    ).toEqual([{ operation_id: first.operationId }]);
  } finally {
    other.close();
  }
  expect(f.db.prepare('SELECT count(*) AS n FROM project_assets').get()).toEqual({ n: 1 });
  const refreshed = request(second.candidateId, '', 2);
  const saved = save(refreshed, 2);
  expect(saved.asset.display_name).toBe('klyf0040.txt');
  expect(read()).toMatchObject({ nextNumber: 41, usedHigh: 40 });
  expect(f.db.prepare('SELECT prefix,used_high FROM naming_prefixes').all()).toEqual([
    { prefix: 'klyf', used_high: 40 },
  ]);
  const reuse: AssetImport = {
    operationId: randomUUID(),
    candidateId: await prepare(),
    association: null,
    choice: {
      kind: 'reuse',
      assetId: saved.asset.id,
      assetExpectedRevision: saved.asset.metadata_revision,
    },
  };
  expect(() => save({ ...reuse, naming: first.naming })).toThrow('invalid naming request');
  expect(save(reuse).asset.display_name).toBe(saved.asset.display_name);
  expect(read()).toMatchObject({ nextNumber: 41, usedHigh: 40 });
});

it('rolls back number, ownership, history and published bytes on late failure, and guards redo', async () => {
  const { f, scope, read, prepare, request, save, source, occupy, replay } = fixture();
  const input = request(await prepare());
  const previous = historyState(scope.sessionId, f.scopeId);
  f.db.exec(
    "CREATE TEMP TRIGGER reject_import BEFORE INSERT ON edit_receipts WHEN NEW.kind='assets.import' BEGIN SELECT RAISE(ABORT,'receipt failed'); END",
  );
  expect(() => save(input)).toThrow('receipt failed');
  expect(historyState(scope.sessionId, f.scopeId)).toEqual(previous);
  expect(read()).toMatchObject({ usedHigh: 0, nextNumber: 39, revision: 1 });
  expect(f.db.prepare('SELECT * FROM naming_prefixes').all()).toEqual([]);
  expect(f.db.prepare('SELECT * FROM project_assets').all()).toEqual([]);
  expect(existsSync(join(f.folder, 'attachments', 'objects', hashAssetFileSync(source)))).toBe(
    false,
  );
  expect(readFileSync(source, 'utf8')).toBe('synthetic');
  f.db.exec('DROP TRIGGER reject_import');
  const saved = save(input);
  replay('undo');
  expect(read()).toMatchObject({ usedHigh: 39, nextNumber: 40 });
  const other = occupy('KLYF0039.txt');
  expect(() => replay('redo')).toThrow('naming filename conflict');
  expect(f.db.prepare('SELECT id FROM project_assets').all()).toEqual([{ id: other }]);
  f.db.prepare("UPDATE project_assets SET display_name='free' WHERE id=?").run(other);
  replay('redo');
  expect(
    f.reopen().prepare('SELECT display_name FROM project_assets WHERE id=?').get(saved.asset.id),
  ).toEqual({ display_name: 'klyf0039.txt' });
  expect(read()).toMatchObject({ usedHigh: 39, nextNumber: 40 });
});

it('distinguishes a blocked last name from exhaustion, keeping the suffix outside the 200 code point stem', async () => {
  const { read, prepare, request, save, preview, occupy } = fixture(999999999);
  const id = await prepare();
  expect(() => preview(id, '!!!')).toThrow('naming filename invalid');
  expect(() => preview(id, '字'.repeat(187))).toThrow('naming filename invalid');
  const prior = request(id);
  occupy('KLYF999999999.txt');
  expect(() => save(prior)).toThrow('naming preset blocked');
  expect(read().usedHigh).toBe(0);
  const input = request(id, '字'.repeat(186));
  const saved = save(input);
  expect([...saved.asset.display_name]).toHaveLength(204);
  expect(read()).toMatchObject({ usedHigh: 999999999, nextNumber: 1000000000 });
  const another = await prepare();
  expect(() => preview(another, 'other')).toThrow('naming preset exhausted');
});

it('rechecks original suggestions at commit, guards redo and leaves the preset untouched after reopen', async () => {
  const { f, scope, prepare, read, occupy, save, replay, request } = fixture();
  const candidateId = await prepare();
  const preview = () => previewFileImport(f.db, scope, { candidateId });
  expect(preview()).toEqual({ mode: 'original', displayName: 'PRIVATE_SOURCE.txt' });
  const { choice, ...rest } = request(candidateId);
  const input = (displayName: string): AssetImport => ({
    ...rest,
    naming: { mode: 'original' },
    choice: { ...choice, information: { ...choice.information, displayName } },
  });
  occupy('private_source.txt');
  expect(() => save(input('PRIVATE_SOURCE.txt'))).toThrow('naming preview stale');
  expect(preview().displayName).toBe('PRIVATE_SOURCE (2).txt');
  occupy('Private_Source (2).txt');
  expect(() => save(input('PRIVATE_SOURCE (2).txt'))).toThrow('naming preview stale');
  const confirmed = input(preview().displayName);
  const saved = save(confirmed);
  expect(saved.asset.display_name).toBe('PRIVATE_SOURCE (3).txt');
  expect(save(confirmed)).toEqual(saved);
  replay('undo');
  const other = occupy('private_source (3).txt');
  expect(() => replay('redo')).toThrow('naming filename conflict');
  f.db.prepare("UPDATE project_assets SET display_name='changed' WHERE id=?").run(other);
  replay('redo');
  expect(read()).toMatchObject({ nextNumber: 39, usedHigh: 0, revision: 1 });
  expect(
    f.reopen().prepare('SELECT display_name FROM project_assets WHERE id=?').get(saved.asset.id),
  ).toEqual({ display_name: 'PRIVATE_SOURCE (3).txt' });
});

it('checks manual stems, real extensions and NFC full names before saving', async () => {
  const { f, scope, prepare, occupy, save, request } = fixture();
  const candidateId = await prepare();
  const preview = (stem: string) => previewFileImport(f.db, scope, { candidateId, stem });
  for (const stem of [
    '',
    'aux',
    'NUL.md',
    'lPt9',
    ' a',
    'a ',
    'test.',
    'abc.txt',
    'a/b',
    'a\\b',
    'a\0',
    '😀'.repeat(201),
  ]) {
    expect(() => preview(stem)).toThrow('naming filename invalid');
  }
  expect(preview('😀'.repeat(200)).displayName).toBe('😀'.repeat(200) + '.txt');
  const { displayName, ...naming } = preview('Cafe\u0301');
  expect(displayName).toBe('Café.txt');
  const { choice, ...rest } = request(candidateId);
  const input = (name: string): AssetImport => ({
    ...rest,
    naming,
    choice: { ...choice, information: { ...choice.information, displayName: name } },
  });
  expect(() => save(input('Café.pdf'))).toThrow('naming preview stale');
  occupy('CAFÉ.txt');
  expect(() => preview('Cafe\u0301')).toThrow('naming filename conflict');
  expect(() => save(input(displayName))).toThrow('naming filename conflict');
  expect(
    f.db.prepare("SELECT count(*) AS n FROM edit_receipts WHERE kind='assets.import'").get(),
  ).toEqual({ n: 0 });
});
