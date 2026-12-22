import type Database from 'better-sqlite3';
import type { MaterialOptions, MaterialTarget, MaterialTerm } from './materialTypes';
import { participantRoles } from './participantTypes';
import { readRelations } from './materialRelations';

type Db = InstanceType<typeof Database>;
function identity(db: Db, target: MaterialTarget) {
  const select =
    target.kind === 'asset'
      ? db.prepare(
          'SELECT metadata_revision revision,lifecycle_generation generation,NULL assetId FROM project_assets WHERE id=? AND deleted_at IS NULL',
        )
      : db.prepare(
          'SELECT metadata_revision revision,lifecycle_generation generation,asset_id assetId FROM manuscripts WHERE id=? AND deleted_at IS NULL',
        );
  return select.get(target.id) as
    { revision: number; generation: number; assetId: string | null } | undefined;
}
export function materialOptions(db: Db, target: MaterialTarget): MaterialOptions {
  const current = identity(db, target);
  if (!current) throw Error('material is missing');
  const terms = materialTerms(db);
  const result: MaterialOptions = {
    terms,
    timeline: [],
    source: null,
    revision: current.revision,
    generation: current.generation,
  };
  if (target.kind === 'manuscript') {
    const { assetId } = current;
    if (assetId !== null) {
      try {
        const asset = { kind: 'asset', id: assetId } as const;
        const source = identity(db, asset);
        if (source)
          result.source = {
            assetId,
            revision: source.revision,
            generation: source.generation,
            people: readRelations(db, asset).people,
          };
        else result.sourceError = true;
      } catch {
        result.sourceError = true;
      }
    }
    const mentions = db
      .prepare(
        `WITH roots AS (SELECT u.id,u.speaker_id FROM units u JOIN layers l ON l.id=u.layer_id
 WHERE l.manuscript_id=? AND l.deleted_at IS NULL AND u.parent_unit_id IS NULL)
 SELECT personId,max(spoken) spoken FROM (
 SELECT speaker_id personId,1 spoken FROM roots WHERE speaker_id IS NOT NULL
 UNION ALL SELECT r.person_id,0 FROM unit_recipients r JOIN roots ON r.unit_id=roots.id)
 GROUP BY personId ORDER BY personId`,
      )
      .all(target.id) as { personId: string; spoken: number }[];
    result.timeline = mentions.map(({ personId, spoken }) => ({
      personId,
      roles: spoken === 1 ? ['speaker'] : [],
    }));
  }
  return result;
}

export function materialTerms(db: Db) {
  const rows = db
    .prepare(
      'SELECT id,kind,label,revision,is_builtin FROM participant_terms ORDER BY kind,name_key,id',
    )
    .all() as (Omit<MaterialTerm, 'builtin'> & { is_builtin: number })[];
  const terms: MaterialTerm[] = rows.map(({ is_builtin, ...row }) => ({
    ...row,
    builtin: is_builtin === 1,
  }));
  for (const id of participantRoles)
    if (!terms.some((t) => t.id === id))
      terms.push({ id, label: id, revision: 0, kind: 'role', builtin: true });
  return terms;
}
