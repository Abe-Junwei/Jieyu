import type Database from 'better-sqlite3';
type Db = InstanceType<typeof Database>;
const plain = [
  'abbreviation',
  'type',
  'direction',
  'locale_tag',
  'region_tag',
  'variant_tag',
] as const;
const config = {
  characters: ['exemplar_characters_json', 'main'],
  variantGroups: ['catalog_metadata_json', 'variantGroups'],
  normalization: ['normalization_json', 'form'],
  collation: ['collation_json', 'rules'],
  font: ['font_preferences_json', 'family'],
  notes: ['notes_json', 'und'],
} as const;
export type SchemeFields = Partial<
  Record<(typeof plain)[number] | keyof typeof config, string | null>
>;
export interface SchemeUpdate {
  remove?: true;
  id: string;
  scriptTag: string;
  expectedRevision?: number;
  name?: Record<string, string>;
  fields?: SchemeFields;
}
export function schemeFields(db: Db, id: string): SchemeFields {
  const row = db.prepare('SELECT * FROM orthographies WHERE id=?').get(id) as Record<
    string,
    string
  >;
  const fields: SchemeFields = {};
  for (const key of plain) fields[key] = row[key] ?? null;
  for (const key of Object.keys(config) as (keyof typeof config)[]) {
    const [column, path] = config[key];
    const value: unknown = JSON.parse(row[column]!)[path];
    if (key === 'variantGroups' && Array.isArray(value))
      fields[key] = value.map((group) => (Array.isArray(group) ? group.join(' ') : '')).join('\n');
    else if (key === 'characters' && Array.isArray(value)) fields[key] = value.join(' ');
    else if (typeof value === 'string') fields[key] = value;
  }
  return fields;
}
export function writeSchemeFields(db: Db, id: string, fields: SchemeFields) {
  if (fields === null || Array.isArray(fields) || typeof fields !== 'object')
    throw Error('invalid scheme fields');
  for (const [key, v] of Object.entries(fields)) {
    if (v !== null && (typeof v !== 'string' || v.trim() === '' || v.includes('\0')))
      throw Error('invalid scheme text');
    const text = v?.trim() ?? null;
    if (plain.some((name) => name === key)) {
      db.prepare(`UPDATE orthographies SET ${key}=? WHERE id=?`).run(text, id);
      continue;
    }
    if (!Object.hasOwn(config, key)) throw Error('invalid scheme field');
    const [column, path] = config[key as keyof typeof config];
    let value: unknown = text;
    if (text !== null && key === 'variantGroups') {
      const groups = text.split('\n').map((line) => line.trim().split(/\s+/));
      if (groups.some((g) => g.length < 2) || new Set(groups.flat()).size !== groups.flat().length)
        throw Error('invalid variant group');
      value = groups;
    }
    if (text !== null && key === 'characters') value = text.split(/\s+/);
    if (
      text !== null &&
      key === 'normalization' &&
      !['NFC', 'NFD', 'NFKC', 'NFKD', 'none'].includes(text)
    )
      throw Error('invalid normalization');
    const patch = JSON.stringify({ [path]: value });
    db.prepare(`UPDATE orthographies SET ${column}=json_patch(${column},?) WHERE id=?`).run(
      patch,
      id,
    );
  }
}

export function schemeReferences(db: Db, id: string) {
  const uses = db
    .prepare(
      `SELECT 'schemeProject' AS kind FROM project_languages WHERE orthography_id=?1
 UNION SELECT 'schemeManuscript' FROM manuscript_languages WHERE orthography_id=?1
 UNION SELECT 'schemeLayer' FROM layer_languages WHERE orthography_id=?1
 UNION SELECT 'schemeAsset' FROM fieldwork_asset_languages WHERE orthography_id=?1
 UNION SELECT 'schemeBridge' FROM orthography_bridges WHERE ?1 IN (source_orthography_id,target_orthography_id)
 UNION SELECT 'schemeReference' FROM custom_field_values c,json_tree(c.value_json) j WHERE j.key='targetId' AND j.value=?1
 UNION SELECT 'schemeReference' FROM languages l,json_tree(l.custom_fields_json) j WHERE j.key='targetId' AND j.value=?1`,
    )
    .all({ 1: id }) as { kind: string }[];
  return uses.map((x) => x.kind);
}
