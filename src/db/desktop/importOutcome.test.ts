import { createManuscript } from './manuscripts';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { callDesktopSession } from './desktopCall';
import { openProject } from './openProject';
import { createConfiguredProject } from './projectCreation';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';

const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function createArchive(folder: string) {
  const project = openProject(folder);
  try {
    return createConfiguredProject(project.db, {
      operationId: 'create',
      projectId: 'p',
      authorizedTarget: folder,
      title: { und: 'Archive' },
      objectLanguages: [{ languageId: 'a' }],
      workingLanguages: [{ languageId: 'b' }],
      newLanguages: ['a', 'b'].map((draftId) => ({
        draftId,
        definition: { name: { und: draftId }, sourceType: 'user-custom' },
      })),
    });
  } finally {
    project.close();
  }
}

import { desktopSessionEpoch } from './projectSession';
import { prepareAssetCandidate } from './projectAssetCandidates';
import { createDesktopClient, EDIT_OUTCOME_UNKNOWN } from './client';
import { copyFileSync } from 'node:fs';
import type { ImportTicket } from './importOutcome';
async function setup() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'check-import-')));
  roots.push(root);
  const folder = join(root, 'archive');
  createArchive(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  const source = join(root, 'private.txt');
  writeFileSync(source, 'Synthetic text');
  const scope = { sessionId, ownerId: 11, epoch: desktopSessionEpoch(), folder };
  const candidateId = await prepareAssetCandidate(
    scope,
    source,
    () => true,
    async () => ({ status: 'unavailable' }),
  );
  const payload = {
    candidateId,
    choice: {
      kind: 'new' as const,
      information: {
        displayName: 'private.txt',
        description: null,
        sourceText: null,
        licenseText: null,
        accessText: null,
      },
    },
    association: null,
  };
  const data = new Map<string, string>();
  const store = {
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
  let writes = 0;
  const client = (owner: number, lose = false) =>
    createDesktopClient(
      {
        async desktopCall(id, method, input) {
          if (lose && method === 'units.inspectEdit') throw Error('disconnected');
          const result: unknown = callDesktopSession(id, method, input, undefined, owner);
          if (method === 'assets.import' || method === 'assets.reconnect') {
            writes++;
            if (lose) throw Error('lost reply');
          }
          return result;
        },
      },
      { pendingImports: store },
    );
  return { root, folder, sessionId, payload, client, store, data, writes: () => writes };
}
it('closes the session after a lost reply, checks in another owner without a second import', async () => {
  const f = await setup();
  const save = () => f.client(11, true).importProjectAsset(f.sessionId, f.payload, 'lost');
  await expect(save()).rejects.toThrow(EDIT_OUTCOME_UNKNOWN);
  const persisted = JSON.stringify([...f.data]);
  expect(persisted).not.toContain(f.payload.candidateId);
  expect(persisted).not.toContain('private');
  expect(f.store.length).toBe(1);
  await expect(save()).rejects.toThrow(EDIT_OUTCOME_UNKNOWN);
  closeDesktopSession(f.sessionId);
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  const next = f.client(22);
  const results = await next.reconcilePendingImports(sessionId);
  expect(results).toEqual([
    {
      ticket: expect.objectContaining({ operationId: 'lost' }),
      outcome: {
        status: 'committed',
        items: [{ kind: 'asset', id: expect.any(String), name: 'private.txt' }],
      },
    },
  ]);
  const ticket = results[0]!.ticket;
  const { db } = requireDesktopSession(sessionId);
  expect(db.prepare('SELECT id FROM project_assets').all()).toHaveLength(1);
  const inspect = (value: ImportTicket) =>
    callDesktopSession(
      sessionId,
      'imports.reconcile',
      { action: 'inspect', ticket: value },
      undefined,
      22,
    );
  expect(inspect({ ...ticket, fingerprint: '0'.repeat(64) })).toEqual({ status: 'conflict' });
  expect(inspect({ ...ticket, operationId: 'missing' })).toEqual({ status: 'not-found' });
  expect(inspect({ ...ticket, projectId: 'other' })).toEqual({ status: 'wrong-library' });
  closeDesktopSession(sessionId);
  const backup = join(f.root, 'copy');
  createArchive(backup);
  copyFileSync(join(f.folder, 'project.sqlite'), join(backup, 'project.sqlite'));
  const copy = openDesktopSession(backup, [backup]);
  expect((await next.reconcilePendingImports(copy.sessionId))[0]?.outcome).toEqual({
    status: 'wrong-library',
  });
  closeDesktopSession(copy.sessionId);
  const again = openDesktopSession(f.folder, [f.folder]);
  const original = requireDesktopSession(again.sessionId).db;
  original
    .prepare("UPDATE edit_receipts SET digest=?,result_json='null' WHERE operation_id='lost'")
    .run('0'.repeat(64));
  expect((await next.reconcilePendingImports(again.sessionId))[0]?.outcome).toEqual({
    status: 'unavailable',
  });
  expect(f.writes()).toBe(1);
  next.acknowledgeImportOutcome(ticket);
  expect(f.store.length).toBe(0);
});
it('blocks a write when the ticket cannot be saved and clears it on confirmed success', async () => {
  const f = await setup();
  const save = () => f.client(11).importProjectAsset(f.sessionId, f.payload, 'confirmed');
  const persist = f.store.setItem;
  f.store.setItem = () => {
    throw Error('storage full');
  };
  await expect(save()).rejects.toThrow('storage full');
  expect(f.writes()).toBe(0);
  f.store.setItem = persist;
  await save();
  expect(f.writes()).toBe(1);
  expect(f.store.length).toBe(0);
});
import { historyState } from './sessionHistory';
it.each([false, true])(
  'checks the applied link on reuse across undo and redo (redo=%s)',
  async (redo) => {
    const f = await setup();
    const asset = (await f.client(11).importProjectAsset(f.sessionId, f.payload, 'initial')).asset;
    const scope = {
      sessionId: f.sessionId,
      ownerId: 11,
      epoch: desktopSessionEpoch(),
      folder: f.folder,
    };
    const candidateId = await prepareAssetCandidate(
      scope,
      join(f.root, 'private.txt'),
      () => true,
      async () => ({ status: 'unavailable' }),
    );
    const doc = createManuscript(requireDesktopSession(f.sessionId).db, {
      title: { und: 'sample' },
    });
    const input = {
      candidateId,
      choice: {
        kind: 'reuse' as const,
        assetId: asset.id,
        assetExpectedRevision: asset.metadata_revision,
      },
      association: {
        target: { kind: 'manuscript' as const, id: doc.id },
        information: { purposeNote: null, additionalRestriction: null },
      },
    };
    await expect(
      f.client(11, true).importProjectAsset(f.sessionId, input, 'reuse'),
    ).rejects.toThrow(EDIT_OUTCOME_UNKNOWN);
    const scopeId = 'project/p';
    for (const direction of (redo ? ['undo', 'redo'] : ['undo']) as ('undo' | 'redo')[]) {
      const frame = historyState(f.sessionId, scopeId)[direction].at(-1)!;
      callDesktopSession(
        f.sessionId,
        'history.' + direction,
        {
          scopeId,
          frameId: frame.frameId,
          operationId: direction,
          revisions: Object.fromEntries(
            frame.scopeIds.map((id) => [id, historyState(f.sessionId, id).revision]),
          ),
        },
        undefined,
        11,
      );
    }
    closeDesktopSession(f.sessionId);
    const { sessionId } = openDesktopSession(f.folder, [f.folder]);
    const { db } = requireDesktopSession(sessionId);
    expect(db.prepare('SELECT id FROM project_assets').all()).toEqual([{ id: asset.id }]);
    expect(db.prepare('SELECT id FROM project_asset_links').all()).toHaveLength(redo ? 1 : 0);
    expect((await f.client(22).reconcilePendingImports(sessionId))[0]?.outcome).toEqual(
      redo
        ? {
            status: 'committed',
            items: [{ kind: 'asset', id: expect.any(String), name: 'private.txt' }],
          }
        : { status: 'unavailable' },
    );
  },
);
it('isolates corrupt tickets and clears only the original on manual confirmation', async () => {
  const f = await setup();
  await expect(
    f.client(11, true).importProjectAsset(f.sessionId, f.payload, 'manual'),
  ).rejects.toThrow(EDIT_OUTCOME_UNKNOWN);
  const [key] = f.data.keys();
  f.data.set(key!.replace('manual', 'bad'), JSON.stringify({ projectId: 'p', operationId: 'bad' }));
  const next = f.client(11);
  expect(await next.reconcilePendingImports(f.sessionId)).toHaveLength(1);
  expect(
    await next.inspectAssetEdit(f.sessionId, {
      kind: 'assets.import',
      payload: f.payload,
      operationId: 'manual',
    }),
  ).toMatchObject({ status: 'committed' });
  expect(f.data.has(key!)).toBe(false);
  expect(f.store.length).toBe(1);
});
it('checks a reconnect after the candidate expires without registering a new asset', async () => {
  const f = await setup();
  const asset = (await f.client(11).importProjectAsset(f.sessionId, f.payload, 'initial')).asset;
  const scope = {
    sessionId: f.sessionId,
    ownerId: 11,
    epoch: desktopSessionEpoch(),
    folder: f.folder,
  };
  const candidateId = await prepareAssetCandidate(
    scope,
    join(f.root, 'private.txt'),
    () => true,
    async () => ({ status: 'unavailable' }),
  );
  await expect(
    f
      .client(11, true)
      .reconnectProjectAsset(
        f.sessionId,
        { assetId: asset.id, candidateId, assetExpectedRevision: asset.metadata_revision },
        'repair',
      ),
  ).rejects.toThrow(EDIT_OUTCOME_UNKNOWN);
  closeDesktopSession(f.sessionId);
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  const next = f.client(22);
  expect((await next.reconcilePendingImports(sessionId))[0]?.outcome).toEqual({
    status: 'committed',
    items: [{ kind: 'asset', id: expect.any(String), name: 'private.txt' }],
  });
  expect(
    requireDesktopSession(sessionId).db.prepare('SELECT id FROM project_assets').all(),
  ).toEqual([{ id: asset.id }]);
  expect(f.writes()).toBe(2);
});

function formClient(f: Awaited<ReturnType<typeof setup>>) {
  const methods: string[] = [];
  const client = createDesktopClient(
    {
      async desktopCall(sessionId, method, args) {
        methods.push(method);
        const value: unknown = callDesktopSession(sessionId, method, args, undefined, 11);
        if (method === 'assets.import') {
          const { asset } = value as import('./projectAssets').AssetSnapshot;
          await f.client(11).patchProjectAsset(sessionId, {
            assetId: asset.id,
            assetExpectedRevision: asset.metadata_revision,
            assetExpectedGeneration: asset.lifecycle_generation,
            patch: { displayName: 'renamed.txt' },
          });
          throw Error('lost reply');
        }
        return value;
      },
    },
    { pendingImports: f.store, reconcileAssetImports: true },
  );
  return { methods, client };
}

it.each(['original', 'preset', 'reuse'])(
  'reconciles a lost %s import by current name without returning the stored snapshot',
  async (mode) => {
    const f = await setup();
    const { client, methods } = formClient(f);
    const { sessionId, payload } = f;
    const input: Omit<import('./projectAssetImport').AssetImport, 'operationId'> = {
      ...payload,
      naming: { mode: 'original' },
    };
    if (mode === 'preset') {
      const preset = await client.editNamingPreset(sessionId, {
        action: 'create',
        name: 'Words',
        prefix: 'w',
        nextNumber: 1,
      });
      const { displayName, ...naming } = await client.previewPresetImport(sessionId, {
        candidateId: payload.candidateId,
        presetId: preset!.id,
        description: '',
      });
      input.naming = naming;
      payload.choice.information.displayName = displayName;
    } else if (mode === 'reuse') {
      const { asset } = await f.client(11).importProjectAsset(sessionId, payload, 'first');
      input.candidateId = await prepareAssetCandidate(
        { sessionId, ownerId: 11, epoch: desktopSessionEpoch(), folder: f.folder },
        join(f.root, 'private.txt'),
        () => true,
      );
      input.choice = {
        kind: 'reuse',
        assetId: asset.id,
        assetExpectedRevision: asset.metadata_revision,
      };
      delete input.naming;
    }
    await expect(client.importProjectAsset(sessionId, input, 'lost')).rejects.toThrow(
      EDIT_OUTCOME_UNKNOWN,
    );
    expect(methods).not.toContain('units.inspectEdit');
    expect(methods.filter((m) => m === 'assets.import')).toHaveLength(1);
    expect(f.store.length).toBe(1);
    closeDesktopSession(sessionId);
    const next = openDesktopSession(f.folder, [f.folder]);
    const current = f.client(22);
    const results = await current.reconcilePendingImports(next.sessionId);
    expect(results).toEqual([
      {
        ticket: expect.objectContaining({ operationId: 'lost' }),
        outcome: {
          status: 'committed',
          items: [{ kind: 'asset', id: expect.any(String), name: 'renamed.txt' }],
        },
      },
    ]);
    expect(
      requireDesktopSession(next.sessionId)
        .db.prepare('SELECT display_name FROM project_assets')
        .all(),
    ).toEqual([{ display_name: 'renamed.txt' }]);
    if (mode === 'preset')
      expect(await current.listNamingPresets(next.sessionId)).toMatchObject([
        { nextNumber: 2, usedHigh: 1 },
      ]);
    current.acknowledgeImportOutcome(results[0]!.ticket);
    expect(f.store.length).toBe(0);
  },
);

it('returns a rejected suggestion to the form without a ticket or retry', async () => {
  const f = await setup();
  const { client, methods } = formClient(f);
  f.payload.choice.information.displayName = 'stale.txt';
  await expect(
    client.importProjectAsset(f.sessionId, { ...f.payload, naming: { mode: 'original' } }, 'stale'),
  ).rejects.toThrow('naming preview stale');
  expect(f.store.length).toBe(0);
  expect(methods.filter((m) => m === 'assets.import')).toHaveLength(1);
  expect(
    requireDesktopSession(f.sessionId).db.prepare('SELECT id FROM project_assets').all(),
  ).toEqual([]);
});
