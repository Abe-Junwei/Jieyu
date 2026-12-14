import { registrationSnapshot, replayCatalog, type CatalogUndo } from './catalogHistory';
import type Database from 'better-sqlite3';
import { checkMetadataUpdate } from './operationContract';
import { editDigest, withEditReceipt } from './editReceipts';
import { prepareCreationLanguages, type CreationLanguages } from './projectLanguages';
import {
  readMetadata,
  writeMetadataSnapshot,
  type MetadataKind,
  type MetadataSnapshot,
} from './metadataSnapshot';
import { editHistory, rememberHistoryFrame, type HistoryScope } from './sessionHistory';

type SqliteDatabase = InstanceType<typeof Database>;
export interface MetadataUpdate {
  id: string;
  expectedRevision: number;
  expectedGeneration?: number;
  operationId: string;
  patch: CreationLanguages & {
    title?: string;
    description?: string | null;
    fieldValues?: Record<string, unknown>;
  };
}
export interface MetadataUndo {
  registrations?: CatalogUndo[];
  before: MetadataSnapshot[];
  after: MetadataSnapshot[];
  expectedRevisions: number[];
}
export const metadataScope = (value: Pick<MetadataSnapshot, 'kind' | 'id'>): HistoryScope =>
  `${value.kind}/${value.id}`;
const content = ({
  revision: _revision,
  createdAt: _createdAt,
  source: _source,
  ...value
}: MetadataSnapshot) => value;

/** Also used by the shared-frame domain fixture. Public product operations edit one object. */
export function editMetadataBatch(
  db: SqliteDatabase,
  changes: { kind: MetadataKind; input: MetadataUpdate }[],
) {
  return db.transaction(() => {
    const before: MetadataSnapshot[] = [];
    const after: MetadataSnapshot[] = [];
    const registrations: CatalogUndo[] = [];
    const unique = new Set<string>();
    for (const change of changes) {
      const input = checkMetadataUpdate(change.input, change.kind === 'project');
      const current = readMetadata(db, change.kind, input.id);
      const scope = metadataScope(current);
      if (unique.has(scope)) throw new Error('metadata target is duplicated');
      unique.add(scope);
      if (current.kind === 'manuscript' && input.expectedGeneration !== current.lifecycleGeneration)
        throw new Error('manuscript lifecycle conflict');
      if (current.revision !== input.expectedRevision)
        throw new Error('metadata revision conflict');
      const prepared = prepareCreationLanguages(db, input.patch);
      for (const id of prepared.identities.values())
        registrations.push(registrationSnapshot(db, 'language', id));
      for (const id of prepared.orthographies.values())
        registrations.push(registrationSnapshot(db, 'orthography', id));
      const fields = { ...current.fieldValues, ...input.patch.fieldValues };
      for (const [id, value] of Object.entries(fields)) if (value === null) delete fields[id];
      const target = {
        ...current,
        description:
          input.patch.description === undefined ? current.description : input.patch.description,
        title: input.patch.title === undefined ? current.title : { und: input.patch.title },
        objectLanguages: prepared.objectLanguages,
        workingLanguages: prepared.workingLanguages,
        fieldValues: fields,
      };
      // Registration identity maps are private preparation data, never part of a snapshot.
      const saved =
        editDigest('metadata', content(current)) === editDigest('metadata', content(target))
          ? current
          : writeMetadataSnapshot(db, target, current);
      before.push(current);
      after.push(saved);
    }
    return {
      before,
      after,
      ...(registrations.length > 0 ? { registrations } : {}),
      expectedRevisions: after.map((item) => item.revision),
    } satisfies MetadataUndo;
  })();
}
export function updateMetadata(
  db: SqliteDatabase,
  sessionId: string,
  kind: MetadataKind,
  raw: unknown,
): MetadataSnapshot {
  const input = checkMetadataUpdate(raw, kind === 'project');
  return withEditReceipt(
    db,
    {
      operationId: input.operationId,
      kind: kind === 'project' ? 'projectMetadata' : 'manuscriptMetadata',
      payload: { ...input },
      manuscriptId: () => (kind === 'manuscript' ? input.id : null),
    },
    () => {
      const undo = editMetadataBatch(db, [{ kind, input }]);
      if (undo.before[0]!.revision === undo.after[0]!.revision) return undo.after[0]!;
      rememberHistoryFrame(sessionId, { kind: 'metadata', undo }, [
        ...undo.after.map(metadataScope),
      ]);
      return undo.after[0]!;
    },
  );
}

export function replayMetadata(
  db: SqliteDatabase,
  undo: MetadataUndo,
  forward: boolean,
): MetadataSnapshot[] {
  const expected = forward ? undo.before : undo.after;
  const target = forward ? undo.after : undo.before;
  const current = expected.map((item, index) => {
    const actual = readMetadata(db, item.kind, item.id);
    if (
      actual.revision !== undo.expectedRevisions[index] ||
      editDigest('metadata', content(actual)) !== editDigest('metadata', content(item))
    )
      throw new Error('metadata undo is stale');
    return actual;
  });
  try {
    if (forward) for (const entry of undo.registrations ?? []) replayCatalog(db, entry, true);
    const retiringRegistrations = forward
      ? undefined
      : new Set(
          undo.registrations
            ?.filter((entry) => entry.target === 'language')
            .map((entry) => entry.id),
        );
    const saved = target.map((item, index) =>
      writeMetadataSnapshot(db, item, current[index]!, retiringRegistrations),
    );
    if (!forward)
      for (const entry of [...(undo.registrations ?? [])].reverse())
        replayCatalog(db, entry, false);
    undo.expectedRevisions = saved.map((item) => item.revision);
    return saved;
  } catch (error) {
    if (error instanceof Error && /in use|missing|revision/.test(error.message))
      throw new Error('metadata undo is stale');
    throw error;
  }
}
/** Undo/redo advances revisions; older reachable frames keep semantic baselines, not old counters. */
export function retargetMetadataHistory(
  db: SqliteDatabase,
  sessionId: string,
  scopes: HistoryScope[],
): void {
  const touched = new Set(scopes);
  const seen = new Set<string>();
  for (const book of editHistory().books.get(sessionId)?.values() ?? []) {
    for (const frame of [...book.undo, ...book.redo]) {
      if (seen.has(frame.frameId) || frame.edit.kind !== 'metadata') continue;
      seen.add(frame.frameId);
      const undo = frame.edit.undo;
      undo.after.forEach((item, index) => {
        if (touched.has(metadataScope(item)))
          undo.expectedRevisions[index] = readMetadata(db, item.kind, item.id).revision;
      });
    }
  }
}
