import { randomUUID } from 'node:crypto';
import { values, planBatchTarget } from './fieldworkBatchPlan';
import type Database from 'better-sqlite3';
import { withEditReceipt } from './editReceipts';
import { readHistory, rememberHistoryFrame, withHistoryTransaction } from './sessionHistory';
import { materialTerms } from './materialOptions';
import { writeRelations } from './materialRelations';
import { same } from './participantWriteRelations';
import { replacementTerms, type MaterialTerm } from './materialTypes';
import type { BatchSelection, BatchRead, BatchInput, BatchResult } from './fieldworkBatchTypes';
import { BatchError, checkBatchInput, checkBatchSelection } from './fieldworkBatchInput';
import {
  requireProject,
  checkLanguages,
  batchScopes,
  currentTarget,
  advance,
  verifyTarget,
} from './fieldworkBatchHistory';
import { assertSelectableLanguage } from './projectLanguages';

type Db = InstanceType<typeof Database>;
function revisions(terms: MaterialTerm[]) {
  return Object.fromEntries(terms.map((t) => [t.id, t.revision]));
}
export function readFieldworkBatch(db: Db, raw: BatchSelection): BatchRead {
  const { projectId, kind, ids } = checkBatchSelection(raw);
  return db.transaction(() => {
    requireProject(db, projectId);
    return {
      projectId,
      kind,
      targets: ids.map((id) => currentTarget(db, { id, kind }).row),
      termRevisions: revisions(materialTerms(db)),
    };
  })();
}
function validateReferences(db: Db, { patch, termRevisions }: BatchInput) {
  checkLanguages(db, values(patch.languages));
  const terms = materialTerms(db);
  const byId = new Map(terms.map((t) => [t.id, t]));
  function check(id: string, kind: MaterialTerm['kind']) {
    const term = byId.get(id);
    if (term?.kind !== kind || term.revision !== termRevisions[id])
      throw new BatchError(
        'TERM_CONFLICT',
        kind === 'role' ? 'patch.people.roles' : 'patch.' + kind + 's',
      );
  }
  for (const person of values(patch.people)) {
    if (db.prepare('SELECT 1 FROM speakers WHERE id=?').get(person.personId) === undefined)
      throw new BatchError('MISSING_PERSON', 'patch.people');
    for (const role of person.roles) check(role, 'role');
  }
  for (const id of values(patch.genres)) check(id, 'genre');
  for (const id of values(patch.keywords)) check(id, 'keyword');
  return revisions(terms);
}
function commit(db: Db, sessionId: string, input: BatchInput): BatchResult {
  const { projectId, kind, operationId, patch } = input;
  const termRevisions = validateReferences(db, input);
  const selection = input.targets.map((basis) => {
    const target = { kind, id: basis.id };
    const { row, side } = currentTarget(db, target);
    if (row.expectedGeneration !== basis.expectedGeneration)
      throw new BatchError('STALE_GENERATION', 'expectedGeneration', target);
    if (row.expectedRevision !== basis.expectedRevision)
      throw new BatchError('STALE_REVISION', 'expectedRevision', target);
    let next: ReturnType<typeof planBatchTarget>;
    try {
      next = planBatchTarget(row, patch);
    } catch (error) {
      if (error instanceof BatchError) throw new BatchError(error.code, error.fieldPath, target);
      throw error;
    }
    if (patch.languages?.action === 'add') {
      const retained = new Set(side.languages.map((item) => item.languageId));
      for (const languageId of patch.languages.values) {
        try {
          assertSelectableLanguage(db, languageId, retained);
        } catch {
          throw new BatchError('MISSING_LANGUAGE', 'languages', target);
        }
      }
    }
    if (next.capture && side.capture === null) next.capture.id = randomUUID();
    const destination = { ...side, capture: next.capture, languages: next.languages };
    return {
      basis,
      target,
      side,
      destination,
      changed: next.changed,
      before: row.relations,
      after: next.relations,
    };
  });
  batchScopes(
    db,
    selection.filter((t) => !t.changed).map((t) => t.target),
  );
  const changes = selection.filter((t) => t.changed);
  const scopes = batchScopes(
    db,
    changes.map((t) => t.target),
  );
  const written = changes.map(({ target, after, before, basis, side, destination }) => {
    const edit = { ...after, newPeople: [], newTerms: [], termRevisions: {} };
    edit.termRevisions = Object.fromEntries(
      [...replacementTerms(before, edit)].map((id) => [id, termRevisions[id]]),
    );
    const material = writeRelations(db, target, edit);
    if (!same(before, material.before)) throw Error('fieldwork target is stale');
    advance(db, target, basis, side, destination);
    return material;
  });
  const targets = changes.map(({ basis, side, destination, target, after }, i) => {
    const stored = verifyTarget(db, target, basis, side, destination, after);
    return {
      ...basis,
      expectedRevision: stored.row.expectedRevision,
      before: side,
      after: stored.side,
      material: written[i]!,
    };
  });
  let frameId: string | null = null;
  if (targets.length > 0) {
    rememberHistoryFrame(
      sessionId,
      { kind: 'fieldworkBatch', undo: { projectId, targets, scopes } },
      scopes,
      { operationId },
    );
    frameId = readHistory().books.get(sessionId)!.get(scopes[0]!)!.undo.at(-1)!.frameId;
  }
  const changed = targets.map(({ id, expectedRevision, expectedGeneration }) => ({
    id,
    expectedRevision,
    expectedGeneration,
  }));
  return {
    projectId,
    kind,
    changed,
    frameId,
    selectedCount: selection.length,
    changedCount: changed.length,
  };
}
export function editFieldworkBatch(db: Db, sessionId: string, raw: BatchInput): BatchResult {
  const input = checkBatchInput(raw);
  return withHistoryTransaction(db, () => {
    requireProject(db, input.projectId);
    return withEditReceipt(
      db,
      {
        operationId: input.operationId,
        kind: 'fieldworkBatch',
        payload: { ...input },
        manuscriptId: () => null,
      },
      () => commit(db, sessionId, input),
    );
  });
}
