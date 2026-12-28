import { closeDesktopSession } from '../../db/desktop/projectSession';
import { type AssetSnapshot } from '../../db/desktop/projectAssets';
import { expect, it, vi } from 'vitest';
import Ajv from 'ajv';
import {
  writeFileSync,
  cpSync,
  renameSync,
  symlinkSync,
  readFileSync,
  realpathSync,
} from 'node:fs';
import { join } from 'node:path';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { getProjectIdentity } from '../../db/desktop/projectIdentity';
import { deleteManuscript } from '../../db/desktop/manuscripts';
import { saveDailyProjectBackup } from '../../db/desktop/dailyBackup';
import { projectBackupDir } from '../skeleton/userDataLayout';
import { RecentProjectsStore } from '../skeleton/recentProjects';
import { tryAcquireProjectLock, releaseProjectLock } from '../skeleton/projectLock';
import { runDesktopCli } from './runCli';

function setup() {
  const userData = realpathSync(tempFolder('device-private-'));
  const readMap = vi.fn(async (kind: string) =>
    kind === 'map.basemapSummary'
      ? { provider: 'xyz', host: 'private', key: 'secret' }
      : { provider: 'nominatim', endpoint: 'private' },
  );
  const env = { userData, readMap, version: '1', logs: '', systemLocale: 'en-US' };
  async function run(code: number, ...args: string[]) {
    const r = await runDesktopCli([...args, '--json'], env);
    expect(r.exitCode, r.stdout.slice(0, 100)).toBe(code);
    expect(r.stdout + r.stderr).not.toMatch(
      /private|secret|absolutePath|"location"|token|backupPaths|sentinel/,
    );
    return JSON.parse(r.stdout);
  }
  return { userData, run, readMap };
}
it('limits device reads to a provider type with explicit authority and no configuration or network access', async () => {
  const { run, readMap } = setup();
  for (const [id, provider] of [
    ['cli.basemapSummary', 'xyz'],
    ['cli.providerSummary', 'nominatim'],
  ] as const) {
    const spec = (await run(0, 'schema', id)).capability;
    await run(2, spec.command);
    await run(2, spec.command, '--device', '--device');
    await run(2, spec.command, '--device', '--project', 'private');
    expect(readMap).not.toHaveBeenCalled();
    const data = await run(0, spec.command, '--device');
    expect(new Ajv().compile(spec.outputSchema)(data)).toBe(true);
    expect(data.items).toEqual([{ provider }]);
    readMap.mockClear();
  }
});
it('checks each explicit registered path and identity before reading recent, recycle or backup rows', async () => {
  const { run, userData } = setup();
  const store = new RecentProjectsStore(userData);
  const entries = [];
  for (const label of ['alpha', 'beta', 'sentinel']) {
    const target = join(userData, label);
    const f = openConfiguredFixture(target);
    // Exercise distinct opening and canonical paths even outside Windows short TEMP paths.
    const folder = label === 'alpha' ? join(userData, 'alpha-alias') : target;
    if (folder !== target) symlinkSync(target, folder, 'junction');
    const projectId = getProjectIdentity(f.db)!.id;
    const m = f.manuscripts.create({ title: { und: 'private' } });
    deleteManuscript(f.db, m.id);
    saveDailyProjectBackup({
      db: f.db,
      folder,
      backupDir: projectBackupDir(userData, folder),
      now: new Date(2026, 11, 5),
    });
    const past = '2026-12-05T00:00:00.000Z';
    f.db
      .prepare(
        `INSERT INTO media (id, relpath, sha256, filename, duration, created_at, deleted_at, retain_until)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        'private-recording',
        'private/voice.wav',
        'a'.repeat(64),
        'private.wav',
        1,
        past,
        past,
        past,
      );
    f.close();
    const entry = {
      projectId,
      absolutePath: folder,
      lastOpenedAt: new Date().toISOString(),
      displayTitle: { und: 'private' },
    };
    // Mirror rememberCurrentProject: only the registry retains backup paths.
    await store.registry().remember(entry);
    await store.remember(entry);
    entries.push({ ...entry, id: m.id });
  }
  const a = entries[0]!,
    b = entries[1]!;
  const grants = [a, b].flatMap((e) => ['--project', e.absolutePath, '--project-id', e.projectId]);
  const raw = () => readFileSync(join(userData, 'preferences', 'recent-projects.json'));
  const before = raw();
  for (const id of ['cli.recentProjects', 'cli.recycle', 'cli.backups']) {
    const spec = (await run(0, 'schema', id)).capability;
    await run(2, spec.command);
    await run(2, spec.command, '--project', a.absolutePath);
    const result = await run(0, spec.command, ...grants);
    expect(new Ajv().compile(spec.outputSchema)(result)).toBe(true);
    expect(result.items.map((r: { projectId: string }) => r.projectId).sort()).toEqual(
      [a.projectId, b.projectId].sort(),
    );
    const row = result.items.find((r: { projectId: string }) => r.projectId === a.projectId);
    if (id === 'cli.recycle')
      expect(row.deleted).toMatchObject([
        { id: a.id, kind: 'manuscript' },
        { kind: 'recording', retainUntil: '2026-12-05T00:00:00.000Z' },
      ]);
    if (id === 'cli.backups')
      for (const item of result.items)
        expect(item).toMatchObject({ partial: false, backups: [{ backupType: 'daily' }] });
    if (id === 'cli.recentProjects') expect(result.items[0].projectId).toBe(b.projectId);
    const bad = await run(
      2,
      spec.command,
      '--project',
      a.absolutePath,
      '--project-id',
      b.projectId,
    );
    expect(bad).not.toHaveProperty('items');
  }
  expect(tryAcquireProjectLock(a.absolutePath).ok).toBe(true);
  try {
    const result = await run(0, 'center.recycle', ...grants);
    expect(result.items[0]).toEqual({ index: 0, status: 'busy' });
    expect(result.items[1].projectId).toBe(b.projectId);
  } finally {
    releaseProjectLock(a.absolutePath, 'temporary');
  }
  expect(raw().equals(before)).toBe(true);
});

it.each(['recent.list', 'center.recycle', 'center.backups'])(
  '%s binds the grant to the registered directory and accepts a single canonical alias',
  async (command) => {
    const { run, userData } = setup();
    const folder = join(userData, 'registered'),
      alias = join(userData, 'alias'),
      copy = join(userData, 'copy');
    const f = openConfiguredFixture(folder);
    const projectId = getProjectIdentity(f.db)!.id;
    f.close();
    await new RecentProjectsStore(userData).remember({
      projectId,
      absolutePath: folder,
      lastOpenedAt: new Date().toISOString(),
      displayTitle: { und: 'synthetic' },
    });
    cpSync(folder, copy, { recursive: true });
    const grant = (path: string) => ['--project', path, '--project-id', projectId];
    symlinkSync(folder, alias, 'junction');
    await run(2, command, ...grant(copy));
    await run(2, command, ...grant(alias), ...grant(folder));
    expect((await run(0, command, ...grant(alias))).items[0].status).toBe('ready');
    renameSync(folder, join(userData, 'original'));
    symlinkSync(copy, folder, 'junction');
    await run(2, command, ...grant(folder));
    await run(2, command, ...grant(join(userData, 'original')));
  },
);
it.each(['identity', 'consent', 'confidential-agreement'])(
  'omits recycled %s originals and aliases but retains ordinary assets',
  async (category) => {
    const { run, userData } = setup(),
      f = fixture();
    const projectId = getProjectIdentity(f.db)!.id;
    await new RecentProjectsStore(userData).remember({
      projectId,
      absolutePath: f.folder,
      lastOpenedAt: new Date().toISOString(),
      displayTitle: { und: 'sample' },
    });
    writeFileSync(join(f.folder, 'other.wav'), 'other');
    const now = new Date().toISOString();
    for (const id of ['protected', 'alias', 'ordinary']) {
      const mediaId =
        id === 'ordinary'
          ? f.call<{ id: string }>('media.create', {
              relpath: 'other.wav',
              duration: 1,
              sha256: 'b'.repeat(64),
            }).id
          : f.media.id;
      f.db
        .prepare(
          'INSERT INTO project_assets(id,media_id,display_name,created_at,updated_at) VALUES(?,?,?,?,?)',
        )
        .run(id, mediaId, id, now, now);
      if (id === 'protected')
        f.db.prepare('INSERT INTO asset_sensitivity VALUES(?,?)').run(id, category);
      const { asset } = f.call<AssetSnapshot>('assets.get', { assetId: id });
      f.call('assets.delete', {
        assetId: id,
        assetExpectedRevision: asset.metadata_revision,
        assetExpectedGeneration: asset.lifecycle_generation,
        operationId: 'delete-' + id,
      });
    }
    f.reopen();
    expect(f.call('assets.list', { deleted: true })).toHaveLength(3);
    closeDesktopSession(f.sessionId);
    const result = await run(
      0,
      'center.recycle',
      '--project',
      realpathSync(f.folder),
      '--project-id',
      projectId,
    );
    expect(result.items[0].deleted).toMatchObject([{ id: 'ordinary', kind: 'asset' }]);
  },
);
