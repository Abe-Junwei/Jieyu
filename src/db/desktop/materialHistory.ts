import type Database from 'better-sqlite3';
import { projectAssetUsage } from './projectAssetLifecycle';
import { replayRelations, type MaterialChange } from './materialRelations';
import type { HistoryScope } from './sessionHistory';

type Db = InstanceType<typeof Database>;
export type ReplayContext = { sessionId: string; frameId: string };
export function replayMaterial(
  db: Db,
  change: MaterialChange,
  forward: boolean,
  context?: ReplayContext,
) {
  if (!context) throw Error('material history context is missing');
  try {
    return replayRelations(db, context.sessionId, change, !forward, context.frameId);
  } catch {
    throw Error('material history is stale');
  }
}
export function materialScopes(db: Db, change: MaterialChange): HistoryScope[] {
  return targetScopes(db, change.target);
}
export function targetScopes(db: Db, target: MaterialChange['target']): HistoryScope[] {
  const project = db.prepare('SELECT id FROM project').get() as { id: string };
  const scopes: HistoryScope[] = [`project/${project.id}`];
  if (target.kind === 'manuscript') return [...scopes, `manuscript/${target.id}`];
  const uses = projectAssetUsage(db, target.id);
  for (const link of uses.links)
    if (link.manuscript_id !== null) scopes.push(`manuscript/${link.manuscript_id}`);
  const textOwners = db
    .prepare(
      `SELECT DISTINCT l.manuscript_id id FROM layers l JOIN unit_texts t ON t.layer_id=l.id
 WHERE t.id IN (SELECT value FROM json_each(?)) OR t.id IN
 (SELECT unit_text_id FROM unit_text_audios WHERE id IN (SELECT value FROM json_each(?)))`,
    )
    .all(JSON.stringify(uses.unitTextIds), JSON.stringify(uses.unitTextAudioIds)) as {
    id: string;
  }[];
  for (const id of [...uses.manuscriptIds, ...textOwners.map((t) => t.id)])
    scopes.push(`manuscript/${id}`);
  return scopes;
}
