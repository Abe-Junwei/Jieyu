import type Database from 'better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import { locateCustomFieldValues, readStoredFieldValue } from './customFields';
import { unitIdOfTarget as linkedUnitId } from './lexemeLink';
import { unitOfTarget as lexemeUnitId } from './lexicon';
import { readStoredContentNote, type ContentNote } from './notes';
import type { DesktopOperations } from './operationContract';
import { historyHoldsIds, readHistory, manuscriptScope, type HistoryScope } from './sessionHistory';

/** Targets used by source alignment guards, including operations with their own undo. */
export function sourceEditScopes(
  db: InstanceType<typeof Database>,
  method: string,
  input: Record<string, unknown>,
): HistoryScope[] {
  const ids = new Set<string>();
  const collect = (sql: string, value: unknown) => {
    if (typeof value !== 'string') return;
    for (const row of db.prepare(sql).all(value) as { id: string }[]) ids.add(row.id);
  };
  if (method === 'manuscripts.retime' && typeof input.manuscriptId === 'string')
    return [manuscriptScope(input.manuscriptId)];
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
    return typeof input.id === 'string' ? [manuscriptScope(input.id)] : [];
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
  return [];
}

type Db = InstanceType<typeof Database>;
function noteScopes(note: ContentNote | null): HistoryScope[] {
  if (!note) return [];
  if (note.manuscriptId !== null) return [manuscriptScope(note.manuscriptId)];
  return note.projectId === null ? [] : [`project/${note.projectId}`];
}

function hostScopes(db: Db, type: string, id: string): HistoryScope[] {
  switch (type) {
    case 'project':
      return [`project/${id}`];
    case 'manuscript':
      return [manuscriptScope(id)];
    case 'note':
      return noteScopes(readStoredContentNote(db, id));
    case 'unit':
      return sourceEditScopes(db, 'units.edit', { unitId: id });
    case 'layer':
      return sourceEditScopes(db, 'layers.edit', { layerId: id });
    case 'media':
      return sourceEditScopes(db, 'media.edit', { id });
    default:
      return [];
  }
}

function onChange(read: () => unknown, scopes: HistoryScope[]) {
  const before = read();
  return () => (isDeepStrictEqual(before, read()) ? [] : scopes);
}

export type ClearMethod = {
  [K in keyof DesktopOperations]: DesktopOperations[K]['undo'] extends 'clear' ? K : never;
}[keyof DesktopOperations];

/** Resolve disappearing hosts before the write. Compare only after the handler succeeds. */
export function prepareHistoryInterruption(
  db: Db,
  sessionId: string,
  method: ClearMethod,
  input: Record<string, unknown>,
): (result: unknown) => HistoryScope[] {
  const held = (ids: Set<string>) =>
    [...(readHistory().books.get(sessionId)?.keys() ?? [])].filter((scope) =>
      historyHoldsIds(sessionId, scope, ids),
    );
  const id = typeof input.id === 'string' ? input.id : '';
  let unitId: string;
  switch (method) {
    case 'notes.create':
      return (result) => noteScopes(result as ContentNote);
    case 'notes.update':
    case 'notes.delete': {
      const before = readStoredContentNote(db, id);
      return (result) => {
        const after = result as ContentNote;
        if (
          method === 'notes.update' &&
          before?.category === after.category &&
          isDeepStrictEqual(before.content, after.content)
        )
          return [];
        return noteScopes(before);
      };
    }
    case 'manuscripts.delete':
    case 'manuscripts.restore':
    case 'manuscripts.purge':
      return onChange(
        () =>
          db.prepare('SELECT lifecycle_generation, deleted_at FROM manuscripts WHERE id=?').get(id),
        [manuscriptScope(id)],
      );
    case 'media.delete':
    case 'media.restoreRegistered':
    case 'media.reregister': {
      const media = () =>
        db
          .prepare(
            'SELECT m.id, m.deleted_at, a.id AS asset FROM media m LEFT JOIN project_assets a ON a.media_id=m.id WHERE m.id=? OR m.relpath=?',
          )
          .all(id, input.relpath ?? null) as { id: string; asset: string | null }[];
      const before = media();
      const scopes = sourceEditScopes(db, method, input);
      return () => {
        const after = media();
        if (isDeepStrictEqual(before, after)) return [];
        const ids = new Set(
          [...before, ...after].flatMap((row) =>
            row.asset !== null ? [row.asset, row.id] : [row.id],
          ),
        );
        return [...new Set([...scopes, ...sourceEditScopes(db, method, input), ...held(ids)])];
      };
    }
    case 'modelRuns.accept': {
      const target = db
        .prepare('SELECT manuscript_id FROM model_runs WHERE id=?')
        .get(input.runId) as { manuscript_id: string } | undefined;
      return () => (target ? [manuscriptScope(target.manuscript_id)] : []);
    }
    case 'customFields.setUnitValue':
    case 'customFields.removeUnitValue':
    case 'customFields.setValue':
    case 'customFields.removeValue': {
      const type = method.endsWith('UnitValue') ? 'unit' : input.targetType;
      const target = method.endsWith('UnitValue') ? input.unitId : input.targetId;
      const definition = input.definitionId;
      if (typeof target !== 'string' || typeof type !== 'string' || typeof definition !== 'string')
        return () => [];
      const scopes = hostScopes(db, type, target);
      if (scopes.length === 0) return () => [];
      return onChange(() => readStoredFieldValue(db, definition, type, target), scopes);
    }
    case 'customFields.updateDefinition':
    case 'customFields.migrateDefinition':
    case 'customFields.purgeDefinition': {
      const definition = method === 'customFields.updateDefinition' ? id : input.definitionId;
      if (typeof definition !== 'string') return () => [];
      const scopes = new Set(held(new Set([definition])));
      for (const host of locateCustomFieldValues(db, definition)) {
        for (const scope of hostScopes(
          db,
          host.unitId !== undefined ? 'unit' : host.targetType,
          host.unitId ?? host.targetId,
        ))
          scopes.add(scope);
      }
      return onChange(
        () =>
          db.prepare('SELECT revision FROM custom_field_definitions WHERE id=?').get(definition),
        [...scopes],
      );
    }
    case 'catalog.updateLanguage':
    case 'orthographies.update':
    case 'bridges.update': {
      const sql =
        method === 'catalog.updateLanguage'
          ? 'SELECT name_json FROM languages WHERE id=?'
          : method === 'orthographies.update'
            ? 'SELECT script_tag FROM orthographies WHERE id=?'
            : 'SELECT rules_json FROM orthography_bridges WHERE id=?';
      return onChange(() => db.prepare(sql).get(id), held(new Set([id])));
    }
    case 'analysis.apply':
    case 'analysis.segmentWords':
    case 'analysis.segmentMorphemes':
    case 'analysis.import':
    case 'analysis.split':
    case 'analysis.merge':
      if (typeof input.unitId !== 'string') throw new Error('missing history interruption target');
      unitId = input.unitId;
      break;
    case 'analysis.accept':
    case 'analysis.restore': {
      const candidate = db
        .prepare('SELECT unit_id FROM analysis_candidates WHERE id=?')
        .get(input.candidateId) as { unit_id: string } | undefined;
      if (!candidate) throw new Error('analysis candidate is missing');
      unitId = candidate.unit_id;
      break;
    }
    case 'lexicon.saveEntry':
    case 'lexicon.linkSense': {
      if (method === 'lexicon.saveEntry' && input.link === undefined) return () => [];
      const link = method === 'lexicon.saveEntry' ? (input.link as Record<string, unknown>) : input;
      if (
        (link.targetType !== 'morpheme' && link.targetType !== 'token') ||
        typeof link.targetId !== 'string'
      )
        throw new Error('link target is invalid');
      unitId = lexemeUnitId(db, link.targetType, link.targetId);
      break;
    }
    case 'lexicon.replaceTokenLink':
    case 'lexicon.clearTokenLink':
    case 'lexicon.createLinkedEntry': {
      const target = method === 'lexicon.createLinkedEntry' ? input.targetId : input.tokenId;
      if (typeof target !== 'string') throw new Error('link target is missing');
      unitId = linkedUnitId(db, target);
      break;
    }
    default:
      throw new Error(`missing history interruption policy: ${method satisfies never}`);
  }
  return onChange(
    () => db.prepare('SELECT graph_fingerprint FROM units WHERE id=?').get(unitId),
    hostScopes(db, 'unit', unitId),
  );
}
