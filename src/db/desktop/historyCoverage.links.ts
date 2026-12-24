import { expect, it } from 'vitest';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { fixture } from './historyCoverage.fixture';
import { candidate, image, png } from './historyCoverage.assets';
import { assetBytesHash } from './projectAssetFiles';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import type { AssetSnapshot } from './projectAssets';
import type { readHistorySummary } from './historyJump';

type Endpoint = 'edit' | 'undo' | 'redo' | 'jump';
type Fixture = ReturnType<typeof fixture>;
const target = (m: Fixture['a']) => ({ kind: 'manuscript', id: m.scope.slice(11) });
const host = 'entry';
function setup(f: Fixture, assetId: string) {
  const get = () => f.call<AssetSnapshot>('assets.get', { assetId });
  const input = () => ({ assetId, assetExpectedRevision: get().asset.metadata_revision });
  function link(id: string, kind = 'manuscript') {
    f.call('assets.link', { ...input(), target: { kind, id }, operationId: 'seed-' + id });
  }
  link(target(f.a).id);
  return { get, input, link };
}
function change(
  f: Fixture,
  input: { operationId: string },
  targets: string[],
  endpoint: Endpoint,
  note: string | null = null,
  participants = [f.a.scope],
  deleted = false,
) {
  const { projectScope: scopeId } = f;
  const scopes = [scopeId, ...participants];
  const assets = () =>
    [false, true].flatMap((deleted) =>
      f.call<AssetSnapshot['asset'][]>('assets.list', { query: 'Image', deleted }),
    );
  const read = () => {
    return assets().map((asset) => {
      const { links } = f.call<AssetSnapshot>('assets.get', { assetId: asset.id });
      return {
        name: asset.display_name,
        deleted: asset.deleted_at !== null,
        retained: asset.retain_until !== null,
        targets: links.map((l) => l.manuscript_id ?? l.lexeme_id).sort(),
        note: links.find((l) => l.lexeme_id === host)?.purpose_note ?? null,
      };
    });
  };
  const identities = () =>
    assets().map((asset) => ({
      id: asset.id,
      fileId: asset.file_id,
      links: f.call<AssetSnapshot>('assets.get', { assetId: asset.id }).links.map((l) => l.id),
    }));
  const capture = () => captureCoverage(f.db, read(), f.snapshot().histories);
  const before = capture(),
    original = identities();
  const value = [
    { name: 'Image', deleted, retained: deleted, targets: targets.slice().sort(), note },
  ];
  const effect = {
    db: f.db,
    sessionId: f.sessionId,
    input,
    capture,
    expected: { value, scopes, kind: 'projectAsset', operationId: input.operationId },
  };
  function replay(saved: AssetSnapshot) {
    const ids = identities();
    expect(ids).toEqual([
      { id: saved.asset.id, fileId: saved.asset.file_id, links: saved.links.map((l) => l.id) },
    ]);
    const bytes = () =>
      expect(readFileSync(join(f.folder, 'attachments/objects', assetBytesHash(png)))).toEqual(png);
    function check(after: boolean) {
      expect(read()).toEqual(after ? value : before.value);
      expect(identities()).toEqual(after ? ids : original);
      bytes();
    }
    function reopen(after: boolean) {
      f.reopen();
      expect(read()).toEqual(after ? value : before.value);
      expect(identities()).toEqual(after ? ids : original);
      if (after || original.length > 0) bytes();
    }
    check(true);
    if (endpoint === 'edit') return reopen(true);
    const frameId = f.state(scopeId).undo.at(-1)!.frameId;
    f.call('history.undo', f.request(participants[0] ?? scopeId, 'undo', 'undo'));
    check(false);
    if (endpoint === 'undo') return reopen(false);
    f.call('history.redo', f.request(scopeId, 'redo', 'redo'));
    check(true);
    if (endpoint === 'redo') return reopen(true);
    const jump = (id: string, operationId: string) => {
      const summary = f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', {
        scopeId,
      });
      return f.call('history.jump', {
        scopeId,
        epoch: summary.epoch,
        target: { kind: 'after', frameId: id },
        operationId,
        revisions: Object.fromEntries(scopes.map((s) => [s, f.state(s).revision])),
      });
    };
    const prior = before.histories[scopeId]!.undo.at(-1)!.frameId;
    f.call('units.setSkipProcessing', {
      unitId: f.c.unit.id,
      skip: true,
      operationId: 'unrelated',
    });
    const unrelated = f.state(f.c.scope);
    if (participants.length > 0) {
      f.call('units.setSkipProcessing', f.input);
      const blocked = capture();
      expect(jump(prior, 'blocked')).toMatchObject({ status: 'blocked', frameId });
      expect(capture().histories).toEqual(blocked.histories);
      check(true);
      f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-a'));
    }
    expect(jump(prior, 'back')).toMatchObject({ moved: 1 });
    check(false);
    expect(jump(frameId, 'forward')).toMatchObject({ moved: 1 });
    check(true);
    expect(f.state(f.c.scope)).toEqual(unrelated);
    reopen(true);
  }
  return { effect, replay, capture };
}

function publication(f: Fixture) {
  f.call('lexicon.saveEntry', { id: host, entry: { headword: 'Word', senses: [] } });
  return {
    lexemeId: host,
    displayName: 'Image',
    kind: 'image',
    mimeType: 'image/png',
    bytes: png,
    operationId: 'publish',
  };
}
function lifecycle(f: Fixture, assetId: string, operationId: string) {
  const { asset } = f.call<AssetSnapshot>('assets.get', { assetId });
  return {
    assetId,
    operationId,
    assetExpectedRevision: asset.metadata_revision,
    assetExpectedGeneration: asset.lifecycle_generation,
  };
}
export const coverageScenarios = {
  'attachments.publish|lexeme|desktop:call': (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      input = publication(f);
    const test = change(f, input, [host], endpoint, null, []);
    const saved = verify(test.effect) as { linkId: string; fileId: string };
    const after = test.capture();
    expect(f.call('attachments.publish', input)).toEqual(saved);
    expect(test.capture()).toEqual(after);
    expect(f.call('attachments.publish', { ...input, operationId: 'duplicate' })).toEqual(saved);
    expect(test.capture().histories).toEqual(after.histories);
    expect(f.call('attachments.list', { lexemeId: host })).toMatchObject([{ id: saved.linkId }]);
    const [asset] = f.call<AssetSnapshot['asset'][]>('assets.list', { query: 'Image' });
    expect(asset!.file_id).toBe(saved.fileId);
    test.replay(f.call<AssetSnapshot>('assets.get', { assetId: asset!.id }));
  },
  'attachments.removeLink|last|desktop:call': (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture();
    const { linkId, fileId } = f.call<{ linkId: string; fileId: string }>(
      'attachments.publish',
      publication(f),
    );
    const [row] = f.call<{ assetExpectedRevision: number; linkExpectedRevision: number }[]>(
      'attachments.list',
      { lexemeId: host },
    );
    const [asset] = f.call<AssetSnapshot['asset'][]>('assets.list', { query: 'Image' });
    const input = {
      linkId,
      assetExpectedRevision: row!.assetExpectedRevision,
      linkExpectedRevision: row!.linkExpectedRevision,
      operationId: 'remove',
    };
    const test = change(f, input, [], endpoint, null, []);
    expect(verify(test.effect)).toEqual({ fileId, state: 'ready' });
    const after = test.capture();
    expect(f.call('attachments.removeLink', input)).toEqual({ fileId, state: 'ready' });
    expect(test.capture()).toEqual(after);
    expect(f.call('attachments.list', { lexemeId: host })).toEqual([]);
    test.replay(f.call<AssetSnapshot>('assets.get', { assetId: asset!.id }));
  },
  'assets.delete|recycle|desktop:call': async (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      assetId = await image(f);
    const input = lifecycle(f, assetId, 'delete');
    const test = change(f, input, [], endpoint, null, [], true);
    const saved = verify(test.effect) as AssetSnapshot;
    expect(saved.asset.lifecycle_generation).toBeGreaterThan(input.assetExpectedGeneration);
    const after = test.capture();
    expect(f.call('assets.delete', input)).toEqual(saved);
    expect(test.capture()).toEqual(after);
    expect(f.call('assets.list', { query: 'Image' })).toEqual([]);
    test.replay(saved);
  },
  'assets.restore|recycle|desktop:call': async (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      assetId = await image(f);
    f.call('assets.delete', lifecycle(f, assetId, 'delete'));
    const input = lifecycle(f, assetId, 'restore');
    const test = change(f, input, [], endpoint, null, []);
    const saved = verify(test.effect) as AssetSnapshot;
    expect(saved.asset.lifecycle_generation).toBeGreaterThan(input.assetExpectedGeneration);
    const after = test.capture();
    expect(f.call('assets.restore', input)).toEqual(saved);
    expect(test.capture()).toEqual(after);
    expect(f.call('assets.list', { query: 'Image', deleted: true })).toEqual([]);
    test.replay(saved);
  },

  'assets.import|standalone|desktop:call': async (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture();
    const input = {
      candidateId: await candidate(f),
      operationId: 'new',
      choice: { kind: 'new', information: { displayName: 'Image' } },
      association: null,
    };
    const test = change(f, input, [], endpoint, null, []);
    const saved = verify(test.effect) as AssetSnapshot;
    const after = test.capture();
    expect(f.call('assets.import', input)).toEqual(saved);
    expect(test.capture()).toEqual(after);
    test.replay(saved);
  },
  'assets.import|capture-language|desktop:call': async (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture();
    const input = {
      candidateId: await candidate(f),
      operationId: 'capture-language',
      choice: {
        kind: 'new',
        information: { displayName: 'Image' },
        capture: { locationText: 'Village gate' },
      },
      association: null,
    };
    const test = change(f, input, [], endpoint, null, []);
    const saved = verify(test.effect) as AssetSnapshot;
    expect(saved.capture?.locationText).toBe('Village gate');
    expect(saved.languages).toEqual([
      { languageId: 'synthetic-fixture-language', orthographyId: null },
    ]);
    const after = test.capture();
    expect(f.call('assets.import', input)).toEqual(saved);
    expect(test.capture()).toEqual(after);
    test.replay(saved);
  },
  'assets.import|new-linked|desktop:call': async (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      a = target(f.a);
    const input = {
      candidateId: await candidate(f),
      operationId: 'new',
      choice: { kind: 'new', information: { displayName: 'Image' } },
      association: { target: a, information: {} },
    };
    const test = change(f, input, [a.id], endpoint);
    const saved = verify(test.effect) as AssetSnapshot;
    const after = test.capture();
    expect(f.call('assets.import', input)).toEqual(saved);
    expect(test.capture()).toEqual(after);
    test.replay(saved);
  },
  'assets.import|reuse-linked|desktop:call': async (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      assetId = await image(f),
      a = target(f.a);
    const { asset } = f.call<AssetSnapshot>('assets.get', { assetId });
    const input = {
      candidateId: await candidate(f),
      operationId: 'reuse',
      choice: { kind: 'reuse', assetId, assetExpectedRevision: asset.metadata_revision },
      association: { target: a, information: {} },
    };
    const test = change(f, input, [a.id], endpoint);
    const saved = verify(test.effect) as AssetSnapshot;
    expect(saved.asset.id).toBe(assetId);
    expect(saved.asset.file_id).toBe(asset.file_id);
    const after = test.capture();
    expect(f.call('assets.import', input)).toEqual(saved);
    expect(test.capture()).toEqual(after);
    test.replay(saved);
  },
  'assets.link|second|desktop:call': async (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      assetId = await image(f),
      s = setup(f, assetId);
    const input = { ...s.input(), target: target(f.b), operationId: 'second' };
    const test = change(f, input, [target(f.a).id, target(f.b).id], endpoint, null, [
      f.a.scope,
      f.b.scope,
    ]);
    const saved = verify(test.effect) as AssetSnapshot;
    const after = test.capture();
    expect(f.call('assets.link', input)).toEqual(saved);
    expect(test.capture()).toEqual(after);
    test.replay(saved);
  },
  'assets.unlink|shared|desktop:call': async (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      assetId = await image(f),
      s = setup(f, assetId);
    s.link(target(f.b).id);
    const row = s.get().links.find((l) => l.manuscript_id === target(f.b).id)!;
    const input = {
      ...s.input(),
      linkId: row.id,
      linkExpectedRevision: row.revision,
      operationId: 'unlink',
    };
    const test = change(f, input, [target(f.a).id], endpoint, null, [f.a.scope, f.b.scope]);
    const saved = verify(test.effect) as AssetSnapshot;
    const after = test.capture();
    expect(f.call('assets.unlink', input)).toEqual(saved);
    expect(test.capture()).toEqual(after);
    test.replay(saved);
  },
  'assets.linkPatch|purpose|desktop:call': async (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      assetId = await image(f),
      s = setup(f, assetId);
    f.call('lexicon.saveEntry', { id: host, entry: { headword: 'Word', senses: [] } });
    s.link(host, 'lexeme');
    const row = s.get().links.find((l) => l.lexeme_id === host)!;
    const input = {
      ...s.input(),
      linkId: row.id,
      linkExpectedRevision: row.revision,
      operationId: 'purpose',
      patch: { purposeNote: 'Context' },
    };
    const test = change(f, input, [target(f.a).id, host], endpoint, 'Context');
    const saved = verify(test.effect) as AssetSnapshot;
    const after = test.capture();
    expect(f.call('assets.linkPatch', input)).toEqual(saved);
    expect(test.capture()).toEqual(after);
    test.replay(saved);
  },
} satisfies Record<
  string,
  (verify: VerifyCoverageEffect, endpoint?: Endpoint) => void | Promise<void>
>;

it('reuses identical bytes without a new association or history step', async () => {
  const f = fixture(),
    assetId = await image(f);
  const get = () => f.call<AssetSnapshot>('assets.get', { assetId });
  const before = get(),
    history = f.snapshot().histories;
  const input = {
    candidateId: await candidate(f),
    operationId: 'reuse-only',
    choice: { kind: 'reuse', assetId, assetExpectedRevision: before.asset.metadata_revision },
  };
  expect(f.call('assets.import', input)).toEqual(before);
  expect(get()).toEqual(before);
  expect(f.snapshot().histories).toEqual(history);
});
