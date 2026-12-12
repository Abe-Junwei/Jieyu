import type Database from 'better-sqlite3';

type SqliteDatabase = InstanceType<typeof Database>;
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

export function assertLayerBridgeOrthography(
  db: SqliteDatabase,
  layerId: string,
  orthographyId: string | null,
): void {
  const mismatch = db
    .prepare(
      `
    SELECT 1 FROM layers
    WHERE id=? AND bridge_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM orthography_bridges
      WHERE id=layers.bridge_id AND source_orthography_id=?
        AND COALESCE(status, 'active')='active'
    )
  `,
    )
    .get(layerId, orthographyId);
  if (mismatch !== undefined) throw new Error('layer bridge does not match its orthography');
}

/** Replace membership inside the metadata transaction; old evidence is a live use too. */
export function replaceLayerLanguageMembers(
  db: SqliteDatabase,
  layerId: string,
  defaultId: string | null,
  members: readonly LayerLanguageMember[],
): void {
  const ids = new Set(members.map((m) => m.languageId));
  if (ids.size !== members.length || defaultId === null || defaultId === '' || !ids.has(defaultId))
    throw new Error('default language is not a layer member');
  const used = db
    .prepare(
      `SELECT language_id FROM unit_text_language_ranges WHERE layer_id=? AND language_id IS NOT NULL
    UNION SELECT language_id FROM unit_text_language_evidence WHERE layer_id=?`,
    )
    .all(layerId, layerId) as { language_id: string }[];
  if (used.some((row) => !ids.has(row.language_id))) throw new Error('layer language is in use');
  db.prepare('DELETE FROM layer_languages WHERE layer_id=?').run(layerId);
  insertLayerLanguageMembers(db, layerId, defaultId, members);
}

export interface LayerLanguageDetails extends LayerLanguageMember {
  languageName: Record<string, string>;
  orthographyName: Record<string, string> | null;
}
/** Marking reads only member bindings and names, never manuscript bodies or usage locations. */
export function readLayerLanguageDetails(
  db: SqliteDatabase,
  layerId: string,
): LayerLanguageDetails[] {
  if (
    db.prepare('SELECT 1 FROM layers WHERE id=? AND deleted_at IS NULL').get(layerId) === undefined
  )
    throw new Error('layer is missing');
  const rows = db
    .prepare(
      `SELECT m.language_id AS languageId,m.orthography_id AS orthographyId,
    l.name_json AS languageName,o.name_json AS orthographyName FROM layer_languages m
    JOIN languages l ON l.id=m.language_id LEFT JOIN orthographies o ON o.id=m.orthography_id
    WHERE m.layer_id=? ORDER BY m.sort_order`,
    )
    .all(layerId) as {
    languageId: string;
    orthographyId: string | null;
    languageName: string;
    orthographyName: string | null;
  }[];
  return rows.map((r) => ({
    ...r,
    languageName: JSON.parse(r.languageName) as Record<string, string>,
    orthographyName:
      r.orthographyName === null ? null : (JSON.parse(r.orthographyName) as Record<string, string>),
  }));
}
