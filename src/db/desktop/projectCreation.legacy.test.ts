import Database from 'better-sqlite3';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openProject } from './openProject';

it('refuses a controlled format-36 project before creation or migration and preserves its bytes', () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-configured-legacy-'));
  const file = join(folder, 'project.sqlite');
  try {
    const db = new Database(file);
    db.exec(readFileSync('tests/fixtures/desktop-format/36.sql', 'utf8'));
    db.exec('PRAGMA application_id = 1247367242');
    db.exec('PRAGMA user_version = 36');
    db.close();
    const before = readFileSync(file);
    expect(() => openProject(folder)).toThrow('project.sqlite is not a Jieyu project library');
    expect(readFileSync(file).equals(before)).toBe(true);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
