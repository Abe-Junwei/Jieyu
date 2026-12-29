import type Database from 'better-sqlite3';
import { z } from 'zod';
import { publicIdentifier } from './formalText';
import { desktopOperations } from './operationContract';
import { showAssetReminder } from './projectAssetLifecycle';
import { getProjectAsset, type AssetSnapshot } from './projectAssets';
import { readAssetSensitivity } from './projectAssetSensitivity';
import { plusUtcDays } from './retention';

type Db = InstanceType<typeof Database>;
const id = z.string().regex(publicIdentifier);
const revision = z.int().nonnegative();
const schema = z.strictObject({
  projectId: id,
  operationId: id,
  assetId: id,
  assetExpectedRevision: revision,
  assetExpectedGeneration: revision,
  acknowledged: z.literal(true),
});
export const reminderWrites = [
  {
    command: 'assets.reminder',
    id: 'cli.assetReminder',
    resultKey: 'assetId',
    schema,
    preview: {
      assetId: id,
      retainUntil: z.string(),
      reminderShownAt: z.string().nullable(),
      startsWaitingPeriod: z.boolean(),
      waitDays: z.literal(7),
    },
    example: {
      assetId: 'asset',
      assetExpectedRevision: 1,
      assetExpectedGeneration: 1,
      acknowledged: true,
    },
  },
] as const;
export function checkedReminder(method: 'assets.reminder', request: unknown) {
  const access = desktopOperations[method].standaloneWrite;
  if (
    access?.method !== method ||
    access.receipt !== method ||
    access.operationId !== 'required' ||
    access.preview !== 'required'
  )
    throw Error();
  const { projectId, assetId, operationId, assetExpectedRevision, assetExpectedGeneration } =
    schema.parse(request);
  return {
    kind: method,
    method,
    projectId,
    input: desktopOperations[method].check({
      assetId,
      operationId,
      assetExpectedRevision,
      assetExpectedGeneration,
    }),
  };
}
type Action = ReturnType<typeof checkedReminder>;
export function reminderPreview(db: Db, { input }: Action) {
  const { assetId } = input;
  const { asset } = getProjectAsset(db, assetId);
  if (
    asset.deleted_at === null ||
    asset.retain_until === null ||
    asset.metadata_revision !== input.assetExpectedRevision ||
    asset.lifecycle_generation !== input.assetExpectedGeneration ||
    asset.retain_until > plusUtcDays(new Date().toISOString(), 7) ||
    readAssetSensitivity(db, assetId).has(assetId)
  )
    throw Error();
  return {
    assetId,
    retainUntil: asset.retain_until,
    reminderShownAt: asset.reminder_shown_at,
    startsWaitingPeriod: asset.reminder_shown_at === null,
    waitDays: 7 as const,
  };
}
export function saveReminder(db: Db, action: Action) {
  reminderPreview(db, action);
  return showAssetReminder(db, action.input);
}
export function reminderIdentity(_db: Db, { input }: Action, result: unknown) {
  const row = (result as AssetSnapshot | null)?.asset;
  if (
    row?.id === input.assetId &&
    row.lifecycle_generation === input.assetExpectedGeneration &&
    row.metadata_revision === input.assetExpectedRevision &&
    typeof row.reminder_shown_at === 'string'
  )
    return { assetId: row.id };
  return undefined;
}
