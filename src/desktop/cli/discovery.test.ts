import { expect, it, vi } from 'vitest';
import Ajv from 'ajv';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runCli } from './runCli';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import { argumentsFor } from './commands';

const root = () => mkdtempSync(join(tmpdir(), 'jieyu-p1-'));
const env = {
  version: '1.0.0',
  systemLocale: 'en-US',
  logs: 'private-log-sentinel',
  userData: 'private-data-sentinel',
};
const run = (...args: string[]) => runCli([...args, '--json'], env);
const ids = [
  'cli.diagnosePreview',
  'cli.diagnoseWrite',
  'cli.doctor',
  'cli.exportJym',
  'cli.exportJyt',
  'cli.inspect',
];
it('discovers only sorted public results without accessing environment or network', () => {
  const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('blocked'));
  try {
    const guarded = new Proxy(env, {
      get() {
        throw Error('no profile, project or logs');
      },
    });
    const result = runCli(['capabilities', '--json'], guarded);
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      schemaVersion: 1,
      command: 'capabilities',
      capabilities: [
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
      ].map((id) =>
        expect.objectContaining({
          id,
          entry: 'cli',
          availability:
            id === 'cli.creationCatalog'
              ? 'installed'
              : ['cli.basemapSummary', 'cli.providerSummary'].includes(id)
                ? 'requiresDevice'
                : ['cli.backups', 'cli.recycle', 'cli.recentProjects'].includes(id)
                  ? 'requiresProjects'
                  : 'requiresProject',
        }),
      ),
    });
    expect(result.stdout).not.toMatch(
      /sentinel|desktop:|naming\.previewFile|speakers.patch|grantId|inputSchema/,
    );
    expect(
      JSON.parse(run('capabilities', '--domain', 'exchange').stdout).capabilities.map(
        (x: { id: string }) => x.id,
      ),
    ).toEqual(ids.slice(3, 5));
    for (const { id } of JSON.parse(result.stdout).capabilities) {
      const response = runCli(['schema', id, '--json'], guarded);
      expect(response.exitCode).toBe(0);
      expect(response.stdout).not.toMatch(/sentinel|desktop:|grantId|operationHandlers/);
    }
    expect(network).not.toHaveBeenCalled();
  } finally {
    network.mockRestore();
  }
});

it.each([
  ['unknownDomain', 'capabilities', '--domain', 'unknown'],
  ['unknownDomain', 'capabilities', '--domain', 'constructor'],
  ['unknownCapability', 'schema', '__proto__'],
  ['unknownCapability', 'schema', 'cli.INSPECT'],
  ['unknownCapability', 'schema', 'speakers.create'],
  ['unknownCapability', 'schema', 'project.overview'],
  ['unknownCapability', 'schema', 'exchange.exportJyt'],
  ['unknownCapability', 'schema', '/private/secret'],
  ['usage', 'capabilities', '--domain', 'project', '--domain', 'project'],
  ['usage', 'schema', 'cli.inspect', '--domain', 'project'],
  ['usage', 'schema', 'cli.doctor', '--out', 'private'],
  ['usage', 'capabilities', '--json'],
  ['usage', 'schema'],
  ['usage', 'capabilities', 'private'],
])('rejects %s on %s with no reflected input', (error, ...argv) => {
  const result = run(...argv);
  expect(result.exitCode).toBe(2);
  expect(result.stderr).toBe('');
  expect(JSON.parse(result.stdout)).toEqual({
    schemaVersion: 1,
    error,
    retryable: false,
    recovery: expect.any(String),
  });
  expect(result.stdout).not.toMatch(/private|speakers|overview|grantId|__proto__/);
});

it('checks published Draft 7 examples against the real parser and all six serialized projections', () => {
  const dir = root(),
    dest = root();
  const ajv = new Ajv({ formats: { 'date-time': true } });
  try {
    openConfiguredFixture(dir).close();
    const inputs = ids.map((id) => JSON.parse(run('schema', id).stdout).capability);
    for (const spec of inputs) {
      const accepts = ajv.compile(spec.inputSchema);
      const emits = ajv.compile(spec.outputSchema);
      expect(accepts(spec.examples.valid)).toBe(true);
      expect(accepts(spec.examples.invalid)).toBe(false);
      expect(accepts({ ...spec.examples.valid, entry: 'mcp' })).toBe(false);
      expect(accepts({ ...spec.examples.valid, project: '   ' })).toBe(false);
      const parsed = argumentsFor(spec.examples.argv);
      expect(parsed).toMatchObject({ command: spec.command, branch: spec.branch, json: true });
      expect(() => argumentsFor(spec.examples.argv.concat('--grantId', 'invalid'))).toThrow();
      const out = spec.examples.valid.out;
      if (out) expect(accepts({ ...spec.examples.valid, out: 'not-a-match.bad' })).toBe(false);
      const args = out ? [spec.command, dir, '--out', join(dest, out)] : [spec.command, dir];
      const result = run(...args);
      expect(result.exitCode).toBe(0);
      const value = JSON.parse(result.stdout);
      expect(emits(value), JSON.stringify(emits.errors)).toBe(true);
      expect(emits({ ...value, sensitive: 'leak' })).toBe(false);
      expect(emits({ ...value, schemaVersion: 2 })).toBe(false);
      expect(emits({ ...value, command: 'unexpected' })).toBe(false);
      if (spec.command === 'export') expect(emits({ ...value, format: 'json' })).toBe(false);
      if (value.report)
        expect(emits({ ...value, report: { ...value.report, ok: 'yes' } })).toBe(false);
    }
    expect(readdirSync(dest).sort()).toEqual(['sample.json', 'sample.jym', 'sample.jyt']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(dest, { recursive: true, force: true });
  }
});

it('retains legacy invocation shapes and rejects alternate branch and write attempts', () => {
  expect(argumentsFor(['--json', 'export', 'project', '--out=demo.JYT'])).toMatchObject({
    command: 'export',
    branch: 'jyt',
  });
  expect(argumentsFor(['inspect', '--', '--domain'])).toMatchObject({ path: '--domain' });
  for (const args of [
    ['schema', 'cli.inspect', '--confirm'],
    ['speakers.create', 'project'],
    ['capabilities', '--entry', 'mcp'],
    ['schema', 'cli.inspect', '--json=false'],
  ]) {
    expect(JSON.parse(run(...args).stdout).error).toBe('usage');
  }
  for (const args of [
    ['export', 'project', '--out', '.jyt'],
    ['diagnose', 'project', '--out', 'sample.jym'],
    ['cli.inspect', 'project'],
  ]) {
    expect(JSON.parse(run(...args).stdout)).toEqual({ schemaVersion: 1, error: 'usage' });
  }
});

it('binds a five-minute confirmation to the exact request, project and profile', () => {
  const home = root(),
    dir = root(),
    other = root();
  const file = join(home, 'request.json');
  const request = { operationId: 'example', name: 'sensitive-name' };
  const call = (project: string, ...opts: string[]) =>
    JSON.parse(
      runCli(['speakers.create', project, '--input', file, '--json', ...opts], {
        ...env,
        userData: home,
      }).stdout,
    );
  try {
    openConfiguredFixture(dir).close();
    openConfiguredFixture(other).close();
    writeFileSync(file, JSON.stringify(request));
    const spec = JSON.parse(run('schema', 'cli.speakerCreate').stdout).capability;
    const ajv = new Ajv();
    const accepts = ajv.compile(spec.inputSchema),
      emits = ajv.compile(spec.outputSchema);
    expect(accepts(spec.examples.valid)).toBe(true);
    expect(accepts({ ...request, consentStatus: 'granted' })).toBe(false);
    const preview = call(dir);
    expect(emits(preview)).toBe(true);
    const confirm = ['--confirm', preview.confirmation];
    expect(call(other, ...confirm).error).toBe('invalidConfirmation');
    writeFileSync(file, JSON.stringify({ ...request, name: 'changed' }));
    expect(call(dir, ...confirm).error).toBe('invalidConfirmation');
    writeFileSync(file, JSON.stringify(request));
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 300001);
    try {
      expect(call(dir, ...confirm).error).toBe('invalidConfirmation');
    } finally {
      clock.mockRestore();
    }
    expect(call(dir, '--verify').status).toBe('not-submitted');
    expect(call(other, '--verify').status).toBe('not-submitted');
    const committed = call(dir, ...confirm);
    expect(committed.status).toBe('committed');
    expect(emits(committed)).toBe(true);
    expect(call(dir, '--verify')).toEqual(committed);
  } finally {
    for (const path of [home, dir, other]) rmSync(path, { recursive: true, force: true });
  }
});
