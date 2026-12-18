import type { PackageFiles } from '../src/db/desktop/assetOrthography';
import { inlineCustomFields } from '../src/db/desktop/inlineCustomFields';
import { randomUUID } from 'node:crypto';
import { codeKey, time } from './project-people.probe';
import { issueDigest } from './project-people-serials.probe';

import { scopeOwners, scopeTerms } from './project-people-manuscript.probe';
import { counters } from './project-people-round2.schema';
type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
// Check wire types before SQLite affinity can turn text into an integer.
export function checkPeoplePayload(tables: Tables, files?: PackageFiles) {
  for (const proof of tables.speaker_consent_evidence ?? []) {
    const { start_ms: start, end_ms: end } = proof;
    if (
      !(start === null && end === null) &&
      (!Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        Number(start) < 0 ||
        Number(end) <= Number(start))
    )
      throw Error('invalid proof interval');
    if (files && 'kind' in files && files.kind === 'jym') {
      const asset = tables.project_assets?.find((a) => a.id === proof.asset_id);
      if (!asset) throw Error('missing proof asset');
      const original =
        asset.media_id !== null
          ? files.media.get(String(asset.media_id))
          : asset.file_id !== null
            ? files.attachments.get(
                String(tables.attachment_files?.find((f) => f.id === asset.file_id)?.sha256),
              )
            : files.sources.get(
                String(
                  tables.project_source_files?.find((f) => f.id === asset.source_file_id)?.relpath,
                ),
              );
      if (!original) throw Error('missing proof original');
    }
  }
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
    t.languages!.some(
      (row) => Object.keys(JSON.parse(String(row.custom_fields_json))).length > 0,
    ) ||
    t.lexemes!.some((row) =>
      Array.from(inlineCustomFields(row)).some((fields) => Object.keys(fields).length > 0),
    ) ||
    t.units!.some((r) => r.analysis_graph_json !== null)
  )
    throw Error('unreviewed custom content');
  const profiles = t.speakers!;
  const hashes = new Set(
    [...t.media!, ...t.attachment_files!, ...t.project_source_files!].map((r) => r.sha256),
  );
  const assets = new Set(t.project_assets!.map((r) => r.id));
  if (
    t.asset_sensitivity!.some((r) => assets.has(r.asset_id)) ||
    t.speaker_consent_evidence!.some((r) => assets.has(r.asset_id) || hashes.has(r.original_sha256))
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
  scopeOwners(t);
  scopeTerms(t);
  t.project![0]!.settings_json = '{}';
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
