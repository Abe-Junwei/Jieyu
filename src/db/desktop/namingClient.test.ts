import { expect, it } from 'vitest';
import { createDesktopClient } from './client';
import { callDesktopSession } from './desktopCall';
import { fixture } from './historyCoverage.fixture';

it('recovers normalized preset edits by receipt after losing create and delete responses', async () => {
  const { sessionId, db } = fixture();
  const calls: string[] = [];
  const client = createDesktopClient({
    async desktopCall(session, method, args) {
      calls.push(method);
      const value = await callDesktopSession(session, method, args);
      if (method === 'naming.edit') throw Error('lost');
      return value;
    },
  });
  const created = await client.editNamingPreset(
    sessionId,
    { action: 'create', name: '  Cafe\u0301 ', prefix: 'WORDS', nextNumber: 1 },
    'preset-create',
  );
  expect(created).toMatchObject({ name: 'Café', prefix: 'words', nextNumber: 1 });
  expect(await client.listNamingPresets(sessionId)).toEqual([created]);
  expect(
    await client.editNamingPreset(
      sessionId,
      { action: 'delete', id: created!.id, expectedRevision: created!.revision },
      'preset-delete',
    ),
  ).toBeNull();
  expect(await client.listNamingPresets(sessionId)).toEqual([]);
  expect(calls).toEqual([
    'naming.edit',
    'units.inspectEdit',
    'naming.list',
    'naming.edit',
    'units.inspectEdit',
    'naming.list',
  ]);
  expect(
    db.prepare("SELECT count(*) AS n FROM edit_receipts WHERE kind='naming.edit'").get(),
  ).toEqual({ n: 2 });
});
it('rejects undeclared intent and disallows charging a reuse operation', () => {
  const { sessionId, db } = fixture();
  const request = (method: string, args: unknown) => callDesktopSession(sessionId, method, args);
  const before = db.prepare('SELECT total_changes() AS n').get();
  expect(() =>
    request('naming.edit', {
      action: 'create',
      operationId: 'x',
      name: 'A',
      prefix: 'A',
      nextNumber: 2,
      usedHigh: 0,
    }),
  ).toThrow();
  expect(() => request('naming.list', { projectId: 'other' })).toThrow();
  expect(() =>
    request('naming.preview', {
      candidateId: 'candidate',
      presetId: 'p',
      description: '',
      number: 5,
    }),
  ).toThrow();
  expect(() =>
    request('assets.import', {
      candidateId: 'candidate',
      operationId: 'op',
      choice: { kind: 'reuse', assetId: 'a', assetExpectedRevision: 1 },
      naming: { presetId: 'p', expectedRevision: 1, number: 5, description: '' },
    }),
  ).toThrow('naming requires new asset');
  expect(db.prepare('SELECT total_changes() AS n').get()).toEqual(before);
});
