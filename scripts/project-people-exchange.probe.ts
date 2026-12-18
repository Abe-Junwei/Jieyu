import { randomUUID } from 'node:crypto';
import { codeKey, time } from './project-people.probe';
import { issueDigest } from './project-people-serials.probe';

import { counters } from './project-people-round2.schema';
type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
// Check wire types before SQLite affinity can turn text into an integer.
export function checkPeoplePayload(tables: Tables) {
  for (const row of tables.speakers ?? []) {
    for (const key of ['school_years', 'residence_years']) {
      if (row[key] !== null && (!Number.isSafeInteger(row[key]) || Number(row[key]) < 0))
        throw Error('invalid profile years');
    }
  }
  for (const row of tables.person_serials ?? [])
    if (!Number.isSafeInteger(row.serial) || (row.automatic !== 0 && row.automatic !== 1))
      throw Error('invalid serial value');
  for (const [name, columns] of Object.entries(counters))
    for (const row of tables[name] ?? [])
      for (const key of columns)
        if (!Number.isSafeInteger(row[key]) || Number(row[key]) < 0)
          throw Error('invalid candidate counter');
}

// Only the synthetic, reference-free text fixture is supported here.
export function projectPeople(t: Tables, projectCatalog: (t: Tables) => unknown) {
  if (
    t.custom_field_values!.length ||
    t.custom_field_definitions!.length ||
    t.units!.some((r) => r.analysis_graph_json !== null)
  )
    throw Error('unreviewed custom content');
  const profiles = t.speakers!;
  const selected = new Set(t.manuscripts!.map((r) => r.id));
  const assets = new Set(t.project_assets!.map((r) => r.id));
  if (
    t.asset_sensitivity!.some((r) => assets.has(r.asset_id)) ||
    t.speaker_consent_evidence!.some((r) => assets.has(r.asset_id))
  )
    throw Error('restricted original');
  for (const table of [
    'project_members',
    'project_roles',
    'person_languages',
    'speaker_consent_evidence',
    'asset_sensitivity',
    'edit_receipts',
  ])
    t[table] = [];
  for (const host of ['manuscript', 'asset']) {
    const ids = host === 'asset' ? assets : selected;
    for (const suffix of ['people', 'roles', 'terms']) {
      const name = host + '_' + suffix;
      t[name] = t[name]!.filter((row) => ids.has(row.owner_id));
    }
  }
  const terms = new Set([...t.asset_roles!, ...t.manuscript_roles!].map((r) => r.role));
  for (const r of [...t.asset_terms!, ...t.manuscript_terms!]) terms.add(r.term_id);
  t.participant_terms = t.participant_terms!.filter((r) => terms.has(r.id));
  for (const r of t.manuscripts!) {
    r.direct_text = 0;
    r.cloud_processing = 'unknown';
  }
  for (const r of t.project_assets!) {
    r.sharing_allowed = 0;
    r.cloud_processing = 'unknown';
  }
  const result = projectCatalog(t);
  const people = new Map<unknown, string>();
  const reference = (row: Row, column: string) => {
    const old = row[column];
    if (old === null) return;
    if (!people.has(old)) people.set(old, randomUUID());
    row[column] = people.get(old);
  };
  for (const r of [...t.units!, ...t.layer_lane_locks!]) reference(r, 'speaker_id');
  for (const r of [
    ...t.asset_people!,
    ...t.asset_roles!,
    ...t.manuscript_people!,
    ...t.manuscript_roles!,
    ...t.unit_recipients!,
  ])
    reference(r, 'person_id');
  t.speakers = Array.from(people, ([old, id], i) => {
    const row = profiles.find((r) => r.id === old);
    if (!row) throw Error('missing person');
    const code = 'P' + String(i + 1).padStart(3, '0');
    const empty = Object.fromEntries(Object.keys(row).map((k) => [k, null]));
    return {
      ...empty,
      id,
      code,
      code_key: codeKey(code),
      profile_revision: 0,
      evidence_revision: 0,
      created_at: time,
      updated_at: time,
      field_revisions_json: '{}',
    };
  });
  const serials = t.speakers.map((_, index) => ({ serial: index + 1, automatic: 1 }));
  t.person_serials = serials;
  t.project![0]!.person_serials_sha256 = issueDigest(serials);
  t.project![0]!.person_high_water = people.size;
  t.project![0]!.roster_revision = 0;
  return result;
}
