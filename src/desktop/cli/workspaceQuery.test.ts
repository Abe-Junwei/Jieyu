import { expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import { fixture } from '../../db/desktop/historyCoverage.fixture';
import { assetBytesHash } from '../../db/desktop/projectAssetFiles';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { runCli } from './runCli';

function run(code: number, ...args: string[]) {
  const r = runCli([...args, '--json'], {
    userData: 'unused',
    logs: '',
    version: '1',
    systemLocale: 'en-US',
  });
  expect(r.exitCode, r.stdout).toBe(code);
  return JSON.parse(r.stdout);
}
it('matches stored lane locks and frame constraints after close without crossing manuscripts', () => {
  const f = fixture(),
    manuscriptId = f.a.scope.slice(11),
    { layerId, id: unitId } = f.a.unit;
  const speakerId = f.call<{ id: string }>('speakers.create', {
    name: 'Private',
    operationId: crypto.randomUUID(),
  }).id;
  f.call('layers.replaceLaneLocks', { layerId, locks: [{ speakerId, laneIndex: 0 }] });
  const expected = f.call('layers.listLaneLocks', { manuscriptId });
  const edges = f.call('units.previewFrameEdges', { unitId, time: 500 });
  const scope = [f.folder, '--manuscript', manuscriptId];
  const command = 'layers.listLaneLocks';
  closeDesktopSession(f.sessionId);
  const bytes = () => readFileSync(join(f.folder, 'project.sqlite'));
  const before = bytes();
  const locks = run(0, command, ...scope);
  expect(locks.items).toEqual(expected);
  expect(JSON.stringify(locks)).not.toContain('Private');
  expect(run(0, command, f.folder, '--manuscript', f.b.scope.slice(11)).items).toEqual([]);
  expect(run(2, command, ...scope, '--project-id', 'wrong').error).toBe('denied');
  const frame = ['units.previewFrameEdges', ...scope, '--unit', unitId, '--time-ms'];
  expect(run(0, ...frame, '500').items).toEqual([edges]);
  expect(run(0, ...frame, '3000').items).toEqual([{ start: false, end: false }]);
  for (const time of ['-1', '1e2', '1.2', '9007199254740992']) run(2, ...frame, time);
  expect(
    run(2, 'units.previewFrameEdges', ...scope, '--unit', f.b.unit.id, '--time-ms', '500').error,
  ).toBe('invalidScope');
  expect(bytes().equals(before)).toBe(true);
});
it('pages a saved alignment with no file names and rejects changed scopes', () => {
  const f = fixture(),
    manuscriptId = f.a.scope.slice(11);
  const bytes = Buffer.from('alternate');
  writeFileSync(join(f.folder, 'alternate.wav'), bytes);
  const media = f.call<{ id: string }>('media.create', {
    relpath: 'alternate.wav',
    sha256: assetBytesHash(bytes),
    duration: 2,
  });
  const { id: assetId } = f.db
    .prepare('SELECT id FROM project_assets WHERE media_id=?')
    .get(media.id) as { id: string };
  f.call('manuscripts.beginSourceAlignment', {
    manuscriptId,
    assetId,
    expectedLifecycle: 0,
    operationId: 'start',
  });
  const { units, points, ...summary } = f.call<
    NonNullable<
      ReturnType<typeof import('../../db/desktop/manuscriptSourceAlignment').readSourceAlignment>
    >
  >('manuscripts.readSourceAlignment', { manuscriptId });
  closeDesktopSession(f.sessionId);
  const cmd = 'manuscripts.readSourceAlignment',
    args = [cmd, f.folder, '--manuscript', manuscriptId, '--limit', '1'];
  const first = run(0, ...args);
  expect(first.items).toEqual([{ kind: 'alignment', ...summary }]);
  expect(first.total).toBe(1 + units.length + points.length);
  expect(JSON.stringify(first)).not.toContain('alternate.wav');
  const next = run(0, ...args, '--cursor', first.nextCursor);
  expect(next.items).toEqual([{ kind: 'unit', ...units[0] }]);
  const other = [cmd, f.folder, '--manuscript', f.b.scope.slice(11), '--limit', '1'];
  expect(run(0, ...other).items).toEqual([]);
  expect(run(2, ...other, '--cursor', first.nextCursor).error).toBe('staleCursor');
  for (const id of ['cli.sourceAlignment', 'cli.frameEdges', 'cli.laneLocks']) {
    const spec = run(0, 'schema', id).capability;
    expect(new Ajv().compile(spec.inputSchema)(spec.examples.valid)).toBe(true);
  }
});
