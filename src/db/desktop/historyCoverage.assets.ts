import { expect, vi } from 'vitest';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { fixture, linkSharedAsset } from './historyCoverage.fixture';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import { readEffect } from './historyCoverage.queries';
import { prepareAssetCandidate } from './projectAssetCandidates';
import { desktopSessionEpoch } from './projectSession';
import type { AssetSnapshot } from './projectAssets';
import { callDesktopSession } from './desktopCall';
import {
  bindDesktopMediaSession,
  resolveDesktopMedia,
  resetDesktopMediaGrants,
} from '../../desktop/skeleton/desktopMediaGrant';

const name = 'Coverage attachment';
const lexemeId = 'coverage-entry';
export const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aizsAAAAASUVORK5CYII=',
  'base64',
);
export async function candidate(f: ReturnType<typeof fixture>) {
  const source = join(f.folder, 'test.png');
  writeFileSync(source, png);
  return prepareAssetCandidate(
    { sessionId: f.sessionId, ownerId: 0, epoch: desktopSessionEpoch(), folder: f.folder },
    source,
    () => true,
  );
}
export async function image(f: ReturnType<typeof fixture>) {
  const candidateId = await candidate(f);
  return f.call<AssetSnapshot>('assets.import', {
    candidateId,
    operationId: 'png',
    choice: { kind: 'new', information: { displayName: 'Image' } },
  }).asset.id;
}
function deleted(f: ReturnType<typeof fixture>, assetId: string) {
  const { asset } = f.call<AssetSnapshot>('assets.get', { assetId });
  return f.call<AssetSnapshot>('assets.delete', {
    assetId,
    assetExpectedRevision: asset.metadata_revision,
    assetExpectedGeneration: asset.lifecycle_generation,
    operationId: 'delete',
  }).asset;
}
type Preview = { previewId: string; url: string };
export const coverageScenarios = {
  'assets.patch|languages|desktop:call': (verify) => {
    const f = fixture();
    const { assetId, get } = linkSharedAsset(f);
    const languages = [{ languageId: 'synthetic-fixture-language', orthographyId: null }];
    const read = () => get().languages ?? [];
    expect(read()).toEqual([]);
    const input = {
      assetId,
      operationId: 'asset-language',
      assetExpectedRevision: get().asset.metadata_revision,
      assetExpectedGeneration: get().asset.lifecycle_generation,
      patch: { languages },
    };
    const capture = () => captureCoverage(f.db, read(), f.histories());
    verify({
      db: f.db,
      sessionId: f.sessionId,
      input,
      capture,
      expected: {
        kind: 'projectAsset',
        operationId: input.operationId,
        scopes: [f.projectScope, f.a.scope, f.b.scope],
        value: languages,
      },
    });
    const saved = capture();
    f.call('assets.patch', input);
    expect(capture()).toEqual(saved);
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-asset-language'));
    expect(read()).toEqual([]);
    f.call('history.redo', f.request(f.a.scope, 'redo', 'redo-asset-language'));
    expect(read()).toEqual(languages);
    f.reopen();
    expect(read()).toEqual(languages);

    // A shared text attachment can still bind an orthography. Exercise the
    // media policy with a non-null scheme through replay and session reopen.
    const languageId = languages[0]!.languageId;
    const { id: orthographyId } = f.call<{ id: string }>('orthographies.create', {
      languageId,
      name: { und: 'Latin' },
      scriptTag: 'Latn',
      sourceType: 'user-custom',
    });
    const bound = [{ languageId, orthographyId }];
    f.call('assets.patch', {
      ...input,
      operationId: 'asset-language-scheme',
      assetExpectedRevision: get().asset.metadata_revision,
      assetExpectedGeneration: get().asset.lifecycle_generation,
      patch: { languages: bound },
    });
    expect(read()).toEqual(bound);
    f.call('history.undo', f.request(f.b.scope, 'undo', 'undo-asset-scheme'));
    expect(read()).toEqual(languages);
    f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-asset-scheme'));
    expect(read()).toEqual(bound);
    f.reopen();
    expect(read()).toEqual(bound);
  },
  'assets.get|linked|desktop:call': (verify) => {
    const f = fixture(),
      { assetId } = linkSharedAsset(f);
    const result = verify(readEffect(f, { assetId })) as AssetSnapshot;
    expect(result.asset).toMatchObject({ id: assetId, display_name: name });
    expect(result.links).toHaveLength(3);
    expect(() => f.call('assets.get', { assetId: 'absent' })).toThrow('missing');
  },
  'assets.list|deleted|desktop:call': async (verify) => {
    const f = fixture(),
      assetId = await image(f);
    deleted(f, assetId);
    expect(verify(readEffect(f, { deleted: true, query: 'Image' }))).toMatchObject([
      { id: assetId },
    ]);
    expect(f.call('assets.list', { deleted: false, query: 'Image' })).toEqual([]);
  },
  'assets.catalog|linked|desktop:call': (verify) => {
    const f = fixture(),
      { assetId } = linkSharedAsset(f);
    expect(verify(readEffect(f, { query: name }))).toMatchObject([
      { asset: { id: assetId, display_name: name } },
    ]);
    expect(f.call('assets.catalog', { assetId })).toMatchObject([{ asset: { id: assetId } }]);
    expect(f.call('assets.catalog', { query: 'absent' })).toEqual([]);
  },
  'assets.targets|manuscripts|desktop:call': (verify) => {
    const f = fixture();
    const result = verify(readEffect(f, { kind: 'manuscript', query: '', offset: 0 })) as {
      entries: { target: { id: string } }[];
    };
    expect(result.entries.map((e) => e.target.id).sort()).toEqual(
      [f.a, f.b, f.c].map((m) => m.scope.slice(11)).sort(),
    );
    expect(
      f.call('assets.targets', { kind: 'manuscript', query: 'absent', offset: 0 }),
    ).toMatchObject({ entries: [] });
  },
  'assets.uses|linked|desktop:call': (verify) => {
    const f = fixture(),
      { assetId } = linkSharedAsset(f);
    const result = verify(readEffect(f, { assetId })) as {
      entries: { location: { target: { id: string } } }[];
    };
    expect(result.entries.map((e) => e.location.target.id).sort()).toEqual(
      [lexemeId, f.a.scope.slice(11), f.b.scope.slice(11)].sort(),
    );
    expect(() => f.call('assets.uses', { assetId: 'absent' })).toThrow();
  },
  'assets.manuscriptAttachments|linked|desktop:call': (verify) => {
    const f = fixture(),
      { assetId } = linkSharedAsset(f);
    expect(verify(readEffect(f, { manuscriptId: f.a.scope.slice(11) }))).toMatchObject({
      entries: [{ item: { asset: { id: assetId } } }],
    });
    expect(
      f.call('assets.manuscriptAttachments', { manuscriptId: f.c.scope.slice(11) }),
    ).toMatchObject({ entries: [] });
  },
  'attachments.list|lexeme|desktop:call': (verify) => {
    const f = fixture(),
      { get } = linkSharedAsset(f);
    const link = get().links.find((l) => l.lexeme_id === lexemeId)!;
    expect(verify(readEffect(f, { lexemeId }))).toMatchObject([{ id: link.id, displayName: name }]);
    expect(f.call('attachments.list', { lexemeId: 'absent' })).toEqual([]);
  },
  'attachments.read|bytes|desktop:call': (verify) => {
    const f = fixture(),
      { get } = linkSharedAsset(f);
    const linkId = get().links.find((l) => l.lexeme_id === lexemeId)!.id;
    const result = verify(readEffect(f, { linkId })) as { bytes: Uint8Array };
    expect(Buffer.from(result.bytes).toString()).toBe('coverage bytes');
    expect(() => f.call('attachments.read', { linkId: 'absent' })).toThrow('link is missing');
  },
  'assets.previewDelete|linked|desktop:call': async (verify) => {
    const f = fixture(),
      { assetId } = linkSharedAsset(f);
    expect(verify(readEffect(f, { assetId }))).toMatchObject({
      canDelete: false,
      snapshot: { asset: { id: assetId } },
    });
    expect(f.call('assets.previewDelete', { assetId: await image(f) })).toMatchObject({
      canDelete: true,
    });
  },
  'assets.previewPurge|deleted|desktop:call': async (verify) => {
    const f = fixture(),
      assetId = await image(f);
    expect(f.call('assets.previewPurge', { assetId })).toMatchObject({
      canPurge: false,
      blocker: 'active',
    });
    deleted(f, assetId);
    expect(verify(readEffect(f, { assetId }))).toMatchObject({
      canPurge: true,
      blocker: null,
      removesFile: true,
    });
  },
  'assets.reminders|due|desktop:call': async (verify) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const f = fixture(),
      assetId = await image(f);
    const asset = deleted(f, assetId);
    expect(f.call('assets.reminders')).toEqual([]);
    vi.setSystemTime(new Date(asset.retain_until!));
    expect(verify(readEffect(f))).toEqual([asset]);
  },
  'assets.candidate|duplicate|desktop:call': async (verify) => {
    const f = fixture(),
      assetId = await image(f),
      candidateId = await candidate(f);
    expect(verify(readEffect(f, { candidateId }))).toMatchObject({
      candidateId,
      duplicates: [{ id: assetId }],
    });
    f.call('assets.cancelImport', { candidateId });
    expect(() => f.call('assets.candidate', { candidateId })).toThrow();
  },
  'assets.cancelImport|staged|desktop:call': async (verify) => {
    const f = fixture(),
      candidateId = await candidate(f);
    expect(() =>
      callDesktopSession(f.sessionId, 'assets.cancelImport', { candidateId }, undefined, 9),
    ).toThrow();
    expect(verify(readEffect(f, { candidateId }))).toEqual({ cancelled: true });
    expect(() => f.call('assets.candidate', { candidateId })).toThrow();
  },
  'assets.inspect|ready|desktop:call': async (verify) => {
    const f = fixture(),
      assetId = await image(f);
    expect(await verify(readEffect(f, { assetId }))).toMatchObject({
      assetId,
      status: 'ready',
      byteSize: png.length,
      previewKind: 'image',
    });
    const pending = f.call<Promise<unknown>>('assets.inspect', { assetId });
    f.reopen();
    await expect(pending).rejects.toThrow('expired');
  },
  'assets.preview|grant|desktop:call': async (verify) => {
    const f = fixture(),
      assetId = await image(f);
    bindDesktopMediaSession(f.sessionId);
    try {
      const view = (await verify(readEffect(f, { assetId }))) as Preview;
      const token = view.url.split('/').at(-1)!;
      expect(resolveDesktopMedia(token)).not.toBeNull();
      f.call('assets.releasePreview', { previewId: view.previewId });
      expect(resolveDesktopMedia(token)).toBeNull();
    } finally {
      resetDesktopMediaGrants();
    }
  },
  'assets.releasePreview|revoke|desktop:call': async (verify) => {
    const f = fixture(),
      assetId = await image(f);
    bindDesktopMediaSession(f.sessionId);
    try {
      const { url, previewId } = await f.call<Promise<Preview>>('assets.preview', { assetId });
      const token = url.split('/').at(-1)!;
      expect(() =>
        callDesktopSession(f.sessionId, 'assets.releasePreview', { previewId }, undefined, 9),
      ).toThrow('expired');
      expect(resolveDesktopMedia(token)).not.toBeNull();
      expect(verify(readEffect(f, { previewId }))).toEqual({ released: true });
      expect(resolveDesktopMedia(token)).toBeNull();
    } finally {
      resetDesktopMediaGrants();
    }
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void | Promise<void>>;
