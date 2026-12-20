import type Database from 'better-sqlite3';
import { editDigest } from './editReceipts';
import { createSpeaker } from './speakers';
import { secToMs } from './timeMs';

type Db = InstanceType<typeof Database>;
type Interval = { start: number; end: number; speaker?: string; participant?: string };
type Source = { source: string; tier: string; name: string };
type FileIdentity = { file: string; audio: string; roles: [string, string][]; grantId?: string };
export type ImportPeople = {
  basis: string;
  choices: (
    { source: string; create: true } | { source: string; existing: string; revision: string }
  )[];
};
export type ImportPreview = {
  basis: string;
  sources: Source[];
  candidates: { id: string; label: string; revision: string }[];
};

// A participant label belongs to its source tier, never to a project profile.
export function sourcePeople(tiers: { name: string; intervals: Interval[] }[]) {
  const sources: Source[] = [];
  for (const tier of tiers) {
    const keys = new Map<string, string>();
    for (const row of tier.intervals) {
      const name = row.speaker;
      if (name === undefined || name.length === 0 || secToMs(row.start) === secToMs(row.end))
        continue;
      if (name.trim().length === 0 || name.includes('\0'))
        throw Error('invalid import participant');
      if (!keys.has(name)) {
        const source = String(sources.length);
        sources.push({ source, tier: tier.name, name });
        keys.set(name, source);
      }
      row.participant = keys.get(name)!;
    }
  }
  return sources;
}

export function previewPeople(db: Db, sources: Source[], identity: FileIdentity): ImportPreview {
  const basis = editDigest('annotationPreview', {
    identity,
    sources,
    project: db.prepare('SELECT id,roster_revision,metadata_revision FROM project').get(),
    languages: db
      .prepare(
        'SELECT id,catalog_revision FROM languages WHERE id IN (SELECT language_id FROM project_languages) ORDER BY id',
      )
      .all(),
    media: db
      .prepare(
        'SELECT m.id,m.duration,m.relpath,m.deleted_at,a.id AS asset,a.metadata_revision,a.lifecycle_generation FROM media m LEFT JOIN project_assets a ON a.media_id=m.id WHERE m.sha256=? ORDER BY m.id,a.id',
      )
      .all(identity.audio),
  });
  if (sources.length === 0) return { basis, sources, candidates: [] };
  // shortcut: the chooser needs the permitted display projection for all candidates.
  const candidates = (
    db
      .prepare(
        `SELECT id,code,pseudonym,
 CASE WHEN access_rights IN ('restricted','confidential') OR consent_status IN ('withdrawn','refused') THEN NULL ELSE name END AS name,
 profile_revision,evidence_revision,field_revisions_json,updated_at FROM speakers ORDER BY code_key,id`,
      )
      .all() as { id: string; code: string; pseudonym: string | null; name: string | null }[]
  ).map((row) => {
    const label = row.pseudonym ?? row.name;
    return {
      id: row.id,
      label: label !== null ? row.code + ' · ' + label : row.code,
      revision: editDigest('importCandidate', { basis, row }),
    };
  });
  return { basis, sources, candidates };
}

export function bindPeople(db: Db, preview: ImportPreview, input?: ImportPeople) {
  const bindings = new Map<string, string>();
  const created: string[] = [];
  if (!input && preview.sources.length === 0) return { bindings, created };
  if (!input || input.basis !== preview.basis || input.choices.length !== preview.sources.length)
    throw Error('import preview is stale');
  const candidates = new Map(preview.candidates.map((person) => [person.id, person.revision]));
  const choices = new Map(input.choices.map((choice) => [choice.source, choice]));
  for (const { source, name } of preview.sources) {
    const choice = choices.get(source);
    if (!choice) throw Error('missing import participant');
    if ('existing' in choice) {
      if (candidates.get(choice.existing) !== choice.revision)
        throw Error('import preview is stale');
      bindings.set(source, choice.existing);
    } else {
      const person = createSpeaker(db, { name });
      created.push(person.id);
      bindings.set(source, person.id);
    }
  }
  return { bindings, created };
}
