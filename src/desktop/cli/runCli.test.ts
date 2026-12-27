import fs from 'node:fs';
import { it, expect, vi } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import { importDesktopJyt, importDesktopJym } from '../../db/desktop/projectExchange';
import { getProjectIdentity } from '../../db/desktop/projectIdentity';
import { withReadOnlyProject } from '../../db/desktop/readOnlyProject';
import { runCli } from './runCli';
import { rememberCliLocale } from './locale';

const make = () => mkdtempSync(join(tmpdir(), 'cli-'));
function setup() {
  const dir = make(),
    logs = make(),
    userData = make();
  const project = openConfiguredFixture(dir);
  const id = getProjectIdentity(project.db)?.id;
  project.close();
  const run = (...args: string[]) =>
    runCli(args, { logs, userData, version: '1.2.3', systemLocale: 'en-GB' });
  return { dir, logs, userData, run, id };
}
it.each(['jyt', 'jym'])('exports and imports %s without replacing existing files', (format) => {
  const { dir, run, id } = setup(),
    target = make(),
    out = join(target, 'test.' + format);
  const result = run('export', dir, '--out', out, '--json');
  expect(result.exitCode).toBe(0);
  const bytes = readFileSync(out);
  const copy = make();
  (format === 'jyt' ? importDesktopJyt : importDesktopJym)(copy, bytes);
  expect(withReadOnlyProject(copy, (db) => getProjectIdentity(db)?.id)).toBe(id);
  expect(run('export', dir, '--out', out).exitCode).toBe(2);
  expect(readFileSync(out).equals(bytes)).toBe(true);
  expect(readdirSync(target)).toEqual(['test.' + format]);
  expect(run('export', dir, '--out', join(dir, 'bad.jyt')).exitCode).toBe(2);
  expect(existsSync(join(dir, 'bad.jyt'))).toBe(false);
});
it('rejects aliases of the project and its descendants for every output', () => {
  const parent = make(),
    dir = join(parent, 'Café');
  openConfiguredFixture(dir).close();
  fs.mkdirSync(join(dir, 'nested'));
  const aliases = [dir, join(parent, 'CAFÉ'), dir.normalize('NFD')].filter(existsSync);
  const link = join(parent, 'alias');
  fs.symlinkSync(dir, link, 'junction');
  aliases.push(link);
  const before = readdirSync(dir, { recursive: true });
  for (const alias of aliases) {
    for (const folder of [alias, join(alias, 'nested')]) {
      for (const ext of ['json', 'jyt', 'jym']) {
        const result = runCli(
          [ext === 'json' ? 'diagnose' : 'export', dir, '--out', join(folder, 'copy.' + ext)],
          { version: '1.1.0', logs: parent, userData: parent, systemLocale: 'en-US' },
        );
        expect(result.exitCode).toBe(2);
        expect(readdirSync(dir, { recursive: true })).toEqual(before);
      }
    }
  }
});

it.each(['missing roles', 'foreign key', 'expanded size'])(
  'never publishes unreadable packages: %s',
  (problem) => {
    const { dir, run, id } = setup(),
      dest = make();
    const project = openConfiguredFixture(dir);
    try {
      if (problem === 'missing roles') project.db.exec('DELETE FROM project_languages');
      else if (problem === 'foreign key')
        project.db.exec(
          "PRAGMA foreign_keys=OFF; UPDATE project_languages SET project_id='missing'",
        );
      else {
        const insert = project.db.prepare(
          "INSERT INTO notes(id,anchor_kind,project_id,content_json,created_at,updated_at) VALUES(?,'project',?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
        );
        const content = JSON.stringify({ und: 'x'.repeat(4096) });
        project.db.transaction(() => {
          for (let i = 0; i < 8200; i++) insert.run(String(i), id, content);
        })();
      }
    } finally {
      project.close();
    }
    const before = readFileSync(join(dir, 'project.sqlite'));
    expect(run('doctor', dir).exitCode).toBe(problem === 'foreign key' ? 5 : 0);
    for (const ext of ['jyt', 'jym']) {
      const result = run('export', dir, '--out', join(dest, 'copy.' + ext), '--json');
      expect(result.exitCode).toBe(problem === 'expanded size' ? 2 : 5);
      expect(JSON.parse(result.stdout)).toMatchObject({
        schemaVersion: 1,
        error: problem === 'expanded size' ? 'tooLarge' : 'inconsistent',
      });
      expect(readdirSync(dest)).toEqual([]);
      expect(readFileSync(join(dir, 'project.sqlite')).equals(before)).toBe(true);
    }
  },
  30000,
);

it('refuses a JYM whose media ids would collide on installation', () => {
  const { dir, run } = setup(),
    collisionDest = make();
  const project = openConfiguredFixture(dir);
  try {
    fs.mkdirSync(join(dir, 'media'), { recursive: true });
    writeFileSync(join(dir, 'media', 'a.wav'), 'test');
    const digest = createHash('sha256').update('test').digest('hex');
    const insert = project.db.prepare(
      "INSERT INTO media(id,relpath,sha256,filename,duration,created_at) VALUES(?,?,?,'a.wav',1,CURRENT_TIMESTAMP)",
    );
    insert.run('a', 'media/a.wav', digest);
    insert.run('b', 'media\\a.wav', digest);
  } finally {
    project.close();
  }
  const out = join(collisionDest, 'alias.jym');
  const result = run('export', dir, '--out', out, '--json');
  expect(result.exitCode).toBe(5);
  expect(readdirSync(collisionDest)).toEqual([]);
});

it('previews and reopens a redacted report with validated log data', () => {
  const { dir, logs, run } = setup(),
    out = join(make(), 'report.json');
  const secret = 'PRIVATE_GLOSS_BODY_MEDIA_KEY';
  const event = {
    method: 'startup',
    version: '1.2.3',
    elapsedMs: 2,
    outcome: 'ok',
    time: new Date().toISOString(),
    secret,
  };
  writeFileSync(
    join(logs, 'operations.jsonl'),
    JSON.stringify(event) + '\n' + JSON.stringify({ ...event, method: secret }),
  );
  const before = readFileSync(join(dir, 'project.sqlite'));
  const preview = run('diagnose', dir, '--json');
  expect(preview.stdout).not.toContain(secret);
  expect(JSON.parse(preview.stdout)).toMatchObject({
    schemaVersion: 1,
    report: { ok: true },
    logs: [{ method: 'startup' }],
  });
  expect(existsSync(out)).toBe(false);
  const saved = run('diagnose', dir, '--out', out, '--json');
  expect(saved.exitCode).toBe(0);
  expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual(JSON.parse(preview.stdout));
  expect(readFileSync(join(dir, 'project.sqlite')).equals(before)).toBe(true);
});
it('uses saved language after reload and rejects arbitrary locale and invalid options', () => {
  const { dir, run, userData } = setup();
  expect(run('inspect', dir).stdout).toContain('Format');
  rememberCliLocale(userData, 'zh-CN');
  rememberCliLocale(userData, 'invalid');
  expect(run('inspect', dir).stdout).toContain('格式版本');
  rememberCliLocale(userData, 'en-US');
  expect(run('doctor', dir).stdout).toContain('integrity errors');
  for (const args of [
    ['write', dir],
    ['doctor', dir, '--out', 'x.json'],
    ['export', dir],
    ['inspect', dir, '--unknown'],
    ['inspect', dir, '--json'],
  ]) {
    const result = run(...args, '--json');
    expect(result.exitCode).toBe(2);
    expect(JSON.parse(result.stdout)).toEqual({ schemaVersion: 1, error: 'usage' });
  }
});

it('does not publish an export if ownership changes during the read', () => {
  const { dir, run } = setup(),
    target = make();
  const read = fs.readFileSync;
  let owners = 0;
  const spy = vi
    .spyOn(fs, 'readFileSync')
    .mockImplementation((...args: Parameters<typeof read>) => {
      if (String(args[0]).includes('owner-') && ++owners === 2) return 'replaced';
      return read(...args);
    });
  try {
    expect(run('export', dir, '--out', join(target, 'test.jyt')).exitCode).toBe(3);
    expect(readdirSync(target)).toEqual([]);
  } finally {
    spy.mockRestore();
  }
});
it('can still diagnose a damaged table in a recognizable library', () => {
  const { dir, run } = setup();
  const offset = withReadOnlyProject(dir, (db) => {
    const { rootpage } = db
      .prepare("SELECT rootpage FROM sqlite_master WHERE name='notes'")
      .get() as { rootpage: number };
    return (rootpage - 1) * (db.pragma('page_size', { simple: true }) as number);
  });
  const file = join(dir, 'project.sqlite'),
    bytes = readFileSync(file);
  bytes[offset] = 0;
  writeFileSync(file, bytes);
  const out = join(make(), 'damaged.json');
  expect(run('doctor', dir).exitCode).toBe(5);
  expect(run('diagnose', dir, '--out', out).exitCode).toBe(5);
  expect(JSON.parse(readFileSync(out, 'utf8'))).toMatchObject({
    report: { ok: false, orphanNoteCount: null },
  });
  expect(readFileSync(file).equals(bytes)).toBe(true);
});
