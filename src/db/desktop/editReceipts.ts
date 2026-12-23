import { getSpeaker } from './speakers';
import { resolveAssignedSpeaker } from './speakerAssign';
import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { getProjectIdentity } from './projectIdentity';
import { visibleMedia } from './mediaDisplayName';

type SqliteDatabase = InstanceType<typeof Database>;

/** Kinds exposed by units.inspectEdit; private host receipt kinds stay outside this union. */
export type EditReceiptKind =
  | 'assets.purge'
  | 'assets.delete'
  | 'assets.restore'
  | 'assets.reminder'
  | 'assets.patch'
  | 'assets.link'
  | 'assets.import'
  | 'assets.unlink'
  | 'annotationImport'
  | 'layerConversion'
  | 'layerCreate'
  | 'layerMetadata'
  | 'layers.setHosts'
  | 'layers.clearHosts'
  | 'layers.place'
  | 'layers.rename'
  | 'layers.setHeight'
  | 'layers.setStyle'
  | 'layers.move'
  | 'layers.replaceLaneLocks'
  | 'layers.clearLaneLocks'
  | 'layers.delete'
  | 'layers.restore'
  | 'recordings.transcribe'
  | 'recordings.attach'
  | 'recordings.detach'
  | 'media.create'
  | 'media.restoreRegistered'
  | 'media.delete'
  | 'media.reregister'
  | 'recordings.createPair'
  | 'textLanguage'
  | 'unitRecord'
  | 'manuscriptRestore'
  | 'manuscriptDelete'
  | 'naming.edit'
  | 'projectMetadata'
  | 'manuscriptMetadata'
  | 'historyJump'
  | 'historyUndo'
  | 'historyRedo'
  | 'viewText'
  | 'noteCreate'
  | 'notes'
  | 'certainty'
  | 'skip'
  | 'skipMany'
  | 'languageEnsure'
  | 'fieldworkBatch'
  | 'materialTermUpdate'
  | 'languageUpdate'
  | 'orthographyCreate'
  | 'orthographyUpdate'
  | 'bridgeCreate'
  | 'bridgeUpdate'
  | 'customFields.setUnitValue'
  | 'customFields.removeUnitValue'
  | 'customFields.setValue'
  | 'customFields.removeValue'
  | 'customFields.createDefinition'
  | 'customFields.updateDefinition'
  | 'customFields.addOption'
  | 'customFields.updateOptionLabel'
  | 'customFields.importDefinition'
  | 'customFields.migrateDefinition'
  | 'lexicon.saveEntry'
  | 'lexicon.removeSense'
  | 'lexicon.linkSense'
  | 'lexicon.replaceTokenLink'
  | 'lexicon.clearTokenLink'
  | 'lexicon.createLinkedEntry'
  | 'notes.saveLexeme'
  | 'noteUpdate'
  | 'noteDelete'
  | 'sources.create'
  | 'conversations.create'
  | 'messages.append'
  | 'messages.update'
  | 'messages.clear'
  | 'analysis.apply'
  | 'analysis.segmentWords'
  | 'analysis.segmentMorphemes'
  | 'analysis.import'
  | 'analysis.accept'
  | 'analysis.restore'
  | 'analysis.split'
  | 'analysis.merge'
  | 'participantSave'
  | 'speakerCreate'
  | 'createAndAssign'
  | 'assign'
  | 'clearSpeaker'
  | 'create'
  | 'autoSegment'
  | 'moveEdge'
  | 'moveSharedBoundary'
  | 'moveUnit'
  | 'delete'
  | 'deleteMany'
  | 'undo'
  | 'redo'
  | 'split'
  | 'merge'
  | 'pointCreate'
  | 'pointLabel'
  | 'pointMove'
  | 'pointDelete'
  | 'assignTime'
  | 'retime'
  | 'detachMedia'
  | 'clearAlignment'
  | 'createUntimed'
  | 'reorder'
  | 'attachMedia'
  | 'sourceAlignmentBegin'
  | 'sourceAlignmentSave'
  | 'sourceAlignmentCancel'
  | 'sourceAlignmentComplete'
  | 'sourceRangeReviewClear'
  | 'saveAndNext'
  | 'createManuscript'
  | 'createText'
  | 'createConfigured';

export type EditInspection =
  { status: 'committed'; result: unknown } | { status: 'not-submitted' } | { status: 'conflict' };

function stable(value: unknown): string {
  if (value instanceof Uint8Array)
    return JSON.stringify({
      byteSize: value.byteLength,
      byteSha256: createHash('sha256').update(value).digest('hex'),
    });
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** kind + payload without the operation id. */
export function editDigest(kind: string, payload: Record<string, unknown>): string {
  const { operationId: _ignored, ...rest } = payload;
  return createHash('sha256')
    .update(`${kind}\n${stable(rest)}`)
    .digest('hex');
}

interface ReceiptRow {
  kind: string;
  project_id: string;
  digest: string;
  result_json: string;
}

// A field edit owns its id as soon as the project commits, even before diagnostic delivery.
// Backups may carry the original delivery identity, so check the entire open library.
export function hasFieldDelivery(db: SqliteDatabase, operationId: string): boolean {
  return (
    db
      .prepare('SELECT 1 FROM diagnostic_deliveries WHERE operation_id = ? LIMIT 1')
      .get(operationId) !== undefined
  );
}

export function receiptOf(db: SqliteDatabase, operationId: string): ReceiptRow | undefined {
  return db
    .prepare(
      `SELECT kind,digest, result_json, project_id FROM edit_receipts WHERE operation_id = ?`,
    )
    .get(operationId) as ReceiptRow | undefined;
}

export function receiptContext(db: SqliteDatabase, kind: string, payload: Record<string, unknown>) {
  const projectId = getProjectIdentity(db)?.id;
  if (projectId === undefined) throw new Error('project is missing');
  const { operationId: _ignored, ...request } = payload;
  // The transport fingerprint guards the first write. Replay still binds the original grant.
  if (kind === 'annotationImport') delete request.importFingerprint;
  if (kind === 'recordings.attach' && request.bytes instanceof Uint8Array)
    request.bytes = createHash('sha256').update(request.bytes).digest('hex');
  return { projectId, digest: editDigest(kind, { projectId, request }) };
}

// Preserve the committed edit, but never replay a historical source label.
// A replacement source is not part of that edit, even if it shares the bytes.
function replayResult(db: SqliteDatabase, row: ReceiptRow) {
  const value: unknown = JSON.parse(row.result_json);
  if (
    row.kind === 'manuscriptMetadata' &&
    value !== null &&
    typeof value === 'object' &&
    'source' in value
  ) {
    const { id, source } = value as { id?: unknown; source?: { assetId?: unknown } | null };
    const current =
      typeof id === 'string' && typeof source?.assetId === 'string'
        ? db
            .prepare(
              `SELECT a.id AS assetId, a.display_name AS displayName
           FROM manuscripts m JOIN project_assets a ON a.id=m.asset_id
           JOIN media ON media.id=a.media_id
           WHERE m.id=? AND a.id=? AND m.deleted_at IS NULL AND a.deleted_at IS NULL AND ${visibleMedia}`,
            )
            .get(id, source.assetId)
        : undefined;
    return { ...value, source: current ?? null };
  }
  // Only the host's cross-window inspection reads the content-bound identity.
  if (
    (row.kind === 'assets.import' || row.kind === 'annotationImport') &&
    value !== null &&
    typeof value === 'object'
  ) {
    if ('_importDigest' in value) Reflect.deleteProperty(value, '_importDigest');
    if ('_importObjects' in value) Reflect.deleteProperty(value, '_importObjects');
  }
  return value;
}

/**
 * Runs `exec` and writes the receipt in one transaction. A known id with the same digest returns the
 * stored result without running again; a different digest is an operation id conflict.
 */
export function withEditReceipt<T>(
  db: SqliteDatabase,
  receipt: {
    operationId: string | undefined;
    kind: string;
    payload: Record<string, unknown>;
    manuscriptId: (value: T) => string | null;
    importDigest?: () => string;
    importObjects?: import('./importResultIds').ImportRef[];
  },
  exec: () => T,
): T {
  const { operationId } = receipt;
  if (operationId === undefined) return exec();
  const run = db.transaction((): T => {
    if (hasFieldDelivery(db, operationId)) throw new Error('operation id conflict');
    const { projectId, digest } = receiptContext(db, receipt.kind, receipt.payload);
    const row = receiptOf(db, operationId);
    if (row !== undefined) {
      if (row.digest !== digest || row.project_id !== projectId)
        throw new Error('operation id conflict');
      return replayResult(db, row) as T;
    }
    const importDigest = receipt.importDigest?.();
    const value = exec();
    const manuscriptId = receipt.manuscriptId(value);
    if (
      projectId !== undefined &&
      manuscriptId !== null &&
      db.prepare('SELECT id FROM manuscripts WHERE id = ?').get(manuscriptId) === undefined
    )
      throw new Error('receipt manuscript is missing');
    const resultJson = JSON.stringify(
      importDigest === undefined
        ? (value ?? null)
        : { ...value, _importDigest: importDigest, _importObjects: receipt.importObjects },
    );
    db.prepare(
      `INSERT INTO edit_receipts (operation_id, kind, digest, manuscript_id, result_json, committed_at, project_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      operationId,
      receipt.kind,
      digest,
      manuscriptId,
      resultJson,
      new Date().toISOString(),
      projectId,
    );
    const saved = db
      .prepare(
        'SELECT kind,digest,project_id,manuscript_id,result_json FROM edit_receipts WHERE operation_id=?',
      )
      .get(operationId) as
      (ReceiptRow & { kind: string; manuscript_id: string | null }) | undefined;
    if (
      !saved ||
      saved.kind !== receipt.kind ||
      saved.project_id !== projectId ||
      saved.digest !== digest ||
      saved.manuscript_id !== manuscriptId ||
      saved.result_json !== resultJson
    )
      throw Error('receipt readback failed');
    return value;
  });
  return run();
}

type ReceiptRequest = { operationId: string; kind: string; payload: Record<string, unknown> };

function matchesReceipt(db: SqliteDatabase, input: ReceiptRequest, row: ReceiptRow): boolean {
  const { projectId, digest } = receiptContext(db, input.kind, input.payload);
  return row.digest === digest && row.project_id === projectId;
}

// Reopen may need a legacy purge receipt as integrity evidence even when its id is
// ambiguous. This check never returns a stored result or authorizes a retry.
export function matchesStoredPurgeReceipt(
  db: SqliteDatabase,
  input: ReceiptRequest & { kind: 'assets.purge' },
): boolean {
  const row = receiptOf(db, input.operationId);
  return row !== undefined && matchesReceipt(db, input, row);
}

export function inspectEditReceipt(db: SqliteDatabase, input: ReceiptRequest): EditInspection {
  if (hasFieldDelivery(db, input.operationId)) return { status: 'conflict' };
  const row = receiptOf(db, input.operationId);
  if (row === undefined) return { status: 'not-submitted' };
  if (!matchesReceipt(db, input, row)) return { status: 'conflict' };
  const result = replayResult(db, row);
  if (input.kind === 'layerConversion') {
    const layerId = (result as { layerId?: string })?.layerId;
    if (typeof layerId !== 'string') return { status: 'conflict' };
    const undone =
      db.prepare('SELECT 1 FROM layers WHERE id=? AND deleted_at IS NULL').get(layerId) ===
      undefined;
    return { status: 'committed', result: { layerId, undone } };
  }
  if (input.kind === 'speakerCreate') {
    const person = getSpeaker(db, (result as { id: string }).id);
    if (!person) return { status: 'conflict' };
    return { status: 'committed', result: person };
  }
  return {
    status: 'committed',
    result: input.kind === 'createAndAssign' ? resolveAssignedSpeaker(db, result) : result,
  };
}
