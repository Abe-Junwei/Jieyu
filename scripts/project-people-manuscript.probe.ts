import { issueDigest, serialOf } from './project-people-serials.probe';

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
export function scopeOwners(t: Tables) {
  for (const host of ['manuscript', 'asset']) {
    const ids = new Set(t[host === 'asset' ? 'project_assets' : 'manuscripts']!.map((r) => r.id));
    for (const suffix of ['people', 'roles', 'terms']) {
      const name = host + '_' + suffix;
      t[name] = t[name]!.filter((r) => ids.has(r.owner_id));
    }
  }
}
export function scopeTerms(t: Tables) {
  const terms = new Set(
    [...t.asset_roles!, ...t.manuscript_roles!, ...t.project_roles!].map((r) => r.role),
  );
  for (const r of [...t.asset_terms!, ...t.manuscript_terms!]) terms.add(r.term_id);
  t.participant_terms = t.participant_terms!.filter((r) => terms.has(r.id));
}

// Catalog dependencies are supplied to the existing closure reader on a shadow copy only.
// A retained custom field can reference another person, whose language in turn can carry references.
export function ordinaryPeople(t: Tables, catalog: (t: Tables) => unknown) {
  scopeOwners(t);
  const people = new Set(
    [...t.asset_people!, ...t.manuscript_people!, ...t.unit_recipients!].map((r) => r.person_id),
  );
  const assets = new Set(t.project_assets!.map((r) => r.id));
  const hashes = new Set(
    [...t.media!, ...t.attachment_files!, ...t.project_source_files!].map((r) => r.sha256),
  );
  if (
    t.asset_sensitivity!.some((r) => assets.has(r.asset_id)) ||
    t.speaker_consent_evidence!.some((r) => assets.has(r.asset_id) || hashes.has(r.original_sha256))
  )
    throw Error('restricted original');
  let shadow: Tables;
  let count: number;
  do {
    count = people.size;
    shadow = {
      ...t,
      layer_lane_locks: [
        ...t.layer_lane_locks!,
        ...Array.from(people, (speaker_id) => ({ speaker_id })),
      ],
      layer_languages: [
        ...t.layer_languages!,
        ...t.person_languages!.filter((r) => people.has(r.person_id) && r.language_id !== null),
      ],
    };
    catalog(shadow);
    for (const row of shadow.speakers!) people.add(row.id);
  } while (people.size !== count);
  if (t.speaker_consent_evidence!.some((r) => people.has(r.speaker_id)))
    throw Error('unreviewed proof');
  const { layer_languages, layer_lane_locks } = t;
  Object.assign(t, shadow, { layer_languages, layer_lane_locks });
  for (const key of ['person_languages', 'project_roles', 'project_members'])
    t[key] = t[key]!.filter((r) => people.has(r.person_id));
  scopeTerms(t);
  t.asset_sensitivity = [];
  t.speaker_consent_evidence = [];
  // A scoped project cannot carry the issuing history of unrelated people.
  const serials = t
    .speakers!.flatMap((r) => {
      const serial = serialOf(String(r.code_key));
      return serial === null ? [] : [{ serial, automatic: 0 }];
    })
    .sort((a, b) => a.serial - b.serial);
  t.person_serials = serials;
  const project = t.project![0]!;
  project.person_high_water = 0;
  project.person_serials_sha256 = issueDigest(serials);
  project.roster_revision = 0;
  for (const row of [...t.manuscripts!, ...t.project_assets!]) row.cloud_processing = 'unknown';
  for (const row of t.project_assets!) row.sharing_allowed = 0;
}
