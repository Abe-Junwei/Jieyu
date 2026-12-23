import { createDesktopClient } from './client';
import { withHistoryTransaction } from './sessionHistory';
import { reserveMaterialNumber } from './projectIdentifiers';
import { expect, it } from 'vitest';
import { shortCodeFixture } from './historyCoverage.shortCode';
import { callDesktopSession } from './desktopCall';
import { openDesktopSession } from './projectSession';
import { tempFolder } from './historyCoverage.fixture';

it('requires the matching project, valid code and current revision, and commits the receipt atomically', () => {
  const f = shortCodeFixture();
  const before = f.read();
  for (const patch of [
    { shortCode: 'Fn' },
    { shortCode: ' a' },
    { expectedMetadataRevision: 1 },
    { expectedMetadataRevision: 0.5 },
    { projectId: 'other' },
    { operationId: '' },
    { unknown: true },
  ]) {
    expect(() => f.set(patch)).toThrow();
  }
  f.db.exec(
    "CREATE TEMP TRIGGER stop BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'lost receipt'); END",
  );
  expect(() => f.set()).toThrow('lost receipt');
  f.db.exec('DROP TRIGGER stop');
  expect(f.read()).toEqual(before);
  expect(f.book().undo).toEqual([]);
  const result = f.set();
  expect(result).toEqual({ projectId: 'p', shortCode: 'fN4', revision: 1 });
  expect(
    f.call('units.inspectEdit', {
      kind: 'projectShortCode',
      operationId: f.input.operationId,
      payload: f.input,
    }),
  ).toEqual({ status: 'committed', result });
  expect(() => f.set({ shortCode: 'XX' })).toThrow('operation id conflict');
  expect(() => f.set({ operationId: 'stale', shortCode: 'XX' })).toThrow();
  const summary = JSON.stringify(f.summary().rows);
  expect(summary).not.toContain('fN4');
  expect(summary).not.toContain('Fn');
});

it('expires only short code steps on the first successful manuscript creation, preserving earlier metadata and the new manuscript scope', () => {
  const f = shortCodeFixture();
  const { objectLanguages, workingLanguages } = f.read();
  f.call('project.metadata.update', {
    id: 'p',
    expectedRevision: 0,
    operationId: 'rename',
    patch: { title: 'Changed', objectLanguages, workingLanguages, newLanguages: [] },
  });
  f.set({ expectedMetadataRevision: 1 });
  f.set({ expectedMetadataRevision: 2, operationId: 'case', shortCode: 'FN4' });
  const create = () =>
    f.call('manuscripts.createText', { title: { und: 'Example' }, operationId: 'first' }) as {
      id: string;
    };
  const prior = f.book();
  f.db.exec(
    "CREATE TEMP TRIGGER stop BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'lost receipt'); END",
  );
  expect(create).toThrow('lost receipt');
  f.db.exec('DROP TRIGGER stop');
  expect(f.book()).toEqual(prior);
  expect(f.read().numberState?.locked).toBe(false);
  const { id } = create();
  expect(f.book().undo.map((frame) => frame.operationIds)).toEqual([['rename']]);
  expect(f.read().numberState).toEqual({ shortCode: 'FN4', locked: true });
  expect(() =>
    f.set({ expectedMetadataRevision: 3, operationId: 'locked', shortCode: 'New' }),
  ).toThrow();
  f.move('undo', 'undo-first', `manuscript/${id}`);
  f.move('undo', 'undo-rename');
  expect(f.read()).toMatchObject({
    title: { und: 'Field notes' },
    numberState: { shortCode: 'FN4', locked: true },
  });
  f.move('redo', 'redo-rename');
  f.move('redo', 'redo-first', `manuscript/${id}`);
  f.reopen();
  expect(f.read()).toMatchObject({
    title: { und: 'Changed' },
    numberState: { shortCode: 'FN4', locked: true },
  });
});

it('discards a pending redo on first allocation and refuses new edits after reopening', () => {
  const f = shortCodeFixture();
  f.set();
  f.move('undo', 'undo');
  expect(f.book().redo).toHaveLength(1);
  f.call('manuscripts.createText', { title: { und: 'Example' }, operationId: 'first' });
  expect(f.book().redo).toEqual([]);
  f.reopen();
  expect(f.read().numberState).toEqual({ shortCode: 'Fn', locked: true });
  expect(() => f.set({ operationId: 'again', expectedMetadataRevision: 2 })).toThrow();
});

it('keeps format 53 unchanged', () => {
  const folder = tempFolder('jieyu-code53-');
  const { sessionId } = openDesktopSession(folder, [folder]);
  const { id } = callDesktopSession(sessionId, 'project.get', {}) as { id: string };
  expect(callDesktopSession(sessionId, 'project.metadata.get', { id })).not.toHaveProperty(
    'numberState',
  );
  expect(() =>
    callDesktopSession(sessionId, 'project.updateShortCode', {
      projectId: id,
      expectedMetadataRevision: 0,
      operationId: 'x',
      shortCode: 'X',
    }),
  ).toThrow('numbering unavailable');
});

it('keeps short code history when an inner asset allocation rolls back but its caller commits', () => {
  const f = shortCodeFixture();
  f.set();
  const before = f.book();
  withHistoryTransaction(f.db, () => {
    const fail = f.db.transaction(() => {
      reserveMaterialNumber(f.db, 'img');
      throw Error('asset not registered');
    });
    expect(fail).toThrow('asset not registered');
  });
  expect(f.book()).toEqual(before);
  f.move('undo', 'recover-code');
  expect(f.read().numberState).toEqual({ shortCode: 'Fn', locked: false });
});

it('reconciles a missing short code reply through the client without a second write', async () => {
  const f = shortCodeFixture();
  const methods: string[] = [];
  const client = createDesktopClient({
    desktopCall(id, method, args) {
      methods.push(method);
      const result = callDesktopSession(id, method, args);
      if (method === 'project.updateShortCode') return Promise.reject(Error('disconnected'));
      return Promise.resolve(result);
    },
  });
  const { operationId, ...request } = f.input;
  expect(await client.updateProjectShortCode(f.sessionId, request, operationId)).toEqual({
    projectId: 'p',
    shortCode: 'fN4',
    revision: 1,
  });
  expect(methods).toEqual(['project.updateShortCode', 'units.inspectEdit']);
  f.reopen();
  expect(f.read()).toMatchObject({ revision: 1, numberState: { shortCode: 'fN4' } });
});
