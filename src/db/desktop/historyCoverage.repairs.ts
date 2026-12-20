import { expect, vi } from 'vitest';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from './historyCoverage.fixture';
import { candidate, image, png } from './historyCoverage.assets';
import { assetBytesHash } from './projectAssetFiles';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import type { AssetSnapshot } from './projectAssets';

type Fixture = ReturnType<typeof fixture>;
function renameHistory(f: Fixture, assetId: string) {
  const scope = f.projectScope;
  const get = () => f.call<AssetSnapshot>('assets.get', { assetId }).asset;
  for (const displayName of ['First', 'Second'])
    f.call('assets.patch', {
      assetId,
      assetExpectedRevision: get().metadata_revision,
      assetExpectedGeneration: get().lifecycle_generation,
      operationId: displayName,
      patch: { displayName },
    });
  f.call('history.undo', f.request(scope, 'undo', 'seed'));
  return (check: () => void) => {
    for (const [direction, name] of [
      ['redo', 'Second'],
      ['undo', 'First'],
      ['undo', 'Image'],
      ['redo', 'First'],
    ] as const) {
      f.call('history.' + direction, f.request(scope, direction, direction + name));
      expect(get().display_name).toBe(name);
      check();
    }
    f.reopen();
    expect(get().display_name).toBe('First');
    check();
  };
}
function effect<T>(f: Fixture, input: unknown, read: () => T, value: T) {
  return {
    db: f.db,
    sessionId: f.sessionId,
    input,
    capture: () => captureCoverage(f.db, read(), f.snapshot().histories),
    expected: { value, scopes: [], kind: 'preserve', operationId: '' },
  };
}

export const coverageScenarios = {
  'assets.reconnect|identical|desktop:call': async (verify) => {
    const f = fixture(),
      assetId = await image(f);
    const replay = renameHistory(f, assetId);
    const get = () => f.call<AssetSnapshot>('assets.get', { assetId });
    const prior = get();
    const path = join(f.folder, 'attachments/objects', assetBytesHash(png));
    unlinkSync(path);
    const read = () => (existsSync(path) ? assetBytesHash(readFileSync(path)) : null);
    expect(read()).toBeNull();
    const input = {
      assetId,
      assetExpectedRevision: prior.asset.metadata_revision,
      operationId: 'repair',
      candidateId: await candidate(f),
    };
    const result = verify(effect(f, input, read, assetBytesHash(png)));
    expect(result).toEqual({ assetId, status: 'ready' });
    expect(get()).toEqual(prior);
    const saved = f.snapshot();
    expect(f.call('assets.reconnect', input)).toEqual(result);
    expect(f.snapshot()).toEqual(saved);
    replay(() => {
      expect(get().asset.file_id).toBe(prior.asset.file_id);
      expect(readFileSync(path)).toEqual(png);
    });
  },
  'assets.reminder|acknowledge|desktop:call': async (verify) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.UTC(2026, 0, 1));
    const f = fixture(),
      assetId = await image(f);
    const get = () => f.call<AssetSnapshot>('assets.get', { assetId }).asset;
    const request = (operationId: string) => ({
      assetId,
      assetExpectedRevision: get().metadata_revision,
      assetExpectedGeneration: get().lifecycle_generation,
      operationId,
    });
    const removed = f.call<AssetSnapshot>('assets.delete', request('delete')).asset;
    const other = await candidate(f);
    const { asset } = f.call<AssetSnapshot>('assets.import', {
      operationId: 'other',
      candidateId: other,
      choice: { kind: 'new', information: { displayName: 'Image' } },
    });
    const replay = renameHistory(f, asset.id);
    vi.setSystemTime(Date.UTC(2026, 0, 30));
    const input = request('ack');
    const stamp = new Date().toISOString();
    const read = () => get().reminder_shown_at;
    expect(read()).toBeNull();
    const result = verify(effect(f, input, read, stamp));
    const saved = f.snapshot();
    expect(f.call('assets.reminder', input)).toEqual(result);
    expect(f.snapshot()).toEqual(saved);
    vi.setSystemTime(Date.UTC(2026, 0, 31));
    f.call('assets.reminder', request('again'));
    replay(() => expect(get()).toEqual({ ...removed, reminder_shown_at: stamp }));
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => Promise<void>>;
