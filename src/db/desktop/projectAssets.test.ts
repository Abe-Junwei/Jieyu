import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import { createDesktopClient } from './client';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import {
  type AttachmentLinkView,
  type AttachmentPublication,
  finishAttachmentCleanup,
  queueUnreferencedAttachment,
  storeAttachmentFile,
} from './attachments';
import {
  exportDesktopJym,
  exportDesktopManuscriptJyt,
  importDesktopJym,
  importDesktopJyt,
} from './projectExchange';
import { openProject, readExistingProjectIdentity } from './openProject';
import { assetFileProtected, withAssetFileSnapshot } from './projectAssetReferences';
import { finishMediaCleanup } from './mediaCleanup';
import type { AssetCatalogItem } from './projectAssetContent';
import type { readAssetUses } from './projectAssetAssociations';
import type { historyState } from './sessionHistory';

const roots: string[] = [];
function folder() {
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-assets-'));
  roots.push(dir);
  return dir;
}
afterEach(() => {
  vi.useRealTimers();
  resetDesktopSessions();
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function fixture() {
  const dir = folder(),
    { sessionId } = openDesktopSession(dir, [dir]);
  const call = <T = unknown>(method: string, input: unknown = {}) =>
    callDesktopSession(sessionId, method, input) as T;
  const db = requireDesktopSession(sessionId).db;
  declareFixtureRoles(db);
  for (const id of ['one', 'two'])
    call('lexicon.saveEntry', { id, entry: { headword: id, senses: [] } });
  const project = db.prepare('SELECT id FROM project').get() as { id: string };
  const scope = `project/${project.id}` as const;
  const state = () => call<ReturnType<typeof historyState>>('history.state', { scopeId: scope });
  const request = (direction: 'undo' | 'redo') => {
    const current = state(),
      frame = current[direction].at(-1)!;
    return {
      scopeId: scope,
      frameId: frame.frameId,
      revisions: { [scope]: current.revision },
      operationId: randomUUID(),
    };
  };
  const input = (lexemeId = 'one', displayName = 'Original') => ({
    lexemeId,
    displayName,
    kind: 'document' as const,
    mimeType: 'text/plain',
    bytes: Buffer.from('shared original'),
    operationId: randomUUID(),
  });
  const publish = (lexemeId = 'one', displayName = 'Original') =>
    call<AttachmentPublication>('attachments.publish', input(lexemeId, displayName));
  const list = (lexemeId = 'one') => call<AttachmentLinkView[]>('attachments.list', { lexemeId });
  const unlink = (row: AttachmentLinkView) => ({
    linkId: row.id,
    assetExpectedRevision: row.assetExpectedRevision,
    linkExpectedRevision: row.linkExpectedRevision,
    operationId: randomUUID(),
  });
  return { dir, db, sessionId, call, scope, state, request, input, publish, list, unlink };
}

it('keeps independently named assets over shared bytes after unlink, reopen, full restore and folder move', () => {
  const f = fixture(),
    a = f.publish(),
    b = f.publish('two', 'Separate source');
  expect(a.fileId).toBe(b.fileId);
  expect(f.list().map((row) => row.displayName)).toEqual(['Original']);
  expect(f.list('two').map((row) => row.displayName)).toEqual(['Separate source']);
  const assets = f.db.prepare('SELECT id,display_name FROM project_assets ORDER BY id').all();
  f.call('attachments.removeLink', f.unlink(f.list()[0]!));
  expect(f.list()).toEqual([]);
  expect(f.db.prepare('SELECT id,display_name FROM project_assets ORDER BY id').all()).toEqual(
    assets,
  );
  expect(assetFileProtected(f.db, { kind: 'attachment', id: a.fileId })).toBe(true);
  f.call('reopen');
  const reopened = requireDesktopSession(f.sessionId).db;
  const pack = exportDesktopJym(reopened, f.dir);
  const destination = folder();
  importDesktopJym(destination, pack);
  const moved = join(folder(), 'moved-project');
  renameSync(destination, moved);
  const restored = openProject(moved);
  expect(
    restored.db.prepare('SELECT id,display_name FROM project_assets ORDER BY id').all(),
  ).toEqual(assets);
  expect(restored.db.prepare('SELECT COUNT(*) AS n FROM project_asset_links').get()).toEqual({
    n: 1,
  });
  expect(readFileSync(join(moved, a.relpath), 'utf8')).toBe('shared original');
  restored.close();
});

it('replays stable project history with increasing revisions and rejects stale restored link requests', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-05T08:00:00.000Z'));
  const f = fixture();
  f.publish();
  const old = f.list()[0]!,
    remove = f.unlink(old);
  vi.advanceTimersByTime(1000);
  f.call('attachments.removeLink', remove);
  const frame = f.state().undo.at(-1)!.frameId;
  vi.advanceTimersByTime(1000);
  f.call('history.undo', f.request('undo'));
  expect(f.db.prepare('SELECT updated_at FROM project_assets').get()).toEqual({
    updated_at: '2026-12-05T08:00:00.000Z',
  });
  expect(f.list()[0]!.id).toBe(old.id);
  expect(f.list()[0]!.assetExpectedRevision).toBeGreaterThan(old.assetExpectedRevision);
  expect(() => f.call('attachments.removeLink', { ...remove, operationId: randomUUID() })).toThrow(
    'asset revision conflict',
  );
  expect(f.state().redo.at(-1)!.frameId).toBe(frame);
  f.call('history.redo', f.request('redo'));
  expect(f.list()).toEqual([]);
  expect(f.state().undo.at(-1)!.frameId).toBe(frame);
  f.call('history.undo', f.request('undo'));
  f.call('history.undo', f.request('undo'));
  expect(f.db.prepare('SELECT COUNT(*) AS n FROM project_assets').get()).toEqual({ n: 0 });
  const file = f.db.prepare('SELECT id,state FROM attachment_files').get() as {
    id: string;
    state: string;
  };
  queueUnreferencedAttachment(f.db, file.id);
  expect(f.db.prepare('SELECT state FROM attachment_files WHERE id=?').get(file.id)).toEqual({
    state: 'cleanup_pending',
  });
  expect(assetFileProtected(f.db, { kind: 'attachment', id: file.id })).toBe(true);
  f.call('history.redo', f.request('redo'));
  expect(f.list()[0]!.id).toBe(old.id);
});

it('resolves lost publish and unlink replies from receipts without duplicate records', async () => {
  const f = fixture();
  let lose = true;
  const client = createDesktopClient({
    desktopCall: async (sessionId, method, args) => {
      const result = callDesktopSession(sessionId, method, args);
      if (lose && (method === 'attachments.publish' || method === 'attachments.removeLink')) {
        lose = false;
        throw new Error('lost reply');
      }
      return result;
    },
  });
  const input = f.input();
  const published = await client.publishAttachment(f.sessionId, input);
  expect(published.fileId).toBeTruthy();
  expect(f.db.prepare('SELECT COUNT(*) AS n FROM project_assets').get()).toEqual({ n: 1 });
  lose = true;
  const row = f.list()[0]!;
  await client.removeAttachmentLink(f.sessionId, row.id, {
    assetExpectedRevision: row.assetExpectedRevision,
    linkExpectedRevision: row.linkExpectedRevision,
  });
  expect(f.list()).toEqual([]);
  expect(f.db.prepare('SELECT COUNT(*) AS n FROM project_assets').get()).toEqual({ n: 1 });
  expect(f.state().undo).toHaveLength(2);
  expect(() => f.call('attachments.publish', { ...input, displayName: 'changed' })).toThrow(
    'operation id conflict',
  );
});

it('rolls back asset, receipt and candidate history together when the receipt insert fails', () => {
  const f = fixture(),
    before = f.state();
  f.db.exec(
    "CREATE TEMP TRIGGER abort_asset_receipt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'injected receipt failure'); END",
  );
  expect(() => f.publish()).toThrow('injected receipt failure');
  expect(f.db.prepare('SELECT COUNT(*) AS n FROM project_assets').get()).toEqual({ n: 0 });
  expect(f.db.prepare('SELECT COUNT(*) AS n FROM project_asset_links').get()).toEqual({ n: 0 });
  expect(f.state()).toEqual(before);
  f.db.exec('DROP TRIGGER abort_asset_receipt');
  const published = f.publish();
  expect(readFileSync(join(f.dir, published.relpath), 'utf8')).toBe('shared original');
});

it('rejects undo after a later asset edit and preserves the history frame', () => {
  const f = fixture();
  f.publish();
  const before = f.state();
  f.db
    .prepare("UPDATE project_assets SET display_name='Later',metadata_revision=metadata_revision+1")
    .run();
  expect(() => f.call('history.undo', f.request('undo'))).toThrow('asset undo is stale');
  expect(f.state()).toEqual(before);
  expect(f.list()[0]!.displayName).toBe('Later');
});

it('registers imported media in the same transaction and protects it from physical cleanup', async () => {
  const f = fixture();
  writeFileSync(join(f.dir, 'audio.wav'), 'audio bytes');
  const media = f.call<{ id: string }>('media.create', {
    relpath: 'audio.wav',
    sha256: 'synthetic-hash',
    duration: 1,
  });
  expect(f.db.prepare('SELECT media_id,display_name FROM project_assets').get()).toEqual({
    media_id: media.id,
    display_name: 'audio.wav',
  });
  f.db
    .prepare(
      "UPDATE media SET deleted_at='2020-01-01T00:00:00.000Z',retain_until='2020-04-01T00:00:00.000Z',reminder_shown_at='2020-04-01T00:00:00.000Z'",
    )
    .run();
  await expect(
    finishMediaCleanup(f.db, f.dir, media.id, 'cleanup', async () => {
      throw new Error('trashed retained asset');
    }),
  ).rejects.toThrow('media is still referenced');
  expect(existsSync(join(f.dir, 'audio.wav'))).toBe(true);
});

it('pins a synchronous backup and refuses full backup and new owners while cleanup is unresolved', async () => {
  const f = fixture(),
    bytes = Buffer.from('ordinary oral clip');
  const file = storeAttachmentFile(f.db, f.dir, {
    kind: 'audio',
    mimeType: 'audio/wav',
    bytes,
    operationId: 'clip',
  });
  f.db.prepare("UPDATE attachment_files SET state='cleanup_pending' WHERE id=?").run(file.fileId);
  const pinned = withAssetFileSnapshot(f.db, () => ({
    result: finishAttachmentCleanup(f.db, f.dir, file.fileId, async () => {
      throw new Error('trashed snapshot');
    }),
  }));
  await expect(pinned.result).resolves.toEqual({ fileId: file.fileId, state: 'cleanup_pending' });
  f.db.prepare("UPDATE attachment_files SET state='cleanup_pending' WHERE id=?").run(file.fileId);
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const cleanup = finishAttachmentCleanup(f.db, f.dir, file.fileId, async (absolute) => {
    await pending;
    rmSync(absolute);
    return 'moved';
  });
  expect(() => exportDesktopJym(f.db, f.dir)).toThrow('cleanup is unresolved');
  expect(() => f.call('attachments.publish', { ...f.input(), bytes })).toThrow(
    'attachment file is unresolved',
  );
  finish();
  await expect(cleanup).resolves.toEqual({ fileId: file.fileId, state: 'removed' });
});

it('exports only selected manuscript, unit and retained lexeme asset closure in JYT', () => {
  const f = fixture();
  const shared = f.publish();
  const a = f.call<{ id: string }>('manuscripts.create', { title: { und: 'Selected' } });
  const b = f.call<{ id: string }>('manuscripts.create', { title: { und: 'Other' } });
  const now = new Date().toISOString();
  const add = (name: string, target: string | null) => {
    f.db
      .prepare(
        'INSERT INTO project_assets(id,file_id,display_name,created_at,updated_at) VALUES (?,?,?,?,?)',
      )
      .run(name, shared.fileId, name, now, now);
    if (target !== null)
      f.db
        .prepare(
          'INSERT INTO project_asset_links(id,asset_id,manuscript_id,created_at,updated_at) VALUES (?,?,?,?,?)',
        )
        .run(name, name, target, now, now);
  };
  add('selected', a.id);
  add('other', b.id);
  add('zero', null);
  const dest = folder();
  declareFixtureRoles(f.db);
  importDesktopJyt(dest, exportDesktopManuscriptJyt(f.db, [a.id]));
  const restored = openProject(dest);
  expect(
    restored.db.prepare('SELECT display_name FROM project_assets ORDER BY display_name').all(),
  ).toEqual([{ display_name: 'Original' }, { display_name: 'selected' }]);
  expect(restored.db.prepare('SELECT COUNT(*) AS n FROM attachment_files').get()).toEqual({ n: 1 });
  restored.close();
});

it('uses all 13 reviewed reverse indexes with 10000 assets and 40000 links', () => {
  const f = fixture(),
    file = f.publish();
  const manuscript = f.call<{ id: string }>('manuscripts.create', { title: { und: 'Indexed' } });
  const layer = f.call<{ id: string }>('layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'symbolic-association',
    contentType: 'transcription',
  });
  const unit = f.call<{ id: string }>('units.create', { layerId: layer.id, text: 'test' });
  const project = f.scope.slice(8),
    now = new Date().toISOString();
  const asset = f.db.prepare(
    'INSERT INTO project_assets(id,file_id,display_name,created_at,updated_at) VALUES (?,?,?,?,?)',
  );
  const targets = [
    ['project', project],
    ['manuscript', manuscript.id],
    ['unit', unit.id],
    ['lexeme', 'one'],
  ] as const;
  const inserts = targets.map(([kind]) =>
    f.db.prepare(
      `INSERT INTO project_asset_links(id,asset_id,${kind}_id,created_at,updated_at) VALUES (?,?,?,?,?)`,
    ),
  );
  f.db.transaction(() => {
    for (let i = 0; i < 10000; i++) {
      const id = `bulk-${i}`;
      asset.run(id, file.fileId, id, now, now);
      targets.forEach(([, value], index) =>
        inserts[index]!.run(`${id}-${index}`, id, value, now, now),
      );
    }
  })();
  const queries = [
    ['SELECT id FROM project_assets WHERE file_id=?', file.fileId, 'project_assets_file'],
    ['SELECT id FROM project_assets WHERE media_id=?', 'm', 'project_assets_media'],
    ['SELECT id FROM project_assets WHERE source_file_id=?', 's', 'project_assets_source'],
    [
      'SELECT id FROM project_asset_links WHERE asset_id=?',
      'bulk-9999',
      'project_asset_links_asset',
    ],
    ...targets.map(([kind, value]) => [
      `SELECT asset_id FROM project_asset_links WHERE ${kind}_id=?`,
      value,
      `project_asset_links_${kind}`,
    ]),
    ['SELECT id FROM unit_text_audios WHERE file_id=?', file.fileId, 'unit_text_audios_file'],
    ['SELECT id FROM manuscripts WHERE asset_id=?', 'a', 'manuscripts_asset'],
    ['SELECT id FROM sources WHERE media_id=?', 'm', 'sources_media'],
    [
      "SELECT id FROM unit_texts WHERE json_extract(provenance_json,'$.relpath')=?",
      'sources/file',
      'unit_texts_source_relpath',
    ],
    [
      "SELECT id FROM lexemes WHERE json_extract(provenance_json,'$.relpath')=?",
      'sources/file',
      'lexemes_source_relpath',
    ],
  ];
  expect(queries).toHaveLength(13);
  for (const [sql, value, index] of queries) {
    const plan = (f.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(value) as { detail: string }[])
      .map((row) => row.detail)
      .join(';');
    expect(plan).toContain(`SEARCH`);
    expect(plan).toContain(index);
    expect(plan).not.toContain('SCAN ');
  }
  expect(
    f.db
      .prepare("SELECT COUNT(*) AS n FROM project_asset_links WHERE asset_id LIKE 'bulk-%'")
      .get(),
  ).toEqual({ n: 40000 });
  const timings: Record<string, number[]> = { catalog: [], uses: [] };
  for (let run = 0; run < 5; run++) {
    const started = performance.now();
    const rows = f.call<AssetCatalogItem[]>('assets.catalog', { query: 'bulk-' });
    timings.catalog!.push(performance.now() - started);
    expect(rows).toHaveLength(10000);
    expect(rows.every((row) => row.content.status === 'present')).toBe(true);
  }
  const insertUnit = f.db.prepare(
    'INSERT INTO units(id,layer_id,sort_order,created_at,updated_at) VALUES (?,?,?,?,?)',
  );
  const insertText = f.db.prepare(
    "INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES (?,?,?,'transcription',?,?)",
  );
  f.db.transaction(() => {
    for (let i = 0; i < 1000; i++) {
      const id = `fanout-unit-${i}`;
      insertUnit.run(id, layer.id, i + 1, now, now);
      insertText.run(`${id}-text`, id, layer.id, `Fanout ${i}`, now);
      inserts[2]!.run(`fanout-link-${i}`, 'bulk-9999', id, now, now);
    }
  })();
  for (let run = 0; run < 5; run++) {
    const started = performance.now();
    const uses = f.call<ReturnType<typeof readAssetUses>>('assets.uses', { assetId: 'bulk-9999' });
    timings.uses!.push(performance.now() - started);
    expect(uses.entries).toHaveLength(1004);
    expect(uses.protection.otherAssets).toBe(10000);
  }
  process.stdout.write(`project assets scale timings ms ${JSON.stringify(timings)}\n`);
}, 30_000);

it.each([
  [
    "deleted_at='2020-01-01T00:00:00.000Z',retain_until='2020-04-01T00:00:00.000Z'",
    'asset retention is invalid',
  ],
  ["updated_at='not-an-iso-date'", 'asset date is invalid'],
])(
  'rejects SQL-valid asset corruption at the public open boundary without rewriting bytes: %s',
  (set, reason) => {
    const f = fixture();
    f.publish();
    f.call('attachments.removeLink', f.unlink(f.list()[0]!));
    f.db.exec(`UPDATE project_assets SET ${set}`);
    resetDesktopSessions();
    const file = join(f.dir, 'project.sqlite'),
      before = readFileSync(file);
    expect(() => readExistingProjectIdentity(f.dir)).toThrow(reason);
    expect(readFileSync(file)).toEqual(before);
  },
);

it('refuses to undo an import whose file has gained an oral-text consumer', () => {
  const f = fixture();
  const manuscript = f.call<{ id: string }>('manuscripts.create', { title: { und: 'Oral text' } });
  const layer = f.call<{ id: string }>('layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'symbolic-association',
    contentType: 'transcription',
  });
  const unit = f.call<{ id: string }>('units.create', { layerId: layer.id, text: 'test' });
  const file = f.publish();
  const text = f.db.prepare('SELECT id FROM unit_texts WHERE unit_id=?').get(unit.id) as {
    id: string;
  };
  f.db
    .prepare('INSERT INTO unit_text_audios(id,unit_text_id,file_id,position) VALUES (?,?,?,1)')
    .run('oral-consumer', text.id, file.fileId);
  const before = f.state();
  expect(() => f.call('history.undo', f.request('undo'))).toThrow('asset undo is stale');
  expect(f.state()).toEqual(before);
  expect(f.list()).toHaveLength(1);
  expect(readFileSync(join(f.dir, file.relpath), 'utf8')).toBe('shared original');
});

it('blocks split, merge and deletion before linked units gain an explicit allocation plan', () => {
  const f = fixture();
  writeFileSync(join(f.dir, 'a.wav'), 'recording');
  const media = f.call<{ id: string }>('media.create', {
    relpath: 'a.wav',
    sha256: 'synthetic',
    duration: 4,
  });
  const manuscript = f.call<{ id: string }>('manuscripts.create', {
    title: { und: 'Linked units' },
    mediaId: media.id,
  });
  const layer = f.call<{ id: string }>('layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  const first = f.call<{ id: string }>('units.create', {
    layerId: layer.id,
    startMs: 0,
    endMs: 1000,
    text: 'first',
  });
  const second = f.call<{ id: string }>('units.create', {
    layerId: layer.id,
    startMs: 1000,
    endMs: 2000,
    text: 'second',
  });
  const file = f.publish(),
    asset = f.db.prepare('SELECT id FROM project_assets WHERE file_id=?').get(file.fileId) as {
      id: string;
    },
    now = new Date().toISOString();
  f.db
    .prepare(
      'INSERT INTO project_asset_links(id,asset_id,unit_id,created_at,updated_at) VALUES (?,?,?,?,?)',
    )
    .run('unit-link', asset.id, first.id, now, now);
  const before = f.db.prepare('SELECT * FROM units ORDER BY id').all();
  for (const [method, input] of [
    ['units.split', { unitId: first.id, time: 500, cutIndex: 2, rawInput: 'first' }],
    ['units.merge', { keepId: first.id, removeId: second.id }],
    ['units.delete', { unitId: first.id }],
  ] as const)
    expect(() => f.call(method, input)).toThrow('unit asset links require allocation');
  expect(f.db.prepare('SELECT * FROM units ORDER BY id').all()).toEqual(before);
  expect(
    f.db.prepare('SELECT unit_id FROM project_asset_links WHERE id=?').get('unit-link'),
  ).toEqual({ unit_id: first.id });
});
