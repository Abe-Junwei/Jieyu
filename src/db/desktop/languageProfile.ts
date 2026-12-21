import { metrics, type Metric } from '../../desktop/languageMetrics';
export type { Metric } from '../../desktop/languageMetrics';
import type Database from 'better-sqlite3';
import { languageMap, patchLanguageFields, type LanguageFieldChange } from './customFields';
import { randomUUID } from 'node:crypto';

type Db = InstanceType<typeof Database>;
type Scalar = string | number | null;
export interface Place {
  id: string;
  country_code: string | null;
  description: string | null;
  latitude: number | null;
  longitude: number | null;
}
export interface Observation {
  id: string;
  kind: Metric;
  year: number | null;
  source: string | null;
  is_preferred: 0 | 1;
  values: Record<string, Scalar>;
}
export type ProfileChange =
  | { action: 'place'; value: Place }
  | { action: 'observation'; value: Observation }
  | { action: 'removePlace' | 'removeObservation'; recordId: string }
  | {
      action: 'profile';
      abbreviation?: string | null;
      searchAliasChanges?: SearchAliasChange[];
      fieldChanges?: LanguageFieldChange[];
      rename?: { locale: string; value: string };
      fields: Record<string, string | null>;
    };
export interface LanguageEdit {
  id: string;
  operationId?: string;
  expectedRevision: number;
  change: ProfileChange;
}
const profileColumns = [
  'family',
  'subfamily',
  'branch',
  'classification_path',
  'iso6393',
  'glottocode',
  'autonym',
  'language_type',
  'scope',
  'modality',
  'macroarea',
  'documentation_level',
  'official_status',
  'domains_json',
  'countries_official_json',
  'writing_systems_json',
  'notes_json',
  'canonical_tag',
  'language_code',
  'iso6391',
  'iso6392b',
  'iso6392t',
  'wikidata_id',
  'macrolanguage',
];
export function languageProfile(db: Db, id: string) {
  const fields = db
    .prepare(`SELECT ${profileColumns.join(',')} FROM languages WHERE id=?`)
    .get(id) as Record<string, string | null>;
  const places = db
    .prepare(
      'SELECT id,country_code,description,latitude,longitude FROM language_distribution_places WHERE language_id=? ORDER BY sort_order',
    )
    .all(id) as Place[];
  const rows = db
    .prepare(
      'SELECT * FROM language_observations WHERE language_id=? ORDER BY year DESC,is_preferred DESC,id',
    )
    .all(id) as (Record<string, Scalar> & Omit<Observation, 'values'>)[];
  const observations = rows.map(({ id, kind, year, source, is_preferred, ...row }) => ({
    id,
    kind,
    year,
    source,
    is_preferred,
    values: Object.fromEntries(metrics[kind].map((k) => [k, row[k] ?? null])),
  }));
  const abbreviation =
    (
      db
        .prepare(
          "SELECT alias FROM language_aliases WHERE language_id=? AND alias_type='short' AND locale IS NULL ORDER BY id LIMIT 1",
        )
        .get(id) as { alias: string } | undefined
    )?.alias ?? null;
  return { fields, places, observations, abbreviation, fieldValues: languageMap(db, id) };
}
// Imported place IDs are opaque. Validate blanks without normalizing distinct keys.
function nonblankText(v: unknown) {
  if (typeof v !== 'string' || v.trim() === '' || v.includes('\0'))
    throw Error('invalid catalog text');
  return v;
}
function optionalText(v: unknown) {
  return v === null ? null : nonblankText(v).trim();
}
function numeric(v: unknown, integer = false) {
  if (v === null) return null;
  if (typeof v !== 'number' || !Number.isFinite(v) || (integer && !Number.isSafeInteger(v)))
    throw Error('invalid catalog number');
  return v;
}
function keys(o: object, allowed: readonly string[]) {
  if (
    o === null ||
    typeof o !== 'object' ||
    Array.isArray(o) ||
    Object.keys(o).some((k) => !allowed.includes(k))
  )
    throw Error('invalid catalog fields');
}
function savePlace(db: Db, id: string, p: Place) {
  keys(p, ['id', 'description', 'country_code', 'latitude', 'longitude']);
  const vals = [
    optionalText(p.country_code),
    optionalText(p.description),
    numeric(p.latitude),
    numeric(p.longitude),
  ];
  if (p.id === '') {
    db.prepare(
      `INSERT INTO language_distribution_places(id,language_id,country_code,description,latitude,longitude,sort_order)
 SELECT ?,?,?,?,?,?,coalesce(max(sort_order),-1)+1 FROM language_distribution_places WHERE language_id=?`,
    ).run(randomUUID(), id, ...vals, id);
    return;
  }
  const result = db
    .prepare(
      'UPDATE language_distribution_places SET country_code=?,description=?,latitude=?,longitude=? WHERE language_id=? AND id=? RETURNING id',
    )
    .get(...vals, id, nonblankText(p.id));
  if (result === undefined) throw Error('place is missing');
}
function saveObservation(db: Db, id: string, o: Observation) {
  keys(o, ['id', 'kind', 'year', 'source', 'is_preferred', 'values']);
  if (
    !Object.hasOwn(metrics, o.kind) ||
    typeof o.kind !== 'string' ||
    ![0, 1].includes(o.is_preferred)
  )
    throw Error('invalid observation');
  const columns = metrics[o.kind];
  keys(o.values, columns);
  const year = numeric(o.year, true);
  const values = columns.map((k) => {
    const v = o.values[k] ?? null;
    if (k === 'literacy_rate') return numeric(v);
    if (k.startsWith('speaker_count')) return numeric(v, true);
    return optionalText(v);
  });
  if (o.is_preferred === 1)
    db.prepare(
      'UPDATE language_observations SET is_preferred=0 WHERE language_id=? AND kind=? AND year IS ? AND is_preferred=1',
    ).run(id, o.kind, year);
  const data = [year, optionalText(o.source), o.is_preferred, ...values];
  if (o.id === '') {
    db.prepare(
      `INSERT INTO language_observations(id,language_id,kind,year,source,is_preferred,${columns.join(',')}) VALUES (?,?,?,${data.map(() => '?').join(',')})`,
    ).run(randomUUID(), id, o.kind, ...data);
  } else if (
    db
      .prepare(
        `UPDATE language_observations SET year=?,source=?,is_preferred=?,${columns.map((k) => k + '=?').join(',')} WHERE id=? AND language_id=? AND kind=? RETURNING id`,
      )
      .get(...data, optionalText(o.id), id, o.kind) === undefined
  )
    throw Error('observation is missing');
}
// A null ID adds a fresh row, a null alias removes one existing row.
type SearchAliasChange = { id: string | null; alias: string | null };

function patchSearchAliases(db: Db, id: string, changes: SearchAliasChange[]) {
  if (!Array.isArray(changes)) throw Error('invalid search alias changes');
  const seen = new Set<string>();
  const now = new Date().toISOString();
  const editable = "language_id=? AND id=? AND alias_type='search' AND source_type='user-custom'";
  let changed = false;
  for (const change of changes) {
    keys(change, ['id', 'alias']);
    const alias = optionalText(change.alias);
    const normalized = alias?.normalize('NFKC').toLowerCase();
    if (change.id === null) {
      if (alias === null) throw Error('invalid search alias');
      db.prepare(
        `INSERT INTO language_aliases
        (id,language_id,alias,normalized_alias,alias_type,source_type,created_at,updated_at)
        VALUES(?,?,?,?,'search','user-custom',?,?)`,
      ).run(randomUUID(), id, alias, normalized, now, now);
      changed = true;
      continue;
    }
    const key = nonblankText(change.id);
    if (seen.has(key)) throw Error('duplicate search alias change');
    seen.add(key);
    const old = db.prepare(`SELECT alias FROM language_aliases WHERE ${editable}`).get(id, key) as
      { alias: string } | undefined;
    if (!old) throw Error('search alias is missing or protected');
    if (old.alias === alias) continue;
    if (alias === null) db.prepare(`DELETE FROM language_aliases WHERE ${editable}`).run(id, key);
    else
      db.prepare(
        `UPDATE language_aliases SET alias=?, normalized_alias=?, updated_at=? WHERE ${editable}`,
      ).run(alias, normalized, now, id, key);
    changed = true;
  }
  return changed;
}

export function applyProfileChange(db: Db, input: LanguageEdit) {
  const { id, expectedRevision, change: c } = input;
  if (
    !Number.isSafeInteger(expectedRevision) ||
    db
      .prepare('SELECT 1 FROM languages WHERE id=? AND catalog_revision=?')
      .get(id, expectedRevision) === undefined
  )
    throw Error('catalog revision conflict');
  const before = JSON.stringify(languageProfile(db, id));
  let aliasesChanged = false;
  switch (c.action) {
    case 'place':
      keys(c, ['action', 'value']);
      savePlace(db, id, c.value);
      break;
    case 'observation':
      keys(c, ['action', 'value']);
      saveObservation(db, id, c.value);
      break;
    case 'removePlace':
    case 'removeObservation': {
      keys(c, ['action', 'recordId']);
      const table =
        c.action === 'removePlace' ? 'language_distribution_places' : 'language_observations';
      if (
        db
          .prepare(`DELETE FROM ${table} WHERE language_id=? AND id=? RETURNING id`)
          .get(
            id,
            c.action === 'removePlace' ? nonblankText(c.recordId) : optionalText(c.recordId),
          ) === undefined
      )
        throw Error('record is missing');
      break;
    }
    case 'profile': {
      keys(c, ['action', 'fields', 'rename', 'abbreviation', 'searchAliasChanges', 'fieldChanges']);
      if (c.searchAliasChanges !== undefined)
        aliasesChanged = patchSearchAliases(db, id, c.searchAliasChanges);
      if (c.fieldChanges !== undefined) patchLanguageFields(db, id, c.fieldChanges);
      if (c.abbreviation !== undefined) {
        const alias = optionalText(c.abbreviation);
        const old = db
          .prepare(
            "SELECT id,alias FROM language_aliases WHERE language_id=? AND alias_type='short' AND locale IS NULL ORDER BY id LIMIT 1",
          )
          .get(id) as { id: string; alias: string } | undefined;
        if (old && alias === null)
          db.prepare('DELETE FROM language_aliases WHERE id=?').run(old.id);
        if (alias !== null && old?.alias !== alias) {
          const now = new Date().toISOString();
          db.prepare(
            `INSERT INTO language_aliases(id,language_id,alias,normalized_alias,alias_type,source_type,created_at,updated_at) VALUES(?,?,?,?,'short','user-custom',?,?) ON CONFLICT(id) DO UPDATE SET alias=excluded.alias,normalized_alias=excluded.normalized_alias,updated_at=excluded.updated_at`,
          ).run(
            old?.id ?? randomUUID(),
            id,
            alias,
            alias.normalize('NFKC').toLowerCase(),
            now,
            now,
          );
        }
      }
      if (c.rename !== undefined) {
        keys(c.rename, ['locale', 'value']);
        if (optionalText(c.rename.locale) === null || optionalText(c.rename.value) === null)
          throw Error('invalid name');
      }
      keys(c.fields, profileColumns);
      for (const [key, v] of Object.entries(c.fields)) {
        const value = optionalText(v);
        if (
          key === 'glottocode' &&
          value !== null &&
          db.prepare('SELECT 1 FROM languages WHERE glottocode=? AND id<>?').get(value, id) !==
            undefined
        )
          throw Error('language glottocode is occupied');
        if (key.endsWith('_json')) {
          const data: unknown = JSON.parse(value ?? 'null');
          if (
            key === 'notes_json'
              ? data === null ||
                typeof data !== 'object' ||
                Array.isArray(data) ||
                Object.values(data).some((x) => typeof x !== 'string')
              : !Array.isArray(data) || data.some((x) => typeof x !== 'string' || x.trim() === '')
          )
            throw Error('invalid language fields');
        }
        db.prepare(`UPDATE languages SET ${key}=? WHERE id=?`).run(value, id);
      }
      break;
    }
    default:
      throw Error('invalid language operation');
  }
  if (!aliasesChanged && before === JSON.stringify(languageProfile(db, id))) return;
  db.prepare(
    'UPDATE languages SET catalog_revision=catalog_revision+1,updated_at=? WHERE id=?',
  ).run(new Date().toISOString(), id);
}
