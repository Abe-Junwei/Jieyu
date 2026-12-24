import type Database from 'better-sqlite3';
import type { SessionEdit } from './sessionEdit';
import type { RemovedUnit } from './unitSpan';
import { manuscriptScope, readHistory } from './sessionHistory';
type Db = InstanceType<typeof Database>;

/** Read typed temporal payloads only: sort positions, drafts and audio durations are not annotations. */
function historyTimes(edit: SessionEdit): (number | null)[] {
  const tree = (rows: RemovedUnit[]) => rows.flatMap(({ unit }) => [unit.start_ms, unit.end_ms]);
  switch (edit.kind) {
    case 'create':
    case 'delete':
      return tree([edit.undo.tree]);
    case 'deleteMany':
    case 'autoSegment':
    case 'createUntimed':
      return tree(edit.undo.trees);
    case 'saveAndNext':
      return tree(edit.undo.created.trees);
    case 'assignTime':
      return [edit.undo.startMs, edit.undo.endMs];
    case 'clearAlignment':
      return edit.undo.before.flatMap((r) => [r.startMs, r.endMs]);
    case 'split':
      return [
        ...tree(edit.undo.removed),
        ...(edit.undo.clearedAlignment?.before.flatMap((r) => [r.startMs, r.endMs]) ?? []),
      ];
    case 'merge':
      return [
        ...tree(edit.undo.sources),
        ...(edit.undo.clearedTimes?.flatMap((r) => [r.startMs, r.endMs]) ?? []),
      ];
    case 'retime':
      return [
        ...edit.undo.units.flatMap((r) => [
          r.startMs,
          r.endMs,
          Math.round(r.startMs * edit.scale + edit.offsetMs),
          Math.round(r.endMs * edit.scale + edit.offsetMs),
        ]),
        ...edit.undo.points.flatMap((r) => [
          r.timeMs,
          Math.round(r.timeMs * edit.scale + edit.offsetMs),
        ]),
      ];
    case 'edge':
      return [
        edit.undo.from,
        edit.undo.to,
        ...(edit.undo.followers?.flatMap((r) => [r.fromStart, r.fromEnd, r.toStart, r.toEnd]) ??
          []),
      ];
    case 'boundary':
      return [edit.undo.from, edit.undo.to, edit.undo.leftStart, edit.undo.rightEnd];
    case 'span':
      return edit.undo.units.flatMap((row) => [
        row.startMs,
        row.endMs,
        row.startMs + edit.undo.delta,
        row.endMs + edit.undo.delta,
      ]);
    case 'pointCreate':
    case 'pointDelete':
      return [edit.undo.point.timeMs];
    case 'pointMove':
      return [edit.undo.before.timeMs, edit.undo.after.timeMs];
    case 'recording':
    case 'manuscriptLifecycle':
    case 'mediaLifecycle':
    case 'participant':
    case 'speaker':
    case 'catalog':
    case 'fieldValue':
    case 'fieldDefinition':
    case 'lexicon':
    case 'namingPreset':
    case 'projectRecord':
    case 'analysis':
    case 'liftImport':
    case 'fieldworkBatch':
    case 'projectAsset':
    case 'layer':
    case 'language':
    case 'unitRecord':
    case 'manuscriptCreate':
    case 'metadata':
    case 'notes':
    case 'certainty':
    case 'skip':
    case 'clearText':
    case 'text':
    case 'assign':
    case 'pointLabel':
    case 'detachMedia':
    case 'reorder':
    case 'attachMedia':
    case 'sourceAlignment':
    case 'sourceAlignmentComplete':
    case 'sourceRangeReviewClear':
      return [];
    default: {
      const unreachable: never = edit;
      throw new Error(`unknown history time evidence: ${String(unreachable)}`);
    }
  }
}

/** Stop at a source/coordinate switch; earlier evidence belongs to its other side. */
function clockTimes(frames: { edit: SessionEdit }[], direction: 'undo' | 'redo') {
  const times: (number | null)[] = [];
  for (let index = frames.length - 1; index >= 0; index -= 1) {
    const edit = frames[index]!.edit;
    if (edit.kind === 'sourceAlignmentComplete') {
      if (direction === 'undo') {
        times.push(
          ...edit.undo.mappedUnits.flatMap((unit) => [unit.startMs, unit.endMs]),
          ...edit.undo.mappedPoints.map((point) => point.timeMs),
        );
      } else {
        times.push(
          ...edit.undo.units.flatMap((unit) => [unit.startMs, unit.endMs]),
          ...edit.undo.deletedUnits.flatMap(({ unit }) => [unit.start_ms, unit.end_ms]),
          ...edit.undo.points.map((point) => point.timeMs),
          ...edit.undo.deletedPoints.map((point) => point.timeMs),
        );
      }
      break;
    }
    if (edit.kind === 'retime') {
      const offset = direction === 'undo' ? edit.offsetMs : 0;
      const scale = direction === 'undo' ? edit.scale : 1;
      times.push(
        ...edit.undo.units.flatMap((unit) => [
          Math.round(unit.startMs * scale + offset),
          Math.round(unit.endMs * scale + offset),
        ]),
        ...edit.undo.points.map((point) => Math.round(point.timeMs * scale + offset)),
      );
      break;
    }
    // Detaching does not change the annotation clock or release recoverable times.
    if (['attachMedia', 'sourceAlignment'].includes(edit.kind)) break;
    times.push(...historyTimes(edit));
  }
  return times;
}
export function manuscriptSourceTimes(db: Db, id: string) {
  const rows = db
    .prepare(
      `SELECT u.start_ms AS start,u.end_ms AS end,l.deleted_at AS deleted FROM units u JOIN layers l ON l.id=u.layer_id WHERE l.manuscript_id=?
    UNION ALL SELECT p.time_ms,p.time_ms,l.deleted_at FROM points p JOIN layers l ON l.id=p.layer_id WHERE l.manuscript_id=?`,
    )
    .all(id, id) as { start: number | null; end: number | null; deleted: string | null }[];
  const history = [...readHistory().books.values()]
    .flatMap((books) => {
      const book = books.get(manuscriptScope(id));
      return book ? [...clockTimes(book.undo, 'undo'), ...clockTimes(book.redo, 'redo')] : [];
    })
    .filter((n): n is number => n !== null);
  const saved = rows.flatMap((r) => [r.start, r.end]).filter((n): n is number => n !== null);
  const times = [...saved, ...history];
  return {
    locked: times.length > 0,
    minMs: times.length > 0 ? times.reduce((min, n) => Math.min(min, n), Infinity) : null,
    maxMs: times.length > 0 ? times.reduce((max, n) => Math.max(max, n), -Infinity) : null,
    saved: saved.length > 0,
    deleted: rows.some((r) => r.deleted !== null && (r.start !== null || r.end !== null)),
    history: history.length > 0,
  };
}
