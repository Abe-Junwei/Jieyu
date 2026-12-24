import type Database from 'better-sqlite3';
import type { LanguageDisplay } from '../../desktop/languageDisplay';

type SqliteDatabase = InstanceType<typeof Database>;

// SQLite orders text by bytes and JavaScript by UTF-16 units, so both lists are ordered here.
const byLanguage = (a: LanguageDisplay, b: LanguageDisplay) =>
  a.languageId < b.languageId ? -1 : 1;

export function readLanguageDisplays(db: SqliteDatabase, projectId: string): LanguageDisplay[] {
  const rows = db
    .prepare(
      'SELECT language_id AS languageId,display_mode AS mode,custom_value AS customValue FROM project_language_display WHERE project_id=?',
    )
    .all(projectId) as LanguageDisplay[];
  return rows.sort(byLanguage);
}

/** A setting outlives the language's roles. It goes only when the registration itself is removed. */
export function mergeLanguageDisplays(
  current: readonly LanguageDisplay[],
  changes: readonly LanguageDisplay[],
  retiring: ReadonlySet<string>,
): LanguageDisplay[] {
  const rows = new Map([...current, ...changes].map((row) => [row.languageId, row]));
  // Same order as the read, so an unchanged save compares equal.
  return [...rows.values()].filter((row) => !retiring.has(row.languageId)).sort(byLanguage);
}

/** Replaces the project's settings. Callers pass the complete list. */
export function writeLanguageDisplays(
  db: SqliteDatabase,
  projectId: string,
  displays: readonly LanguageDisplay[],
): void {
  db.prepare('DELETE FROM project_language_display WHERE project_id=?').run(projectId);
  const insert = db.prepare(
    'INSERT INTO project_language_display (project_id,language_id,display_mode,custom_value) VALUES (?,?,?,?)',
  );
  for (const { languageId, mode, customValue } of displays)
    insert.run(projectId, languageId, mode, customValue);
}

/** SQL trims only spaces, so the stored text is checked again when a project or package opens. */
export function assertLanguageDisplayIntegrity(db: SqliteDatabase): void {
  const rows = db
    .prepare(
      'SELECT custom_value AS value FROM project_language_display WHERE custom_value IS NOT NULL',
    )
    .all() as { value: string }[];
  if (rows.some(({ value }) => value === '' || value !== value.trim() || value.includes('\0')))
    throw new Error('invalid language display name');
}
