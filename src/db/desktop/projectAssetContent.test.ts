import { allowsAssetOrthography } from '../../desktop/assetLanguagePolicy';
import { zipSync, unzipSync, strFromU8, strToU8 } from 'fflate';
import { readExistingProjectIdentity } from './openProject';
import {
  exportDesktopJym,
  importDesktopJym,
  exportDesktopJyt,
  importDesktopJyt,
  isCurrentDesktopBackup,
} from './projectExchange';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { createMedia } from './media';
import { registerSourceAsset } from './projectAssets';
import { assetBytesHash, publishManagedBytes } from './projectAssetFiles';
import { randomUUID } from 'node:crypto';
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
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
import type { ParticipantDetail } from './participantTypes';
import type { readAssetUses } from './projectAssetAssociations';
import type { AssetContentInfo, AssetCatalogItem } from './projectAssetContent';
import type { previewProjectAsset } from './projectAssetPreviews';
import { assetFileLeased } from './projectAssetReferences';
import { assetFileOf } from './projectAssets';
import {
  bindDesktopMediaSession,
  grantDesktopMedia,
  resolveDesktopMedia,
  resetDesktopMediaGrants,
} from '../../desktop/skeleton/desktopMediaGrant';
const roots: string[] = [];
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aizsAAAAASUVORK5CYII=',
  'base64',
);
afterEach(() => {
  resetDesktopSessions();
  resetDesktopMediaGrants();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
async function fixture(bytes: Buffer = png, name = 'image.png') {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-content-'));
  roots.push(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  bindDesktopMediaSession(sessionId);
  const db = requireDesktopSession(sessionId).db,
    source = join(folder, name);
  writeFileSync(source, bytes);
  const scope = { sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder };
  const candidateId = await prepareAssetCandidate(scope, source, () => true);
  const saved = callDesktopSession(sessionId, 'assets.import', {
    candidateId,
    operationId: randomUUID(),
    choice: { kind: 'new', information: { displayName: 'Original' } },
    association: null,
  }) as AssetSnapshot;
  const file = db
    .prepare('SELECT relpath FROM attachment_files WHERE id=?')
    .get(saved.asset.file_id) as { relpath: string };
  const absolute = realpathSync(join(folder, file.relpath));
  const call = <T = unknown>(method: string, input: unknown = {}) =>
    callDesktopSession(sessionId, method, input) as T;
  const inspect = () =>
    call<Promise<AssetContentInfo>>('assets.inspect', { assetId: saved.asset.id });
  const preview = () =>
    call<ReturnType<typeof previewProjectAsset>>('assets.preview', { assetId: saved.asset.id });
  const prepare = () => prepareAssetCandidate(scope, source, () => true);
  const repair = (candidateId: string) => ({
    assetId: saved.asset.id,
    assetExpectedRevision: saved.asset.metadata_revision,
    candidateId,
    operationId: randomUUID(),
  });
  return {
    folder,
    sessionId,
    db,
    source,
    scope,
    saved,
    absolute,
    call,
    inspect,
    preview,
    prepare,
    repair,
  };
}
it('inspects verified bytes without disclosing paths and reports unmeasured metadata as unknown', async () => {
  const f = await fixture();
  const info = await f.inspect();
  expect(info).toMatchObject({
    status: 'ready',
    byteSize: png.length,
    kind: 'image',
    mimeType: 'image/png',
    previewKind: 'image',
    dimensions: null,
    durationSec: null,
  });
  expect(JSON.stringify(info)).not.toContain(f.folder);
  expect(assetFileLeased(f.db, assetFileOf(f.saved.asset))).toBe(false);
});
it.each([
  ['<svg onload="alert(1)"></svg>', 'image.svg'],
  ['<html>active</html>', 'forged.png'],
  ['PDF bytes', 'paper.pdf'],
])('does not grant a serving URL for unsupported or forged content %s', async (text, name) => {
  const f = await fixture(Buffer.from(text!), name);
  const view = await f.preview();
  expect(view.status).toBe('ready');
  expect(view.previewKind).toBeNull();
  expect(view.url).toBeNull();
  expect(view.previewId).toBeNull();
  expect(assetFileLeased(f.db, assetFileOf(f.saved.asset))).toBe(false);
});
it('diagnoses missing, corrupt and linked paths without reading an outside file', async () => {
  const f = await fixture();
  unlinkSync(f.absolute);
  expect((await f.inspect()).status).toBe('missing');
  writeFileSync(f.absolute, 'damaged');
  expect((await f.inspect()).status).toBe('corrupt');
  unlinkSync(f.absolute);
  symlinkSync(f.source, f.absolute);
  expect((await f.inspect()).status).toBe('unsafe');
  expect(readFileSync(f.source)).toEqual(png);
});
it('keeps independent preview leases and tokens and never revokes the main playback token', async () => {
  const f = await fixture(),
    file = assetFileOf(f.saved.asset);
  const playback = grantDesktopMedia(f.sessionId, f.absolute);
  const a = await f.preview(),
    b = await f.preview();
  expect(a.previewId).not.toBe(b.previewId);
  expect(a.url).not.toBe(b.url);
  expect(assetFileLeased(f.db, file)).toBe(true);
  f.call('assets.releasePreview', { previewId: a.previewId });
  expect(resolveDesktopMedia(a.url!.split('/').at(-1)!)).toBeNull();
  expect(resolveDesktopMedia(b.url!.split('/').at(-1)!)).toBe(f.absolute);
  expect(resolveDesktopMedia(playback)).toBe(f.absolute);
  f.call('assets.releasePreview', { previewId: b.previewId });
  f.call('assets.releasePreview', { previewId: b.previewId });
  expect(assetFileLeased(f.db, file)).toBe(false);
});
it('rejects cross-window release and revokes previews on project reopen', async () => {
  const f = await fixture(),
    view = await f.preview();
  expect(() =>
    callDesktopSession(
      f.sessionId,
      'assets.releasePreview',
      { previewId: view.previewId },
      undefined,
      9,
    ),
  ).toThrow('expired');
  f.call('reopen');
  expect(resolveDesktopMedia(view.url!.split('/').at(-1)!)).toBeNull();
});
it('revokes a URL when its underlying file changes after verification', async () => {
  const f = await fixture(),
    view = await f.preview();
  writeFileSync(f.absolute, 'modified');
  expect(resolveDesktopMedia(view.url!.split('/').at(-1)!)).toBeNull();
  f.call('assets.releasePreview', { previewId: view.previewId });
});
it('expires an in-flight inspection on reopen without accessing the closed database', async () => {
  const f = await fixture(),
    pending = f.inspect();
  f.call('reopen');
  await expect(pending).rejects.toThrow('expired');
});
it('rejects a preview when the originating window dies during verification and drops its lease', async () => {
  const f = await fixture();
  let alive = true;
  const pending = callDesktopSession(
    f.sessionId,
    'assets.preview',
    { assetId: f.saved.asset.id },
    undefined,
    0,
    () => alive,
  ) as Promise<unknown>;
  alive = false;
  await expect(pending).rejects.toThrow('expired');
  expect(assetFileLeased(f.db, assetFileOf(f.saved.asset))).toBe(false);
});
it('reconnects only identical bytes, preserves corrupt bytes and all logical information, and returns the old receipt', async () => {
  const f = await fixture(),
    candidateId = await f.prepare();
  writeFileSync(f.absolute, 'damaged');
  const input = f.repair(candidateId);
  expect(f.call('assets.reconnect', input)).toEqual({ assetId: f.saved.asset.id, status: 'ready' });
  expect(readFileSync(f.absolute)).toEqual(png);
  const preserved = readdirSync(join(f.folder, 'attachments/objects')).find((name) =>
    name.includes('.corrupt-'),
  )!;
  expect(readFileSync(join(f.folder, 'attachments/objects', preserved), 'utf8')).toBe('damaged');
  expect(f.call('assets.get', { assetId: f.saved.asset.id })).toEqual(f.saved);
  f.call('reopen');
  expect(f.call('assets.reconnect', input)).toEqual({ assetId: f.saved.asset.id, status: 'ready' });
  expect(
    f.call('units.inspectEdit', {
      kind: 'assets.import',
      operationId: input.operationId,
      payload: input,
    }),
  ).toMatchObject({ status: 'committed' });
});
it('counts shared PNG consent once, protects bytes and retains sensitivity without disclosing people', async () => {
  const f = await fixture();
  const assetId = f.saved.asset.id;
  const uses = () => f.call<ReturnType<typeof readAssetUses>>('assets.uses', { assetId });
  const catalog = () => f.call<AssetCatalogItem[]>('assets.catalog', { assetId })[0]!;
  const link = (id: string | null, name: string) => {
    const { data, basis, assets } = f.call<ParticipantDetail>('participants.detail', { id });
    const sha256 = assets.find((a) => a.id === assetId)!.sha256;
    return f.call<{ id: string }>('participants.save', {
      id,
      basis,
      operationId: randomUUID(),
      action: 'save',
      data: {
        ...data,
        fields: { ...data.fields, name, pseudonym: 'Masked' + name, code: 'Test' + name },
        evidence: id === null ? [{ assetId, sha256, startMs: null, endMs: null }] : [],
      },
    }).id;
  };
  expect(uses()).toMatchObject({ total: 0, entries: [] });
  expect(catalog().sensitivity).toBeUndefined();
  const a = link(null, 'Alpha'),
    b = link(null, 'Bravo');
  const check = (people: number) => {
    const data = uses();
    expect(data).toMatchObject({
      entries: [],
      total: people > 0 ? 1 : 0,
      sensitivity: { consentPeople: people },
    });
    expect(catalog().sensitivity).toEqual(data.sensitivity);
    expect(f.call('assets.get', { assetId })).toMatchObject({ sensitivity: data.sensitivity });
    const output = JSON.stringify([data, catalog()]);
    for (const privateValue of [a, b, 'Alpha', 'Bravo']) expect(output).not.toContain(privateValue);
    expect(f.call('assets.previewDelete', { assetId })).toMatchObject({ canDelete: people === 0 });
  };
  check(2);
  link(a, 'Alpha');
  check(1);
  const remove = () =>
    f.call('assets.delete', {
      assetId,
      operationId: randomUUID(),
      assetExpectedRevision: f.saved.asset.metadata_revision,
      assetExpectedGeneration: f.saved.asset.lifecycle_generation,
    });
  expect(remove).toThrow('still referenced');
  expect(() =>
    f.db
      .prepare("UPDATE attachment_files SET relpath='new.png' WHERE id=?")
      .run(f.saved.asset.file_id),
  ).toThrow('proof source in use');
  writeFileSync(f.source, 'different');
  const different = await f.prepare();
  expect(() => f.call('assets.reconnect', f.repair(different))).toThrow('differs');
  expect(readFileSync(f.absolute)).toEqual(png);
  check(1);
  link(b, 'Bravo');
  check(0);
  remove();
  expect(
    f.call<AssetCatalogItem[]>('assets.catalog', { deleted: true })[0]?.sensitivity?.consentPeople,
  ).toBe(0);
});
it('blocks reconnect while previewing or unresolved, keeps candidates retryable and never accepts different bytes', async () => {
  const f = await fixture(),
    candidateId = await f.prepare(),
    view = await f.preview(),
    input = f.repair(candidateId);
  expect(() => f.call('assets.reconnect', input)).toThrow('in use');
  f.call('assets.releasePreview', { previewId: view.previewId });
  f.db
    .prepare("UPDATE attachment_files SET state='cleanup_unknown' WHERE id=?")
    .run(f.saved.asset.file_id);
  expect(() => f.call('assets.reconnect', input)).toThrow('unresolved');
  f.db.prepare("UPDATE attachment_files SET state='ready' WHERE id=?").run(f.saved.asset.file_id);
  writeFileSync(f.source, 'different');
  const different = await f.prepare();
  expect(() => f.call('assets.reconnect', f.repair(different))).toThrow('differs');
  expect(readFileSync(f.absolute)).toEqual(png);
  expect(f.call('assets.reconnect', input)).toMatchObject({ status: 'ready' });
});
it('keeps correct bytes and the candidate when receipt commit fails after reconnect', async () => {
  const f = await fixture(),
    candidateId = await f.prepare(),
    input = f.repair(candidateId);
  unlinkSync(f.absolute);
  f.db.exec(
    "CREATE TEMP TRIGGER fail_reconnect BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt failed'); END",
  );
  expect(() => f.call('assets.reconnect', input)).toThrow('receipt failed');
  expect(readFileSync(f.absolute)).toEqual(png);
  expect(f.call('assets.candidate', { candidateId })).toMatchObject({ candidateId });
  f.db.exec('DROP TRIGGER fail_reconnect');
  expect(f.call('assets.reconnect', input)).toMatchObject({ status: 'ready' });
});

it.each(['media', 'source'] as const)(
  'reconnects the original %s location without changing file or asset identity',
  async (kind) => {
    const f = await fixture(),
      digest = assetBytesHash(png),
      relpath = kind === 'media' ? `${digest}.wav` : `sources/${digest}.eaf`;
    publishManagedBytes(f.folder, relpath, png);
    if (kind === 'media')
      createMedia(f.db, f.folder, {
        relpath,
        sha256: digest,
        duration: 1,
        filename: 'Recording source',
      });
    else
      registerSourceAsset(
        f.db,
        { relpath, sha256: digest, format: 'eaf' },
        'Annotation source',
        png.length,
      );
    const asset = f.db
      .prepare(
        `SELECT * FROM project_assets WHERE ${kind === 'media' ? 'media_id' : 'source_file_id'} IS NOT NULL`,
      )
      .get() as AssetSnapshot['asset'];
    expect(
      f.call<AssetCatalogItem[]>('assets.catalog').find((item) => item.asset.id === asset.id)
        ?.content,
    ).toMatchObject({
      status: 'present',
      byteSize: png.length,
      durationSec: kind === 'media' ? 1 : null,
    });
    const candidateId = await f.prepare();
    unlinkSync(join(f.folder, relpath));
    expect(
      await f.call<Promise<AssetContentInfo>>('assets.inspect', { assetId: asset.id }),
    ).toMatchObject({ status: 'missing' });
    f.call('assets.reconnect', {
      assetId: asset.id,
      assetExpectedRevision: asset.metadata_revision,
      candidateId,
      operationId: randomUUID(),
    });
    expect(readFileSync(join(f.folder, relpath))).toEqual(png);
    expect(f.call<AssetSnapshot>('assets.get', { assetId: asset.id }).asset).toEqual(asset);
    expect(
      await f.call<Promise<AssetContentInfo>>('assets.inspect', { assetId: asset.id }),
    ).toMatchObject({ status: 'ready', durationSec: kind === 'media' ? 1 : null });
  },
);

it('lists safe metadata without claiming digest verification, and refreshes file availability', async () => {
  const f = await fixture();
  const catalog = () => f.call<AssetCatalogItem[]>('assets.catalog');
  expect(catalog()).toEqual([
    {
      asset: f.saved.asset,
      content: {
        status: 'present',
        kind: 'image',
        mimeType: 'image/png',
        byteSize: png.length,
        durationSec: null,
      },
    },
  ]);
  expect(JSON.stringify(catalog())).not.toContain(f.folder);
  expect(JSON.stringify(catalog())).not.toContain('sha256');
  expect(f.call('assets.catalog', { query: 'absent' })).toEqual([]);
  expect(f.call('assets.catalog', { query: 'original' })).toEqual(catalog());
  expect(f.call('assets.catalog', { deleted: true })).toEqual([]);
  expect(assetFileLeased(f.db, assetFileOf(f.saved.asset))).toBe(false);
  writeFileSync(f.absolute, 'changed');
  expect(catalog()[0]?.content).toMatchObject({ status: 'present', byteSize: 7 });
  expect((await f.inspect()).status).toBe('corrupt');
  unlinkSync(f.absolute);
  expect(catalog()[0]?.content).toMatchObject({ status: 'missing', byteSize: null });
  symlinkSync(f.source, f.absolute);
  expect(catalog()[0]?.content).toMatchObject({ status: 'unsafe', byteSize: null });
  unlinkSync(f.absolute);
  writeFileSync(f.absolute, png);
  f.db
    .prepare("UPDATE attachment_files SET state='cleanup_unknown' WHERE id=?")
    .run(f.saved.asset.file_id);
  expect(catalog()[0]?.content).toMatchObject({ status: 'unresolved', byteSize: null });
});

function mediaBox(type: string, ...items: Buffer[]) {
  const data = Buffer.concat(items);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(data.length + 8);
  header.write(type, 4, 'ascii');
  return Buffer.concat([header, data]);
}
function bmffTrack(type: string) {
  return mediaBox('trak', mediaBox('mdia', mediaBox('hdlr', Buffer.alloc(8), Buffer.from(type))));
}
function webmTracks(...types: number[]) {
  // EBML DocType=webm, unknown-sized Segment, finite Tracks with one TrackType per entry.
  return Buffer.concat([
    Buffer.from('1a45dfa3874282847765626d18538067ff1654ae6b', 'hex'),
    Buffer.from([0x80 | (types.length * 5)]),
    ...types.map((type) => Buffer.from([0xae, 0x83, 0x83, 0x81, type])),
  ]);
}
it('keeps silent WebM as a previewable attachment and detects old mislabelled rows on read', async () => {
  const f = await fixture(webmTracks(1), 'silent.webm');
  expect(f.saved.asset).toMatchObject({
    media_qualification_status: 'no-audio',
    media_id: null,
  });
  f.db
    .prepare(
      "UPDATE project_assets SET media_qualification_status='unsupported-or-damaged' WHERE id=?",
    )
    .run(f.saved.asset.id);
  f.call('reopen');
  expect(f.call<AssetCatalogItem[]>('assets.catalog')[0]).toMatchObject({
    asset: { id: f.saved.asset.id, media_qualification_status: 'unsupported-or-damaged' },
    content: { mimeType: 'video/webm', hasAudioTrack: false },
  });
  await expect(f.preview()).resolves.toMatchObject({ previewKind: 'video', status: 'ready' });
});

it.each([
  ['silent.mp4', 'video/mp4', 'video', [bmffTrack('vide')]],
  ['clip.mp4', 'video/mp4', 'video', [bmffTrack('soun'), bmffTrack('vide')]],
  ['sound.mp4', 'audio/mp4', 'audio', [bmffTrack('soun')]],
  ['old.mov', 'video/quicktime', 'video', [bmffTrack('vide')]],
  ['voice.webm', 'audio/webm', 'audio', webmTracks(2)],
  ['clip.webm', 'video/webm', 'video', webmTracks(1, 2)],
] as const)(
  'classifies %s from track metadata in both catalog and preview',
  async (name, mimeType, kind, data) => {
    const bytes = Buffer.isBuffer(data)
      ? data
      : Buffer.concat([
          mediaBox(name.endsWith('.mov') ? 'wide' : 'ftyp'),
          mediaBox('mdat', Buffer.from('fake vide handler in unchecked payload')),
          mediaBox('moov', ...data),
        ]);
    const f = await fixture(bytes, name);
    const find = () =>
      f
        .call<AssetCatalogItem[]>('assets.catalog')
        .find(({ asset }) => asset.id === f.saved.asset.id);
    const originalKind = 'other';
    expect(find()?.content).toMatchObject({
      mimeType,
      kind: originalKind,
      hasAudioTrack: !['silent.mp4', 'old.mov'].includes(name),
    });
    await expect(f.preview()).resolves.toMatchObject({
      mimeType,
      previewKind: kind,
      url: expect.stringMatching(/^jieyu-media:/),
    });
    f.call('reopen');
    expect(find()?.content).toMatchObject({
      mimeType,
      kind: originalKind,
      hasAudioTrack: !['silent.mp4', 'old.mov'].includes(name),
    });
  },
);

it('does not grant a preview for a truncated MP4 or a bare EBML signature', async () => {
  for (const [name, bytes] of [
    ['truncated.mp4', Buffer.concat([mediaBox('ftyp'), Buffer.from('000001006d6f6f76', 'hex')])],
    ['header.webm', Buffer.from('1a45dfa3874282847765626d', 'hex')],
  ] as const) {
    const f = await fixture(bytes, name);
    await expect(f.preview()).resolves.toMatchObject({ previewKind: null, url: null });
  }
});

it.each([
  ['clip.braw', 'video/x-blackmagic-raw'],
  ['clip.R3D', 'video/x-red-r3d'],
])(
  'keeps the qualified RAW video classification after importing and reopening %s',
  async (filename, mimeType) => {
    const f = await fixture();
    const source = join(f.folder, filename);
    writeFileSync(
      source,
      filename.endsWith('.braw')
        ? Buffer.concat([
            mediaBox('ftyp', Buffer.from('braw'), Buffer.alloc(4)),
            mediaBox('moov', bmffTrack('vide')),
          ])
        : Buffer.from('00000010524544320000000000000000', 'hex'),
    );
    const candidateId = await prepareAssetCandidate(
      f.scope,
      source,
      () => true,
      async () => ({ status: 'ready-video-only', durationSec: 2 }),
    );
    const imported = f.call<AssetSnapshot>('assets.import', {
      candidateId,
      operationId: randomUUID(),
      choice: { kind: 'new', information: { displayName: filename } },
      association: null,
    });
    const read = () =>
      f
        .call<AssetCatalogItem[]>('assets.catalog')
        .find((item) => item.asset.id === imported.asset.id)!;
    expect(read().content).toMatchObject({ status: 'present', mimeType, durationSec: 2 });
    const before = read();
    expect(
      await f.call<Promise<AssetContentInfo>>('assets.inspect', { assetId: imported.asset.id }),
    ).toMatchObject({ status: 'ready', mimeType, previewKind: null });
    f.call('reopen');
    expect(read()).toEqual(before);
  },
);

it.each([
  ['audio', webmTracks(2)],
  ['video', webmTracks(1, 2)],
] as const)(
  'rejects schemes on %s tracks and reopens a language-only binding',
  async (_kind, bytes) => {
    const f = await fixture(bytes, 'sample.webm');
    declareFixtureRoles(f.db);
    const languageId = 'synthetic-fixture-language';
    const scheme = f.call<{ id: string }>('orthographies.create', {
      languageId,
      name: { und: 'Latin' },
      scriptTag: 'Latn',
      sourceType: 'user-custom',
    });
    const assetId = f.saved.asset.id;
    const input = {
      assetId,
      assetExpectedRevision: f.saved.asset.metadata_revision,
      assetExpectedGeneration: f.saved.asset.lifecycle_generation,
    };
    const read = () => f.call<AssetSnapshot>('assets.get', { assetId });
    const bind = (orthographyId: string | null) =>
      f.call<AssetSnapshot>('assets.patch', {
        ...input,
        operationId: randomUUID(),
        patch: { languages: [{ languageId, orthographyId }], capturePeriod: { startTime: '09' } },
      });
    expect(() => bind(scheme.id)).toThrow(/audio|video/);
    expect(read()).toEqual(f.saved);
    const saved = bind(null);
    expect(saved.languages).toEqual([{ languageId, orthographyId: null }]);
    expect(read()).toEqual(saved);
    f.call('reopen');
    expect(read()).toEqual(saved);
    const archive = exportDesktopJym(
      requireDesktopSession(f.scope.sessionId).db,
      f.folder,
      'backup',
    );
    expect(isCurrentDesktopBackup(archive)).toBe(true);
    const restored = mkdtempSync(join(tmpdir(), 'jieyu-tracks-'));
    roots.push(restored);
    importDesktopJym(restored, archive);
    const session = openDesktopSession(restored, [restored]);
    expect(callDesktopSession(session.sessionId, 'assets.get', { assetId })).toMatchObject({
      languages: saved.languages,
    });
  },
);

it.each([
  [
    'wav',
    Buffer.from(
      '524946462800000057415645666d74201000000001000100401f0000803e000002001000646174610400000000000000',
      'hex',
    ),
  ],
  ['webm', webmTracks(2)],
  ['webm', webmTracks(1, 2)],
] as const)(
  'rejects audio and video %s schemes at reopen, export and backup installation',
  async (ext, bytes) => {
    const f = await fixture(bytes, 'sound.' + ext);
    declareFixtureRoles(f.db);
    const languageId = 'synthetic-fixture-language';
    const scheme = f.call<{ id: string }>('orthographies.create', {
      languageId,
      name: { und: 'A' },
      scriptTag: 'Latn',
      sourceType: 'user-custom',
    });
    const assetId = f.saved.asset.id;
    const row = { asset_id: assetId, language_id: languageId, orthography_id: scheme.id };
    const tamper = (archive: Uint8Array) => {
      const files = unzipSync(archive);
      const data = JSON.parse(strFromU8(files['data/project.json']!));
      data.tables.fieldwork_asset_languages.push(row);
      files['data/project.json'] = strToU8(JSON.stringify(data));
      return zipSync(files);
    };
    const target = mkdtempSync(join(tmpdir(), 'jieyu-invalid-'));
    roots.push(target);
    const bad = tamper(exportDesktopJym(f.db, f.folder, 'backup'));
    expect(isCurrentDesktopBackup(bad)).toBe(false);
    expect(() => importDesktopJym(target, bad)).toThrow(/audio|video/);
    expect(readdirSync(target)).toEqual([]);
    if (ext === 'wav') {
      const jyt = tamper(exportDesktopJyt(f.db));
      expect(() => importDesktopJyt(target, jyt)).toThrow(/audio|video/);
      expect(readdirSync(target)).toEqual([]);
    }
    f.db
      .prepare('INSERT INTO fieldwork_asset_languages VALUES (?,?,?)')
      .run(assetId, languageId, scheme.id);
    expect(() => exportDesktopJym(f.db, f.folder, 'backup')).toThrow(/audio|video/);
    resetDesktopSessions();
    const file = join(f.folder, 'project.sqlite');
    const before = readFileSync(file);
    expect(() => readExistingProjectIdentity(f.folder)).toThrow(/audio|video/);
    expect(() => openDesktopSession(f.folder, [f.folder])).toThrow(/audio|video/);
    expect(readFileSync(file).equals(before)).toBe(true);
  },
);

it.each([
  ['audio', webmTracks(2)],
  ['video', webmTracks(1, 2)],
] as const)('checks %s track on reconnect after a metadata-only import', async (_kind, bytes) => {
  const f = await fixture(bytes, 'original.webm');
  declareFixtureRoles(f.db);
  const languageId = 'synthetic-fixture-language';
  const scheme = f.call<{ id: string }>('orthographies.create', {
    languageId,
    name: { und: 'A' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  });
  const assetId = f.saved.asset.id;
  const files = unzipSync(exportDesktopJyt(f.db));
  const data = JSON.parse(strFromU8(files['data/project.json']!));
  // A metadata-only exchange with unclassified attachment bytes must be checked on reconnect.
  data.tables.attachment_files[0].mime_type = 'application/octet-stream';
  data.tables.attachment_files[0].kind = 'other';
  data.tables.fieldwork_asset_languages.push({
    asset_id: assetId,
    language_id: languageId,
    orthography_id: scheme.id,
  });
  files['data/project.json'] = strToU8(JSON.stringify(data));
  const target = mkdtempSync(join(tmpdir(), 'jieyu-reconnect-'));
  roots.push(target);
  resetDesktopSessions();
  importDesktopJyt(target, zipSync(files));
  const { sessionId } = openDesktopSession(target, [target]);
  const candidateId = await prepareAssetCandidate(
    { sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder: target },
    f.source,
    () => true,
  );
  const reconnect = () => callDesktopSession(sessionId, 'assets.reconnect', f.repair(candidateId));
  const file = join(target, data.tables.attachment_files[0].relpath);
  expect(reconnect).toThrow(/audio|video/);
  expect(() => readFileSync(file)).toThrow('ENOENT');
  callDesktopSession(sessionId, 'reopen', {});
  expect(callDesktopSession(sessionId, 'assets.get', { assetId })).toMatchObject({
    languages: [{ languageId, orthographyId: scheme.id }],
  });
});

it('keeps a declared video ineligible when the preview detects a picture', async () => {
  const f = await fixture(png, 'picture.mp4');
  const info = await f.inspect();
  expect(info).toMatchObject({ previewKind: 'image', mimeType: 'image/png' });
  expect(allowsAssetOrthography(info)).toBe(false);
});
it('rejects reuse as timed media without losing the attachment scheme', async () => {
  const bytes = Buffer.from('RIFF0000AVI sample');
  const f = await fixture(bytes, 'clip.bin');
  declareFixtureRoles(f.db);
  const languageId = 'synthetic-fixture-language';
  const scheme = f.call<{ id: string }>('orthographies.create', {
    languageId,
    name: { und: 'Latin' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  });
  const assetId = f.saved.asset.id;
  const input = {
    assetId,
    assetExpectedRevision: f.saved.asset.metadata_revision,
    assetExpectedGeneration: f.saved.asset.lifecycle_generation,
  };
  const read = () => f.call<AssetSnapshot>('assets.get', { assetId });
  const bind = (orthographyId: string | null) =>
    f.call<AssetSnapshot>('assets.patch', {
      ...input,
      operationId: randomUUID(),
      patch: { languages: [{ languageId, orthographyId }], capturePeriod: { startTime: '09' } },
    });

  const saved = bind(scheme.id);
  const path = join(f.folder, 'clip.avi');
  writeFileSync(path, bytes);
  const candidateId = await prepareAssetCandidate(
    f.scope,
    path,
    () => true,
    async () => ({ status: 'ready', durationSec: 2 }),
  );
  expect(() =>
    f.call('assets.import', {
      candidateId,
      operationId: randomUUID(),
      choice: { kind: 'reuse', assetId, assetExpectedRevision: saved.asset.metadata_revision },
      association: null,
    }),
  ).toThrow(/orthography/);
  expect(read()).toEqual(saved);
  resetDesktopSessions();
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(sessionId, 'assets.get', { assetId })).toMatchObject({
    languages: saved.languages,
    asset: { media_id: null },
  });
});
