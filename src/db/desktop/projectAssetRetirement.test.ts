import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, expect, it } from 'vitest';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import { assetFileUsed } from './projectAssetReferences';
import { exportDesktopJym, importDesktopJym } from './projectExchange';
import { openProject } from './openProject';
import type { historyState } from './sessionHistory';
import type { AssetSnapshot } from './projectAssets';

const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});
function fixture() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-asset-retirement-'));
  roots.push(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  const db = requireDesktopSession(sessionId).db;
  declareFixtureRoles(db);
  const call = <T = unknown>(method: string, args: unknown = {}) =>
    callDesktopFixture(sessionId, method, args) as T;
  const manuscript = call<{ id: string }>('manuscripts.create', {
    title: { und: 'Actual recordings' },
  });
  const layer = call<{ id: string }>('layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  declareFixtureRoles(db);
  return { folder, sessionId, db, call, manuscript, layer };
}
it('freezes only manuscript and dictionary link targets and rejects retired transport fields without mutation', () => {
  const f = fixture();
  f.call('lexicon.saveEntry', { id: 'compat', entry: { headword: 'Compat', senses: [] } });
  f.call('attachments.publish', {
    lexemeId: 'compat',
    displayName: 'Original',
    kind: 'document',
    mimeType: 'text/plain',
    bytes: Buffer.from('original'),
    operationId: randomUUID(),
  });
  const asset = f.call<AssetSnapshot['asset'][]>('assets.list')[0]!;
  expect(
    f.db
      .prepare('PRAGMA table_info(project_asset_links)')
      .all()
      .map((row) => (row as { name: string }).name),
  ).toEqual([
    'id',
    'asset_id',
    'manuscript_id',
    'lexeme_id',
    'purpose_note',
    'additional_restriction',
    'revision',
    'created_at',
    'updated_at',
  ]);
  const before = f.call<AssetSnapshot>('assets.get', { assetId: asset.id });
  for (const target of [
    { kind: 'project', id: 'p' },
    { kind: 'unit', id: 'u' },
  ]) {
    expect(() =>
      f.call('assets.link', {
        assetId: asset.id,
        assetExpectedRevision: asset.metadata_revision,
        operationId: randomUUID(),
        target,
      }),
    ).toThrow('kind is invalid');
  }
  expect(() =>
    f.call('assets.link', {
      assetId: asset.id,
      assetExpectedRevision: asset.metadata_revision,
      operationId: randomUUID(),
      target: { kind: 'manuscript', id: f.manuscript.id },
      information: { purposeNote: 'Retired' },
    }),
  ).toThrow('do not have association information');
  expect(() => f.call('units.split', { unitId: 'u', assetAllocations: [] })).toThrow();
  expect(() =>
    f.call('units.merge', { keepId: 'a', removeId: 'b', assetAllocations: [] }),
  ).toThrow();
  expect(f.call('assets.get', { assetId: asset.id })).toEqual(before);
  const packed = unzipSync(exportDesktopJym(f.db, f.folder));
  const payload = JSON.parse(strFromU8(packed['data/project.json']!)) as {
    tables: Record<string, Record<string, unknown>[]>;
  };
  payload.tables.project_asset_links![0]!.unit_id = 'retired';
  packed['data/project.json'] = strToU8(JSON.stringify(payload));
  const rejected = mkdtempSync(join(tmpdir(), 'jieyu-retired-payload-'));
  roots.push(rejected);
  expect(() => importDesktopJym(rejected, zipSync(packed))).toThrow('shape is unsupported');

  const now = new Date().toISOString();
  expect(() =>
    f.db
      .prepare(
        'INSERT INTO project_asset_links(id,asset_id,manuscript_id,purpose_note,created_at,updated_at) VALUES (?,?,?,?,?,?)',
      )
      .run('invalid', asset.id, f.manuscript.id, 'Retired', now, now),
  ).toThrow('CHECK');
});
it('keeps real segment recordings, their files and original identities through merge split history and reopen', async () => {
  const f = fixture();
  const a = f.call<{ id: string }>('units.create', {
    layerId: f.layer.id,
    startMs: 0,
    endMs: 1000,
    text: 'A',
  });
  const b = f.call<{ id: string }>('units.create', {
    layerId: f.layer.id,
    startMs: 1000,
    endMs: 2000,
    text: 'B',
  });
  const pair = f.call<{ audioLayerId: string }>('recordings.createPair', {
    hostLayerId: f.layer.id,
    kind: 'oral',
    audioName: { und: 'Oral recordings' },
    textName: { und: 'Oral text' },
  });
  const clips = [];
  for (const [index, unit] of [a, b].entries())
    clips.push(
      await f.call<Promise<{ fileId: string; audioId: string }>>('recordings.attach', {
        unitId: unit.id,
        layerId: pair.audioLayerId,
        mimeType: 'audio/wav',
        bytes: Buffer.from(`original clip ${index}`),
        operationId: randomUUID(),
      }),
    );
  type Clip = { id: string; unitId: string; fileId: string };
  const read = () => f.call<Clip[]>('recordings.list', { layerId: pair.audioLayerId });
  const before = read();
  const scopeId = `manuscript/${f.manuscript.id}`;
  const replay = (direction: 'undo' | 'redo') => {
    const book = f.call<ReturnType<typeof historyState>>('history.state', { scopeId });
    const frame = book[direction].at(-1)!;
    expect(frame.scopeIds).toEqual([scopeId]);
    f.call(`history.${direction}`, {
      scopeId,
      frameId: frame.frameId,
      revisions: { [scopeId]: book.revision },
      operationId: randomUUID(),
    });
  };
  const mergePreview = f.call<Record<string, unknown>>('units.mergePreview', {
    keepId: a.id,
    removeId: b.id,
  });
  expect(mergePreview).not.toHaveProperty('assetUses');
  const merged = f.call<{ id: string }>('units.merge', {
    keepId: a.id,
    removeId: b.id,
    separator: '',
    discardAudioIds: [],
  });
  expect(
    read()
      .map((row) => row.fileId)
      .sort(),
  ).toEqual(clips.map((row) => row.fileId).sort());
  expect(read().every((row) => row.unitId === merged.id)).toBe(true);
  replay('undo');
  expect(read()).toEqual(before);
  replay('redo');
  expect(read().every((row) => row.unitId === merged.id)).toBe(true);
  const splitPreview = f.call<Record<string, unknown>>('units.splitPreview', {
    unitId: merged.id,
    time: 1000,
  });
  expect(splitPreview).not.toHaveProperty('assetUses');
  const split = f.call<{ left: { id: string }; right: { id: string } }>('units.split', {
    unitId: merged.id,
    time: 1000,
    cutIndex: 1,
    rawInput: 'AB',
  });
  expect(read()).toHaveLength(2);
  expect(read().every((row) => row.unitId === split.left.id)).toBe(true);
  replay('undo');
  expect(read().every((row) => row.unitId === merged.id)).toBe(true);
  replay('redo');
  const after = read();
  f.call('reopen');
  expect(read()).toEqual(after);
  const db = requireDesktopSession(f.sessionId).db;
  expect(db.prepare('SELECT count(*) AS n FROM project_asset_links').get()).toEqual({ n: 0 });
  for (const [index, clip] of clips.entries()) {
    expect(assetFileUsed(db, { kind: 'attachment', id: clip.fileId })).toBe(true);
    const file = db.prepare('SELECT relpath FROM attachment_files WHERE id=?').get(clip.fileId) as {
      relpath: string;
    };
    expect(readFileSync(join(f.folder, file.relpath), 'utf8')).toBe(`original clip ${index}`);
  }
  const destination = mkdtempSync(join(tmpdir(), 'jieyu-oral-restore-'));
  roots.push(destination);
  importDesktopJym(destination, exportDesktopJym(db, f.folder));
  const restored = openProject(destination);
  try {
    expect(
      restored.db.prepare('SELECT id,file_id FROM unit_text_audios ORDER BY id').all(),
    ).toEqual(db.prepare('SELECT id,file_id FROM unit_text_audios ORDER BY id').all());
  } finally {
    restored.close();
  }
});
