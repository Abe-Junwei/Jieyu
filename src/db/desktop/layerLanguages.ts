import type Database from 'better-sqlite3';
import { DESKTOP_PROJECT_USER_VERSION } from './schema';

type SqliteDatabase = InstanceType<typeof Database>;
// shortcut: retain the 36 adapter until the coordinated format-37 cutover; never select by UI flag.
export const usesLayerLanguageRelations = DESKTOP_PROJECT_USER_VERSION >= 37;

export interface LayerLanguageMember {
  languageId: string;
  orthographyId?: string | null;
}

export function insertLayerLanguageMembers(
  db: SqliteDatabase,
  layerId: string,
  defaultLanguageId: string | null,
  members: readonly LayerLanguageMember[],
): void {
  const ids = new Set(members.map((member) => member.languageId));
  if (ids.size !== members.length) throw new Error('layer language is duplicated');
  if (defaultLanguageId !== null && !ids.has(defaultLanguageId))
    throw new Error('default language is not a layer member');
  const insert = db.prepare(
    'INSERT INTO layer_languages (layer_id, language_id, orthography_id, sort_order) VALUES (?, ?, ?, ?)',
  );
  members.forEach((member, index) =>
    insert.run(layerId, member.languageId, member.orthographyId ?? null, index),
  );
}

/** Called inside the style transaction; only the default member's orthography changes. */
export function setDefaultLayerOrthography(
  db: SqliteDatabase,
  layer: { id: string; languageId: string | null },
  orthographyId: string | null,
): void {
  if (!usesLayerLanguageRelations) {
    db.prepare('UPDATE layers SET orthography_id = ? WHERE id = ?').run(orthographyId, layer.id);
    return;
  }
  if (layer.languageId === null) {
    if (orthographyId !== null) throw new Error('layer language is missing');
    return;
  }
  db.prepare(
    'UPDATE layer_languages SET orthography_id = ? WHERE layer_id = ? AND language_id = ?',
  ).run(orthographyId, layer.id, layer.languageId);
  const stored = db
    .prepare('SELECT orthography_id FROM layer_languages WHERE layer_id = ? AND language_id = ?')
    .get(layer.id, layer.languageId) as { orthography_id: string | null } | undefined;
  if (stored?.orthography_id !== orthographyId)
    throw new Error('default language is not a layer member');
}
