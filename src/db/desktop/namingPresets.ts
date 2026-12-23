import type Database from 'better-sqlite3';
type Db = InstanceType<typeof Database>;

export interface NamingPreset {
  id: string;
  name: string;
  prefix: string;
  nextNumber: number;
  usedHigh: number;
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
  return rows.map(view);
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
