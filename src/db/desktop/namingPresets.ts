import type Database from 'better-sqlite3';
type Db = InstanceType<typeof Database>;

export interface NamingPreset {
  id: string;
  name: string;
  prefix: string;
  nextNumber: number;
  usedHigh: number;
  /** Read-only list projection; excludes the current prefix. */
  claimedPrefixes?: string[];
  active: boolean;
  revision: number;
}
interface Target {
  id: string;
  expectedRevision: number;
}
export type PresetChange =
  | { action: 'create'; name: string; prefix: string; nextNumber: number }
  | (Target & { action: 'update'; name: string; prefix: string; nextNumber?: number })
  | (Target & { action: 'disable' | 'enable' | 'delete' });
export type PresetEdit = PresetChange & { operationId: string };

export { namingKey, normalizePresetName, normalizePrefix } from './namingRules';
type Row = Omit<NamingPreset, 'active'> & { active: number };
function view(row: Row): NamingPreset {
  return { ...row, active: row.active === 1 };
}
export function listNamingPresets(db: Db): NamingPreset[] {
  const rows = db
    .prepare(
      'SELECT id,name,prefix,next_number AS nextNumber,used_high AS usedHigh,active,revision FROM naming_presets ORDER BY active DESC,name_key,id',
    )
    .all() as Row[];
  const claims = new Map<string, string[]>();
  const previous = db
    .prepare(
      `
    SELECT preset_id, p.prefix FROM naming_prefixes p JOIN naming_presets n ON n.id=p.preset_id
    WHERE p.prefix<>n.prefix ORDER BY preset_id,p.prefix
  `,
    )
    .iterate() as Iterable<{ preset_id: string; prefix: string }>;
  for (const { preset_id, prefix } of previous) {
    const list = claims.get(preset_id) ?? [];
    list.push(prefix);
    claims.set(preset_id, list);
  }
  return rows.map((row) => {
    const claimedPrefixes = claims.get(row.id);
    return claimedPrefixes ? { ...view(row), claimedPrefixes } : view(row);
  });
}

export function getNamingPreset(db: Db, id: string): NamingPreset {
  const row = db
    .prepare(
      'SELECT id,name,prefix,next_number AS nextNumber,used_high AS usedHigh,active,revision FROM naming_presets WHERE id=?',
    )
    .get(id) as Row | undefined;
  if (!row) throw Error('naming preset missing');
  return view(row);
}
