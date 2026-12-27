import { it, expect } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import { withReadOnlyProject } from './readOnlyProject';
import { projectDoctor } from './projectDoctor';
import { DESKTOP_PROJECT_USER_VERSION } from './schema';

it.each(['active', 'detached'] as const)(
  'distinguishes %s missing targets and never exposes note data',
  (attachment) => {
    const dir = mkdtempSync(join(tmpdir(), 'doctor-'));
    const project = openConfiguredFixture(dir);
    project.db
      .prepare(
        "INSERT INTO notes(id,anchor_kind,manuscript_id,unit_id,unit_text_id,content_json,attachment,created_at,updated_at) VALUES('PRIVATE','unit_text','m','u','t','{}',?,'now','now')",
      )
      .run(attachment);
    project.close();
    const file = join(dir, 'project.sqlite'),
      before = readFileSync(file);
    const result = withReadOnlyProject(dir, projectDoctor);
    expect(result).toEqual({
      version: DESKTOP_PROJECT_USER_VERSION,
      integrityErrors: 0,
      foreignKeyErrors: 0,
      orphanNoteCount: attachment === 'active' ? 1 : 0,
      ok: attachment === 'detached',
    });
    expect(readFileSync(file).equals(before)).toBe(true);
  },
);
it('reports independent FK and integrity errors without recovery', () => {
  const dir = mkdtempSync(join(tmpdir(), 'doctor-'));
  const project = openConfiguredFixture(dir);
  project.db.exec(
    "PRAGMA foreign_keys=OFF; UPDATE project_languages SET project_id='missing-synthetic-key'",
  );
  project.close();
  // Break one indexed key without changing the table schema or the other copies.
  const file = join(dir, 'project.sqlite');
  const bytes = readFileSync(file);
  const offset = bytes.indexOf('missing-synthetic-key');
  expect(offset).toBeGreaterThan(100);
  bytes[offset] = 88;
  writeFileSync(file, bytes);
  const result = withReadOnlyProject(dir, projectDoctor);
  expect(result.ok).toBe(false);
  expect(result.foreignKeyErrors).toBeGreaterThan(0);
  expect(result.integrityErrors).toBeGreaterThan(0);
});
