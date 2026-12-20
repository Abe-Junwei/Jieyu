import type Database from 'better-sqlite3';
import { readHistory, removeFrames, type HistoryScope } from './sessionHistory';
import { retargetMetadataHistory } from './projectMetadata';

type Db = InstanceType<typeof Database>;
const embedded = new Set([
  'custom_fields_json',
  'jieyu_json',
  'analysis_graph_json',
  'graph_json',
  'definition_revisions_json',
]);
/** Only typed field references count. A note or transcript containing the UUID is unrelated. */
function depends(value: unknown, id: string, fieldBag = false): boolean {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((v) => depends(v, id));
  const record = value as Record<string, unknown>;
  if (
    record.definitionId === id ||
    record.definition_id === id ||
    (fieldBag && Object.hasOwn(record, id))
  )
    return true;
  for (const [key, child] of Object.entries(record)) {
    if (embedded.has(key) && typeof child === 'string' && child.includes(id)) {
      if (depends(JSON.parse(child), id, key === 'custom_fields_json')) return true;
    } else if (key === 'senseCustomFields' && child !== null && typeof child === 'object') {
      if (Object.values(child).some((bag) => depends(bag, id, true))) return true;
    } else if (
      depends(child, id, key === 'fieldValues' || key === 'customFields' || key === 'fields')
    )
      return true;
  }
  return false;
}
export function purgeFieldHistory(db: Db, id: string, sessionId: string) {
  const rows = db
    .prepare('SELECT operation_id,kind,result_json FROM edit_receipts WHERE instr(result_json,?)>0')
    .all(id) as { operation_id: string; kind: string; result_json: string }[];
  // Keep the operation identity reserved. Repeating a redacted creation must not recreate its value.
  const redact = db.prepare(
    "UPDATE edit_receipts SET digest=?,result_json='null' WHERE operation_id=?",
  );
  for (const row of rows) {
    const value = JSON.parse(row.result_json) as { id?: string } | null;
    if ((row.kind.startsWith('customFields.') && value?.id === id) || depends(value, id))
      redact.run('0'.repeat(64), row.operation_id);
  }
  if (sessionId === '') return;
  const ids = new Set<string>(),
    scopes = new Set<HistoryScope>();
  for (const book of readHistory().books.get(sessionId)?.values() ?? []) {
    for (const frame of [...book.undo, ...book.redo]) {
      const { edit } = frame;
      if ((edit.kind === 'fieldDefinition' && edit.undo.id === id) || depends(edit.undo, id)) {
        ids.add(frame.frameId);
        if (edit.kind === 'fieldValue' || edit.kind === 'fieldDefinition')
          for (const scope of frame.scopeIds) scopes.add(scope);
      }
    }
  }
  removeFrames(sessionId, ids);
  const active = [...scopes].filter(
    (s) =>
      !s.startsWith('manuscript/') ||
      db.prepare('SELECT 1 FROM manuscripts WHERE id=? AND deleted_at IS NULL').get(s.slice(11)) !==
        undefined,
  );
  retargetMetadataHistory(db, sessionId, active);
}
