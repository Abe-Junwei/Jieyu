import { metrics, type Metric } from '../../desktop/languageMetrics';
export type { Metric } from '../../desktop/languageMetrics';
import type Database from 'better-sqlite3';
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
  | { action: 'move'; parentId: string | null; parentRevision?: number }
  | {
      action: 'profile';
      abbreviation?: string | null;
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
  const impact = db
    .prepare(
      `WITH RECURSIVE subtree(id) AS (SELECT ? UNION SELECT l.id FROM languages l JOIN subtree t ON l.parent_id=t.id)
 SELECT count(*)-1 AS children,
 (SELECT count(DISTINCT manuscript_id) FROM manuscript_languages WHERE language_id IN subtree) AS manuscripts,
 (SELECT count(DISTINCT layer_id) FROM layer_languages WHERE language_id IN subtree) AS layers,
 (SELECT count(DISTINCT asset_id) FROM fieldwork_asset_languages WHERE language_id IN subtree) AS assets FROM subtree`,
    )
    .get(id) as Record<string, number>;
  return { fields, places, observations, abbreviation, impact };
}
function optionalText(v: unknown) {
  if (v === null) return null;
  if (typeof v !== 'string' || v.trim() === '' || v.includes('\0'))
    throw Error('invalid catalog text');
  return v.trim();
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
    .get(...vals, id, optionalText(p.id));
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
          .get(id, optionalText(c.recordId)) === undefined
      )
        throw Error('record is missing');
      break;
    }
    case 'move': {
      keys(c, ['action', 'parentId', 'parentRevision']);
      if (
        c.parentId !== null &&
        (!Number.isSafeInteger(c.parentRevision) ||
          db
            .prepare('SELECT 1 FROM languages WHERE id=? AND catalog_revision=?')
            .get(c.parentId, c.parentRevision) === undefined)
      )
        throw Error('stale parent');
      const parent = optionalText(c.parentId);
      if (
        parent !== null &&
        db.prepare('SELECT 1 FROM project_languages WHERE language_id=?').get(parent) === undefined
      )
        throw Error('parent is missing');
      if (
        db
          .prepare(
            'UPDATE languages SET parent_id=? WHERE id=? AND parent_id IS NOT ? RETURNING id',
          )
          .get(parent, id, parent) === undefined
      )
        return;
      break;
    }
    case 'profile': {
      keys(c, ['action', 'fields', 'rename', 'abbreviation']);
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
  if (c.action !== 'move' && before === JSON.stringify(languageProfile(db, id))) return;
  db.prepare(
    'UPDATE languages SET catalog_revision=catalog_revision+1,updated_at=? WHERE id=?',
  ).run(new Date().toISOString(), id);
}
