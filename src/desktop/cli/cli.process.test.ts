import { it, expect } from 'vitest';
import { rolldown } from 'rolldown';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  rmSync,
  utimesSync,
} from 'node:fs';
import { PROJECT_LOCK_NAME, PROJECT_LOCK_STALE_MS } from '../skeleton/projectLock';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import { rememberCliLocale } from './locale';

// The test-only adapter runs the actual command code. No production switch or Electron window.
type Invoke = (args: string[]) => { status: number | null; stdout: string; stderr: string };
async function withCli(assertions: (root: string, invoke: Invoke) => void) {
  const root = mkdtempSync(join(tmpdir(), 'cli-process-'));
  const bundle = await rolldown({
    input: 'src/desktop/cli/runCli.ts',
    platform: 'node',
    transform: { define: { 'import.meta.env.DEV': 'false' } },
    external: ['better-sqlite3', 'linkedom'],
  });
  try {
    const { output } = await bundle.generate({ format: 'cjs', codeSplitting: false });
    const file = join(root, 'cli.cjs');
    writeFileSync(
      file,
      output[0].code +
        `
const result=module.exports.runCli(process.argv.slice(process.argv[2]==='test-crash'?3:2),{version:'1.0.0',userData:__dirname,logs:__dirname,systemLocale:'en-US'});
if(process.argv[2]==='test-crash')process.kill(process.pid,'SIGKILL');
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exitCode=result.exitCode;
`,
    );
    const invoke = (args: string[]) =>
      spawnSync(process.execPath, [file, ...args], {
        encoding: 'utf8',
        cwd: root,
        timeout: 10000,
        env: { ...process.env, NODE_PATH: join(process.cwd(), 'node_modules') },
      });
    assertions(root, invoke);
  } finally {
    await bundle.close();
    rmSync(root, { recursive: true, force: true });
  }
}

it('streams one JSON result and exits with the domain status in a separate process', async () => {
  await withCli((root, invoke) => {
    const dir = join(root, 'project');
    function check(code: number, ...args: string[]) {
      const child = invoke([...args, '--json']);
      expect(child.stderr).toBe('');
      expect(child.status).toBe(code);
      expect(JSON.parse(child.stdout)).toMatchObject({ schemaVersion: 1 });
    }
    check(2, 'write', dir);
    check(4, 'doctor', dir);
    const project = openConfiguredFixture(dir);
    try {
      check(3, 'inspect', dir);
      // A stalled writer is still alive. Age the heartbeat while spawnSync blocks its timer.
      const stale = new Date(Date.now() - PROJECT_LOCK_STALE_MS - 1000);
      utimesSync(join(dir, PROJECT_LOCK_NAME), stale, stale);
      check(3, 'inspect', dir);
      expect(project.db.prepare('UPDATE project SET id=id').run().changes).toBe(1);
    } finally {
      project.close();
    }
    const before = readFileSync(join(dir, 'project.sqlite'));
    check(0, 'inspect', dir);
    check(0, 'doctor', dir);
    rememberCliLocale(root, 'zh-CN');
    expect(invoke(['doctor', dir]).stdout).toContain('格式版本');
    expect(readFileSync(join(dir, 'project.sqlite')).equals(before)).toBe(true);
    const broken = openConfiguredFixture(join(root, 'broken'));
    broken.db.exec("PRAGMA foreign_keys=OFF; UPDATE project_languages SET project_id='missing'");
    broken.close();
    check(5, 'doctor', join(root, 'broken'));
  });
}, 30000);

it('discovers only public commands without a project, localized text stays off the JSON channel', async () => {
  await withCli((root, invoke) => {
    const marker = 'private-fixture-sentinel';
    const recent = join(root, 'preferences', 'recent-projects.json');
    mkdirSync(join(root, 'preferences'));
    const state = JSON.stringify({
      schemaVersion: 1,
      entries: [
        {
          projectId: marker,
          displayTitle: { und: marker },
          absolutePath: join(root, marker),
          lastOpenedAt: '2026-12-27T00:00:00Z',
        },
      ],
    });
    writeFileSync(recent, state);
    const files = () => readdirSync(root, { recursive: true }).sort();
    const initial = files();
    function run(code: number, ...args: string[]) {
      const child = invoke(args);
      expect(child.status).toBe(code);
      const stderr = code !== 0 && !args.includes('--json');
      expect(stderr ? child.stdout : child.stderr).toBe('');
      const text = stderr ? child.stderr : child.stdout;
      expect(text).not.toContain(marker);
      expect(text).not.toContain('cli-process-');
      expect(text).not.toContain('speakers.patch');
      return text;
    }
    const json = (code: number, ...args: string[]) => JSON.parse(run(code, ...args, '--json'));
    const list = json(0, 'capabilities');
    expect(list).toMatchObject({ schemaVersion: 1, command: 'capabilities' });
    expect(list.capabilities.map(({ id }: { id: string }) => id)).toEqual([
      'cli.asset',
      'cli.assetAttachments',
      'cli.assetCatalog',
      'cli.assetLanguages',
      'cli.assetLink',
      'cli.assetReminder',
      'cli.assetReminders',
      'cli.assetTargets',
      'cli.assetUses',
      'cli.backups',
      'cli.basemapSummary',
      'cli.bridgeCreate',
      'cli.bridgeUpdate',
      'cli.bridges',
      'cli.clearRangeReview',
      'cli.conversionOptions',
      'cli.creationCatalog',
      'cli.diagnosePreview',
      'cli.diagnoseWrite',
      'cli.doctor',
      'cli.editUnitNotes',
      'cli.exportJym',
      'cli.exportJyt',
      'cli.fieldDefinitions',
      'cli.fieldReferences',
      'cli.fieldwork',
      'cli.filterSegments',
      'cli.frameEdges',
      'cli.inspect',
      'cli.laneLocks',
      'cli.language',
      'cli.languageRemoval',
      'cli.languageUses',
      'cli.languages',
      'cli.layerClearHosts',
      'cli.layerCreate',
      'cli.layerLanguages',
      'cli.layerLinks',
      'cli.layerLockSpeaker',
      'cli.layerMetadata',
      'cli.layerMetadataUpdate',
      'cli.layerPlace',
      'cli.layerRename',
      'cli.layerSetHosts',
      'cli.layerUnlockSpeaker',
      'cli.layers',
      'cli.manuscriptMetadata',
      'cli.manuscriptMetadataUpdate',
      'cli.manuscriptPreview',
      'cli.manuscripts',
      'cli.markLanguage',
      'cli.materialOptions',
      'cli.media',
      'cli.namingEdit',
      'cli.namingPresets',
      'cli.namingPreview',
      'cli.noteCreate',
      'cli.noteUpdate',
      'cli.notes',
      'cli.orthographies',
      'cli.orthographyCreate',
      'cli.orthographyUpdate',
      'cli.participant',
      'cli.participantCreate',
      'cli.participants',
      'cli.pointCreate',
      'cli.pointLabel',
      'cli.pointMove',
      'cli.points',
      'cli.previewConversion',
      'cli.project',
      'cli.projectMetadata',
      'cli.projectMetadataUpdate',
      'cli.projectOverview',
      'cli.providerSummary',
      'cli.recentProjects',
      'cli.recordingPlan',
      'cli.recordingTargets',
      'cli.recordings',
      'cli.recycle',
      'cli.skipUnit',
      'cli.skipUnits',
      'cli.sourceAlignment',
      'cli.speakerCreate',
      'cli.speakers',
      'cli.unitCertainty',
      'cli.unitLanguage',
      'cli.unitRecord',
      'cli.units',
      'cli.updateRecord',
    ]);
    expect(json(0, 'capabilities', '--domain', 'project').capabilities).toEqual(
      list.capabilities.filter(({ domain }: { domain: string }) => domain === 'project'),
    );
    const schema = json(0, 'schema', 'cli.inspect');
    expect(schema).toMatchObject({
      schemaVersion: 1,
      command: 'schema',
      capability: {
        id: 'cli.inspect',
        inputSchema: expect.any(Object),
        outputSchema: expect.any(Object),
      },
    });
    for (const [error, ...args] of [
      ['unknownDomain', 'capabilities', '--domain', marker],
      ['unknownCapability', 'schema', 'speakers.create'],
      ['unknownCapability', 'schema', 'cli.Inspect'],
      ['usage', 'capabilities', '--out', join(root, marker)],
    ]) {
      expect(json(2, ...args)).toMatchObject({
        schemaVersion: 1,
        error,
        retryable: false,
        recovery: expect.any(String),
      });
    }
    expect(run(0, 'capabilities')).toContain('Available commands');
    const detail = run(0, 'schema', 'cli.inspect');
    expect(detail).toContain('cli.inspect');
    const error = run(2, 'schema', marker);
    expect(error).toContain('jieyu capabilities');
    expect(files()).toEqual(initial);
    rememberCliLocale(root, 'zh-CN');
    expect(run(0, 'capabilities')).toContain('可用命令');
    const zh = run(0, 'schema', 'cli.inspect');
    expect(zh).toContain('cli.inspect');
    expect(zh).toMatch(/\p{Script=Han}/u);
    expect(zh).not.toBe(detail);
    const zhError = run(2, 'schema', marker);
    expect(zhError).toContain('jieyu capabilities');
    expect(zhError).not.toBe(error);
    expect(json(0, 'capabilities')).toEqual(list);
    expect(json(0, 'schema', 'cli.inspect')).toEqual(schema);
    expect(readFileSync(recent, 'utf8')).toBe(state);
  });
}, 60000);

it('recovers a committed speaker after process death before stdout without replaying the write', async () => {
  await withCli((root, invoke) => {
    const dir = join(root, 'project');
    openConfiguredFixture(dir).close();
    const file = join(root, 'input.json');
    const request = { operationId: crypto.randomUUID(), name: 'private-person', code: 'P321' };
    const args = ['speakers.create', dir, '--input', file, '--json'];
    const run = (exit: number, ...options: string[]) => {
      const child = invoke([...args, ...options]);
      expect(child.status, child.stderr + child.stdout).toBe(exit);
      expect(child.stdout + child.stderr).not.toContain(request.name);
      return JSON.parse(child.stdout);
    };
    const state = () => [readdirSync(dir), readFileSync(join(dir, 'project.sqlite'))];
    const initial = state();
    for (const input of [
      { ...request, operationId: ' ' },
      { ...request, accessRights: 'public' },
      { ...request, unitIds: ['x'] },
      [request],
    ]) {
      writeFileSync(file, JSON.stringify(input));
      run(2, '--confirm', 'forged');
    }
    writeFileSync(file, JSON.stringify(request));
    const preview = run(0);
    expect(preview).toMatchObject({ status: 'preview', code: 'P321', undo: 'none' });
    run(2, '--confirm', preview.confirmation + 'x');
    run(2, '--confirm', preview.confirmation, '--verify');
    run(2, '--confirm', preview.confirmation, '--confirm', preview.confirmation);
    expect(run(0, '--verify').status).toBe('not-submitted');
    expect(state()).toEqual(initial);
    const commit = ['--confirm', preview.confirmation];
    const killed = invoke(['test-crash', ...args, ...commit]);
    expect(killed.stdout).toBe('');
    expect(killed.status).not.toBe(0);
    const receipt = run(0, '--verify');
    expect(receipt.status).toBe('committed');
    expect(run(0, ...commit)).toEqual(receipt);
    writeFileSync(file, JSON.stringify({ ...request, name: 'different' }));
    expect(run(6, ...commit).status).toBe('conflict');
    const reopened = openConfiguredFixture(dir);
    try {
      expect(
        reopened.db.prepare('SELECT id,code FROM speakers WHERE name=?').all(request.name),
      ).toEqual([{ id: receipt.speakerId, code: 'P321' }]);
      expect(
        reopened.db
          .prepare('SELECT operation_id FROM edit_receipts WHERE operation_id=?')
          .all(request.operationId),
      ).toEqual([{ operation_id: request.operationId }]);
    } finally {
      reopened.close();
    }
  });
}, 60000);

it('verifies a lost full participant response from another process without disclosing fields', async () => {
  await withCli((root, invoke) => {
    const dir = join(root, 'person');
    const project = openConfiguredFixture(dir);
    const { id: projectId } = project.db.prepare('SELECT id FROM project').get() as { id: string };
    project.close();
    const input = join(root, 'input.json');
    const request = {
      projectId,
      operationId: crypto.randomUUID(),
      fields: { name: 'private-name', phone: 'private-phone' },
      projectRoles: ['researcher'],
    };
    writeFileSync(input, JSON.stringify(request));
    const args = ['participants.create', dir, '--input', input, '--json'];
    const run = (...extra: string[]) => {
      const r = invoke([...args, ...extra]);
      expect(r.status).toBe(0);
      expect(r.stdout + r.stderr).not.toContain('private-');
      return JSON.parse(r.stdout);
    };
    const { confirmation } = run();
    const commit = ['--confirm', confirmation];
    const killed = invoke(['test-crash', ...args, ...commit]);
    expect(killed.stdout).toBe('');
    expect(killed.status).not.toBe(0);
    const receipt = run('--verify');
    expect(receipt.status).toBe('committed');
    expect(run(...commit)).toEqual(receipt);
    const reopened = openConfiguredFixture(dir);
    try {
      expect(reopened.db.prepare('SELECT id,phone FROM speakers').all()).toEqual([
        { id: receipt.participantId, phone: request.fields.phone },
      ]);
      expect(
        reopened.db
          .prepare('SELECT role FROM project_roles WHERE person_id=?')
          .all(receipt.participantId),
      ).toEqual([{ role: 'researcher' }]);
    } finally {
      reopened.close();
    }
  });
}, 60000);

it('reopens a committed point after losing stdout and never inserts the marker twice', async () => {
  await withCli((root, invoke) => {
    const dir = join(root, 'events');
    const project = openConfiguredFixture(dir);
    const { id: projectId } = project.db.prepare('SELECT id FROM project').get() as { id: string };
    writeFileSync(join(dir, 'a.wav'), '');
    const { id: mediaId } = project.media.create({ relpath: 'a.wav', sha256: 'aa', duration: 3 });
    const { id: manuscriptId } = project.manuscripts.create({ title: { und: 'Timing' }, mediaId });
    const { id: layerId } = project.layers.create({
      manuscriptId,
      key: 'pt',
      name: { und: 'Event' },
      tierType: 'time-aligned',
      contentType: 'point',
    });
    project.close();
    const input = join(root, 'point.json');
    const operationId = crypto.randomUUID();
    writeFileSync(
      input,
      JSON.stringify({ operationId, projectId, layerId, timeMs: 350, label: 'clap' }),
    );
    const args = ['points.create', dir, '--input', input, '--json'];
    const run = (...extra: string[]) => {
      const child = invoke([...args, ...extra]);
      expect(child.status, child.stdout).toBe(0);
      return JSON.parse(child.stdout);
    };
    const commit = ['--confirm', run().confirmation];
    const killed = invoke(['test-crash', ...args, ...commit]);
    expect(killed.stdout).toBe('');
    expect(killed.status).not.toBe(0);
    const receipt = run('--verify');
    expect(receipt.status).toBe('committed');
    expect(run(...commit)).toEqual(receipt);
    const reopened = openConfiguredFixture(dir);
    try {
      expect(reopened.db.prepare('SELECT id,layer_id,time_ms,label FROM points').all()).toEqual([
        { id: receipt.pointId, layer_id: layerId, time_ms: 350, label: 'clap' },
      ]);
      expect(
        reopened.db
          .prepare('SELECT kind,manuscript_id FROM edit_receipts WHERE operation_id=?')
          .all(operationId),
      ).toEqual([{ kind: 'pointCreate', manuscript_id: manuscriptId }]);
    } finally {
      reopened.close();
    }
  });
}, 60000);
