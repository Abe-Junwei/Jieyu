import type Database from 'better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import { readAnalysisMaterial, type AnalysisMaterial } from './analysisCandidates';
import { writeGraph } from './analysisRestore';
import { unitIdOfTarget } from './lexemeLink';
import { unitOfTarget } from './lexicon';
import { getProjectIdentity } from './projectIdentity';
import { withEditReceipt } from './editReceipts';
import { rememberHistoryFrame, manuscriptScope, type HistoryScope } from './sessionHistory';
import { readEntry, insertEntry, type Entry } from './liftHistory';

type Db = InstanceType<typeof Database>;
type Graph = NonNullable<AnalysisMaterial['graph']>;
export interface LexiconUndo {
  id: string;
  entry?: { before: Entry | undefined; after: Entry };
  graph?: { unitId: string; manuscriptId: string; before: Graph; after: Graph };
}
function content(row: Entry | undefined) {
  if (!row) return null;
  const { updated_at: _time, ...value } = row;
  return value;
}
export function editLexicon<T>(
  db: Db,
  sessionId: string,
  kind: string,
  input: Record<string, unknown>,
  write: () => T,
): T {
  const { operationId, ...payload } = input;
  return withEditReceipt(
    db,
    { operationId: operationId as string | undefined, kind, payload, manuscriptId: () => null },
    () => {
      const link = (kind === 'lexicon.linkSense' ? input : input.link) as
        { targetType: string; targetId: string } | undefined;
      const token = input.tokenId ?? input.targetId;
      const material = link
        ? readAnalysisMaterial(db, unitOfTarget(db, link.targetType, link.targetId))
        : typeof token === 'string'
          ? readAnalysisMaterial(db, unitIdOfTarget(db, token))
          : null;
      const changesEntry = [
        'lexicon.saveEntry',
        'lexicon.removeSense',
        'lexicon.createLinkedEntry',
        'notes.saveLexeme',
      ].includes(kind);
      const key = kind === 'lexicon.saveEntry' ? input.id : input.lexemeId;
      const before = changesEntry && typeof key === 'string' ? readEntry(db, key) : undefined;
      const result = write();
      const id =
        typeof key === 'string'
          ? key
          : kind === 'lexicon.createLinkedEntry'
            ? (result as { lexemeId: string }).lexemeId
            : kind === 'lexicon.saveEntry'
              ? (result as { id: string }).id
              : String(token);
      const undo: LexiconUndo = { id },
        scopes: HistoryScope[] = [];
      if (changesEntry) {
        const after = readEntry(db, id);
        if (!after) throw new Error('lexeme readback failed');
        if (!isDeepStrictEqual(content(before), content(after))) {
          const project = getProjectIdentity(db);
          if (!project) throw new Error('project is missing');
          undo.entry = { before, after };
          scopes.push(`project/${project.id}`);
        }
      }
      if (material?.graph) {
        const after = readAnalysisMaterial(db, material.unitId);
        if (!after.graph) throw new Error('analysis graph is missing');
        if (material.graphFingerprint !== after.graphFingerprint) {
          undo.graph = {
            unitId: material.unitId,
            manuscriptId: material.manuscriptId,
            before: material.graph,
            after: after.graph,
          };
          scopes.push(manuscriptScope(material.manuscriptId));
        }
      }
      if (scopes.length > 0) rememberHistoryFrame(sessionId, { kind: 'lexicon', undo }, scopes);
      return result;
    },
  );
}
export function replayLexicon(db: Db, undo: LexiconUndo, forward: boolean) {
  const { id, entry, graph } = undo;
  const next = forward ? entry?.after : entry?.before;
  if (entry) {
    const previous = forward ? entry.before : entry.after;
    if (!isDeepStrictEqual(content(readEntry(db, id)), content(previous)))
      throw new Error('lexeme is stale');
    if (next) {
      if (!previous) insertEntry(db, next);
      else
        db.prepare(
          `UPDATE lexemes SET entry_json=@entry_json,jieyu_json=@jieyu_json,tags_json=@tags_json,access_rights=@access_rights,updated_at=@updated_at WHERE id=@id`,
        ).run(next);
    }
  }
  if (graph) {
    const material = readAnalysisMaterial(db, graph.unitId);
    if (
      material.manuscriptId !== graph.manuscriptId ||
      !isDeepStrictEqual(material.graph, forward ? graph.before : graph.after)
    )
      throw new Error('lexeme link is stale');
    writeGraph(db, material, forward ? graph.after : graph.before, true);
  }
  if (entry && !next) {
    // syncProjectedLinks detaches removed links. Only drop this creation's projection.
    if (graph) {
      const remove = db.prepare(
        "DELETE FROM token_lexeme_links WHERE id=? AND lexeme_id=? AND attachment='detached'",
      );
      for (const relation of graph.after.relations)
        if (relation.link?.lexemeId === id) remove.run(relation.id, id);
    }
    if (
      db.prepare('SELECT 1 FROM token_lexeme_links WHERE lexeme_id=? LIMIT 1').get(id) !== undefined
    )
      throw new Error('lexeme is still in use');
    db.prepare("DELETE FROM lexemes WHERE id=? AND kind='entry'").run(id);
  }
  if (entry && !isDeepStrictEqual(content(readEntry(db, id)), content(next)))
    throw new Error('lexeme replay readback failed');
}
