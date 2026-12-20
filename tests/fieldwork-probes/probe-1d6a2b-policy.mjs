import { readBackupVideoProxies } from '../src/db/desktop/videoProxyArchive';
// Isolation only: the fixture's delivery scope is one manuscript and its directly linked media.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { managedAssetPath } from '../src/db/desktop/projectAssetFiles';

const assets = `SELECT a.*,coalesce(m.sha256,f.sha256,s.sha256) AS digest,m.duration,
 coalesce(m.relpath,f.relpath,s.relpath) AS relpath,coalesce(f.state,s.state) AS file_state,m.deleted_at AS media_deleted,md.sensitive_categories_json AS categories
 FROM project_assets a LEFT JOIN media m ON m.id=a.media_id
 LEFT JOIN attachment_files f ON f.id=a.file_id LEFT JOIN project_source_files s ON s.id=a.source_file_id
 LEFT JOIN fieldwork_metadata md ON md.asset_id=a.id`;
const hash = (x) => createHash('sha256').update(x).digest('hex');
export function verifyProof(db) {
  for (const p of db
    .prepare(
      `SELECT e.*,x.* FROM speaker_consent_evidence e LEFT JOIN (${assets}) x ON e.asset_id=x.id`,
    )
    .all()) {
    if (
      p.digest !== p.original_sha256 ||
      p.deleted_at ||
      p.media_deleted ||
      (p.file_state && p.file_state !== 'ready') ||
      !JSON.parse(p.categories ?? '[]').includes('consent')
    )
      throw Error('unverified proof');
    if (
      p.start_ms !== null &&
      (!Number.isFinite(p.duration) || p.end_ms > Math.floor(p.duration * 1000))
    )
      throw Error('invalid interval');
  }
  for (const { consent_date: d, consent_method: m } of db
    .prepare('SELECT consent_date,consent_method FROM speakers')
    .all()) {
    if (
      d !== null &&
      (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(d) ||
        new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) !== d)
    )
      throw Error('invalid date');
    if (m !== null && !m.trim()) throw Error('invalid method');
  }
}
export function preview(db, docId, use) {
  if (!['share', 'cloud'].includes(use)) throw Error('purpose');
  const doc = db.prepare('SELECT * FROM manuscripts WHERE id=? AND deleted_at IS NULL').get(docId);
  if (!doc) throw Error('unavailable');
  if (db.prepare('SELECT 1 FROM manuscript_source_alignments WHERE manuscript_id=?').get(docId))
    throw Error('pending alignment');
  const texts = db
    .prepare(
      'SELECT t.* FROM unit_texts t JOIN layers l ON t.layer_id=l.id WHERE l.manuscript_id=? ORDER BY t.id',
    )
    .all(docId);
  const sources = db
    .prepare(
      `${assets} WHERE a.id=? OR a.id IN (SELECT asset_id FROM project_asset_links WHERE manuscript_id=?) ORDER BY a.id`,
    )
    .all(doc.asset_id, docId);
  if (
    (doc.asset_id && !sources.some((a) => a.id === doc.asset_id)) ||
    (doc.direct_text && sources.length)
  )
    throw Error('inconsistent source');
  if (!sources.length && !(doc.direct_text && use === 'cloud' && doc.cloud_processing === 'allow'))
    throw Error('unknown source or permission');
  const proofs = db
    .prepare(
      `SELECT original_sha256 FROM speaker_consent_evidence UNION SELECT digest FROM (${assets}) x
 WHERE EXISTS(SELECT 1 FROM json_each(x.categories) WHERE value='consent')`,
    )
    .pluck()
    .all();
  for (const a of sources) {
    if (!a.digest || a.deleted_at || a.media_deleted || proofs.includes(a.digest))
      throw Error('blocked original');
    if (
      (use === 'cloud' ? a.cloud_processing !== 'allow' : a.sharing_allowed !== 1) ||
      a.access_text ||
      JSON.parse(a.categories ?? '[]').length
    )
      throw Error('asset restriction');
  }
  const links = db
    .prepare(
      'SELECT * FROM project_asset_links WHERE asset_id IN (SELECT value FROM json_each(?)) ORDER BY id',
    )
    .all(JSON.stringify(sources.map((a) => a.id)));
  if (links.some((l) => l.additional_restriction !== null))
    throw Error('unverified link restriction');
  const people = db
    .prepare(
      `SELECT * FROM speakers WHERE id IN(
 SELECT p.speaker_id FROM fieldwork_participants p JOIN fieldwork_metadata md ON md.id=p.metadata_id
 WHERE md.manuscript_id=? OR md.asset_id IN(SELECT value FROM json_each(?))
 UNION SELECT u.speaker_id FROM units u JOIN layers l ON l.id=u.layer_id WHERE l.manuscript_id=?
 UNION SELECT k.speaker_id FROM layer_lane_locks k JOIN layers l ON l.id=k.layer_id WHERE l.manuscript_id=?) ORDER BY id`,
    )
    .all(docId, JSON.stringify(sources.map((a) => a.id)), docId, docId);
  const recordings = db
    .prepare(
      `SELECT f.sha256 FROM attachment_files f JOIN unit_text_audios r ON r.file_id=f.id
 JOIN unit_texts t ON t.id=r.unit_text_id JOIN layers l ON l.id=t.layer_id WHERE l.manuscript_id=?`,
    )
    .pluck()
    .all(docId);
  if (
    recordings.some(
      (digest) => proofs.includes(digest) || !sources.some((a) => a.digest === digest),
    )
  )
    throw Error('unverified recording');
  if (
    people.some(
      (p) =>
        p.consent_status !== 'granted' ||
        p.consent_note ||
        ['confidential', 'restricted'].includes(p.access_rights),
    )
  )
    throw Error('participant restriction');
  return hash(JSON.stringify({ use, doc, sources, links, people, texts, recordings }));
}
export function deliver(db, doc, use, ticket, send) {
  if (preview(db, doc, use) !== ticket) throw Error('stale preview');
  return send();
}
export function video(exchange, db, dir, mode, ticket) {
  return deliver(db, 'doc', 'share', ticket, () => {
    if (!['annotations', 'original', 'proxy'].includes(mode)) throw Error('unsupported fixture');
    const t = exchange.videoManuscriptTables(db, 'doc');
    if (t.project_assets.length !== 1 || t.media.length !== 1 || t.speaker_consent_evidence.length)
      throw Error('unverified closure');
    for (const a of t.project_assets) {
      a.cloud_processing = 'unknown';
      a.sharing_allowed = 0;
    }
    for (const d of t.manuscripts) {
      d.direct_text = 0;
      d.cloud_processing = 'unknown';
    }
    if (
      t.edit_receipts.length ||
      t.speaker_consent_evidence.length ||
      t.speakers.some((s) => s.consent_status !== null || s.consent_note)
    )
      throw Error('private rows');
    const unavailable = mode === 'proxy' ? new Map() : undefined;
    const media =
      mode === 'annotations' ? null : exchange.readMediaFiles(dir, t.media, unavailable);
    if (unavailable?.size === 0) throw Error('original available');
    const proxies = unavailable
      ? readBackupVideoProxies(t, dir, unavailable, 32 * 1024 * 1024)
      : undefined;
    const bytes = exchange.pack(t, ['doc'], media, null, null, proxies);
    return deliver(db, 'doc', 'share', ticket, () => bytes);
  });
}
export function verifyOriginalBytes(db, dir) {
  verifyProof(db);
  for (const row of db
    .prepare(`SELECT x.* FROM (${assets}) x JOIN speaker_consent_evidence e ON x.id=e.asset_id`)
    .all()) {
    if (hash(readFileSync(managedAssetPath(dir, row.relpath))) !== row.digest)
      throw Error('changed bytes');
  }
}

// The jump fixture has one independent proof per speaker.
export function replayProof(db, edit, redo) {
  const u = edit.undo;
  const row = db
    .prepare(
      `SELECT s.evidence_revision,s.field_revisions_json,a.lifecycle_generation,a.metadata_revision,m.sha256,m.id,a.deleted_at
 FROM speakers s,project_assets a JOIN media m ON m.id=a.media_id WHERE s.id=? AND a.id=?`,
    )
    .get(u.speaker_id, u.asset_id);
  if (!row || JSON.stringify(row) !== JSON.stringify(u.baseline)) throw Error('proof is stale');
  if (redo) {
    if (
      db
        .prepare('DELETE FROM speaker_consent_evidence WHERE speaker_id=? AND asset_id=?')
        .run(u.speaker_id, u.asset_id).changes !== 1
    )
      throw Error('proof is stale');
  } else {
    db.prepare('INSERT INTO speaker_consent_evidence VALUES(?,?,?,?,?)').run(
      u.speaker_id,
      u.asset_id,
      u.original_sha256,
      u.start_ms,
      u.end_ms,
    );
  }
  verifyProof(db);
  u.baseline.evidence_revision++;
  return [];
}
export function checkProofMedia(parsed) {
  if (parsed.kind !== 'jym') return;
  for (const proof of parsed.tables.speaker_consent_evidence ?? []) {
    const asset = parsed.tables.project_assets.find((a) => a.id === proof.asset_id);
    const attachment = parsed.tables.attachment_files.find((f) => f.id === asset?.file_id);
    const source = parsed.tables.project_source_files.find((f) => f.id === asset?.source_file_id);
    const bytes = attachment
      ? parsed.attachments.get(attachment.sha256)
      : source
        ? parsed.sources.get(source.relpath)
        : parsed.media.get(asset?.media_id);
    if (!bytes || hash(bytes) !== proof.original_sha256) throw Error('proof media unavailable');
  }
}

// Selected-manuscript format fixture only. No public delivery entry point.
export function restrictRoster(t, people) {
  const hosts = new Set(t.fieldwork_metadata.map((m) => m.id));
  for (const table of [
    'fieldwork_participants',
    'fieldwork_participant_roles',
    'fieldwork_term_links',
  ]) {
    t[table] = t[table].filter((r) => hosts.has(r.metadata_id));
  }
  const terms = new Set([
    ...t.fieldwork_participant_roles.map((r) => r.role_id),
    ...t.fieldwork_term_links.map((r) => r.term_id),
  ]);
  t.fieldwork_terms = t.fieldwork_terms.filter((r) => terms.has(r.id));
  for (const p of t.fieldwork_participants) people.add(p.speaker_id);
  t.fieldwork_project_roles = [];
  t.fieldwork_project_members = [];
  t.speaker_consent_evidence = [];
  for (const p of t.speakers) {
    p.evidence_revision = 0;
    p.consent_status = p.consent_date = p.consent_method = p.consent_note = null;
  }
  for (const a of t.project_assets) {
    a.cloud_processing = 'unknown';
    a.sharing_allowed = 0;
  }
  for (const d of t.manuscripts) {
    d.direct_text = 0;
    d.cloud_processing = 'unknown';
  }
}
