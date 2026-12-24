import { DESKTOP_PROJECT_USER_VERSION } from './schema';
import { PROJECT_CREATION_MARKER_NAME } from '../../desktop/skeleton/projectLock';
import { zipSync, unzipSync, strFromU8, strToU8 } from 'fflate';
import { saveDailyProjectBackup } from './dailyBackup';
import { mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import { ensureProjectLanguage } from './catalog';
import { readExistingProjectIdentity, openProject } from './openProject';
import {
  exportDesktopJym,
  isCurrentDesktopBackup,
  exportDesktopJyt,
  importDesktopJyt,
  importDesktopJym,
} from './projectExchange';
const roots: string[] = [];
const folder = () => {
  const path = mkdtempSync(join(tmpdir(), 'jieyu-integrity-'));
  roots.push(path);
  return path;
};
afterEach(() => {
  for (const path of roots.splice(0)) rmSync(path, { recursive: true, force: true });
});
it('rejects incomplete current-format public libraries without changing their bytes', () => {
  const path = folder();
  const project = openConfiguredFixture(path);
  const id = (project.db.prepare('SELECT id FROM project').get() as { id: string }).id;
  project.manuscripts.create({ title: { und: 'Text' } });
  project.db.prepare("DELETE FROM project_languages WHERE role='working'").run();
  project.close();
  const before = readFileSync(join(path, 'project.sqlite'));
  expect(() => readExistingProjectIdentity(path)).toThrow('language roles are incomplete');
  expect(readFileSync(join(path, 'project.sqlite')).equals(before)).toBe(true);
  const repair = openProject(path);
  repair.db
    .prepare(
      "INSERT INTO project_languages (project_id,role,language_id,orthography_id,sort_order) SELECT project_id,'working',language_id,orthography_id,0 FROM project_languages WHERE role='object'",
    )
    .run();
  repair.close();
  expect(readExistingProjectIdentity(path)).toBe(id);
});
it('rejects a package whose project object language still has a child', () => {
  const path = folder();
  const source = openConfiguredFixture(path);
  source.manuscripts.create({ title: { und: 'Text' } });
  ensureProjectLanguage(source.db, {
    id: 'east',
    name: { und: 'East' },
    sourceType: 'user-custom',
  });
  source.db
    .prepare(
      "UPDATE languages SET parent_id='synthetic-fixture-language', variety_kind='dialect' WHERE id='east'",
    )
    .run();
  source.db
    .prepare(
      "UPDATE project_languages SET language_id='east' WHERE role='object' AND language_id='synthetic-fixture-language'",
    )
    .run();
  source.close();
  expect(readExistingProjectIdentity(path)).toBeTruthy();
  const repair = openProject(path);
  repair.db
    .prepare(
      "UPDATE project_languages SET language_id='synthetic-fixture-language' WHERE role='object' AND language_id='east'",
    )
    .run();
  const jyt = exportDesktopJyt(repair.db);
  const jym = exportDesktopJym(repair.db, path);
  repair.close();
  expect(isCurrentDesktopBackup(jym)).toBe(false);
  const jytTarget = folder();
  expect(() => importDesktopJyt(jytTarget, jyt)).toThrow(
    'project object language still has a child language',
  );
  expect(() => readFileSync(join(jytTarget, 'project.sqlite'))).toThrow();
  const jymTarget = folder();
  expect(() => importDesktopJym(jymTarget, jym)).toThrow(
    'project object language still has a child language',
  );
  expect(() => readFileSync(join(jymTarget, 'project.sqlite'))).toThrow();
});

it('rolls back a package with SQL-valid but empty manuscript language roles', () => {
  const path = folder();
  const source = openConfiguredFixture(path);
  source.manuscripts.create({ title: { und: 'Text' } });
  source.db.prepare('DELETE FROM manuscript_languages').run();
  const bytes = exportDesktopJyt(source.db);
  source.close();
  const target = folder();
  expect(() => importDesktopJyt(target, bytes)).toThrow('language roles are incomplete');
  expect(() => readFileSync(join(target, 'project.sqlite'))).toThrow();
});

it('does not overwrite or prune a current-format backup whose required language roles are missing', () => {
  const root = folder(),
    backup = folder();
  const source = openConfiguredFixture(root);
  source.manuscripts.create({ title: { und: 'Text' } });
  const archive = unzipSync(exportDesktopJym(source.db, root));
  const payload = JSON.parse(strFromU8(archive['data/project.json']!)) as {
    tables: { manuscript_languages: unknown[] };
  };
  payload.tables.manuscript_languages = [];
  archive['data/project.json'] = strToU8(JSON.stringify(payload));
  const bad = zipSync(archive);
  expect(isCurrentDesktopBackup(bad)).toBe(false);
  const group = join(backup, `format-${DESKTOP_PROJECT_USER_VERSION}`);
  mkdirSync(group);
  const file = join(group, '2026-12-01.jym');
  writeFileSync(file, bad);
  expect(() =>
    saveDailyProjectBackup({
      db: source.db,
      folder: root,
      backupDir: backup,
      now: new Date(2026, 11, 1, 12),
    }),
  ).toThrow('backup file format is incompatible');
  for (const day of [2, 3, 4, 5])
    saveDailyProjectBackup({
      db: source.db,
      folder: root,
      backupDir: backup,
      now: new Date(2026, 11, day, 12),
    });
  expect(readFileSync(file).equals(Buffer.from(bad))).toBe(true);
  expect(existsSync(join(group, '2026-12-02.jym'))).toBe(false);
  expect(existsSync(join(group, '2026-12-03.jym'))).toBe(true);
  source.close();
});

it('refuses a pending creation before journal recovery and preserves all unknown files', () => {
  const path = folder();
  const project = openConfiguredFixture(path);
  project.close();
  const file = join(path, 'project.sqlite'),
    journal = `${file}-journal`;
  const before = readFileSync(file),
    bytes = Buffer.from([0xd9, 0xd5, 0x05, 0xf9, 0x20, 0xa1, 0x63, 0xd7, 1, 2, 3]);
  writeFileSync(join(path, PROJECT_CREATION_MARKER_NAME), 'unresolved creation');
  writeFileSync(journal, bytes);
  expect(() => readExistingProjectIdentity(path)).toThrow('project creation is pending');
  expect(readFileSync(file).equals(before)).toBe(true);
  expect(readFileSync(journal).equals(bytes)).toBe(true);
});
