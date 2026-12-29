import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { getProjectIdentity } from './projectIdentity';
import { withEditReceipt } from './editReceipts';
import { editHistory, rememberHistoryFrame, withHistoryTransaction } from './sessionHistory';
import {
  getNamingPreset,
  namingKey,
  normalizePresetName,
  normalizePrefix,
  type NamingPreset,
  type PresetEdit,
} from './namingPresets';

type Db = InstanceType<typeof Database>;
export interface NamingPresetUndo {
  id: string;
  action: PresetEdit['action'];
  before: NamingPreset | null;
  after: NamingPreset | null;
  // Session-local high water also survives temporary absence after undoing creation.
  revision: number;
  usedHigh: number;
}

function same(a: NamingPreset, b: NamingPreset) {
  return (
    a.name === b.name &&
    a.prefix === b.prefix &&
    a.active === b.active &&
    a.nextNumber === b.nextNumber
  );
}

// Only advance frames still tracking this exact transition. A change by another
// session must not silently become undoable here even if it restored the same text.
function retarget(sessionId: string, id: string, revision: number, usedHigh: number) {
  for (const book of editHistory().books.get(sessionId)?.values() ?? []) {
    for (const { edit } of [...book.undo, ...book.redo]) {
      if (
        edit.kind !== 'namingPreset' ||
        edit.undo.id !== id ||
        edit.undo.revision !== revision - 1
      )
        continue;
      edit.undo.revision = revision;
      edit.undo.usedHigh = usedHigh;
    }
  }
}

export function retargetNamingHistory(sessionId: string, preset: NamingPreset) {
  retarget(sessionId, preset.id, preset.revision, preset.usedHigh);
}

function checkAvailability(db: Db, { id, name, prefix }: NamingPreset) {
  const key = namingKey(name);
  if (
    db.prepare('SELECT 1 FROM naming_presets WHERE name_key=? AND id<>?').get(key, id) !== undefined
  )
    throw Error('naming preset name conflict');
  if (
    db
      .prepare(
        `
    SELECT 1 FROM naming_presets WHERE prefix=? AND id<>?
    UNION ALL SELECT 1 FROM naming_prefixes WHERE prefix=? AND preset_id<>?
  `,
      )
      .get(prefix, id, prefix, id) !== undefined
  )
    throw Error('naming preset prefix conflict');
  return key;
}

function write(
  db: Db,
  sessionId: string | null,
  before: NamingPreset | null,
  after: NamingPreset | null,
  revision: number,
) {
  if (after === null) {
    if (sessionId === null || !before || before.usedHigh > 0)
      throw Error('naming preset has been used');
    if (
      db
        .prepare('DELETE FROM naming_presets WHERE id=? AND revision=? AND used_high=0')
        .run(before.id, before.revision).changes !== 1
    )
      throw Error('naming preset is stale');
    retarget(sessionId, before.id, revision, 0);
    return null;
  }
  const { id, name, prefix, nextNumber, active } = after;
  const key = checkAvailability(db, after);
  if (before) {
    if (
      db
        .prepare(
          `UPDATE naming_presets SET name=?,name_key=?,prefix=?,next_number=?,active=?,revision=?
                  WHERE id=? AND revision=?`,
        )
        .run(name, key, prefix, nextNumber, Number(active), revision, id, before.revision)
        .changes !== 1
    )
      throw Error('naming preset is stale');
  } else {
    db.prepare(
      `INSERT INTO naming_presets (id,name,name_key,prefix,next_number,used_high,active,revision)
                VALUES (?,?,?,?,?,0,?,?)`,
    ).run(id, name, key, prefix, nextNumber, Number(active), revision);
  }
  const saved = getNamingPreset(db, id);
  if (
    !same(saved, after) ||
    saved.revision !== revision ||
    saved.usedHigh !== (before?.usedHigh ?? 0)
  )
    throw Error('naming preset readback failed');
  if (sessionId !== null) retargetNamingHistory(sessionId, saved);
  return saved;
}

function checkedNumber(n: number, minimum: number) {
  if (!Number.isSafeInteger(n) || n < minimum || n > 999999999)
    throw Error('naming preset number invalid');
  return n;
}

function target(
  before: NamingPreset | null,
  input: PresetEdit,
  createId: string,
): NamingPreset | null {
  if (input.action === 'create') {
    return {
      id: createId,
      name: normalizePresetName(input.name),
      prefix: normalizePrefix(input.prefix),
      active: true,
      usedHigh: 0,
      revision: 1,
      nextNumber: checkedNumber(input.nextNumber, 1),
    };
  }
  if (!before || input.expectedRevision !== before.revision) throw Error('naming preset is stale');
  if (input.action === 'delete') return null;
  if (input.action === 'disable' || input.action === 'enable')
    return { ...before, active: input.action === 'enable' };
  if (input.action !== 'update') throw Error('naming preset edit invalid');
  return {
    ...before,
    name: normalizePresetName(input.name),
    prefix: normalizePrefix(input.prefix),
    nextNumber:
      input.nextNumber === undefined
        ? before.nextNumber
        : checkedNumber(input.nextNumber, before.usedHigh + 1),
  };
}

function preparePreset(db: Db, input: PresetEdit, preview = false) {
  const before = input.action === 'create' ? null : getNamingPreset(db, input.id);
  const desired = target(before, input, !before && !preview ? randomUUID() : '');
  const unchanged = !!(before && desired && same(before, desired));
  const revision = (before?.revision ?? 0) + (unchanged ? 0 : 1);
  if (!Number.isSafeInteger(revision)) throw Error('naming preset revision invalid');
  return { before, desired, revision, unchanged };
}

type StandalonePreset = Extract<PresetEdit, { action: 'create' | 'update' }>;
export function previewPresetEdit(db: Db, input: StandalonePreset) {
  // Empty IDs cannot exist in naming_presets. Preview never allocates a UUID.
  const { desired, revision } = preparePreset(db, input, true);
  if (!desired) throw Error('naming preset edit invalid');
  checkAvailability(db, desired);
  const { id, name, prefix, nextNumber, active, usedHigh } = desired;
  return { ...(id !== '' ? { id } : {}), name, prefix, nextNumber, active, usedHigh, revision };
}

export function saveStandalonePreset(db: Db, input: StandalonePreset) {
  const { before, desired, revision, unchanged } = preparePreset(db, input);
  if (!desired) throw Error('naming preset edit invalid');
  if (unchanged && before) return before;
  const saved = write(db, null, before, desired, revision);
  if (!saved) throw Error('naming preset readback failed');
  return saved;
}

export function editNamingPreset(
  db: Db,
  sessionId: string,
  input: PresetEdit,
): NamingPreset | null {
  return withHistoryTransaction(db, () =>
    withEditReceipt(
      db,
      {
        operationId: input.operationId,
        kind: 'naming.edit',
        payload: { ...input },
        manuscriptId: () => null,
      },
      () => {
        const project = getProjectIdentity(db);
        if (!project) throw Error('project is missing');
        const { before, desired, revision, unchanged } = preparePreset(db, input);
        if (unchanged) return before;
        const after = write(db, sessionId, before, desired, revision);
        const undo: NamingPresetUndo = {
          id: (after ?? before)!.id,
          action: input.action,
          before,
          after,
          revision,
          usedHigh: after?.usedHigh ?? 0,
        };
        rememberHistoryFrame(sessionId, { kind: 'namingPreset', undo }, [`project/${project.id}`], {
          operationId: input.operationId,
        });
        return after;
      },
    ),
  );
}

// Consumption belongs to the successful import. Replay only restores the editable
// fields and never rewrites historical ownership or the highest used number.
function projected(snapshot: NamingPreset | null, undo: NamingPresetUndo) {
  const state =
    snapshot ?? (undo.usedHigh > 0 && undo.after ? { ...undo.after, active: false } : null);
  return state && { ...state, nextNumber: Math.max(state.nextNumber, undo.usedHigh + 1) };
}

export function replayNamingPreset(
  db: Db,
  sessionId: string,
  undo: NamingPresetUndo,
  redo: boolean,
) {
  const expected = projected(redo ? undo.before : undo.after, undo);
  const desired = projected(redo ? undo.after : undo.before, undo);
  const exists = db.prepare('SELECT 1 FROM naming_presets WHERE id=?').get(undo.id);
  const live = exists !== undefined ? getNamingPreset(db, undo.id) : null;
  if (
    live
      ? !expected ||
        live.revision !== undo.revision ||
        live.usedHigh !== undo.usedHigh ||
        !same(live, expected)
      : !!expected
  )
    throw Error('naming preset is stale');
  if (live && desired && same(live, desired)) return;
  try {
    write(db, sessionId, live, desired, undo.revision + 1);
  } catch (error) {
    if (error instanceof Error && /^naming preset (prefix|name) conflict$/.test(error.message))
      throw Error('naming preset is stale');
    throw error;
  }
}

export function namingHistoryChange(undo: NamingPresetUndo) {
  switch (undo.action) {
    case 'create':
      return undo.usedHigh > 0 ? ('presetCreatedUsed' as const) : ('presetCreated' as const);
    case 'delete':
      return 'presetDeleted' as const;
    case 'enable':
      return 'presetEnabled' as const;
    case 'disable':
      return 'presetDisabled' as const;
    case 'update':
      if (undo.before!.nextNumber !== undo.after!.nextNumber)
        return undo.usedHigh >= undo.before!.nextNumber
          ? ('presetFloor' as const)
          : ('presetAdjusted' as const);
      return 'presetEdited' as const;
  }
}
