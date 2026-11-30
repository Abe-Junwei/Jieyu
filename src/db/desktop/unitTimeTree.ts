import type Database from 'better-sqlite3';
type Db = InstanceType<typeof Database>;
export interface DescendantTime {
  id: string;
  layerId: string;
  parentId: string | null;
  startMs: number | null;
  endMs: number | null;
  text: string;
  layerName: Record<string, string>;
}
/** Complete structure, including hidden layers. Display filters never trim time-loss impact. */
function treeTimes(db: Db, roots: readonly string[], includeRoots: boolean): DescendantTime[] {
  if (roots.length === 0) return [];
  const rows = db
    .prepare(
      `WITH RECURSIVE tree(id) AS (
    SELECT id FROM units WHERE ${includeRoots ? 'id' : 'parent_unit_id'} IN (SELECT value FROM json_each(?))
    UNION SELECT u.id FROM units u JOIN tree ON u.parent_unit_id = tree.id
  ) SELECT u.id, u.layer_id AS layerId, u.parent_unit_id AS parentId,
    u.start_ms AS startMs, u.end_ms AS endMs, l.name_json AS name,
    COALESCE((SELECT body FROM unit_texts WHERE unit_id = u.id ORDER BY layer_id, role LIMIT 1), '') AS text
    FROM tree JOIN units u ON u.id = tree.id JOIN layers l ON l.id = u.layer_id
    ORDER BY l.sort_order, u.sort_order, u.id`,
    )
    .all(JSON.stringify(roots)) as (Omit<DescendantTime, 'layerName'> & { name: string })[];
  return rows.map(({ name, ...row }) => ({
    ...row,
    layerName: JSON.parse(name) as Record<string, string>,
  }));
}

export function descendantTimes(db: Db, roots: readonly string[]): DescendantTime[] {
  return treeTimes(db, roots, false);
}
export function unitTreeTimes(db: Db, roots: readonly string[]): DescendantTime[] {
  return treeTimes(db, roots, true);
}
