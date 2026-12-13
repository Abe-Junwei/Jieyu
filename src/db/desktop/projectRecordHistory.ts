import type Database from 'better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import { getProjectIdentity } from './projectIdentity';
import { rememberHistoryFrame } from './sessionHistory';
import { withEditReceipt } from './editReceipts';

type Db = InstanceType<typeof Database>;
type Row = Record<string, string | number | null> & { id: string };
const tables = {
  source: 'sources',
  conversation: 'conversations',
  message: 'messages',
  bibliography: 'bibliography',
} as const;
type Host = keyof typeof tables;
type Snapshot = { rows: Row[]; fields: Row[] };
export interface ProjectRecordUndo {
  id: string;
  host: Host;
  clear: boolean;
  before: Snapshot;
  after: Snapshot;
}
function snapshot(db: Db, host: Host, id: string, clear: boolean): Snapshot {
  const where = clear ? 'conversation_id=? ORDER BY created_at,rowid' : 'id=?';
  // shortcut: only the edited record or the messages of one cleared conversation.
  const rows = db.prepare(`SELECT * FROM ${tables[host]} WHERE ${where}`).all(id) as Row[];
  const fields = db.prepare(
    'SELECT definition_id,target_type,target_id,value_json,updated_at FROM custom_field_values WHERE target_type=? AND target_id=? ORDER BY definition_id',
  );
  return { rows, fields: rows.flatMap((row) => fields.all(host, row.id) as Row[]) };
}
function content(state: Snapshot) {
  return [state.rows, state.fields].map((rows) =>
    rows.map(({ updated_at: _time, field_revisions_json: _revision, ...value }) => value),
  );
}
export function editProjectRecord<T extends { id: string } | { conversationId: string }>(
  db: Db,
  sessionId: string,
  method: string,
  host: Host,
  input: { operationId?: string; id?: string; conversationId?: string },
  write: () => T,
): T {
  const clear = method === 'messages.clear';
  const patch = method.endsWith('.patch');
  const apply = () => {
    const key = clear ? input.conversationId : input.id;
    const before = key === undefined ? { rows: [], fields: [] } : snapshot(db, host, key, clear);
    const result = write();
    const id = 'id' in result ? result.id : result.conversationId;
    const after = snapshot(db, host, id, clear);
    if (!isDeepStrictEqual(content(before), content(after))) {
      const projectId = getProjectIdentity(db)?.id;
      if (projectId === undefined) throw new Error('project is missing');
      rememberHistoryFrame(
        sessionId,
        { kind: 'projectRecord', undo: { id, host, clear, before, after } },
        [`project/${projectId}`],
      );
    }
    return result;
  };
  // Field patches already check operation identity against diagnostic_deliveries.
  return patch
    ? apply()
    : withEditReceipt(
        db,
        {
          operationId: input.operationId,
          kind: method,
          payload: { ...input },
          manuscriptId: () => null,
        },
        apply,
      );
}
function insert(db: Db, table: string, row: Row) {
  const keys = Object.keys(row);
  db.prepare(
    `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`,
  ).run(...Object.values(row));
}
function revisions(row: Row) {
  return JSON.parse(String(row.field_revisions_json)) as Record<string, number>;
}
export function replayProjectRecord(db: Db, undo: ProjectRecordUndo, redo: boolean) {
  const { id, host, clear } = undo;
  const table = tables[host];
  const expected = redo ? undo.before : undo.after;
  const target = redo ? undo.after : undo.before;
  const current = snapshot(db, host, id, clear);
  if (!isDeepStrictEqual(content(current), content(expected)))
    throw new Error('project record is stale');
  const saved = target.rows[0],
    live = current.rows[0];
  if (saved && live) {
    const changes = { ...saved };
    if (live.field_revisions_json !== undefined) {
      const rev = revisions(live),
        from = revisions(expected.rows[0]!),
        to = revisions(saved);
      for (const key of Object.keys(rev)) if (from[key] !== to[key]) rev[key] = rev[key]! + 1;
      changes.field_revisions_json = JSON.stringify(rev);
    }
    changes.updated_at = new Date().toISOString();
    const columns = Object.keys(changes).filter((key) => key !== 'id');
    db.prepare(
      `UPDATE ${table} SET ${columns.map((key) => key + '=@' + key).join(',')} WHERE id=@id`,
    ).run(changes);
  } else if (live) {
    if (
      host === 'conversation' &&
      db.prepare('SELECT 1 FROM messages WHERE conversation_id=? LIMIT 1').get(id) !== undefined
    )
      throw new Error('conversation is in use');
    for (const row of current.rows) {
      db.prepare('DELETE FROM custom_field_values WHERE target_type=? AND target_id=?').run(
        host,
        row.id,
      );
      db.prepare(`DELETE FROM ${table} WHERE id=?`).run(row.id);
    }
  } else {
    for (const row of target.rows) insert(db, table, row);
    for (const field of target.fields) insert(db, 'custom_field_values', field);
  }
  if (!isDeepStrictEqual(content(snapshot(db, host, id, clear)), content(target)))
    throw new Error('project record readback failed');
}
