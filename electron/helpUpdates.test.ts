// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
let userData = '';
vi.mock('electron', () => ({
  app: { getPath: () => userData },
  BrowserWindow: { getAllWindows: () => [] },
}));
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
});
it('writes an initial baseline, confirms an upgrade, and reads it back in a fresh module', async () => {
  vi.resetModules();
  const root = mkdtempSync(path.join(tmpdir(), 'jieyu-update-pref-'));
  roots.push(root);
  userData = path.join(root, 'user');
  const file = path.join(root, 'updates.json');
  writeFileSync(file, JSON.stringify({ schema: 1, batches: [] }));
  const host = await import('./helpUpdates');
  expect((await host.getHelpUpdates(root)).unreadIds).toEqual([]);
  const catalog = {
    schema: 1,
    batches: [
      {
        id: 'new-batch',
        sequence: 1,
        version: '1.1.0',
        date: '2026-11-29',
        changes: [
          {
            id: 'new-change',
            kind: 'tutorial',
            title: 'New',
            summary: 'Open',
            articleId: 'getting-started',
            url: '/getting-started.html#import',
            featureId: 'quick-start-guide',
          },
        ],
      },
    ],
  };
  writeFileSync(file, JSON.stringify(catalog));
  expect((await host.getHelpUpdates(root)).unreadIds).toEqual(['new-change']);
  await host.acknowledgeHelpUpdates(root, ['new-change'], []);
  expect(
    JSON.parse(readFileSync(path.join(userData, 'help-updates.json'), 'utf8')).viewedIds,
  ).toEqual(['new-change']);
  vi.resetModules();
  const reopened = await import('./helpUpdates');
  expect(await reopened.getHelpUpdates(root)).toEqual({
    unreadIds: [],
    newFeatureIds: ['quick-start-guide'],
    persistenceFailed: false,
  });
  await reopened.acknowledgeHelpUpdates(root, [], ['quick-start-guide']);
  expect((await reopened.getHelpUpdates(root)).newFeatureIds).toEqual([]);
});
it('rebases corrupt preferences and reports failed persistence without breaking the guide', async () => {
  vi.resetModules();
  const root = mkdtempSync(path.join(tmpdir(), 'jieyu-update-pref-'));
  roots.push(root);
  userData = path.join(root, 'user');
  mkdirSync(userData);
  writeFileSync(path.join(userData, 'help-updates.json'), '{broken');
  writeFileSync(path.join(root, 'updates.json'), JSON.stringify({ schema: 1, batches: [] }));
  mkdirSync(path.join(userData, 'help-updates.json.tmp'));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const host = await import('./helpUpdates');
  expect(await host.getHelpUpdates(root)).toEqual({
    unreadIds: [],
    newFeatureIds: [],
    persistenceFailed: true,
  });
});
