import { speakerAssignmentBasis } from '../../desktop/speakerAssignmentBasis';
import { manuscriptIdOf } from './unitEdges';
import { resolveUnitTextContext } from './unitTextLayers';
import type Database from 'better-sqlite3';
import { getSpeaker } from './speakers';
import { readStoredUnit, type Unit } from './units';

type SqliteDatabase = InstanceType<typeof Database>;

export interface SpeakerAssignUndo {
  /** Speaker after the write. `null` means the units were cleared. */
  speakerId: string | null;
  manuscriptId: string;
  rootUnitIds: string[];
  units: { id: string; speakerId: string | null; parentUnitId: string | null; layerId: string }[];
}

export function readSpeakerAssignmentBasis(
  db: SqliteDatabase,
  input: { unitIds: readonly string[]; speakerId?: string },
): string {
  const speaker = input.speakerId === undefined ? undefined : getSpeaker(db, input.speakerId);
  if (speaker === null) throw new Error('speaker is missing');
  return speakerAssignmentBasis(
    manuscriptIdOf(db, input.unitIds[0]!),
    input.unitIds,
    speakerTargets(db, input.unitIds),
    speaker,
  );
}

// Called inside the receipt transaction, only for an uncommitted intent.
export function assertSpeakerAssignment(
  db: SqliteDatabase,
  input: { unitIds: string[]; speakerId?: string; assignmentBasis: string },
) {
  if (readSpeakerAssignmentBasis(db, input) !== input.assignmentBasis)
    throw new Error('speaker assignment is stale');
}

export function assignSpeaker(
  db: SqliteDatabase,
  input: { speakerId: string; unitIds: readonly string[] },
  afterWrite?: () => void,
): { units: Unit[]; undo: SpeakerAssignUndo | null } {
  if (input.unitIds.length === 0) throw new Error('speaker assign is empty');
  if (new Set(input.unitIds).size !== input.unitIds.length) {
    throw new Error('speaker assign ids repeat');
  }
  const write = db.transaction(() => {
    if (getSpeaker(db, input.speakerId) === null) throw new Error('speaker is missing');
    const before = speakerTargets(db, input.unitIds, input.speakerId);
    if (before.every((unit) => unit.speakerId === input.speakerId)) {
      return { units: before, undo: null };
    }
    const now = nextAssignmentTime(before);
    const update = db.prepare('UPDATE units SET speaker_id = ?, updated_at = ? WHERE id = ?');
    for (const unit of before) update.run(input.speakerId, now, unit.id);
    afterWrite?.();
    const units = before.map((unit) => {
      const stored = readStoredUnit(db, unit.id);
      if (!stored || stored.speakerId !== input.speakerId || stored.text !== unit.text) {
        throw new Error('speaker assign readback failed');
      }
      return stored;
    });
    const manuscript = db
      .prepare(`SELECT manuscript_id AS manuscriptId FROM layers WHERE id = ?`)
      .get(before[0]?.layerId) as { manuscriptId: string } | undefined;
    if (!manuscript) throw new Error('unit is missing');
    return {
      units,
      undo: {
        speakerId: input.speakerId,
        manuscriptId: manuscript.manuscriptId,
        rootUnitIds: [...input.unitIds],
        units: before.map(({ id, speakerId, parentUnitId, layerId }) => ({
          id,
          speakerId,
          parentUnitId,
          layerId,
        })),
      },
    };
  });
  return write();
}

export function clearSpeaker(
  db: SqliteDatabase,
  input: { unitIds: readonly string[] },
  afterWrite?: () => void,
): { units: Unit[]; undo: SpeakerAssignUndo | null } {
  if (input.unitIds.length === 0) throw new Error('speaker assign is empty');
  if (new Set(input.unitIds).size !== input.unitIds.length) {
    throw new Error('speaker assign ids repeat');
  }
  const write = db.transaction(() => {
    const before = speakerTargets(db, input.unitIds, null);
    if (before.every((unit) => unit.speakerId === null)) return { units: before, undo: null };
    const now = nextAssignmentTime(before);
    const update = db.prepare('UPDATE units SET speaker_id = NULL, updated_at = ? WHERE id = ?');
    for (const unit of before) update.run(now, unit.id);
    afterWrite?.();
    const units = before.map((unit) => {
      const stored = readStoredUnit(db, unit.id);
      if (!stored || stored.speakerId !== null || stored.text !== unit.text) {
        throw new Error('speaker assign readback failed');
      }
      return stored;
    });
    const manuscript = db
      .prepare(`SELECT manuscript_id AS manuscriptId FROM layers WHERE id = ?`)
      .get(before[0]?.layerId) as { manuscriptId: string } | undefined;
    if (!manuscript) throw new Error('unit is missing');
    return {
      units,
      undo: {
        speakerId: null,
        manuscriptId: manuscript.manuscriptId,
        rootUnitIds: [...input.unitIds],
        units: before.map(({ id, speakerId, parentUnitId, layerId }) => ({
          id,
          speakerId,
          parentUnitId,
          layerId,
        })),
      },
    };
  });
  return write();
}

export function undoAssignSpeaker(
  db: SqliteDatabase,
  undo: SpeakerAssignUndo,
  afterWrite?: () => void,
): Unit[] {
  const write = db.transaction(() => {
    const before = matchingUnits(db, undo, true);
    if (!before) throw new Error('speaker assign undo is stale');
    const now = nextAssignmentTime(before);
    const update = db.prepare('UPDATE units SET speaker_id = ?, updated_at = ? WHERE id = ?');
    for (const unit of undo.units) update.run(unit.speakerId, now, unit.id);
    afterWrite?.();
    return undo.units.map((unit) => {
      const stored = readStoredUnit(db, unit.id);
      if (!stored || stored.speakerId !== unit.speakerId) {
        throw new Error('speaker assign undo readback failed');
      }
      return stored;
    });
  });
  return write();
}

export function speakerAssignmentMatches(
  db: SqliteDatabase,
  undo: SpeakerAssignUndo,
  after: boolean,
): boolean {
  return matchingUnits(db, undo, after) !== null;
}

// A clear followed by undo can restore the same speaker in one clock tick.
function nextAssignmentTime(units: readonly Unit[]) {
  let time = Date.now();
  for (const unit of units) {
    const previous = Date.parse(unit.updatedAt);
    if (previous >= time) time = previous + 1;
  }
  return new Date(time).toISOString();
}

function matchingUnits(db: SqliteDatabase, undo: SpeakerAssignUndo, after: boolean): Unit[] | null {
  try {
    const current = speakerTargets(db, undo.rootUnitIds);
    const byId = new Map(current.map((unit) => [unit.id, unit]));
    return current.length === undo.units.length &&
      undo.units.every((unit) => {
        const now = byId.get(unit.id);
        return (
          now?.speakerId === (after ? undo.speakerId : unit.speakerId) &&
          now.parentUnitId === unit.parentUnitId &&
          now.layerId === unit.layerId
        );
      })
      ? current
      : null;
  } catch {
    return null;
  }
}

function speakerTargets(
  db: SqliteDatabase,
  ids: readonly string[],
  speakerId?: string | null,
): Unit[] {
  const rows = ids.map((id) => {
    const unit = readStoredUnit(db, id);
    if (!unit) throw new Error('unit is missing');
    resolveUnitTextContext(db, id);
    return unit;
  });
  if (rows.some((unit) => unit.layerId !== rows[0]?.layerId)) {
    throw new Error('speaker targets must share the same layer and same manuscript');
  }
  if (speakerId !== undefined) {
    for (const unit of rows) {
      if (
        unit.parentUnitId !== null &&
        readStoredUnit(db, unit.parentUnitId)?.speakerId !== speakerId
      )
        throw new Error('time subdivision speaker differs from its parent');
    }
  }
  const all = new Map(rows.map((unit) => [unit.id, unit]));
  const descendants = db.prepare(`WITH RECURSIVE tree(id) AS (
    SELECT ? UNION SELECT units.id FROM units JOIN tree ON units.parent_unit_id = tree.id
  ) SELECT id FROM tree`);
  for (const root of rows) {
    for (const { id } of descendants.all(root.id) as { id: string }[]) {
      if (all.has(id)) continue;
      const unit = readStoredUnit(db, id);
      if (!unit) throw new Error('unit is missing');
      resolveUnitTextContext(db, id);
      all.set(id, unit);
    }
  }
  return [...all.values()];
}
