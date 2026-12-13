import type Database from 'better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import {
  analysisGraphNodeIds,
  detachAnalysisAssociations,
  getAnalysisCandidate,
  readAnalysisMaterial,
  type AnalysisMaterial,
} from './analysisCandidates';
import { reattach, writeGraph } from './analysisRestore';
import { replaceProjection } from './analysis';
import { withEditReceipt } from './editReceipts';
import { manuscriptScope, rememberHistoryFrame } from './sessionHistory';
type Db = InstanceType<typeof Database>;
type Candidate = Record<string, string | number | null> & { id: string };
type State = Pick<AnalysisMaterial, 'text' | 'graph' | 'graphFingerprint' | 'links' | 'notes'> & {
  candidates: Candidate[];
};
export interface AnalysisUndo {
  unitId: string;
  manuscriptId: string;
  before: State;
  after: State;
}
function snapshot(db: Db, unitId: string): State {
  const { graph, graphFingerprint, links, notes, text } = readAnalysisMaterial(db, unitId);
  // shortcut: the unit's snapshots and suggestions only. Keep only changed rows in the frame.
  const candidates = db
    .prepare('SELECT * FROM analysis_candidates WHERE unit_id=? ORDER BY id')
    .all(unitId) as Candidate[];
  return { graph, graphFingerprint, links, notes, text, candidates };
}
function changed(a: Candidate[], b: Candidate[]) {
  const prior = new Map(b.map((row) => [row.id, row]));
  return a.filter((row) => !isDeepStrictEqual(prior.get(row.id), row));
}
export function editAnalysis<T>(
  db: Db,
  sessionId: string,
  kind: string,
  input: { unitId?: string; candidateId?: string; operationId?: string },
  write: () => T,
) {
  const unitId = input.unitId ?? getAnalysisCandidate(db, input.candidateId!)?.unitId;
  if (unitId === undefined) throw new Error('analysis candidate is missing');
  const { manuscriptId } = readAnalysisMaterial(db, unitId);
  return withEditReceipt(
    db,
    {
      kind,
      operationId: input.operationId,
      payload: { ...input },
      manuscriptId: () => manuscriptId,
    },
    () => {
      const before = snapshot(db, unitId);
      const result = write();
      const after = snapshot(db, unitId);
      if (!isDeepStrictEqual(before, after)) {
        const previous = before.candidates;
        before.candidates = changed(previous, after.candidates);
        after.candidates = changed(after.candidates, previous);
        rememberHistoryFrame(
          sessionId,
          { kind: 'analysis', undo: { unitId, manuscriptId, before, after } },
          [manuscriptScope(manuscriptId)],
        );
      }
      return result;
    },
  );
}
function comparable(state: State) {
  return {
    text: state.text,
    graph: state.graph,
    links: state.links.map(({ updatedAt: _time, ...link }) => link),
    notes: state.notes.map(({ updatedAt: _time, ...note }) => note),
  };
}
export function replayAnalysis(db: Db, undo: AnalysisUndo, redo: boolean) {
  const { unitId } = undo;
  const expected = redo ? undo.before : undo.after;
  const target = redo ? undo.after : undo.before;
  const current = snapshot(db, unitId);
  const ids = new Set([...expected.candidates, ...target.candidates].map((row) => row.id));
  const touched = (state: State) => state.candidates.filter((c) => ids.has(c.id));
  if (
    !isDeepStrictEqual(comparable(current), comparable(expected)) ||
    !isDeepStrictEqual(touched(current), expected.candidates)
  )
    throw new Error('analysis undo is stale');
  const material = readAnalysisMaterial(db, unitId);
  const now = new Date().toISOString();
  detachAnalysisAssociations(db, unitId, analysisGraphNodeIds(material.graph), now);
  if (target.graph === null) {
    replaceProjection(db, unitId, [], []);
    db.prepare(
      'UPDATE units SET analysis_graph_json=NULL, graph_fingerprint=?,analysis_generation=analysis_generation+1,updated_at=? WHERE id=?',
    ).run(target.graphFingerprint, now, unitId);
  } else {
    writeGraph(db, material, target.graph, true);
    reattach(
      db,
      { unitId, links: target.links, notes: target.notes, createdAt: now },
      analysisGraphNodeIds(target.graph),
      now,
    );
  }
  for (const row of expected.candidates)
    db.prepare('DELETE FROM analysis_candidates WHERE id=? AND unit_id=?').run(row.id, unitId);
  for (const row of target.candidates) {
    const keys = Object.keys(row);
    db.prepare(
      `INSERT INTO analysis_candidates (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`,
    ).run(...Object.values(row));
  }
  const result = snapshot(db, unitId);
  if (
    !isDeepStrictEqual(comparable(result), comparable(target)) ||
    !isDeepStrictEqual(touched(result), target.candidates)
  )
    throw new Error('analysis undo readback failed');
}
