import { unitTextPayloadSql } from './unitTextIdentity';
import { rejectPendingLayerEdit } from './sourceAlignmentGuard';
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { descendantIds } from './layerStructure';
import { listLayerLinks, type LayerHostInput, type LayerLink, type LayerLinkType } from './layers';

type SqliteDatabase = InstanceType<typeof Database>;

const LINK_TYPES: readonly LayerLinkType[] = ['direct', 'free', 'literal', 'pedagogical'];

export interface LayerHostsSet {
  layerId: string;
  /** Ordered, unique, and non-empty. */
  hostLayerIds: string[];
  preferredHostLayerId: string;
  linkType: LayerLinkType;
  linkTypes?: Record<string, LayerLinkType | undefined>;
  /** When set, the preferred link is appended even if that host was already preferred. */
  append?: boolean;
}

export interface LayerHostsClear {
  layerId: string;
  /** Index among roots after the live host links are removed. */
  sortOrder: number;
}

export interface LayerPlace {
  layerId: string;
  /** Preferred host whose children are reordered. Absent means the layer is already a root. */
  hostLayerId?: string;
  /** Insert before this sibling. Absent appends. */
  beforeId?: string;
}

export interface LayerHostsPreview {
  layerId: string;
  removed: Array<{ hostLayerId: string; texts: number; drafts: number }>;
  blocked: boolean;
}

interface CurrentLink {
  linkType: LayerLinkType;
  hostLayerId: string;
  isPreferred: boolean;
  sortOrder: number;
}

interface CheckedHosts {
  manuscriptId: string;
  current: CurrentLink[];
  removed: string[];
}

/** Shared with layer creation. Preferred link appends under its host; others keep their index. */
export function insertHostLinks(
  db: SqliteDatabase,
  layerId: string,
  manuscriptId: string,
  hosts: LayerHostInput[],
  now: string,
): void {
  const layer = db
    .prepare('SELECT tier_type, content_type FROM layers WHERE id = ?')
    .get(layerId) as { tier_type: string; content_type: string } | undefined;
  if (
    layer?.tier_type === 'symbolic-association' &&
    layer.content_type === 'transcription' &&
    hosts.length > 1
  ) {
    throw new Error('orthography layer requires one host');
  }
  for (const host of hosts) {
    const valid = db
      .prepare(
        `SELECT 1 FROM layers WHERE id = ? AND manuscript_id = ?
      AND content_type = 'transcription' AND tier_type = 'time-aligned' AND deleted_at IS NULL`,
      )
      .get(host.hostLayerId, manuscriptId);
    if (valid === undefined || host.hostLayerId === layerId)
      throw new Error('layer host is not a transcription layer');
  }
  if (hosts.length === 0) return;
  const preferredCount = hosts.filter((host) => host.preferred === true).length;
  if (preferredCount > 1) throw new Error('layer has more than one preferred host');
  const preferredIndex =
    preferredCount === 0 ? 0 : hosts.findIndex((host) => host.preferred === true);
  const insert = db.prepare(
    `INSERT INTO layer_links (
      id, manuscript_id, layer_id, host_layer_id, link_type, is_preferred, sort_order, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  // The preferred link's sort order places the layer among its host's children: append it.
  const lastChild = db.prepare(
    `SELECT COALESCE(MAX(sort_order), -1) AS last FROM layer_links
     WHERE host_layer_id = ? AND is_preferred = 1`,
  );
  hosts.forEach((host, index) => {
    const preferred = index === preferredIndex;
    insert.run(
      randomUUID(),
      manuscriptId,
      layerId,
      host.hostLayerId,
      host.linkType ?? 'free',
      preferred ? 1 : 0,
      preferred ? (lastChild.get(host.hostLayerId) as { last: number }).last + 1 : index,
      now,
    );
  });
}

/** How many of this layer's texts sit on hosts that would be detached. Read-only. */
export function previewLayerHosts(
  db: SqliteDatabase,
  input: LayerHostsSet,
  tierType?: string,
): LayerHostsPreview {
  const checked = checkHosts(db, input, tierType);
  const removed = countRemoved(db, input.layerId, checked.removed);
  return {
    layerId: input.layerId,
    removed,
    blocked: removed.some((row) => row.texts + row.drafts > 0),
  };
}

/** Replace the live host links in one transaction. Links to deleted hosts stay as they are. */
export function setLayerHosts(db: SqliteDatabase, input: LayerHostsSet): LayerLink[] {
  rejectPendingLayerEdit(db, input.layerId);
  const write = db.transaction(() => {
    const checked = checkHosts(db, input);
    const removed = countRemoved(db, input.layerId, checked.removed);
    if (removed.some((row) => row.texts + row.drafts > 0)) {
      throw new Error('layer host still has texts');
    }
    const oldPreferred = checked.current.find((link) => link.isPreferred);
    const now = new Date().toISOString();
    deleteLiveLinks(db, input.layerId, checked.removed);
    if (oldPreferred)
      db.prepare('UPDATE layer_links SET is_preferred=0 WHERE layer_id=? AND host_layer_id=?').run(
        input.layerId,
        oldPreferred.hostLayerId,
      );
    const insert = db.prepare(
      `INSERT INTO layer_links (
        id, manuscript_id, layer_id, host_layer_id, link_type, is_preferred, sort_order, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(layer_id,host_layer_id) DO UPDATE SET
        link_type=excluded.link_type,is_preferred=excluded.is_preferred,sort_order=excluded.sort_order`,
    );
    const byHost = new Map(checked.current.map((link) => [link.hostLayerId, link]));
    const lastChild = db.prepare(
      `SELECT COALESCE(MAX(sort_order), -1) AS last FROM layer_links
       WHERE host_layer_id = ? AND is_preferred = 1 AND layer_id <> ?`,
    );
    input.hostLayerIds.forEach((hostId, index) => {
      const preferred = hostId === input.preferredHostLayerId;
      const keepSort = input.append !== true && oldPreferred?.hostLayerId === hostId;
      const current = byHost.get(hostId);
      const sortOrder = preferred
        ? keepSort
          ? oldPreferred.sortOrder
          : (lastChild.get(hostId, input.layerId) as { last: number }).last + 1
        : input.linkTypes !== undefined && current !== undefined
          ? current.sortOrder
          : index;
      insert.run(
        randomUUID(),
        checked.manuscriptId,
        input.layerId,
        hostId,
        input.linkTypes === undefined
          ? input.linkType
          : (input.linkTypes[hostId] ?? current?.linkType ?? input.linkType),
        preferred ? 1 : 0,
        sortOrder,
        now,
      );
    });
    db.prepare('UPDATE layers SET updated_at = ? WHERE id = ?').run(now, input.layerId);
    return listLayerLinks(db, checked.manuscriptId).filter(
      (link) => link.layerId === input.layerId,
    );
  });
  return write();
}

export function previewClearLayerHosts(db: SqliteDatabase, layerId: string): LayerHostsPreview {
  const removed = countRemoved(db, layerId, liveHostIds(db, layerId));
  return { layerId, removed, blocked: removed.some((row) => row.texts + row.drafts > 0) };
}

/** Remove live host links and insert the layer among roots. Translation layers stay linked. */
export function clearLayerHosts(db: SqliteDatabase, input: LayerHostsClear): void {
  rejectPendingLayerEdit(db, input.layerId);
  const write = db.transaction(() => {
    const layer = loadOpenLayer(db, input.layerId);
    if (layer.tierType !== 'time-aligned' || layer.contentType !== 'transcription') {
      throw new Error('layer cannot leave its host');
    }
    const current = liveHostIds(db, input.layerId);
    if (previewClearLayerHosts(db, input.layerId).blocked) {
      throw new Error('layer host still has texts');
    }
    deleteLiveLinks(db, input.layerId, current);
    const roots = rootIds(db, layer.manuscriptId).filter((id) => id !== input.layerId);
    const index = Math.max(0, Math.min(Math.trunc(input.sortOrder), roots.length));
    roots.splice(index, 0, input.layerId);
    writeRootOrder(db, roots);
  });
  write();
}

/** Place a layer among the siblings it already has. One transaction, not a series of swaps. */
export function placeLayer(db: SqliteDatabase, input: LayerPlace): void {
  rejectPendingLayerEdit(db, input.layerId);
  const write = db.transaction(() => {
    const layer = loadOpenLayer(db, input.layerId);
    if (input.hostLayerId !== undefined) {
      const rows = db
        .prepare(
          `SELECT layer_links.id, layer_links.layer_id AS layerId
           FROM layer_links
           JOIN layers ON layers.id = layer_links.layer_id AND layers.deleted_at IS NULL
           WHERE layer_links.host_layer_id = ? AND layer_links.is_preferred = 1
           ORDER BY layer_links.sort_order, layer_links.layer_id`,
        )
        .all(input.hostLayerId) as { id: string; layerId: string }[];
      const ids = rows.map((row) => row.layerId);
      if (!ids.includes(input.layerId)) throw new Error('layer cannot change hosts');
      const linkOf = new Map(rows.map((row) => [row.layerId, row.id]));
      const update = db.prepare('UPDATE layer_links SET sort_order = ? WHERE id = ?');
      moveBefore(ids, input.layerId, input.beforeId).forEach((id, index) => {
        update.run(index, linkOf.get(id));
      });
      return;
    }
    if (liveHostIds(db, layer.id).length > 0) throw new Error('layer cannot change hosts');
    const roots = rootIds(db, layer.manuscriptId);
    if (!roots.includes(layer.id)) throw new Error('layer cannot change hosts');
    writeRootOrder(db, moveBefore(roots, layer.id, input.beforeId));
  });
  write();
}

function loadOpenLayer(db: SqliteDatabase, layerId: string) {
  const layer = db
    .prepare(
      `SELECT layers.id, layers.manuscript_id AS manuscriptId, layers.tier_type AS tierType,
              layers.content_type AS contentType, layers.deleted_at AS deletedAt
       FROM layers
       JOIN manuscripts ON manuscripts.id = layers.manuscript_id AND manuscripts.deleted_at IS NULL
       WHERE layers.id = ?`,
    )
    .get(layerId) as
    | {
        id: string;
        manuscriptId: string;
        tierType: string;
        contentType: string;
        deletedAt: string | null;
      }
    | undefined;
  if (!layer || layer.deletedAt !== null) throw new Error('layer cannot change hosts');
  return layer;
}

function liveHostIds(db: SqliteDatabase, layerId: string): string[] {
  return (
    db
      .prepare(
        `SELECT layer_links.host_layer_id AS hostLayerId
         FROM layer_links
         JOIN layers AS host ON host.id = layer_links.host_layer_id AND host.deleted_at IS NULL
         WHERE layer_links.layer_id = ?`,
      )
      .all(layerId) as { hostLayerId: string }[]
  ).map((row) => row.hostLayerId);
}

function deleteLiveLinks(db: SqliteDatabase, layerId: string, hostIds: readonly string[]): void {
  if (hostIds.length === 0) return;
  const marks = hostIds.map(() => '?').join(', ');
  db.prepare(
    `DELETE FROM unit_texts WHERE layer_id=?
    AND unit_id IN(SELECT id FROM units WHERE layer_id IN (${marks}))
    AND NOT ${unitTextPayloadSql()}
    AND NOT EXISTS(SELECT 1 FROM unit_text_drafts d WHERE d.unit_id=unit_texts.unit_id AND d.layer_id=unit_texts.layer_id)`,
  ).run(layerId, ...hostIds);
  db.prepare(`DELETE FROM layer_links WHERE layer_id = ? AND host_layer_id IN (${marks})`).run(
    layerId,
    ...hostIds,
  );
}

function rootIds(db: SqliteDatabase, manuscriptId: string): string[] {
  return (
    db
      .prepare(
        `SELECT id FROM layers
         WHERE manuscript_id = ? AND deleted_at IS NULL
           AND parent_id IS NULL
           AND id NOT IN (
             SELECT layer_links.layer_id FROM layer_links
             JOIN layers AS host ON host.id = layer_links.host_layer_id AND host.deleted_at IS NULL
           )
         ORDER BY sort_order, id`,
      )
      .all(manuscriptId) as { id: string }[]
  ).map((row) => row.id);
}

function writeRootOrder(db: SqliteDatabase, ids: readonly string[]): void {
  const now = new Date().toISOString();
  const write = db.prepare('UPDATE layers SET sort_order = ?, updated_at = ? WHERE id = ?');
  ids.forEach((id, index) => write.run(index, now, id));
}

function moveBefore(ids: readonly string[], id: string, beforeId: string | undefined): string[] {
  const rest = ids.filter((item) => item !== id);
  const index = beforeId === undefined ? rest.length : rest.indexOf(beforeId);
  rest.splice(index < 0 ? rest.length : index, 0, id);
  return rest;
}

function checkHosts(db: SqliteDatabase, input: LayerHostsSet, tierType?: string): CheckedHosts {
  if (!LINK_TYPES.includes(input.linkType)) throw new Error('layer cannot change hosts');
  if (
    input.hostLayerIds.length === 0 ||
    new Set(input.hostLayerIds).size !== input.hostLayerIds.length
  ) {
    throw new Error('layer cannot change hosts');
  }
  if (!input.hostLayerIds.includes(input.preferredHostLayerId)) {
    throw new Error('layer cannot change hosts');
  }
  const layer = db
    .prepare(
      `SELECT layers.id, layers.manuscript_id AS manuscriptId, layers.tier_type AS tierType,
              layers.content_type AS contentType, layers.conversion_source_json AS conversion, layers.deleted_at AS deletedAt
       FROM layers
       JOIN manuscripts ON manuscripts.id = layers.manuscript_id AND manuscripts.deleted_at IS NULL
       WHERE layers.id = ?`,
    )
    .get(input.layerId) as
    | {
        id: string;
        manuscriptId: string;
        tierType: string;
        contentType: string;
        conversion: string | null;
        deletedAt: string | null;
      }
    | undefined;
  const canChange = (tierType ?? layer?.tierType) === 'symbolic-association';
  if (!layer || layer.deletedAt !== null || !canChange) {
    throw new Error('layer cannot change hosts');
  }
  if (layer.contentType === 'transcription' && input.hostLayerIds.length !== 1) {
    throw new Error('orthography layer requires one host');
  }
  const descendants = new Set(descendantIds(db, layer.id));
  for (const hostId of input.hostLayerIds) {
    const host = db
      .prepare(
        `SELECT id, manuscript_id AS manuscriptId, content_type AS contentType, tier_type AS tierType, modality,
                deleted_at AS deletedAt
         FROM layers WHERE id = ?`,
      )
      .get(hostId) as
      | {
          id: string;
          manuscriptId: string;
          contentType: string;
          tierType: string;
          modality: string;
          deletedAt: string | null;
        }
      | undefined;
    if (
      !host ||
      host.deletedAt !== null ||
      host.manuscriptId !== layer.manuscriptId ||
      host.contentType !== 'transcription' ||
      host.tierType !== 'time-aligned' ||
      (layer.conversion !== null && host.modality !== 'text') ||
      host.id === layer.id
    ) {
      throw new Error('layer host is not a transcription layer');
    }
    if (descendants.has(host.id)) throw new Error('layer host would form a cycle');
  }
  const current = db
    .prepare(
      `SELECT layer_links.host_layer_id AS hostLayerId, layer_links.is_preferred AS isPreferred,
              layer_links.link_type AS linkType,
              layer_links.sort_order AS sortOrder
       FROM layer_links
       JOIN layers AS host ON host.id = layer_links.host_layer_id AND host.deleted_at IS NULL
       WHERE layer_links.layer_id = ?`,
    )
    .all(input.layerId) as {
    hostLayerId: string;
    isPreferred: number;
    sortOrder: number;
    linkType: LayerLinkType;
  }[];
  const next = new Set(input.hostLayerIds);
  return {
    manuscriptId: layer.manuscriptId,
    current: current.map((row) => ({
      hostLayerId: row.hostLayerId,
      linkType: row.linkType,
      isPreferred: row.isPreferred === 1,
      sortOrder: row.sortOrder,
    })),
    removed: current.map((row) => row.hostLayerId).filter((id) => !next.has(id)),
  };
}

function countRemoved(
  db: SqliteDatabase,
  layerId: string,
  hostIds: readonly string[],
): LayerHostsPreview['removed'] {
  const texts = db.prepare(
    `SELECT COUNT(*) AS n FROM unit_texts
     JOIN units ON units.id = unit_texts.unit_id
     WHERE unit_texts.layer_id = ? AND units.layer_id = ? AND ${unitTextPayloadSql()}`,
  );
  const drafts = db.prepare(
    `SELECT COUNT(*) AS n FROM unit_text_drafts
     JOIN units ON units.id = unit_text_drafts.unit_id
     WHERE unit_text_drafts.layer_id = ? AND units.layer_id = ?`,
  );
  return hostIds.map((hostLayerId) => ({
    hostLayerId,
    texts: (texts.get(layerId, hostLayerId) as { n: number }).n,
    drafts: (drafts.get(layerId, hostLayerId) as { n: number }).n,
  }));
}
