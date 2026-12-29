import type Database from 'better-sqlite3';
import { z } from 'zod';
import { publicIdentifier } from './formalText';
import { desktopOperations } from './operationContract';
import { withEditReceipt } from './editReceipts';
import { listLaneLocks, replaceLaneLocks, clearLaneLocks } from './layerLaneLocks';
import { listLayers } from './layers';
import { readProfile } from './speakers';
import { participantRestricted } from './participantRead';
import { rejectPendingLayerEdit } from './sourceAlignmentGuard';

type Db = InstanceType<typeof Database>;
const id = z.string().regex(publicIdentifier);
const target = { manuscriptId: id, layerId: id, speakerId: id };
const base = { projectId: id, operationId: id, ...target };
const index = z.int().nonnegative();
// The timeline allocates one slot per row up to the supplied index, including empty rows.
const lock = z.strictObject({ ...base, laneIndex: index.max(1023) });
const unlock = z.strictObject(base);
const preview = {
  ...target,
  previousLaneIndex: index.nullable(),
  laneIndex: index.nullable(),
  changed: z.boolean(),
  preservedCount: index,
};
const example = { manuscriptId: 'manuscript', layerId: 'layer', speakerId: 'speaker' };
export const laneWrites = [
  {
    command: 'layers.replaceLaneLocks',
    id: 'cli.layerLockSpeaker',
    schema: lock,
    preview,
    example: { ...example, laneIndex: 0 },
    resultKey: 'layerId',
  },
  {
    command: 'layers.clearLaneLocks',
    id: 'cli.layerUnlockSpeaker',
    schema: unlock,
    preview,
    example,
    resultKey: 'layerId',
  },
] as const;
export function checkedLane(method: (typeof laneWrites)[number]['command'], request: unknown) {
  const access = desktopOperations[method].standaloneWrite;
  if (
    access?.method !== method ||
    access.receipt !== method ||
    access.operationId !== 'required' ||
    access.preview !== 'required'
  )
    throw Error();
  if (method === 'layers.replaceLaneLocks') {
    const { projectId, ...input } = lock.parse(request);
    return { projectId, method, kind: method, input } as const;
  }
  const { projectId, ...input } = unlock.parse(request);
  return { projectId, method, kind: method, input } as const;
}
type Action = ReturnType<typeof checkedLane>;
function permitted(db: Db, speakerId: string) {
  const person = readProfile(db, speakerId);
  return (
    person !== null &&
    !participantRestricted(person) &&
    (person.consentStatus === null || person.consentStatus === 'granted')
  );
}
function plan(db: Db, action: Action) {
  const { layerId, manuscriptId, speakerId, operationId } = action.input;
  rejectPendingLayerEdit(db, layerId);
  if (
    !listLayers(db, manuscriptId).some(
      (l) => l.id === layerId && l.tierType === 'time-aligned' && l.contentType === 'transcription',
    ) ||
    !permitted(db, speakerId)
  )
    throw Error();
  const rows = listLaneLocks(db, layerId);
  const previousLaneIndex = rows.find((r) => r.speakerId === speakerId)?.laneIndex ?? null;
  const others = rows.filter((r) => r.speakerId !== speakerId);
  const laneIndex = action.kind === 'layers.replaceLaneLocks' ? action.input.laneIndex : null;
  if (laneIndex !== null && others.some((r) => r.laneIndex === laneIndex)) throw Error();
  const preview = {
    layerId,
    manuscriptId,
    speakerId,
    previousLaneIndex,
    laneIndex,
    changed: previousLaneIndex !== laneIndex,
    preservedCount: others.length,
  };
  if (laneIndex === null) {
    const input = desktopOperations['layers.clearLaneLocks'].check({
      layerId,
      operationId,
      speakerIds: [speakerId],
    });
    return { preview, write: () => clearLaneLocks(db, input) };
  }
  const locks = others.map(({ speakerId, laneIndex }) => ({ speakerId, laneIndex }));
  locks.push({ speakerId, laneIndex });
  const input = desktopOperations['layers.replaceLaneLocks'].check({ layerId, operationId, locks });
  return { preview, write: () => replaceLaneLocks(db, input) };
}
export function lanePreview(db: Db, action: Action) {
  return plan(db, action).preview;
}
export function saveLane(db: Db, action: Action) {
  const { input, kind } = action;
  // Bind the receipt to the single-speaker request, never to a recomputed full layer.
  return withEditReceipt(
    db,
    {
      operationId: input.operationId,
      kind,
      payload: { ...input },
      manuscriptId: () => input.manuscriptId,
    },
    () => plan(db, action).write(),
  );
}
const resultRows = z.array(
  z.object({ layerId: z.string(), speakerId: z.string(), laneIndex: index }),
);
export function laneIdentity(db: Db, action: Action, result: unknown) {
  const { layerId, speakerId } = action.input;
  const rows = resultRows.safeParse(result);
  if (!rows.success || rows.data.some((r) => r.layerId !== layerId) || !permitted(db, speakerId))
    return;
  const own = rows.data.filter((r) => r.speakerId === speakerId);
  if (
    action.kind === 'layers.clearLaneLocks'
      ? own.length !== 0
      : own.length !== 1 || own[0]?.laneIndex !== action.input.laneIndex
  )
    return;
  return { layerId };
}
