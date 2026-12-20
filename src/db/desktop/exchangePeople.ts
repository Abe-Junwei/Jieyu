import { randomUUID } from 'node:crypto';
import { issueDigest, serialOf } from './personSerials';
type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

export function scopePeople(t: Tables) {
  const assets = new Set(t.project_assets!.map((a) => a.id));
  const hashes = new Set(
    [...t.media!, ...t.attachment_files!, ...t.project_source_files!].map((a) => a.sha256),
  );
  if (
    t.asset_sensitivity!.some((r) => assets.has(r.asset_id)) ||
    t.speaker_consent_evidence!.some((r) => assets.has(r.asset_id) || hashes.has(r.original_sha256))
  )
    throw Error('restricted original');
  t.asset_sensitivity = [];
  for (const host of ['manuscript', 'asset']) {
    const ids = host === 'asset' ? assets : new Set(t.manuscripts!.map((m) => m.id));
    for (const kind of ['terms', 'people', 'roles']) {
      const key = host + '_' + kind;
      t[key] = t[key]!.filter((row) => ids.has(row.owner_id));
    }
  }
}

function keepTerms(t: Tables) {
  const ids = new Set(
    [...t.project_roles!, ...t.asset_roles!, ...t.manuscript_roles!].map((r) => r.role),
  );
  for (const r of [...t.asset_terms!, ...t.manuscript_terms!]) ids.add(r.term_id);
  t.participant_terms = t.participant_terms!.filter((r) => ids.has(r.id));
}

function ledger(t: Tables, anonymous: boolean) {
  const serials = t
    .speakers!.flatMap((row) => {
      const serial = serialOf(String(row.code_key));
      return serial === null ? [] : [{ serial, automatic: Number(anonymous) }];
    })
    .sort((a, b) => a.serial - b.serial);
  t.person_serials = serials;
  Object.assign(t.project![0]!, {
    person_high_water: anonymous ? serials.length : 0,
    person_serials_sha256: issueDigest(serials),
    roster_revision: 0,
  });
  keepTerms(t);
}

/** The catalog has already reached a fixed point across people, languages and custom references. */
export function finishScopedPeople(t: Tables) {
  const ids = new Set(t.speakers!.map((s) => s.id));
  if (t.speaker_consent_evidence!.some((r) => ids.has(r.speaker_id)))
    throw Error('unreviewed proof');
  t.speaker_consent_evidence = [];
  for (const key of ['person_languages', 'project_members', 'project_roles'])
    t[key] = t[key]!.filter((r) => ids.has(r.person_id));
  ledger(t, false);
}

export function anonymizeVideoPeople(t: Tables) {
  const known = new Map(t.speakers!.map((r) => [r.id, r]));
  const ids = new Map<unknown, string>();
  const now = new Date().toISOString();
  const profiles: Row[] = [];
  function remap(row: Row, key: string) {
    const source = row[key];
    if (source === null) return;
    const profile = known.get(source);
    if (!profile) throw Error('speaker is missing');
    if (
      profile.consent_status !== 'granted' ||
      Boolean(profile.consent_conditions) ||
      Boolean(profile.consent_note)
    )
      throw Error('video sharing is not authorized');
    let id = ids.get(source);
    if (id === undefined) {
      id = randomUUID();
      ids.set(source, id);
      const code = 'P' + String(ids.size).padStart(3, '0');
      profiles.push({
        ...Object.fromEntries(Object.keys(profile).map((k) => [k, null])),
        id,
        code,
        code_key: code,
        profile_revision: 0,
        evidence_revision: 0,
        field_revisions_json: '{}',
        created_at: now,
        updated_at: now,
      });
    }
    row[key] = id;
  }
  for (const r of [...t.units!, ...t.layer_lane_locks!]) remap(r, 'speaker_id');
  for (const r of [
    ...t.unit_recipients!,
    ...t.asset_people!,
    ...t.manuscript_people!,
    ...t.asset_roles!,
    ...t.manuscript_roles!,
  ])
    remap(r, 'person_id');
  t.speakers = profiles;
  t.speaker_consent_evidence = [];
  ledger(t, true);
}
