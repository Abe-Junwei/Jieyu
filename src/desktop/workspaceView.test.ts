import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, expect, it } from 'vitest';
import { WorkspaceViewStore } from './workspaceView';
import { tryAcquireProjectLock, releaseProjectLock } from './skeleton/projectLock';
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-workspace-view-'));
  roots.push(root);
  return {
    root,
    file: join(root, 'preferences', 'workspace-view.json'),
    store: new WorkspaceViewStore(root),
  };
}
it('defaults to cards and reads the last serialized choice after reopening the store', async () => {
  const f = fixture();
  expect(await f.store.read()).toEqual({ view: 'cards', available: true });
  const results = await Promise.all(['list', 'cards', 'list'].map((view) => f.store.write(view)));
  expect(results.every((result) => result.available)).toBe(true);
  expect(await new WorkspaceViewStore(f.root).read()).toEqual({ view: 'list', available: true });
  expect(JSON.parse(readFileSync(f.file, 'utf8'))).toEqual({
    schemaVersion: 1,
    projectContentView: 'list',
  });
  if (process.platform !== 'win32') expect(statSync(f.file).mode & 0o777).toBe(0o600);
});
it('keeps corrupt, unknown-version and wrong-type originals intact on read and write', async () => {
  const f = fixture();
  await f.store.write('list');
  for (const content of [
    '{broken',
    '{"schemaVersion":2,"projectContentView":"list"}',
    '{"schemaVersion":1,"projectContentView":["cards"]}',
  ]) {
    writeFileSync(f.file, content);
    expect(await f.store.read()).toEqual({ view: 'cards', available: false });
    expect((await f.store.write('cards')).available).toBe(false);
    expect(readFileSync(f.file, 'utf8')).toBe(content);
  }
});
it('rejects invalid choices and does not overwrite during another preference writer lease', async () => {
  const f = fixture();
  await f.store.write('list');
  const bytes = readFileSync(f.file);
  expect((await f.store.write('table')).available).toBe(false);
  const folder = join(f.root, 'preferences');
  expect(tryAcquireProjectLock(folder)).toEqual({ ok: true });
  try {
    expect((await f.store.write('cards')).available).toBe(false);
  } finally {
    releaseProjectLock(folder);
  }
  expect(readFileSync(f.file)).toEqual(bytes);
});
