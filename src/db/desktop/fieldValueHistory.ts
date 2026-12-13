import type Database from 'better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import { withEditReceipt } from './editReceipts';
import { hostScopes } from './historyInvalidation';
import { getProjectIdentity } from './projectIdentity';
import { rememberHistoryFrame } from './sessionHistory';
import {
  readStoredFieldValue,
  requireDefinition,
  setFieldValue,
  removeFieldValue,
} from './customFields';

type Db = InstanceType<typeof Database>;
type Host = { definitionId: string; targetType: string; targetId: string; lexemeId?: string };
export interface FieldValueUndo {
  id: string;
  host: Host;
  before: unknown;
  after: unknown;
}
function read(db: Db, h: Host) {
  return readStoredFieldValue(db, h.definitionId, h.targetType, h.targetId, h.lexemeId);
}
export function editFieldValue<T>(
  db: Db,
  sessionId: string,
  kind: string,
  input: Record<string, unknown>,
  write: (db: Db, input: unknown) => T,
) {
  const { operationId, ...payload } = input;
  return withEditReceipt(
    db,
    { operationId: operationId as string | undefined, kind, payload, manuscriptId: () => null },
    () => {
      const { definitionId, targetType, targetId, unitId, lexemeId } = payload;
      const host = {
        definitionId,
        targetType: unitId === undefined ? targetType : 'unit',
        targetId: unitId ?? targetId,
        ...(lexemeId === undefined ? {} : { lexemeId }),
      } as Host;
      if (
        typeof host.definitionId !== 'string' ||
        typeof host.targetType !== 'string' ||
        typeof host.targetId !== 'string'
      )
        throw new Error('custom field target is missing');
      const before = read(db, host),
        scopes = hostScopes(db, host.targetType, host.targetId);
      const value = write(db, payload);
      const after = read(db, host);
      if (!isDeepStrictEqual(before, after)) {
        if (scopes.length === 0 || host.targetType === 'media') {
          const project = getProjectIdentity(db);
          if (!project) throw new Error('project is missing');
          scopes.push(`project/${project.id}`);
        }
        rememberHistoryFrame(
          sessionId,
          { kind: 'fieldValue', undo: { id: host.targetId, host, before, after } },
          scopes,
        );
      }
      return value;
    },
  );
}
export function replayFieldValue(db: Db, undo: FieldValueUndo, forward: boolean) {
  const { host, before, after } = undo;
  if (!isDeepStrictEqual(read(db, host), forward ? before : after))
    throw new Error('custom field value is stale');
  const value = forward ? after : before;
  if (value === null) removeFieldValue(db, host);
  else
    setFieldValue(db, {
      ...host,
      value,
      expectedRevision: requireDefinition(db, host.definitionId).revision,
    });
}
