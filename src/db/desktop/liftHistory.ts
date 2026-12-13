import type Database from 'better-sqlite3';
import { assetChange, replayAssetChange, type AssetUndo } from './projectAssetHistory';
import { rememberHistoryFrame } from './sessionHistory';
import { editDigest } from './editReceipts';

type Db = InstanceType<typeof Database>;
export type Entry = { id: string; updated_at: string; [column: string]: string | null };
export interface LiftUndo {
  id: string;
  entries: Entry[];
  assets: AssetUndo[];
}
export function readEntry(db: Db, id: string) {
  return db.prepare("SELECT * FROM lexemes WHERE id=? AND kind='entry'").get(id) as
    Entry | undefined;
}
export function rememberLiftImport(db: Db, sessionId: string, ids: string[], assets: string[]) {
  if (ids.length === 0 && assets.length === 0) return;
  const { id } = db.prepare('SELECT id FROM project').get() as { id: string };
  const links = db.prepare(
    'SELECT asset_id FROM project_asset_links WHERE lexeme_id=? ORDER BY asset_id',
  );
  const entries = ids.map((key) => {
    for (const row of links.all(key) as { asset_id: string }[]) assets.push(row.asset_id);
    return readEntry(db, key)!;
  });
  rememberHistoryFrame(
    sessionId,
    {
      kind: 'liftImport',
      undo: { id, entries, assets: assets.map((key) => assetChange(db, null, key)) },
    },
    [`project/${id}`],
  );
}

export function replayLiftImport(db: Db, undo: LiftUndo, forward: boolean) {
  if (forward) {
    for (const row of undo.entries) insertEntry(db, row);
    for (const asset of undo.assets) replayAssetChange(db, asset, true);
    return;
  }
  const referenced = db.prepare('SELECT 1 FROM token_lexeme_links WHERE lexeme_id=? LIMIT 1');
  const remove = db.prepare('DELETE FROM lexemes WHERE id=?');
  for (const asset of undo.assets)
    if (asset.after?.asset.file_id != null) replayAssetChange(db, asset, false);
  for (const row of undo.entries) {
    const current = readEntry(db, row.id);
    if (
      !current ||
      referenced.get(row.id) !== undefined ||
      editDigest('lift', { ...current, updated_at: row.updated_at }) !== editDigest('lift', row)
    )
      throw new Error('imported entry changed or in use');
    remove.run(row.id);
  }
  for (const asset of undo.assets)
    if (asset.after?.asset.source_file_id != null) replayAssetChange(db, asset, false);
}

export function insertEntry(db: Db, row: Entry) {
  db.prepare(
    `INSERT INTO lexemes(id,kind,entry_json,resource_json,jieyu_json,tags_json,access_rights,provenance_json,created_at,updated_at)
 VALUES(@id,@kind,@entry_json,@resource_json,@jieyu_json,@tags_json,@access_rights,@provenance_json,@created_at,@updated_at)`,
  ).run(row);
}
