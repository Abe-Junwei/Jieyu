import type Database from 'better-sqlite3';
import { readCapturePeriod } from './capturePeriod';
import { assetMime } from './projectAssetCandidates';
import type { ParticipantMaterial, ParticipantRole } from './participantTypes';

type Db = InstanceType<typeof Database>;
type Row = { id: string; role: string };
type Span = { start: number; end: number };
type Manuscript = { id: string; title: string; period: string | null };
type Mention = Manuscript & {
  source: string | null;
  spoken: number;
  start: number | null;
  end: number | null;
};
type Asset = {
  period: string | null;
  id: string;
  label: string;
  filename: string | null;
  mime: string | null;
  kind: string | null;
};

function collectedOn(raw: string | null) {
  const period = readCapturePeriod(raw);
  const start = period?.start.date?.value;
  const end = period?.end?.date?.value;
  if (start === undefined && end === undefined) return null;
  const date = period?.end != null ? (start ?? '…') + ' – ' + (end ?? '…') : start;
  return (period?.estimated === true ? '≈ ' : '') + date;
}

export function participantLabel(json: string) {
  const names = JSON.parse(json) as Record<string, string>;
  return (
    [names.und, names.zh, names['zh-CN'], names.en, ...Object.values(names)].find(
      (v) => typeof v === 'string' && v.trim().length > 0,
    ) ?? ''
  );
}

function unionMs(groups: Map<string, Span[]>) {
  let duration = 0;
  for (const spans of groups.values()) {
    let cursor = 0;
    for (const { start, end } of spans.sort((a, b) => a.start - b.start)) {
      duration += Math.max(0, end - Math.max(start, cursor));
      cursor = Math.max(cursor, end);
    }
  }
  return duration;
}

function addSpan(groups: Map<string, Span[]>, key: string, span: Span) {
  const prior = groups.get(key);
  if (prior) prior.push(span);
  else groups.set(key, [span]);
}

function rolesByOwner(
  db: Db,
  table: 'asset_roles' | 'manuscript_roles',
  id: string,
  catalog: Map<string, ParticipantRole>,
) {
  const assignments = (
    table === 'asset_roles'
      ? db.prepare('SELECT owner_id AS id,role FROM asset_roles WHERE person_id=? ORDER BY role')
      : db.prepare(
          'SELECT owner_id AS id,role FROM manuscript_roles WHERE person_id=? ORDER BY role',
        )
  ).all(id) as Row[];
  const roles = new Map<string, ParticipantRole[]>();
  for (const row of assignments) {
    const role = catalog.get(row.role);
    if (!role) throw Error('speaker role is missing');
    const list = roles.get(row.id) ?? [];
    list.push(role);
    roles.set(row.id, list);
  }
  return roles;
}

function assetMaterials(
  db: Db,
  id: string,
  catalog: Map<string, ParticipantRole>,
): ParticipantMaterial[] {
  const assets = db
    .prepare(
      `
    SELECT a.id,a.display_name AS label,d.capture_period_json AS period,m.filename,f.kind,COALESCE(f.mime_type,s.mime_type) AS mime
    FROM asset_people p JOIN project_assets a ON a.id=p.owner_id
    LEFT JOIN fieldwork_metadata d ON d.asset_id=a.id
    LEFT JOIN media m ON m.id=a.media_id LEFT JOIN attachment_files f ON f.id=a.file_id LEFT JOIN project_source_files s ON s.id=a.source_file_id
    WHERE p.person_id=? AND a.deleted_at IS NULL AND m.deleted_at IS NULL
    ORDER BY a.display_name,a.id`,
    )
    .all(id) as Asset[];
  const roles = rolesByOwner(db, 'asset_roles', id, catalog);
  return assets.map((asset) => {
    const mime = asset.filename !== null ? assetMime(asset.filename) : asset.mime;
    const kind =
      mime?.startsWith('video/') === true
        ? 'video'
        : mime?.startsWith('audio/') === true || asset.filename !== null
          ? 'audio'
          : mime?.startsWith('image/') === true
            ? 'image'
            : (asset.kind ?? 'document');
    return {
      id: asset.id,
      kind,
      label: asset.label,
      collectedOn: collectedOn(asset.period),
      roles: roles.get(asset.id) ?? [],
      spoken: 0,
      addressed: 0,
      durationMs: 0,
    };
  });
}

// A physical root is counted once, irrespective of the number of inherited text
// layers or manual roster roles. An untimed unit contributes a count only.
export function participantMaterials(db: Db, id: string, terms: ParticipantRole[]) {
  const catalog = new Map(terms.map((term) => [term.id, term]));
  const materials = assetMaterials(db, id, catalog);
  const roles = rolesByOwner(db, 'manuscript_roles', id, catalog);
  const manual = db
    .prepare(
      `
    SELECT m.id,m.title_json AS title,d.capture_period_json AS period FROM manuscript_people p
    JOIN manuscripts m ON p.owner_id=m.id
    LEFT JOIN project_assets a ON a.id=m.asset_id AND a.deleted_at IS NULL
    LEFT JOIN fieldwork_metadata d ON d.asset_id=a.id
    WHERE p.person_id=? AND m.deleted_at IS NULL ORDER BY m.id`,
    )
    .all(id) as Manuscript[];
  const mentions = db
    .prepare(
      `
    SELECT m.id,m.title_json AS title,d.capture_period_json AS period,media.id AS source,u.speaker_id IS @id AS spoken,
      u.start_ms AS start,u.end_ms AS end
    FROM units u JOIN layers l ON u.layer_id=l.id JOIN manuscripts m ON m.id=l.manuscript_id
    LEFT JOIN project_assets a ON a.id=m.asset_id AND a.deleted_at IS NULL
    LEFT JOIN fieldwork_metadata d ON d.asset_id=a.id
    LEFT JOIN media ON media.id=a.media_id AND media.deleted_at IS NULL
    WHERE u.parent_unit_id IS NULL AND l.deleted_at IS NULL AND m.deleted_at IS NULL
    AND (u.speaker_id=@id OR u.id IN (SELECT unit_id FROM unit_recipients WHERE person_id=@id))
    ORDER BY m.id,u.id`,
    )
    .all({ id }) as Mention[];
  const rows = new Map<string, ParticipantMaterial>();
  const manuscript = (item: Manuscript) => {
    let row = rows.get(item.id);
    if (!row) {
      row = {
        id: item.id,
        kind: 'manuscript',
        label: participantLabel(item.title),
        collectedOn: collectedOn(item.period),
        roles: roles.get(item.id) ?? [],
        spoken: 0,
        addressed: 0,
        durationMs: 0,
      };
      rows.set(item.id, row);
    }
    return row;
  };
  for (const item of manual) manuscript(item);
  const bySource = new Map<string, Span[]>(),
    byManuscript = new Map<string, Span[]>();
  for (const item of mentions) {
    const row = manuscript(item);
    if (item.spoken === 0) {
      row.addressed++;
      continue;
    }
    row.spoken++;
    if (item.start === null || item.end === null) continue;
    if (item.source === null) {
      row.unknownTime = true;
      continue;
    }
    const span = { start: item.start, end: item.end };
    addSpan(bySource, item.source, span);
    addSpan(byManuscript, item.id, span);
  }
  for (const [key, row] of rows) {
    const intervals = byManuscript.get(key);
    if (intervals) row.durationMs = unionMs(new Map([[key, intervals]]));
    materials.push(row);
  }
  return { materials, durationMs: unionMs(bySource) };
}
