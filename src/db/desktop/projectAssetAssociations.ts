import { readAssetSensitivity } from './projectAssetSensitivity';
import type Database from 'better-sqlite3';
import { searchReferenceCandidates } from './customFieldReferences';
import { readStringMap } from './stringMap';
import {
  assetFileOf,
  getProjectAsset,
  type AssetTarget,
  type ProjectAssetLinkRow,
} from './projectAssets';
import { projectAssetUsage } from './projectAssetLifecycle';
import { assetFileHeld, assetFilePinned } from './projectAssetReferences';
type Sqlite = InstanceType<typeof Database>;
export interface AssetTargetView {
  target: AssetTarget;
  label: Record<string, string>;
  context: Record<string, string>;
  available: boolean;
  manuscriptId: string | null;
  layerId: string | null;
  startMs: number | null;
  endMs: number | null;
}
export interface AssetTargetSearch {
  targetId?: string;
  kind: AssetTarget['kind'];
  query: string;
  offset: number;
}
interface TargetRow {
  label: string;
  context: string | null;
  available: number;
  manuscript_id: string | null;
  layer_id: string | null;
  start_ms: number | null;
  end_ms: number | null;
}
export function resolveAssetTarget(db: Sqlite, target: AssetTarget): AssetTargetView {
  let row: TargetRow | undefined;
  const empty = {
    context: null,
    manuscript_id: null,
    layer_id: null,
    start_ms: null,
    end_ms: null,
  };
  if (target.kind === 'project') {
    const value = db
      .prepare('SELECT title_json AS label FROM project WHERE id=?')
      .get(target.id) as { label: string } | undefined;
    if (value) row = { ...empty, ...value, available: 1 };
  } else if (target.kind === 'manuscript') {
    const value = db
      .prepare(
        'SELECT title_json AS label,deleted_at IS NULL AS available FROM manuscripts WHERE id=?',
      )
      .get(target.id) as { label: string; available: number } | undefined;
    if (value) row = { ...empty, ...value, manuscript_id: target.id };
  } else if (target.kind === 'unit') {
    row = db
      .prepare(
        `SELECT json_object('und',COALESCE((SELECT substr(body,1,240) FROM unit_texts WHERE unit_id=u.id AND layer_id=u.layer_id),(SELECT substr(body,1,240) FROM unit_texts WHERE unit_id=u.id ORDER BY layer_id LIMIT 1),'')) AS label,
      m.title_json AS context,m.id AS manuscript_id,l.id AS layer_id,u.start_ms,u.end_ms,
      l.deleted_at IS NULL AND m.deleted_at IS NULL AS available
      FROM units u JOIN layers l ON l.id=u.layer_id JOIN manuscripts m ON m.id=l.manuscript_id WHERE u.id=?`,
      )
      .get(target.id) as TargetRow | undefined;
  } else {
    const value = db
      .prepare(
        "SELECT json_object('und',COALESCE(json_extract(entry_json,'$.headword'),'')) AS label FROM lexemes WHERE id=? AND kind='entry'",
      )
      .get(target.id) as { label: string } | undefined;
    if (value) row = { ...empty, ...value, available: 1 };
  }
  return {
    target,
    label: row ? readStringMap(row.label) : {},
    context: row?.context !== undefined && row.context !== null ? readStringMap(row.context) : {},
    available: row?.available === 1,
    manuscriptId: row?.manuscript_id ?? null,
    layerId: row?.layer_id ?? null,
    startMs: row?.start_ms ?? null,
    endMs: row?.end_ms ?? null,
  };
}
export function searchAssetTargets(db: Sqlite, input: AssetTargetSearch) {
  return db.transaction(() => {
    if (input.targetId !== undefined)
      return {
        next: null,
        entries: [resolveAssetTarget(db, { kind: input.kind, id: input.targetId })].filter(
          (row) => row.available,
        ),
      };
    const page = searchReferenceCandidates(db, [input.kind], input);
    return {
      next: page.next,
      entries: page.entries.map((entry) =>
        resolveAssetTarget(db, { kind: input.kind, id: entry.ref.targetId }),
      ),
    };
  })();
}
export interface AssetUseView {
  id: string;
  origin: 'link' | 'recording' | 'source' | 'unitAudio' | 'unitText' | 'lexemeSource';
  location: AssetTargetView | null;
  sourceLabel: string | null;
  link: ProjectAssetLinkRow | null;
}
function targetOf(link: ProjectAssetLinkRow): AssetTarget {
  if (link.manuscript_id !== null) return { kind: 'manuscript', id: link.manuscript_id };
  return { kind: 'lexeme', id: link.lexeme_id! };
}
export function readAssetUses(db: Sqlite, assetId: string) {
  return db.transaction(() => {
    const snapshot = getProjectAsset(db, assetId),
      usage = projectAssetUsage(db, assetId),
      file = assetFileOf(snapshot.asset);
    const entries: AssetUseView[] = usage.links.map((link) => ({
      id: link.id,
      origin: 'link',
      location: resolveAssetTarget(db, targetOf(link)),
      sourceLabel: null,
      link,
    }));
    const add = (id: string, origin: AssetUseView['origin'], target: AssetTarget) =>
      entries.push({
        id,
        origin,
        location: resolveAssetTarget(db, target),
        sourceLabel: null,
        link: null,
      });
    const pendingOriginal = new Set(
      (
        db
          .prepare(
            'SELECT manuscript_id AS id FROM manuscript_source_alignments WHERE original_asset_id=?',
          )
          .all(assetId) as { id: string }[]
      ).map((row) => row.id),
    );
    const pendingTarget = new Set(
      (
        db
          .prepare(
            `SELECT a.manuscript_id AS id FROM manuscript_source_alignments a
             JOIN manuscripts m ON m.id = a.manuscript_id WHERE m.asset_id = ?`,
          )
          .all(assetId) as { id: string }[]
      ).map((row) => row.id),
    );
    for (const id of usage.manuscriptIds) {
      add(id, 'recording', { kind: 'manuscript', id });
      const label = pendingOriginal.has(id)
        ? 'pending-original'
        : pendingTarget.has(id)
          ? 'pending-target'
          : null;
      if (label !== null) entries.at(-1)!.sourceLabel = label;
    }
    for (const id of usage.lexemeIds) add(id, 'lexemeSource', { kind: 'lexeme', id });
    for (const id of usage.sourceIds) {
      const source = db.prepare('SELECT label FROM sources WHERE id=?').get(id) as {
        label: string;
      };
      entries.push({ id, origin: 'source', sourceLabel: source.label, location: null, link: null });
    }
    const addTextUse = (id: string, origin: 'unitText' | 'unitAudio', textId: string) => {
      const text = db
        .prepare(
          `SELECT t.unit_id,t.layer_id,t.body,l.deleted_at IS NULL AND m.deleted_at IS NULL AS available
        FROM unit_texts t JOIN layers l ON l.id=t.layer_id JOIN manuscripts m ON m.id=l.manuscript_id WHERE t.id=?`,
        )
        .get(textId) as { unit_id: string; layer_id: string; body: string; available: number };
      const location = resolveAssetTarget(db, { kind: 'unit', id: text.unit_id });
      entries.push({
        id,
        origin,
        sourceLabel: null,
        link: null,
        location: {
          ...location,
          layerId: text.layer_id,
          available: location.available && text.available === 1,
          label: text.body.length > 0 ? { und: text.body.slice(0, 240) } : location.label,
        },
      });
    };
    for (const id of usage.unitTextIds) addTextUse(id, 'unitText', id);
    for (const id of usage.unitTextAudioIds) {
      const audio = db.prepare('SELECT unit_text_id FROM unit_text_audios WHERE id=?').get(id) as {
        unit_text_id: string;
      };
      addTextUse(id, 'unitAudio', audio.unit_text_id);
    }
    const column = { attachment: 'file_id', media: 'media_id', source: 'source_file_id' }[
      file.kind
    ];
    const shared = db
      .prepare(`SELECT count(*) AS n FROM project_assets WHERE ${column}=? AND id<>?`)
      .get(file.id, assetId) as { n: number };
    const sensitivity = readAssetSensitivity(db, assetId).get(assetId);
    return {
      snapshot,
      entries,
      total: entries.length + ((sensitivity?.consentPeople ?? 0) > 0 ? 1 : 0),
      ...(sensitivity && { sensitivity }),
      protection: {
        otherAssets: shared.n,
        held: assetFileHeld(db, file),
        pinned: assetFilePinned(db, file),
      },
    };
  })();
}
