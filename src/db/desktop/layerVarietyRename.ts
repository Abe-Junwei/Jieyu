import type Database from 'better-sqlite3';
import type { MetadataSnapshot } from './metadataSnapshot';

type Db = InstanceType<typeof Database>;
export interface VarietyRename {
  role: 'object' | 'working';
  languageId: string;
  field: 'dialect' | 'vernacular';
  from: string;
  to: string;
}
export interface VarietyLayerChange {
  id: string;
  manuscriptId: string;
  rename: VarietyRename;
}

export function prepareVarietyRenames(
  db: Db,
  before: MetadataSnapshot,
  after: MetadataSnapshot,
  renames: VarietyRename[],
): VarietyLayerChange[] {
  const seen = new Set<string>();
  const result: VarietyLayerChange[] = [];
  for (const rename of renames) {
    const { field, role, languageId, from, to } = rename;
    const key = JSON.stringify([role, languageId, field, from]);
    const list = field === 'dialect' ? 'dialects' : 'vernaculars';
    const was =
      before[`${role}Languages`].find((row) => row.languageId === languageId)?.[list] ?? [];
    const will =
      after[`${role}Languages`].find((row) => row.languageId === languageId)?.[list] ?? [];
    if (
      seen.has(key) ||
      !was.includes(from) ||
      was.includes(to) ||
      will.includes(from) ||
      !will.includes(to)
    )
      throw new Error('invalid project language variety rename');
    seen.add(key);
    const layers = db
      .prepare(
        `
      SELECT id, manuscript_id AS manuscriptId FROM layers
      WHERE language_id=? AND variety_role=? AND ${field}=? ORDER BY id
    `,
      )
      .all(languageId, role, from) as { id: string; manuscriptId: string }[];
    result.push(...layers.map((layer) => ({ ...layer, rename })));
  }
  return result;
}

export function replayVarietyRenames(
  db: Db,
  changes: VarietyLayerChange[],
  forward: boolean,
): void {
  for (const { id, manuscriptId, rename } of changes) {
    const { field, role, languageId, from, to } = rename;
    const where = `id=? AND manuscript_id=? AND language_id=? AND variety_role=? AND ${field}=?`;
    const expected = [id, manuscriptId, languageId, role, forward ? from : to];
    if (db.prepare(`SELECT 1 FROM layers WHERE ${where}`).get(...expected) === undefined)
      throw new Error('metadata undo is stale');
    db.prepare(`UPDATE layers SET ${field}=? WHERE ${where}`).run(forward ? to : from, ...expected);
  }
}

export function layerVarietyUses(
  db: Db,
  target: Pick<MetadataSnapshot, 'objectLanguages' | 'workingLanguages'>,
  renames: VarietyRename[],
) {
  const rows = db
    .prepare(
      `
    SELECT l.id,m.title_json AS manuscript,l.name_json AS layer,l.deleted_at IS NOT NULL AS deleted,
      l.variety_role AS role,l.language_id AS languageId,l.dialect,l.vernacular
    FROM layers l JOIN manuscripts m ON m.id=l.manuscript_id
    WHERE l.variety_role IS NOT NULL ORDER BY l.id
  `,
    )
    .all() as {
    id: string;
    manuscript: string;
    layer: string;
    deleted: number;
    role: VarietyRename['role'];
    languageId: string;
    dialect: string | null;
    vernacular: string | null;
  }[];
  return rows.flatMap((row) => {
    const member = target[`${row.role}Languages`].find(
      (item) => item.languageId === row.languageId,
    );
    return (['dialect', 'vernacular'] as const).flatMap((field) => {
      const name = row[field];
      const names = field === 'dialect' ? member?.dialects : member?.vernaculars;
      if (name === null || names?.includes(name) === true) return [];
      const rename = renames.find(
        (item) =>
          item.role === row.role &&
          item.languageId === row.languageId &&
          item.field === field &&
          item.from === name,
      );
      return [
        {
          id: row.id,
          manuscriptTitle: JSON.parse(row.manuscript) as Record<string, string>,
          layerName: JSON.parse(row.layer) as Record<string, string>,
          deleted: row.deleted === 1,
          name,
          replacement: rename?.to ?? null,
        },
      ];
    });
  });
}
