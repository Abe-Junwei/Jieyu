import type Database from 'better-sqlite3';
import { manuscriptScope, type HistoryScope } from './sessionHistory';

/** Existing non-undoable writes invalidate their own object books; null denotes a project-wide edit. */
export function invalidatedHistoryScopes(
  db: InstanceType<typeof Database>,
  method: string,
  input: Record<string, unknown>,
): HistoryScope[] | null {
  const ids = new Set<string>();
  const collect = (sql: string, value: unknown) => {
    if (typeof value !== 'string') return;
    for (const row of db.prepare(sql).all(value) as { id: string }[]) ids.add(row.id);
  };
  if (method === 'exchange.importFile' && input.configuration !== undefined) return [];
  if (
    method === 'media.create' ||
    method === 'manuscripts.create' ||
    method === 'manuscripts.createText'
  )
    return [];
  if (
    method.startsWith('layers.') ||
    method.startsWith('recordings.') ||
    method.startsWith('units.') ||
    method.startsWith('points.')
  ) {
    if (typeof input.manuscriptId === 'string') ids.add(input.manuscriptId);
    for (const value of [
      input.layerId,
      input.hostLayerId,
      input.targetLayerId,
      method.startsWith('layers.') ? input.id : undefined,
    ])
      collect('SELECT manuscript_id AS id FROM layers WHERE id=?', value);
    for (const value of [input.unitId, ...(Array.isArray(input.unitIds) ? input.unitIds : [])])
      collect(
        'SELECT l.manuscript_id AS id FROM units u JOIN layers l ON l.id=u.layer_id WHERE u.id=?',
        value,
      );
    if (method.startsWith('points.'))
      collect(
        'SELECT l.manuscript_id AS id FROM points p JOIN layers l ON l.id=p.layer_id WHERE p.id=?',
        input.id,
      );
    return [...ids].map(manuscriptScope);
  }
  if (method.startsWith('manuscripts.'))
    return typeof input.id === 'string' ? [manuscriptScope(input.id)] : null;
  if (method.startsWith('media.')) {
    collect(
      'SELECT id FROM manuscripts WHERE (SELECT media_id FROM project_assets WHERE id=manuscripts.asset_id)=?',
      input.id,
    );
    collect(
      'SELECT m.id FROM manuscripts m JOIN media a ON a.id=(SELECT media_id FROM project_assets WHERE id=m.asset_id) WHERE a.relpath=?',
      input.relpath,
    );
    return [...ids].map(manuscriptScope);
  }
  return null;
}
