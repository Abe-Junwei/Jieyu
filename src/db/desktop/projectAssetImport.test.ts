import { saveLexemeEntry } from './lexicon';
import {
  exportDesktopJym,
  exportDesktopJyt,
  exportDesktopManuscriptJyt,
  importDesktopJym,
  importDesktopJyt,
} from './projectExchange';
import { strFromU8, unzipSync } from 'fflate';
import { openProject } from './openProject';
import { readManuscriptAttachments } from './projectAssetContent';
import { saveDailyProjectBackup } from './dailyBackup';
import { assetBytesHash, publishManagedBytes } from './projectAssetFiles';
import { createMedia } from './media';
import { registerSourceAsset } from './projectAssets';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { callDesktopSession } from './desktopCall';
import {
  desktopSessionEpoch,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import { prepareAssetCandidate } from './projectAssetCandidates';
import type { AssetSnapshot } from './projectAssets';
import type { AssetImport } from './projectAssetImport';
import type { historyState } from './sessionHistory';
import { createDesktopClient } from './client';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { ensureProjectLanguage } from './catalog';
import { insertProjectLanguages } from './projectLanguages';
const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
async function fixture() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-confirm-'));
  roots.push(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  const db = requireDesktopSession(sessionId).db;
  saveLexemeEntry(db, {
    id: 'compat-target',
    entry: { headword: 'Compatibility', senses: [] },
  });
  const source = join(folder, 'input.txt');
  writeFileSync(source, 'confirmed bytes');
  const scope = { sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder };
  const candidateId = await prepareAssetCandidate(scope, source, () => true);
  const input: AssetImport = {
    candidateId,
    operationId: randomUUID(),
    choice: {
      kind: 'new',
      information: {
        displayName: 'Independent name',
        description: null,
        sourceText: 'Field source',
        licenseText: null,
        accessText: null,
      },
    },
    association: null,
  };
  const call = <T = unknown>(method: string, args: unknown = {}) =>
    callDesktopSession(sessionId, method, args) as T;
  const project = db.prepare('SELECT id FROM project').get() as { id: string };
  const scopeId = `project/${project.id}`;
  const state = (id = scopeId) =>
    call<ReturnType<typeof historyState>>('history.state', { scopeId: id });
  const request = (direction: 'undo' | 'redo') => {
    const frame = state()[direction].at(-1)!;
    return {
      scopeId,
      frameId: frame.frameId,
      revisions: Object.fromEntries(frame.scopeIds.map((id) => [id, state(id).revision])),
      operationId: randomUUID(),
    };
  };
  const prepare = () => prepareAssetCandidate(scope, source, () => true);
  return { folder, db, sessionId, source, scope, input, call, prepare, state, request, project };
}
it('confirms a private candidate and reads its independent information after reopen', async () => {
  const f = await fixture();
  const saved = f.call<AssetSnapshot>('assets.import', f.input);
  expect(saved.asset.display_name).toBe('Independent name');
  expect(saved.asset.source_text).toBe('Field source');
  expect(saved.links).toEqual([]);
  f.call('reopen');
  expect(f.call<AssetSnapshot>('assets.get', { assetId: saved.asset.id })).toEqual(saved);
});

it('creates separate information over shared bytes and returns the original receipt after consumption and reopen', async () => {
  const f = await fixture();
  const first = f.call<AssetSnapshot>('assets.import', f.input);
  expect(f.call('assets.import', f.input)).toEqual(first);
  expect(() => f.call('assets.import', { ...f.input, operationId: randomUUID() })).toThrow(
    'expired',
  );
  const candidateId = await f.prepare();
  const secondInput = {
    ...f.input,
    candidateId,
    operationId: randomUUID(),
    choice: {
      kind: 'new',
      information: {
        displayName: 'Separate',
        description: 'Other source',
        sourceText: null,
        licenseText: 'Permission required',
        accessText: null,
      },
    },
  };
  const second = f.call<AssetSnapshot>('assets.import', secondInput);
  expect(second.asset.id).not.toBe(first.asset.id);
  expect(second.asset.file_id).toBe(first.asset.file_id);
  expect(second.asset.license_text).toBe('Permission required');
  expect(f.db.prepare('SELECT count(*) AS n FROM attachment_files').get()).toEqual({ n: 1 });
  expect(readdirSync(join(f.folder, 'attachments/tmp'))).toEqual([]);
  f.call('assets.patch', {
    assetId: first.asset.id,
    assetExpectedRevision: first.asset.metadata_revision,
    assetExpectedGeneration: first.asset.lifecycle_generation,
    operationId: randomUUID(),
    patch: { displayName: 'Later' },
  });
  f.call('reopen');
  expect(f.call('assets.import', f.input)).toEqual(first);
  expect(f.call<AssetSnapshot>('assets.get', { assetId: first.asset.id }).asset.display_name).toBe(
    'Later',
  );
  expect(() =>
    f.call('assets.import', {
      ...f.input,
      association: { target: { kind: 'lexeme', id: 'compat-target' } },
    }),
  ).toThrow('operation id conflict');
});

it('reuses existing information, adds one association, and undo removes only that association', async () => {
  const f = await fixture();
  const first = f.call<AssetSnapshot>('assets.import', f.input),
    count = f.state().undo.length;
  const candidateId = await f.prepare();
  const input = {
    candidateId,
    operationId: randomUUID(),
    choice: {
      kind: 'reuse',
      assetId: first.asset.id,
      assetExpectedRevision: first.asset.metadata_revision,
    },
    association: {
      target: { kind: 'lexeme', id: 'compat-target' },
      information: { purposeNote: 'Context', additionalRestriction: 'Anonymize' },
    },
  };
  const reuse = () => f.call<AssetSnapshot>('assets.import', input);
  f.db.exec(
    'CREATE TEMP TRIGGER lost_revision BEFORE UPDATE OF metadata_revision ON project_assets BEGIN SELECT RAISE(IGNORE); END',
  );
  expect(reuse).toThrow('asset revision readback failed');
  expect(f.state().undo).toHaveLength(count);
  expect(f.call('assets.get', { assetId: first.asset.id })).toEqual(first);
  f.db.exec('DROP TRIGGER lost_revision');
  const reused = reuse();
  expect(reused.asset.metadata_revision).toBe(first.asset.metadata_revision + 1);
  expect(reused.asset.id).toBe(first.asset.id);
  expect(reused.asset.source_text).toBe('Field source');
  expect(reused.asset.updated_at).toBe(first.asset.updated_at);
  expect(reused.links).toHaveLength(1);
  expect(reused.links[0]).toMatchObject({
    purpose_note: 'Context',
    additional_restriction: 'Anonymize',
  });
  expect(f.state().undo).toHaveLength(count + 1);
  f.call('history.undo', f.request('undo'));
  expect(f.call<AssetSnapshot>('assets.get', { assetId: first.asset.id }).links).toEqual([]);
  f.call('history.redo', f.request('redo'));
  expect(f.call<AssetSnapshot>('assets.get', { assetId: first.asset.id }).links[0]?.id).toBe(
    reused.links[0]?.id,
  );
});

it('commits a new asset and manuscript association in one shared history frame', async () => {
  const f = await fixture();
  declareFixtureRoles(f.db);
  const manuscript = callDesktopFixture(f.sessionId, 'manuscripts.create', {
    title: { und: 'Host' },
  }) as { id: string };
  const before = f.state().undo.length;
  const saved = f.call<AssetSnapshot>('assets.import', {
    ...f.input,
    association: { target: { kind: 'manuscript', id: manuscript.id }, information: {} },
  });
  expect(f.state().undo).toHaveLength(before + 1);
  const frame = f.state().undo.at(-1)!;
  expect(frame.scopeIds).toContain(`manuscript/${manuscript.id}`);
  expect(f.state(`manuscript/${manuscript.id}`).undo.at(-1)?.frameId).toBe(frame.frameId);
  f.call('history.undo', f.request('undo'));
  expect(() => f.call('assets.get', { assetId: saved.asset.id })).toThrow();
  f.call('history.redo', f.request('redo'));
  expect(f.call<AssetSnapshot>('assets.get', { assetId: saved.asset.id }).links[0]?.id).toBe(
    saved.links[0]?.id,
  );
});

it('rolls back asset, association, receipt and history on receipt failure and keeps the candidate retryable', async () => {
  const f = await fixture(),
    before = f.state();
  f.db.exec(
    "CREATE TEMP TRIGGER fail_asset_receipt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt failed'); END",
  );
  expect(() =>
    f.call('assets.import', {
      ...f.input,
      association: { target: { kind: 'lexeme', id: 'compat-target' } },
    }),
  ).toThrow('receipt failed');
  for (const table of [
    'project_assets',
    'project_asset_links',
    'attachment_files',
    'edit_receipts',
  ])
    expect(f.db.prepare(`SELECT count(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
  expect(f.state()).toEqual(before);
  expect(f.call('assets.candidate', { candidateId: f.input.candidateId })).toMatchObject({
    candidateId: f.input.candidateId,
  });
  expect(readdirSync(join(f.folder, 'attachments/objects'))).toEqual([]);
  f.db.exec('DROP TRIGGER fail_asset_receipt');
  const saved = f.call<AssetSnapshot>('assets.import', f.input);
  const names = readdirSync(join(f.folder, 'attachments/objects'));
  expect(names).toHaveLength(1);
  expect(readFileSync(join(f.folder, 'attachments/objects', names[0]!), 'utf8')).toBe(
    'confirmed bytes',
  );
  expect(saved.asset.display_name).toBe('Independent name');
  expect(f.state().undo).toHaveLength(1);
});

it('rejects stale revisions, wrong content, unresolved files and invalid hosts without consuming candidates', async () => {
  const f = await fixture(),
    first = f.call<AssetSnapshot>('assets.import', f.input);
  const candidateId = await f.prepare();
  const reuse = {
    candidateId,
    operationId: randomUUID(),
    choice: {
      kind: 'reuse',
      assetId: first.asset.id,
      assetExpectedRevision: first.asset.metadata_revision,
    },
    association: null,
  };
  expect(() =>
    f.call('assets.import', { ...reuse, choice: { ...reuse.choice, assetExpectedRevision: 99 } }),
  ).toThrow('revision conflict');
  f.db
    .prepare("UPDATE attachment_files SET state='cleanup_unknown' WHERE id=?")
    .run(first.asset.file_id);
  expect(() => f.call('assets.import', reuse)).toThrow('unresolved');
  f.db.prepare("UPDATE attachment_files SET state='ready' WHERE id=?").run(first.asset.file_id);
  expect(() =>
    f.call('assets.import', {
      ...reuse,
      association: { target: { kind: 'lexeme', id: 'foreign' } },
    }),
  ).toThrow();
  writeFileSync(f.source, 'different bytes');
  const other = await f.prepare();
  expect(() => f.call('assets.import', { ...reuse, candidateId: other })).toThrow('differs');
  expect(f.call('assets.candidate', { candidateId })).toMatchObject({ candidateId });
  expect(f.db.prepare('SELECT count(*) AS n FROM project_assets').get()).toEqual({ n: 1 });
});

it('binds confirmation and receipt inspection to the authoritative window owner', async () => {
  const f = await fixture();
  expect(() => callDesktopSession(f.sessionId, 'assets.import', f.input, undefined, 9)).toThrow(
    'expired',
  );
  const saved = f.call('assets.import', f.input);
  expect(
    f.call('units.inspectEdit', {
      operationId: f.input.operationId,
      kind: 'assets.import',
      payload: f.input,
    }),
  ).toEqual({ status: 'committed', result: saved });
  expect(
    callDesktopSession(
      f.sessionId,
      'units.inspectEdit',
      { operationId: f.input.operationId, kind: 'assets.import', payload: f.input },
      undefined,
      9,
    ),
  ).toEqual({ status: 'conflict' });
});

it('recovers a lost confirmation response by querying the same receipt', async () => {
  const f = await fixture();
  let lost = true;
  const client = createDesktopClient({
    desktopCall: async (sessionId, method, args) => {
      const value = callDesktopSession(sessionId, method, args);
      if (method === 'assets.import' && lost) {
        lost = false;
        throw new Error('reply lost');
      }
      return value;
    },
  });
  const { operationId, ...input } = f.input;
  const saved = await client.importProjectAsset(f.sessionId, input, operationId);
  expect(saved.asset.display_name).toBe('Independent name');
  expect(f.db.prepare('SELECT count(*) AS n FROM project_assets').get()).toEqual({ n: 1 });
  expect(f.state().undo).toHaveLength(1);
});

it('rejects injected paths and unknown information fields at the public boundary', async () => {
  const f = await fixture();
  for (const input of [
    { ...f.input, relpath: '/outside' },
    { ...f.input, ownerWindowId: 9 },
    { ...f.input, choice: { kind: 'new', information: { displayName: 'New', fileId: 'forged' } } },
    { ...f.input, choice: { kind: 'reuse', assetId: 'missing', assetExpectedRevision: -1 } },
  ])
    expect(() => f.call('assets.import', input)).toThrow();
  expect(f.db.prepare('SELECT count(*) AS n FROM project_assets').get()).toEqual({ n: 0 });
});

it.each(['media', 'source'] as const)(
  'shares existing %s bytes without creating an attachment copy',
  async (kind) => {
    const f = await fixture(),
      bytes = Buffer.from('confirmed bytes'),
      digest = assetBytesHash(bytes);
    const relpath = kind === 'media' ? `media/${digest}.wav` : `sources/${digest}.eaf`;
    publishManagedBytes(f.folder, relpath, bytes);
    if (kind === 'media')
      createMedia(f.db, f.folder, {
        relpath,
        sha256: digest,
        duration: 1,
        filename: 'Existing recording',
      });
    else
      registerSourceAsset(
        f.db,
        { relpath, sha256: digest, format: 'eaf' },
        'Existing source',
        bytes.length,
      );
    const saved = f.call<AssetSnapshot>('assets.import', f.input);
    expect(kind === 'media' ? saved.asset.media_id : saved.asset.source_file_id).not.toBeNull();
    expect(saved.asset.file_id).toBeNull();
    expect(f.db.prepare('SELECT count(*) AS n FROM attachment_files').get()).toEqual({ n: 0 });
    expect(readdirSync(join(f.folder, 'attachments/objects'))).toEqual([]);
    expect(readdirSync(join(f.folder, 'attachments/tmp'))).toEqual([]);
  },
);

it('cancels through the public contract without creating files, receipts or history', async () => {
  const f = await fixture();
  expect(f.call('assets.cancelImport', { candidateId: f.input.candidateId })).toEqual({
    cancelled: true,
  });
  expect(f.call('assets.cancelImport', { candidateId: f.input.candidateId })).toEqual({
    cancelled: true,
  });
  expect(() => f.call('assets.import', f.input)).toThrow('expired');
  expect(f.state().undo).toEqual([]);
  expect(f.db.prepare('SELECT count(*) AS n FROM edit_receipts').get()).toEqual({ n: 0 });
  expect(readdirSync(join(f.folder, 'attachments/objects'))).toEqual([]);
  expect(readdirSync(join(f.folder, 'attachments/tmp'))).toEqual([]);
});

it('refuses corrupt shared bytes without overwriting or registering the new record', async () => {
  const f = await fixture(),
    first = f.call<AssetSnapshot>('assets.import', f.input);
  const candidateId = await f.prepare();
  const file = f.db
    .prepare('SELECT relpath FROM attachment_files WHERE id=?')
    .get(first.asset.file_id) as { relpath: string };
  writeFileSync(join(f.folder, file.relpath), 'corrupt');
  expect(() =>
    f.call('assets.import', { ...f.input, candidateId, operationId: randomUUID() }),
  ).toThrow('corrupt');
  expect(readFileSync(join(f.folder, file.relpath), 'utf8')).toBe('corrupt');
  expect(f.db.prepare('SELECT count(*) AS n FROM project_assets').get()).toEqual({ n: 1 });
  expect(f.call('assets.candidate', { candidateId })).toMatchObject({ candidateId });
});

it('restores newly confirmed standalone information and file bytes from a full project backup', async () => {
  const f = await fixture();
  declareFixtureRoles(f.db);
  const saved = f.call<AssetSnapshot>('assets.import', f.input);
  const restoredFolder = mkdtempSync(join(tmpdir(), 'jieyu-confirm-restored-'));
  roots.push(restoredFolder);
  importDesktopJym(restoredFolder, exportDesktopJym(f.db, f.folder));
  const restored = openProject(restoredFolder);
  try {
    expect(
      restored.db.prepare('SELECT * FROM project_assets WHERE id=?').get(saved.asset.id),
    ).toEqual(saved.asset);
    const file = restored.db
      .prepare('SELECT relpath FROM attachment_files WHERE id=?')
      .get(saved.asset.file_id) as { relpath: string };
    expect(readFileSync(join(restoredFolder, file.relpath), 'utf8')).toBe('confirmed bytes');
  } finally {
    restored.close();
  }
});

it('preserves links but excludes import receipts from selected JYT and keeps them in backups', async () => {
  const f = await fixture();
  const manuscript = callDesktopFixture(f.sessionId, 'manuscripts.create', {
    title: { und: 'Host' },
  }) as { id: string };
  declareFixtureRoles(f.db);
  const input = {
    ...f.input,
    association: { target: { kind: 'manuscript', id: manuscript.id }, information: {} },
  };
  const saved = f.call<AssetSnapshot>('assets.import', input);
  const destination = mkdtempSync(join(tmpdir(), 'jieyu-selected-asset-receipt-'));
  roots.push(destination);
  importDesktopJyt(destination, exportDesktopManuscriptJyt(f.db, [manuscript.id]));
  const restored = openProject(destination);
  try {
    expect(
      restored.db
        .prepare('SELECT asset_id FROM project_asset_links WHERE id=?')
        .get(saved.links[0]!.id),
    ).toEqual({ asset_id: saved.asset.id });
    expect(
      restored.db
        .prepare('SELECT manuscript_id FROM edit_receipts WHERE operation_id=?')
        .get(input.operationId),
    ).toBeUndefined();
  } finally {
    restored.close();
  }
  const backup = mkdtempSync(join(tmpdir(), 'jieyu-backup-asset-receipt-'));
  roots.push(backup);
  importDesktopJym(backup, exportDesktopJym(f.db, f.folder, 'backup'), {
    expectedProjectId: (f.db.prepare('SELECT id FROM project').get() as { id: string }).id,
  });
  const copy = openProject(backup);
  try {
    expect(
      copy.db
        .prepare('SELECT manuscript_id FROM edit_receipts WHERE operation_id=?')
        .get(input.operationId),
    ).toEqual({ manuscript_id: manuscript.id });
  } finally {
    copy.close();
  }
});

it('excludes superseded asset information from ordinary exchanges but preserves backup receipts', async () => {
  const f = await fixture();
  const { id } = callDesktopFixture(f.sessionId, 'manuscripts.create', {
    title: { und: 'Host' },
  }) as { id: string };
  declareFixtureRoles(f.db);
  const { asset } = f.call<AssetSnapshot>('assets.import', {
    ...f.input,
    association: { target: { kind: 'manuscript', id }, information: {} },
  });
  f.call('assets.patch', {
    assetId: asset.id,
    assetExpectedRevision: asset.metadata_revision,
    assetExpectedGeneration: asset.lifecycle_generation,
    operationId: randomUUID(),
    patch: { sourceText: 'Current source' },
  });
  const payload = (bytes: Uint8Array) => strFromU8(unzipSync(bytes)['data/project.json']!);
  for (const bytes of [
    exportDesktopManuscriptJyt(f.db, [id]),
    exportDesktopJyt(f.db),
    exportDesktopJym(f.db, f.folder),
  ]) {
    expect(payload(bytes)).toContain('Current source');
    expect(payload(bytes)).not.toContain('Field source');
  }
  expect(payload(exportDesktopJym(f.db, f.folder, 'backup'))).toContain('Field source');
});

it('removes only one manuscript attachment, restores it through history and reads it after reopen', async () => {
  const f = await fixture();
  declareFixtureRoles(f.db);
  const create = (title: string) =>
    callDesktopFixture(f.sessionId, 'manuscripts.create', {
      title: { und: title },
    }) as { id: string };
  const first = create('First'),
    second = create('Second');
  const imported = f.call<AssetSnapshot>('assets.import', {
    ...f.input,
    association: { target: { kind: 'manuscript', id: first.id }, information: {} },
  });
  const linked = f.call<AssetSnapshot>('assets.link', {
    assetId: imported.asset.id,
    assetExpectedRevision: imported.asset.metadata_revision,
    operationId: randomUUID(),
    target: { kind: 'manuscript', id: second.id },
    information: { purposeNote: null, additionalRestriction: null },
  });
  const attachments = (id: string) =>
    f.call<ReturnType<typeof import('./projectAssetContent').readManuscriptAttachments>>(
      'assets.manuscriptAttachments',
      { manuscriptId: id },
    );
  expect(attachments(first.id).entries.map((row) => row.item.asset.id)).toEqual([
    imported.asset.id,
  ]);
  expect(() =>
    f.call('assets.manuscriptAttachments', { manuscriptId: first.id, assetId: imported.asset.id }),
  ).toThrow('unknown asset field');
  expect(() => attachments('absent')).toThrow('manuscript unavailable');
  const link = linked.links.find((row) => row.manuscript_id === first.id)!;
  const input = {
    assetId: linked.asset.id,
    assetExpectedRevision: linked.asset.metadata_revision,
    linkId: link.id,
    linkExpectedRevision: link.revision,
    operationId: randomUUID(),
  };
  const remaining = f.call<AssetSnapshot>('assets.unlink', input);
  expect(remaining.links.map((row) => row.manuscript_id)).toEqual([second.id]);
  expect(remaining.asset.file_id).toBe(imported.asset.file_id);
  expect(attachments(first.id).entries).toEqual([]);
  expect(attachments(second.id).entries.map((row) => row.item.asset.id)).toEqual([
    imported.asset.id,
  ]);
  f.call('history.undo', f.request('undo'));
  const restored = f.call<AssetSnapshot>('assets.get', { assetId: imported.asset.id });
  expect(restored.links.map((row) => [row.id, row.manuscript_id, row.created_at])).toEqual(
    linked.links.map((row) => [row.id, row.manuscript_id, row.created_at]),
  );
  f.call('history.redo', f.request('redo'));
  f.call('reopen');
  expect(f.call<AssetSnapshot>('assets.get', { assetId: imported.asset.id }).links).toEqual(
    remaining.links,
  );
  expect(f.call('assets.unlink', input)).toEqual(remaining);
  expect(attachments(first.id).entries).toEqual([]);
  expect(attachments(second.id).entries[0]?.item.content.status).toBe('present');
  const file = requireDesktopSession(f.sessionId)
    .db.prepare('SELECT relpath FROM attachment_files WHERE id=?')
    .get(imported.asset.file_id) as { relpath: string };
  expect(readFileSync(join(f.folder, file.relpath), 'utf8')).toBe('confirmed bytes');
  rmSync(join(f.folder, file.relpath));
  expect(attachments(second.id).entries[0]?.item.content.status).toBe('missing');
  const current = f.call<AssetSnapshot>('assets.get', { assetId: imported.asset.id });
  expect(() =>
    f.call('assets.link', {
      assetId: current.asset.id,
      assetExpectedRevision: current.asset.metadata_revision,
      operationId: randomUUID(),
      target: { kind: 'manuscript', id: first.id },
      information: {},
    }),
  ).toThrow();
  expect(attachments(first.id).entries).toEqual([]);
  f.call('assets.unlink', {
    assetId: current.asset.id,
    assetExpectedRevision: current.asset.metadata_revision,
    linkId: current.links[0]!.id,
    linkExpectedRevision: current.links[0]!.revision,
    operationId: randomUUID(),
  });
  expect(attachments(second.id).entries).toEqual([]);

  expect(
    requireDesktopSession(f.sessionId)
      .db.prepare('SELECT asset_id FROM manuscripts WHERE id IN (?,?) ORDER BY id')
      .all(first.id, second.id),
  ).toEqual([{ asset_id: null }, { asset_id: null }]);
});

it('restores ordered manuscript attachments and original bytes from a full package and daily backup', async () => {
  const f = await fixture();
  declareFixtureRoles(f.db);
  const manuscript = callDesktopFixture(f.sessionId, 'manuscripts.create', {
    title: { und: 'Attachments' },
  }) as { id: string };
  declareFixtureRoles(f.db);
  const association = { target: { kind: 'manuscript', id: manuscript.id }, information: {} };
  f.call('assets.import', { ...f.input, association });
  f.call('assets.import', {
    ...f.input,
    candidateId: await f.prepare(),
    operationId: randomUUID(),
    association,
    choice: { kind: 'new', information: { displayName: 'Second attachment' } },
  });
  const expected = readManuscriptAttachments(f.db, f.folder, manuscript.id);
  expect(expected.entries).toHaveLength(2);
  const backupDir = mkdtempSync(join(tmpdir(), 'jieyu-manuscript-attachment-backup-'));
  roots.push(backupDir);
  const daily = saveDailyProjectBackup({ db: f.db, folder: f.folder, backupDir });
  for (const bytes of [exportDesktopJym(f.db, f.folder), readFileSync(daily)]) {
    const destination = mkdtempSync(join(tmpdir(), 'jieyu-manuscript-attachment-restore-'));
    roots.push(destination);
    importDesktopJym(destination, bytes);
    const restored = openProject(destination);
    try {
      expect(readManuscriptAttachments(restored.db, destination, manuscript.id)).toEqual(expected);
      for (const entry of expected.entries) {
        const file = restored.db
          .prepare('SELECT relpath FROM attachment_files WHERE id=?')
          .get(entry.item.asset.file_id) as { relpath: string };
        expect(readFileSync(join(destination, file.relpath), 'utf8')).toBe('confirmed bytes');
      }
      expect(
        restored.db.prepare('SELECT asset_id FROM manuscripts WHERE id=?').get(manuscript.id),
      ).toEqual({ asset_id: null });
    } finally {
      restored.close();
    }
  }
});

function setProjectLanguages(
  f: Awaited<ReturnType<typeof fixture>>,
  objectIds: string[],
  workingIds: string[],
) {
  for (const id of new Set([...objectIds, ...workingIds]))
    ensureProjectLanguage(f.db, {
      id,
      name: { und: id },
      sourceType: 'user-custom',
    });
  insertProjectLanguages(f.db, f.project.id, {
    objectLanguages: objectIds.map((languageId) => ({ languageId, orthographyId: null })),
    workingLanguages: workingIds.map((languageId) => ({ languageId, orthographyId: null })),
  });
}

it('writes import capture, reopens it, and restores the same capture and language after undo', async () => {
  const f = await fixture();
  setProjectLanguages(f, ['karang'], ['karang']);
  const saved = f.call<AssetSnapshot>('assets.import', {
    ...f.input,
    choice: {
      kind: 'new',
      information: f.input.choice.kind === 'new' ? f.input.choice.information : neverInformation(),
      capture: {
        locationText: 'Village gate',
        capturePeriod: { startDate: { value: '2024-02-29', precision: 'day' } },
      },
    },
  });
  expect(saved.capture).toMatchObject({
    locationText: 'Village gate',
    capturePeriod: { start: { date: { value: '2024-02-29', precision: 'day' } } },
  });
  expect(saved.languages).toEqual([{ languageId: 'karang', orthographyId: null }]);
  f.call('reopen');
  expect(f.call<AssetSnapshot>('assets.get', { assetId: saved.asset.id })).toEqual(saved);
  const reopened = { ...f, db: requireDesktopSession(f.sessionId).db };
  reopened.db.prepare('DELETE FROM project_languages WHERE project_id=?').run(f.project.id);
  setProjectLanguages(reopened, ['karang', 'river'], ['karang']);
  f.call('history.undo', f.request('undo'));
  expect(() => f.call('assets.get', { assetId: saved.asset.id })).toThrow();
  f.call('history.redo', f.request('redo'));
  f.call('reopen');
  const restored = f.call<AssetSnapshot>('assets.get', { assetId: saved.asset.id });
  expect(restored.capture).toEqual(saved.capture);
  expect(restored.languages).toEqual(saved.languages);
});

it('does not attach a language when object languages are missing or not unique', async () => {
  const none = await fixture();
  expect(none.call<AssetSnapshot>('assets.import', none.input).languages).toEqual([]);
  const many = await fixture();
  setProjectLanguages(many, ['karang', 'river'], ['working-only']);
  expect(many.call<AssetSnapshot>('assets.import', many.input).languages).toEqual([]);
  const working = await fixture();
  setProjectLanguages(working, ['karang'], ['working-only']);
  expect(working.call<AssetSnapshot>('assets.import', working.input).languages).toEqual([
    { languageId: 'karang', orthographyId: null },
  ]);
  const workingOnly = await fixture();
  setProjectLanguages(workingOnly, ['object-lang'], ['working-only']);
  workingOnly.db.prepare("DELETE FROM project_languages WHERE role='object'").run();
  expect(workingOnly.call<AssetSnapshot>('assets.import', workingOnly.input).languages).toEqual([]);
});

it('rejects reuse payloads that try to overwrite capture and keeps the existing record', async () => {
  const f = await fixture();
  const first = f.call<AssetSnapshot>('assets.import', {
    ...f.input,
    choice: {
      kind: 'new',
      information: f.input.choice.kind === 'new' ? f.input.choice.information : neverInformation(),
      capture: { locationText: 'Keep me' },
    },
  });
  const candidateId = await f.prepare();
  expect(() =>
    f.call('assets.import', {
      candidateId,
      operationId: randomUUID(),
      choice: {
        kind: 'reuse',
        assetId: first.asset.id,
        assetExpectedRevision: first.asset.metadata_revision,
        capture: { locationText: 'Overwrite' },
      },
      association: null,
    }),
  ).toThrow('unknown asset field');
  expect(() =>
    f.call('assets.import', {
      candidateId,
      operationId: randomUUID(),
      choice: {
        kind: 'reuse',
        assetId: first.asset.id,
        assetExpectedRevision: first.asset.metadata_revision,
        information: { displayName: 'Overwrite' },
        languages: [{ languageId: 'karang', orthographyId: null }],
      },
      association: null,
    }),
  ).toThrow('unknown asset field');
  const reused = f.call<AssetSnapshot>('assets.import', {
    candidateId,
    operationId: randomUUID(),
    choice: {
      kind: 'reuse',
      assetId: first.asset.id,
      assetExpectedRevision: first.asset.metadata_revision,
    },
    association: null,
  });
  expect(reused.asset.id).toBe(first.asset.id);
  expect(reused.capture).toEqual(first.capture);
  expect(reused.languages).toEqual(first.languages);
  f.call('reopen');
  expect(f.call<AssetSnapshot>('assets.get', { assetId: first.asset.id }).capture).toEqual(
    first.capture,
  );
});

function neverInformation(): never {
  throw new Error('fixture import is new');
}
