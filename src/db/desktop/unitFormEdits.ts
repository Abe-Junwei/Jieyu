import type Database from 'better-sqlite3';
import type { UnitTextContext } from './unitTextLayers';
import { readUnitTextBody } from './unitTextLayers';
import {
  assertFormRanges,
  readFormRanges,
  writeFormRanges,
  type SegmentFormRange,
} from './segmentFormRanges';

type Db = InstanceType<typeof Database>;

export interface UnitFormState {
  textId: string;
  body: string;
  revision: number;
  ranges: SegmentFormRange[];
}
type FormBasis = Pick<UnitFormState, 'textId' | 'revision'>;
export type UnitFormEdit = FormBasis &
  (
    | { type: 'clear'; id: string }
    | {
        type: 'save';
        id: string;
        start: number;
        end: number;
        side: SegmentFormRange['side'];
        counterpart: string | null;
      }
  );
export interface UnitFormHistory {
  id: string;
  body: string;
  before: string;
  after: string;
}

export function readUnitFormState(db: Db, scope: UnitTextContext): UnitFormState | null {
  if (scope.role !== 'transcription') return null;
  const row = readUnitTextBody(db, scope);
  return row.id === null
    ? null
    : {
        textId: row.id,
        body: row.body,
        revision: row.formRevision,
        ranges: readFormRanges(row.formRangesJson),
      };
}

export function planUnitForms(
  db: Db,
  scope: UnitTextContext,
  input: UnitFormEdit,
): UnitFormHistory[] {
  const state = readUnitFormState(db, scope);
  if (!state || state.textId !== input.textId || state.revision !== input.revision)
    throw new Error('segment form selection changed');
  const existing = state.ranges.find((range) => range.id === input.id);
  const next = state.ranges.filter((range) => range.id !== input.id);
  if (input.type === 'save') {
    next.push({
      id: input.id,
      start: input.start,
      end: input.end,
      side: input.side,
      selected: state.body.slice(input.start, input.end),
      counterpart: input.counterpart,
      needsReview: false,
    });
    assertFormRanges(state.body, next, new Set([input.id]));
  } else if (!existing) {
    throw new Error('segment form marker is missing');
  }
  const history = [
    {
      id: state.textId,
      body: state.body,
      before: readUnitTextBody(db, scope).formRangesJson,
      after: writeFormRanges(next),
    },
  ];
  if (!existing || existing.needsReview) {
    const peers = db
      .prepare(
        `
      SELECT unit_texts.id, unit_texts.body, unit_texts.form_ranges_json AS ranges
      FROM unit_texts JOIN layers ON layers.id = unit_texts.layer_id
      WHERE unit_texts.id <> ? AND layers.manuscript_id = ?
        AND EXISTS (SELECT 1 FROM json_each(unit_texts.form_ranges_json)
                    WHERE json_extract(value, '$.id') = ?)
      `,
      )
      .all(state.textId, scope.manuscriptId, input.id) as {
      id: string;
      body: string;
      ranges: string;
    }[];
    if (!existing && peers.length > 0) throw new Error('segment form marker already exists');
    for (const peer of peers) {
      const ranges = readFormRanges(peer.ranges);
      const shared = ranges.find((range) => range.id === input.id);
      if (shared?.needsReview !== true) throw new Error('segment form review changed');
      history.push({
        id: peer.id,
        body: peer.body,
        before: peer.ranges,
        after: writeFormRanges(ranges.filter((range) => range.id !== input.id)),
      });
    }
  }
  return history.filter((item) => item.before !== item.after);
}

export function editUnitForms(
  db: Db,
  scope: UnitTextContext,
  input: UnitFormEdit,
): UnitFormHistory[] {
  const changed = planUnitForms(db, scope, input);
  replayUnitForms(db, changed, true);
  return changed;
}

export function replayUnitForms(
  db: Db,
  history: readonly UnitFormHistory[],
  forward: boolean,
): void {
  const write = db.prepare(
    'UPDATE unit_texts SET form_ranges_json = ? WHERE id = ? AND body = ? AND form_ranges_json = ? RETURNING id',
  );
  for (const item of history) {
    if (
      write.get(
        forward ? item.after : item.before,
        item.id,
        item.body,
        forward ? item.before : item.after,
      ) === undefined
    )
      throw new Error('segment form history is stale');
  }
}
