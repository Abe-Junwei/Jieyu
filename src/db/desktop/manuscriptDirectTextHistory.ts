import type Database from 'better-sqlite3';
import { directTextState } from './manuscriptDirectText';
import {
  manuscriptScope,
  readHistory,
  type HistoryFrame,
  type HistoryScope,
} from './sessionHistory';
import { retargetMetadataHistory } from './projectMetadata';

type Db = InstanceType<typeof Database>;
type State = ReturnType<typeof directTextState>;
export type SourceTransition = { before: State; after: State };
type Direction = 'undo' | 'redo';
const same = (a: State, b: State) => JSON.stringify(a) === JSON.stringify(b);

function grant(frame: HistoryFrame) {
  const { edit } = frame;
  if (
    edit.kind === 'attachMedia' ||
    edit.kind === 'sourceAlignmentComplete' ||
    edit.kind === 'projectAsset'
  )
    return edit.undo.directText;
  return undefined;
}

function affected(db: Db, method: string, input: Record<string, unknown>) {
  const ids = new Set<string>();
  const add = (id: unknown) => {
    if (typeof id === 'string') ids.add(id);
  };
  switch (method) {
    case 'manuscripts.attachMedia':
    case 'manuscripts.detachMedia':
    case 'manuscripts.delete':
    case 'manuscripts.restore':
    case 'manuscripts.metadata.update':
      add(input.id);
      break;
    case 'manuscripts.retime':
    case 'manuscripts.completeSourceAlignment':
      add(input.manuscriptId);
      break;
    case 'assets.link':
    case 'assets.unlink':
    case 'assets.import':
    case 'assets.patch': {
      const target = input.target as { kind: string; id: string } | undefined;
      if (target?.kind === 'manuscript') add(target.id);
      if (typeof input.assetId === 'string') {
        const rows = db
          .prepare(
            `SELECT id FROM manuscripts WHERE asset_id=?
       UNION SELECT manuscript_id AS id FROM project_asset_links WHERE asset_id=? AND manuscript_id IS NOT NULL`,
          )
          .all(input.assetId, input.assetId) as { id: string }[];
        for (const row of rows) add(row.id);
      }
      break;
    }
    case 'media.delete':
    case 'media.restoreRegistered': {
      const rows = db
        .prepare(
          'SELECT id FROM manuscripts WHERE asset_id IN (SELECT id FROM project_assets WHERE media_id=?)',
        )
        .all(input.id) as { id: string }[];
      for (const row of rows) add(row.id);
    }
  }
  return ids;
}

// Store both ends of each transition in the local history transaction. Replay
// can then distinguish its own revision increments from an unrelated writer.
export function beginSourceStep(
  db: Db,
  sessionId: string,
  method: string,
  input: Record<string, unknown>,
) {
  const ids = affected(db, method, input);
  if (ids.size === 0) return;
  const books = () => readHistory().books.get(sessionId);
  const scopes: HistoryScope[] = [...ids].map(manuscriptScope);
  if (method.startsWith('assets.')) {
    const { id } = db.prepare('SELECT id FROM project').get() as { id: string };
    scopes.push(`project/${id}`);
  }
  const previous = new Set(scopes.map((scope) => books()?.get(scope)?.undo.at(-1)?.frameId));
  const before = new Map<string, State>();
  for (const id of ids)
    if (db.prepare('SELECT 1 FROM manuscripts WHERE id=?').get(id) !== undefined)
      before.set(id, directTextState(db, id, true));
  return () => {
    const frame = scopes
      .map((scope) => books()?.get(scope)?.undo.at(-1))
      .find((candidate) => candidate !== undefined && !previous.has(candidate.frameId));
    if (!frame) return;
    const direct = grant(frame);
    for (const [id, start] of before) {
      const initial = direct?.id === id ? direct.initial : start;
      const after = directTextState(db, id, true);
      if (!same(initial, after)) (frame.sources ??= new Map()).set(id, { before: initial, after });
    }
  };
}

function adjacent(sessionId: string, id: string, from: Direction, endpoint: State) {
  const books = readHistory().books.get(sessionId);
  for (const [scope, book] of books ?? []) {
    if (scope !== manuscriptScope(id) && !scope.startsWith('project/')) continue;
    for (let i = book[from].length - 1; i >= 0; i--) {
      const frame = book[from][i]!;
      const transition = frame.sources?.get(id);
      if (!transition) continue;
      if (same(transition[from === 'undo' ? 'after' : 'before'], endpoint))
        return { frame, transition };
      break;
    }
  }
  return undefined;
}

// Capture before applying the inverse. Only the neighbouring edge with an
// identical original boundary can take the new counters from this replay.
export function beginSourceReplay(db: Db, sessionId: string, frame: HistoryFrame, from: Direction) {
  const live = from === 'undo' ? 'after' : 'before';
  const target = from === 'undo' ? 'before' : 'after';
  const previous = frame.edit.kind === 'projectAsset' ? frame.edit.undo[target]?.asset : undefined;
  if (!frame.sources && !previous) return;
  const matches = [...(frame.sources ?? [])].filter(([id, t]) =>
    same(directTextState(db, id, true), t[live]),
  );
  return () => {
    if (previous) {
      const endpoint = JSON.stringify([previous.metadata_revision, previous.updated_at]);
      const stored = db
        .prepare('SELECT metadata_revision,updated_at FROM project_assets WHERE id=?')
        .get(previous.id) as { metadata_revision: number; updated_at: string };
      for (const [scope, book] of readHistory().books.get(sessionId) ?? []) {
        if (!scope.startsWith('project/')) continue;
        for (const { edit } of book[from]) {
          if (edit.kind !== 'manuscriptCreate') continue;
          const stamp = edit.undo.mediaStamp;
          if (
            stamp?.id === previous.id &&
            (stamp.original === endpoint || stamp.expected === endpoint)
          )
            stamp.expected = JSON.stringify([stored.metadata_revision, stored.updated_at]);
        }
      }
    }
    const own = grant(frame);
    if (own) retargetMetadataHistory(db, sessionId, [manuscriptScope(own.id)]);
    for (const [id, t] of matches) {
      const original = t[target];
      const observed = directTextState(db, id, true);
      const revised = {
        ...original,
        lifecycle: observed.lifecycle,
        revision: observed.revision,
        assets: observed.assets,
      };
      if (!same(revised, observed)) continue;
      const next = adjacent(sessionId, id, from, original);
      t[target] = observed;
      if (!next) continue;
      next.transition[live] = observed;
      const change = grant(next.frame);
      if (change?.id === id && same(change.expected, original)) change.expected = observed;
    }
  };
}
