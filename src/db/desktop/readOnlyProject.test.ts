import { expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  linkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import { InvalidLibrary, ProjectBusy, withReadOnlyProject } from './readOnlyProject';
import { DESKTOP_PROJECT_USER_VERSION } from './schema';
import { getProjectIdentity } from './projectIdentity';
const make = () => mkdtempSync(join(tmpdir(), 'readonly-'));
const file = (dir: string) => join(dir, 'project.sqlite');
const hash = (dir: string) =>
  createHash('sha256')
    .update(readFileSync(file(dir)))
    .digest('hex');
it('locks, reopens read-only and releases on exception without touching project bytes', () => {
  const dir = make(),
    project = openConfiguredFixture(dir);
  const id = getProjectIdentity(project.db)?.id;
  expect(() => withReadOnlyProject(dir, () => 0)).toThrow(ProjectBusy);
  project.close();
  const before = hash(dir);
  writeFileSync(join(dir, 'project.sqlite-journal'), '\x00cold');
  expect(() => withReadOnlyProject(dir, (db) => db.exec('DELETE FROM project'))).toThrow(
    /readonly/,
  );
  expect(withReadOnlyProject(dir, (db) => getProjectIdentity(db)?.id)).toBe(id);
  expect(hash(dir)).toBe(before);
  expect(readFileSync(join(dir, 'project.sqlite-journal'), 'utf8')).toBe('\x00cold');
  expect(existsSync(join(dir, '.jieyu.lock'))).toBe(false);
});
it.each([34, DESKTOP_PROJECT_USER_VERSION + 1, 0])('rejects incompatible version %i', (version) => {
  const dir = make(),
    project = openConfiguredFixture(dir);
  project.db.pragma('user_version=' + version);
  project.close();
  const before = hash(dir);
  expect(() => withReadOnlyProject(dir, () => 0)).toThrow(InvalidLibrary);
  expect(hash(dir)).toBe(before);
  expect(existsSync(join(dir, '.jieyu.lock'))).toBe(false);
});
it('rejects missing paths, unrelated schemas and linked libraries', () => {
  const dir = make(),
    folder = make();
  expect(() => withReadOnlyProject(join(dir, 'missing'), () => 0)).toThrow(InvalidLibrary);
  expect(() => withReadOnlyProject(dir, () => 0)).toThrow(InvalidLibrary);
  expect(readdirSync(dir)).toEqual([]);
  const project = openConfiguredFixture(folder);
  project.db.exec('CREATE TABLE unrelated(id)');
  project.close();
  expect(() => withReadOnlyProject(folder, () => 0)).toThrow(InvalidLibrary);
  const valid = make();
  openConfiguredFixture(valid).close();
  if (process.platform !== 'win32') {
    symlinkSync(file(valid), file(dir));
  }
  if (process.platform !== 'win32')
    expect(() => withReadOnlyProject(dir, () => 0)).toThrow(InvalidLibrary);
  const other = make();
  linkSync(file(valid), file(other));
  expect(() => withReadOnlyProject(other, () => 0)).toThrow(InvalidLibrary);
});
it('leaves a recovery journal untouched', () => {
  const dir = make();
  openConfiguredFixture(dir).close();
  const before = hash(dir);
  const journal = join(dir, 'project.sqlite-journal');
  const bytes = Buffer.from('d9d505f920a163d7', 'hex');
  writeFileSync(journal, bytes);
  expect(() => withReadOnlyProject(dir, () => 0)).toThrow(InvalidLibrary);
  expect(readFileSync(journal)).toEqual(bytes);
  expect(hash(dir)).toBe(before);
});
