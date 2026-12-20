import {
  speakerAssignmentBasis,
  type AssignmentChange,
  type AssignmentUnit,
  type RecipientSelection,
} from '../../desktop/speakerAssignmentBasis';
import { manuscriptIdOf } from './unitEdges';
import { resolveUnitTextContext } from './unitTextLayers';
import type Database from 'better-sqlite3';
import { getSpeaker } from './speakers';
import { readStoredUnit, type Unit } from './units';
import { equalRecipients, recipientsOf, writeRecipients } from './unitRecipients';

type Db = InstanceType<typeof Database>;
type Targets = { unitIds: readonly string[] };
type Desired = AssignmentChange | { speakerId: null };
type Identity = Pick<Unit, 'id' | 'layerId' | 'parentUnitId' | 'speakerId'> & RecipientSelection;

export interface SpeakerAssignUndo {
  speakerId: string | null;
  manuscriptId: string;
  rootUnitIds: string[];
  units: Identity[];
  after: Identity[];
}

function person(db: Db, id: string) {
  const profile = getSpeaker(db, id);
  if (!profile) throw Error('speaker is missing');
  return profile;
}

export function resolveAssignedSpeaker(db: Db, result: unknown) {
  const value = result as { speakerId: string; units: AssignmentUnit[] };
  return { speaker: person(db, value.speakerId), units: value.units };
}

type BasisInput = Targets & { speakerId?: string; recipientIds?: string[] };
export function readSpeakerAssignmentBasis(db: Db, input: BasisInput): string {
  const people =
    input.recipientIds?.map((id) => person(db, id)) ??
    (input.speakerId === undefined ? undefined : person(db, input.speakerId));
  const units = speakerTargets(db, input.unitIds);
  const current = new Set(
    units.flatMap((row) => [
      ...(row.speakerId === null ? [] : [row.speakerId]),
      ...(row.recipientIds ?? []),
    ]),
  );
  return speakerAssignmentBasis(
    manuscriptIdOf(db, input.unitIds[0]!),
    input.unitIds,
    units,
    people,
    [...current].map((id) => person(db, id)),
  );
}

export function assertSpeakerAssignment(db: Db, input: BasisInput & { assignmentBasis: string }) {
  if (readSpeakerAssignmentBasis(db, input) !== input.assignmentBasis)
    throw Error('speaker assignment is stale');
}

function identity(unit: Unit): Identity {
  const { id, layerId, parentUnitId, speakerId } = unit;
  return { id, layerId, parentUnitId, speakerId, ...recipientsOf(unit) };
}
function change(before: Identity, desired: Desired, confirm: boolean): Identity {
  if ('speakerId' in desired) {
    const conflict = desired.speakerId !== null && before.recipientIds.includes(desired.speakerId);
    if (conflict && !confirm) throw Error('speaker recipient conflict');
    return {
      ...before,
      speakerId: desired.speakerId,
      recipientIds: before.recipientIds.filter((id) => id !== desired.speakerId),
    };
  }
  const { recipientIds, recipientAction, audience } = desired;
  if (recipientAction === 'remove')
    return {
      ...before,
      recipientIds: before.recipientIds.filter((id) => !recipientIds.includes(id)),
    };
  const ids = [
    ...new Set(
      recipientAction === 'add' ||
        (confirm && before.speakerId !== null && recipientIds.includes(before.speakerId))
        ? [...before.recipientIds, ...recipientIds]
        : recipientIds,
    ),
  ].sort();
  const conflict = before.speakerId !== null && ids.includes(before.speakerId);
  if (conflict && !confirm) throw Error('speaker recipient conflict');
  return { ...before, recipientIds: ids, audience, speakerId: conflict ? null : before.speakerId };
}
// Replay the original assignment outcome, never the segment body or its draft.
export function assignmentResult(rows: Unit[]): AssignmentUnit[] {
  return rows.map((row) => ({
    ...identity(row),
    updatedAt: row.updatedAt,
    interlocutorRevision: row.interlocutorRevision ?? 0,
  }));
}

function same(a: Identity, b: Identity) {
  return (
    a.speakerId === b.speakerId &&
    a.parentUnitId === b.parentUnitId &&
    a.layerId === b.layerId &&
    equalRecipients(a, b)
  );
}
function apply(db: Db, before: Unit[], target: Identity[], afterWrite?: () => void): Unit[] {
  const time = nextAssignmentTime(before);
  const clear = db.prepare('DELETE FROM unit_recipients WHERE unit_id=?');
  const update = db.prepare(
    'UPDATE units SET speaker_id=?, audience=NULL, updated_at=?,interlocutor_revision=interlocutor_revision+1 WHERE id=?',
  );
  for (const row of target) {
    if (row.parentUnitId === null) clear.run(row.id);
    update.run(row.speakerId, time, row.id);
    if (row.parentUnitId === null) writeRecipients(db, row.id, row);
  }
  afterWrite?.();
  const prior = new Map(before.map((row) => [row.id, row]));
  return target.map((row) => {
    const current = readStoredUnit(db, row.id);
    const original = prior.get(row.id)!;
    if (
      !current ||
      !same(identity(current), row) ||
      current.interlocutorRevision !== (original.interlocutorRevision ?? 0) + 1 ||
      current.text !== original.text ||
      current.updatedAt !== time
    )
      throw Error('speaker assign readback failed');
    return current;
  });
}

function assign(db: Db, input: Targets, desired: Desired, afterWrite?: () => void) {
  return db.transaction(() => {
    if ('speakerId' in desired) {
      if (desired.speakerId !== null) person(db, desired.speakerId);
    } else {
      for (const id of desired.recipientIds) person(db, id);
      if (
        input.unitIds.length > 1 &&
        desired.recipientIds.length > 0 &&
        desired.recipientAction === undefined
      )
        throw Error('batch recipients require add or remove');
    }
    const before = speakerTargets(db, input.unitIds);
    const confirm = 'confirm' in desired && desired.confirm === true && input.unitIds.length === 1;
    const units: Identity[] = [],
      after: Identity[] = [],
      affected: Unit[] = [];
    for (const row of before) {
      const prior = identity(row);
      const next = change(prior, desired, confirm);
      if (same(prior, next)) continue;
      units.push(prior);
      after.push(next);
      affected.push(row);
    }
    if (after.length === 0) return { units: [], undo: null };
    const undo: SpeakerAssignUndo = {
      speakerId: after[0]!.speakerId,
      manuscriptId: manuscriptIdOf(db, before[0]!.id),
      rootUnitIds: units.filter((row) => row.parentUnitId === null).map((row) => row.id),
      units,
      after,
    };
    return { units: apply(db, affected, after, afterWrite), undo };
  })();
}

export function assignSpeaker(db: Db, input: Targets & AssignmentChange, afterWrite?: () => void) {
  return assign(db, input, input, afterWrite);
}
export function clearSpeaker(db: Db, input: Targets, afterWrite?: () => void) {
  return assign(db, input, { speakerId: null }, afterWrite);
}

export function undoAssignSpeaker(
  db: Db,
  undo: SpeakerAssignUndo,
  afterWrite?: () => void,
): Unit[] {
  return db.transaction(() => {
    const before = matchingUnits(db, undo, true);
    if (!before) throw Error('speaker assign undo is stale');
    return apply(db, before, undo.units, afterWrite);
  })();
}
export function redoAssignSpeaker(db: Db, undo: SpeakerAssignUndo): Unit[] {
  return db.transaction(() => {
    const before = matchingUnits(db, undo, false);
    if (!before) throw Error('assign redo is stale');
    return apply(db, before, undo.after);
  })();
}

function nextAssignmentTime(units: readonly Unit[]) {
  let time = Date.now();
  for (const unit of units) {
    const previous = Date.parse(unit.updatedAt);
    if (previous >= time) time = previous + 1;
  }
  return new Date(time).toISOString();
}
function matchingUnits(db: Db, undo: SpeakerAssignUndo, after: boolean) {
  try {
    const current = speakerTargets(db, undo.rootUnitIds);
    const byId = new Map(current.map((row) => [row.id, identity(row)]));
    if (manuscriptIdOf(db, current[0]!.id) !== undo.manuscriptId) return null;
    const expected = after ? undo.after : undo.units;
    return expected.length === current.length &&
      expected.every((row) => {
        const now = byId.get(row.id);
        return now !== undefined && same(now, row);
      })
      ? current
      : null;
  } catch {
    return null;
  }
}

function speakerTargets(db: Db, ids: readonly string[]): Unit[] {
  if (ids.length === 0) throw Error('speaker assign is empty');
  if (new Set(ids).size !== ids.length) throw Error('speaker assign ids repeat');
  const load = (id: string) => {
    const unit = readStoredUnit(db, id);
    if (!unit) throw Error('unit is missing');
    resolveUnitTextContext(db, id);
    return unit;
  };
  const rows = ids.map(load);
  if (rows.some((row) => row.layerId !== rows[0]?.layerId))
    throw Error('speaker targets must share the same layer and same manuscript');
  if (rows.some((row) => row.parentUnitId !== null)) throw Error('change the parent unit instead');
  const children = db.prepare('SELECT id FROM units WHERE parent_unit_id=? ORDER BY id');
  for (const row of rows) {
    for (const child of children.all(row.id) as { id: string }[]) rows.push(load(child.id));
  }
  return rows;
}
