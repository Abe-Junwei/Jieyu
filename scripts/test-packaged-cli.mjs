// Run only on a disposable project produced by projectFlowSeed.test.ts.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createSyntheticDir, syntheticWriteFile } from './lib/synthetic-write-target.mjs';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  statSync,
  existsSync,
  utimesSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import fuses from '@electron/fuses';

const [exe, seedFile, electron] = process.argv.slice(2);
const project = readFileSync(seedFile, 'utf8').trim();
const wire = await fuses.getCurrentFuseWire(resolve(electron));
assert.equal(wire[fuses.FuseV1Options.RunAsNode], 48);
const root = createSyntheticDir('jieyu cli-');
const hash = () =>
  createHash('sha256')
    .update(readFileSync(join(project, 'project.sqlite')))
    .digest('hex');
const before = hash();
function run(code, ...args) {
  const start = performance.now();
  const result = spawnSync(exe, [...args, '--json'], {
    encoding: 'utf8',
    timeout: 30000,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', JIEYU_DESKTOP_USER_DATA: root },
  });
  if (result.error) throw result.error;
  assert.equal(result.status, code, result.stderr);
  assert.equal(result.stdout[0], '{', 'stdout must start with the JSON result');
  const data = JSON.parse(result.stdout);
  assert.equal(data.schemaVersion, 1);
  console.log(args[0], code, Math.round(performance.now() - start) + 'ms');
  return data;
}
try {
  assert.equal(run(0, 'inspect', project).manuscripts, 2);
  assert.equal(run(0, 'doctor', project).report.ok, true);
  assert.equal(run(2, 'unknown', project).error, 'usage');
  assert.equal(run(4, 'doctor', join(root, 'missing')).error, 'invalid');
  const broken = join(root, 'broken');
  mkdirSync(broken);
  const file = join(broken, 'project.sqlite');
  copyFileSync(join(project, 'project.sqlite'), file);
  const db = new DatabaseSync(syntheticWriteFile(file));
  try {
    db.exec("PRAGMA foreign_keys=OFF; UPDATE project_languages SET project_id='missing'");
  } finally {
    db.close();
  }
  assert.equal(run(5, 'doctor', broken).report.ok, false);
  const report = join(root, '诊断 report.json');
  const preview = run(0, 'diagnose', project);
  assert.deepEqual(run(0, 'diagnose', project, '--out', report), preview);
  assert.deepEqual(JSON.parse(readFileSync(report, 'utf8')), preview);
  for (const ext of ['jyt', 'jym']) {
    const refused = join(root, 'broken.' + ext);
    assert.equal(run(5, 'export', broken, '--out', refused).error, 'inconsistent');
    assert.equal(existsSync(refused), false);
    const file = join(root, '项目 export.' + ext);
    assert.equal(run(0, 'export', project, '--out', file).bytes, statSync(file).size);
    run(2, 'export', project, '--out', file);
  }
  const lock = join(project, '.jieyu.lock');
  mkdirSync(lock);
  try {
    writeFileSync(join(lock, 'owner'), 'fixture');
    assert.equal(run(3, 'inspect', project).error, 'busy');
    const stale = new Date(Date.now() - 60000);
    utimesSync(lock, stale, stale);
    assert.equal(run(3, 'inspect', project).error, 'busy');
    assert.equal(readFileSync(join(lock, 'owner'), 'utf8'), 'fixture');
  } finally {
    rmSync(lock, { recursive: true });
  }
  assert.equal(hash(), before);
} finally {
  rmSync(root, { recursive: true, force: true });
}
