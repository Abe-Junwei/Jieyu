import type Database from 'better-sqlite3';
import { getProjectIdentity } from './projectIdentity';
import {
  readCommittedHistory,
  manuscriptScope,
  type HistoryBook,
  type HistoryScope,
} from './sessionHistory';
import { historyMaterialReader } from './historyMaterialSummary';
import { historyPeopleReader } from './historyPeopleSummary';
import { readStringMap } from './stringMap';

export type HistoryTarget = { kind: 'initial' } | { kind: 'after'; frameId: string };
export interface HistoryJumpRequest {
  scopeId: HistoryScope;
  epoch: number;
  target: HistoryTarget;
  revisions: Record<string, number>;
}

export function readHistorySummary(
  db: InstanceType<typeof Database>,
  sessionId: string,
  epoch: number,
  scopeId: HistoryScope,
) {
  const project = getProjectIdentity(db);
  if (!project) throw new Error('history project is missing');
  const books = readCommittedHistory().books.get(sessionId);
  const scopes: { scopeId: HistoryScope; title: Record<string, string>; deleted: boolean }[] = [
    { scopeId: `project/${project.id}`, title: project.title, deleted: false },
  ];
  // shortcut: the scope picker needs titles for every manuscript, including recoverable deletions.
  const manuscripts = db
    .prepare('SELECT id,title_json,deleted_at FROM manuscripts ORDER BY created_at,id')
    .all() as { id: string; title_json: string; deleted_at: string | null }[];
  for (const row of manuscripts) {
    const key = manuscriptScope(row.id);
    const book = books?.get(key);
    const deleted = row.deleted_at !== null;
    if (deleted && (!book || (book.undo.length === 0 && book.redo.length === 0))) continue;
    scopes.push({ scopeId: key, title: readStringMap(row.title_json), deleted });
  }
  if (!scopes.some((scope) => scope.scopeId === scopeId))
    throw new Error('history scope is missing');
  const book = books?.get(scopeId);
  const revisions: Record<string, number> = { [scopeId]: book?.revision ?? 0 };
  const frames = [...(book?.undo ?? []), ...(book?.redo ?? []).slice().reverse()];
  const peopleFor = historyPeopleReader(db);
  const materialFor = frames.some(({ edit }) => edit.kind === 'projectAsset')
    ? historyMaterialReader(db, books?.get(`project/${project.id}`))
    : undefined;
  const rows = frames.map((frame) => {
    for (const key of frame.scopeIds) revisions[key] = books?.get(key)?.revision ?? 0;
    const asset = frame.edit.kind === 'projectAsset' ? frame.edit.undo : null;
    const before = asset?.before?.asset.display_name,
      after = asset?.after?.asset.display_name;
    const segment = frame.segment;
    const people = peopleFor(frame.edit);
    const material = asset && materialFor?.(asset.id);
    return {
      frameId: frame.frameId,
      kind: frame.edit.kind,
      scopeIds: [...frame.scopeIds],
      ...(people ? { people } : {}),
      ...(segment !== undefined ? { segment } : {}),
      ...(asset
        ? {
            ...(material != null ? { material } : {}),
            renamed: before != null && after != null && before !== after,
          }
        : {}),
    };
  });
  return {
    projectId: project.id,
    sessionId,
    epoch,
    scopeId,
    scopes,
    rows,
    revisions,
    current: book?.undo.at(-1)?.frameId ?? null,
    interruption: structuredClone(book?.interruption ?? null),
  };
}

/** Both stacks store the next step at the end. A target denotes the state after that step. */
export function historyPath(
  books: ReadonlyMap<HistoryScope, HistoryBook> | undefined,
  epoch: number,
  request: HistoryJumpRequest,
) {
  if (request.epoch !== epoch) throw new Error('history session is stale');
  const { scopeId, target, revisions } = request;
  const { undo, redo } = books?.get(scopeId) ?? { undo: [], redo: [] };
  const index =
    target.kind === 'initial' ? -1 : undo.findIndex((frame) => frame.frameId === target.frameId);
  const forward = target.kind === 'after' && index === -1;
  const start = forward ? redo.findIndex((frame) => frame.frameId === target.frameId) : index + 1;
  if (start < 0) throw new Error('history step is stale');
  const frames = (forward ? redo : undo).slice(start).reverse();
  const scopes = new Set([scopeId, ...frames.flatMap((frame) => frame.scopeIds)]);
  if (Object.keys(revisions).length !== scopes.size) throw new Error('history revision is stale');
  for (const scope of scopes) {
    if (revisions[scope] !== (books?.get(scope)?.revision ?? 0))
      throw new Error('history revision is stale');
  }
  return { direction: forward ? ('redo' as const) : ('undo' as const), frames, scopes };
}
