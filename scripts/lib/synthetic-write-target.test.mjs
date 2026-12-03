import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  assertSyntheticWriteTarget,
  createSyntheticDir,
  syntheticWriteFile,
  syntheticDirGrant,
} from './synthetic-write-target.mjs';

test('a directory this process did not create is refused and left unchanged', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jieyu-foreign-'));
  const file = path.join(dir, 'project.sqlite');
  fs.writeFileSync(file, 'keep');
  const before = fs.readFileSync(file);
  assert.throws(
    () => assertSyntheticWriteTarget(dir),
    /synthetic write target was not created by this process/,
  );
  assert.deepEqual(fs.readFileSync(file), before);
  const owned = createSyntheticDir('jieyu-owned-');
  assert.doesNotThrow(() => assertSyntheticWriteTarget(owned));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(owned, { recursive: true, force: true });
});

test('writable connections reject a foreign path and a symlink even inside an owned directory', () => {
  const foreign = fs.mkdtempSync(path.join(os.tmpdir(), 'jieyu-foreign-db-'));
  const owned = createSyntheticDir('jieyu-owned-db-');
  try {
    const file = path.join(foreign, 'project.sqlite');
    fs.writeFileSync(file, 'keep');
    assert.throws(() => syntheticWriteFile(file), /not created by this process/);
    const link = path.join(owned, 'link.sqlite');
    fs.symlinkSync(file, link);
    assert.throws(() => syntheticWriteFile(link), /not regular/);
    assert.equal(fs.readFileSync(file, 'utf8'), 'keep');
    assert.equal(
      syntheticWriteFile(path.join(owned, 'new.sqlite')),
      path.join(owned, 'new.sqlite'),
    );
  } finally {
    fs.rmSync(foreign, { recursive: true, force: true });
    fs.rmSync(owned, { recursive: true, force: true });
  }
});

test('a crash child must present the matching grant before opening synthetic files', () => {
  const dir = createSyntheticDir('jieyu-grant-');
  const foreign = fs.mkdtempSync(path.join(os.tmpdir(), 'jieyu-unowned-'));
  const module = new URL('./synthetic-write-target.mjs', import.meta.url).href;
  const child = `import { adoptSyntheticDir, syntheticWriteFile } from ${JSON.stringify(module)};
    adoptSyntheticDir(JSON.parse(process.argv[1]));
    console.log(syntheticWriteFile(process.argv[2]));`;
  try {
    assert.throws(() => syntheticDirGrant(foreign), /not created by this process/);
    const grant = syntheticDirGrant(dir);
    const file = path.join(fs.realpathSync(dir), 'project.sqlite');
    const invoke = (value) =>
      execFileSync(
        process.execPath,
        ['--input-type=module', '-e', child, JSON.stringify(value), file],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      );
    assert.throws(() => invoke({ ...grant, token: 'wrong' }), /invalid synthetic directory grant/);
    assert.equal(invoke(grant).trim(), file);
    fs.unlinkSync(path.join(dir, '.synthetic-owner'));
    fs.writeFileSync(path.join(foreign, 'proof'), grant.token);
    fs.symlinkSync(path.join(foreign, 'proof'), path.join(dir, '.synthetic-owner'));
    assert.throws(() => invoke(grant), /invalid synthetic directory grant/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(foreign, { recursive: true, force: true });
  }
});
