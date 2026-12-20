import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { getProjectIdentity } from './projectIdentity';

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
  project_id: string;
  digest: string;
  result_json: string;
}

function receiptOf(db: SqliteDatabase, operationId: string): ReceiptRow | undefined {
  return db
    .prepare(`SELECT digest, result_json, project_id FROM edit_receipts WHERE operation_id = ?`)
    .get(operationId) as ReceiptRow | undefined;
}

function receiptContext(db: SqliteDatabase, kind: string, payload: Record<string, unknown>) {
  const projectId = getProjectIdentity(db)?.id;
  if (projectId === undefined) throw new Error('project is missing');
  const { operationId: _ignored, ...request } = payload;
  if (kind === 'recordings.attach' && request.bytes instanceof Uint8Array)
    request.bytes = createHash('sha256').update(request.bytes).digest('hex');
  return { projectId, digest: editDigest(kind, { projectId, request }) };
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
  },
  exec: () => T,
): T {
  const { operationId } = receipt;
  if (operationId === undefined) return exec();
  const run = db.transaction((): T => {
    const { projectId, digest } = receiptContext(db, receipt.kind, receipt.payload);
    const row = receiptOf(db, operationId);
    if (row !== undefined) {
      if (row.digest !== digest || row.project_id !== projectId)
        throw new Error('operation id conflict');
      return JSON.parse(row.result_json) as T;
    }
    const value = exec();
    const manuscriptId = receipt.manuscriptId(value);
    if (
      projectId !== undefined &&
      manuscriptId !== null &&
      db.prepare('SELECT id FROM manuscripts WHERE id = ?').get(manuscriptId) === undefined
    )
      throw new Error('receipt manuscript is missing');
    db.prepare(
      `INSERT INTO edit_receipts (operation_id, kind, digest, manuscript_id, result_json, committed_at, project_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      operationId,
      receipt.kind,
      digest,
      manuscriptId,
      JSON.stringify(value ?? null),
      new Date().toISOString(),
      projectId,
    );
    return value;
  });
  return run();
}

export function inspectEditReceipt(
  db: SqliteDatabase,
  input: { operationId: string; kind: string; payload: Record<string, unknown> },
): EditInspection {
  const row = receiptOf(db, input.operationId);
  if (row === undefined) return { status: 'not-submitted' };
  const { projectId, digest } = receiptContext(db, input.kind, input.payload);
  if (row.digest !== digest || row.project_id !== projectId) return { status: 'conflict' };
  return { status: 'committed', result: JSON.parse(row.result_json) as unknown };
}
