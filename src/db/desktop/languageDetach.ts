import type Database from 'better-sqlite3';
import { editDigest } from './editReceipts';
import { readLanguageRemoval, layerUsesDefault } from './languageRemoval';
import { readLayerLanguageMembers } from './layerMetadata';
import { replaceLayerLanguageMembers, assertLayerBridgeOrthography } from './layerLanguages';
import { readMetadata, writeMetadataSnapshot } from './metadataSnapshot';

type Db = InstanceType<typeof Database>;
function layerState(db: Db, id: string) {
  const row = db
    .prepare(
      `SELECT l.language_id languageId,l.manuscript_id manuscriptId FROM layers l
 JOIN manuscripts m ON m.id=l.manuscript_id WHERE l.id=? AND l.deleted_at IS NULL AND m.deleted_at IS NULL`,
    )
    .get(id) as { languageId: string | null; manuscriptId: string } | undefined;
  if (row?.languageId == null) throw Error('layer language is stale');
  return {
    languageId: row.languageId,
    manuscriptId: row.manuscriptId,
    members: readLayerLanguageMembers(db, id),
  };
}
type State = ReturnType<typeof layerState>;
export type LayerDetach = { id: string; before: State; after: State };
export function replayLayerDetach(db: Db, changes: LayerDetach[], forward: boolean) {
  for (const change of changes) {
    const { id } = change;
    const expected = forward ? change.before : change.after;
    const target = forward ? change.after : change.before;
    if (
      editDigest('layer', layerState(db, id)) !== editDigest('layer', expected) ||
      (target.languageId !== expected.languageId && layerUsesDefault(db, id, expected.languageId))
    )
      throw Error('layer language is stale');
    db.prepare('UPDATE layers SET language_id=?,updated_at=? WHERE id=?').run(
      target.languageId,
      new Date().toISOString(),
      id,
    );
    replaceLayerLanguageMembers(db, id, target.languageId, target.members);
    assertLayerBridgeOrthography(
      db,
      id,
      target.members.find((m) => m.languageId === target.languageId)!.orthographyId,
    );
    if (editDigest('layer', layerState(db, id)) !== editDigest('layer', target))
      throw Error('layer language readback failed');
  }
}
/** Check every confirmation against one pre-edit state. Never substitute a different fallback when several languages retire. */
export function detachLanguageUses(db: Db, targets: { id: string; confirmation?: string }[]) {
  const retiring = new Set(targets.map((t) => t.id));
  const manuscripts = new Set<string>();
  const layers = new Map<string, LayerDetach>();
  for (const { id, confirmation } of targets) {
    const preview = readLanguageRemoval(db, id, retiring);
    if (preview.uses.length === 0 && confirmation === undefined) continue;
    if (confirmation !== preview.token || preview.uses.some((u) => u.blocked))
      throw Error('metadata language is in use: ' + id);
    for (const { manuscriptId, layerId } of preview.uses) {
      if (manuscriptId !== undefined) manuscripts.add(manuscriptId);
      if (layerId === undefined || layers.has(layerId)) continue;
      const before = layerState(db, layerId);
      const members = before.members.filter((m) => !retiring.has(m.languageId));
      const languageId = retiring.has(before.languageId)
        ? members[0]?.languageId
        : before.languageId;
      if (languageId === undefined || retiring.has(languageId))
        throw Error('metadata language is in use: ' + id);
      layers.set(layerId, { id: layerId, before, after: { ...before, members, languageId } });
    }
  }
  const detached = [...layers.values()];
  replayLayerDetach(db, detached, true);
  const metadata = [...manuscripts].map((id) => {
    const before = readMetadata(db, 'manuscript', id);
    const keep = (m: { languageId: string }) => !retiring.has(m.languageId);
    const objectLanguages = before.objectLanguages.filter(keep),
      workingLanguages = before.workingLanguages.filter(keep);
    if (objectLanguages.length === 0 || workingLanguages.length === 0)
      throw Error('metadata language is in use: ' + targets[0]!.id);
    const after = writeMetadataSnapshot(
      db,
      { ...before, objectLanguages, workingLanguages },
      before,
    );
    return { before, after };
  });
  return { detached, metadata };
}
