import { createManuscript } from './manuscripts';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { callDesktopSession } from './desktopCall';
import { openProject } from './openProject';
import { createConfiguredProject } from './projectCreation';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';

vi.mock('./schema', async (importOriginal) => {
  const base = await importOriginal<typeof import('./schema')>();
  const { identifierSchema } = await import('../../test/identifierSchema');
  return { ...base, DESKTOP_PROJECT_SCHEMA_SQL: identifierSchema(base.DESKTOP_PROJECT_SCHEMA_SQL) };
});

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
      shortCode: 'MiX4',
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
      outcome: { status: 'committed', numbers: ['MiX4_res_0001'] },
    },
  ]);
  const ticket = results[0]!.ticket;
  const { db } = requireDesktopSession(sessionId);
  expect(db.prepare("SELECT high_water FROM identifier_counters WHERE kind='res'").get()).toEqual({
    high_water: 1,
  });
  const inspect = (value: ImportTicket) =>
    callDesktopSession(
      sessionId,
      'imports.reconcile',
      { action: 'inspect', ticket: value },
      undefined,
      22,
    );
  expect(inspect({ ...ticket, fingerprint: '0'.repeat(64) })).toEqual({ status: 'conflict' });
  expect(inspect({ ...ticket, operationId: 'missing' })).toEqual({ status: 'pending' });
  expect(inspect({ ...ticket, projectId: 'other' })).toEqual({ status: 'pending' });
  closeDesktopSession(sessionId);
  const backup = join(f.root, 'copy');
  createArchive(backup);
  copyFileSync(join(f.folder, 'project.sqlite'), join(backup, 'project.sqlite'));
  const copy = openDesktopSession(backup, [backup]);
  expect((await next.reconcilePendingImports(copy.sessionId))[0]?.outcome).toEqual({
    status: 'pending',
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
      redo ? { status: 'committed', numbers: ['MiX4_res_0001'] } : { status: 'unavailable' },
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
    numbers: ['MiX4_res_0001'],
  });
  expect(
    requireDesktopSession(sessionId).db.prepare('SELECT id,serial FROM project_assets').all(),
  ).toEqual([{ id: asset.id, serial: 1 }]);
  expect(f.writes()).toBe(2);
});
