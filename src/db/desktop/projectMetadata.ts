import { hasIdentifierLedger, readNumberState, writeProjectShortCode } from './projectIdentifiers';
import { retargetBatch } from './fieldworkBatchHistory';
import { writeRelations, materialReceipt } from './materialRelations';
import { materialScopes, replayMaterial, type ReplayContext } from './materialHistory';
import type { MaterialChange } from './materialRelations';
import { detachLanguageUses, replayLayerDetach, type LayerDetach } from './languageDetach';
import { updateProjectLanguage } from './catalog';
import type { LanguageEdit } from './languageProfile';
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
    material?: import('./materialTypes').MaterialEdit;
    languageProfile?: Pick<LanguageEdit, 'id' | 'expectedRevision'> & {
      change: Extract<LanguageEdit['change'], { action: 'profile' }>;
    };
    removeLanguages?: (Pick<LanguageEdit, 'id' | 'expectedRevision'> & { confirmation?: string })[];
    title?: string;
    description?: string | null;
    fieldValues?: Record<string, unknown>;
  };
}
export type ProjectSnapshot = MetadataSnapshot & {
  numberState?: ReturnType<typeof readNumberState>;
};
export interface ShortCodeUpdate {
  projectId: string;
  expectedMetadataRevision: number;
  operationId: string;
  shortCode: string;
}
export interface ShortCodeResult {
  projectId: string;
  revision: number;
  shortCode: string;
}
export function readProjectSnapshot(db: SqliteDatabase, id: string): ProjectSnapshot {
  const snapshot = readMetadata(db, 'project', id);
  return hasIdentifierLedger(db) ? { ...snapshot, numberState: readNumberState(db) } : snapshot;
}

export function updateProjectShortCode(
  db: SqliteDatabase,
  sessionId: string,
  input: ShortCodeUpdate,
): ShortCodeResult {
  return withEditReceipt(
    db,
    {
      operationId: input.operationId,
      kind: 'projectShortCode',
      payload: { ...input },
      manuscriptId: () => null,
    },
    () => {
      const { projectId, expectedMetadataRevision, shortCode } = input;
      const before = readMetadata(db, 'project', projectId);
      if (!hasIdentifierLedger(db)) throw Error('project numbering unavailable');
      const previous = readNumberState(db).shortCode;
      const revision = writeProjectShortCode(db, projectId, expectedMetadataRevision, shortCode);
      const after = readMetadata(db, 'project', projectId);
      const scope = metadataScope(before);
      // An earlier project frame must remain reachable when the first number removes this step.
      retargetMetadataHistory(db, sessionId, [scope]);
      rememberHistoryFrame(
        sessionId,
        {
          kind: 'metadata',
          undo: {
            shortCode: { before: previous, after: shortCode },
            before: [before],
            after: [after],
            expectedRevisions: [revision],
          },
        },
        [scope],
      );
      return { projectId, revision, shortCode };
    },
  );
}
export interface MetadataUndo {
  shortCode?: { before: string; after: string };
  material?: MaterialChange;
  detached?: LayerDetach[];
  profiles?: CatalogUndo[];
  removals?: CatalogUndo[];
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
    let material: MaterialChange | undefined;
    const before: MetadataSnapshot[] = [];
    const after: MetadataSnapshot[] = [];
    const detached: LayerDetach[] = [];
    const profiles: CatalogUndo[] = [];
    const removals: CatalogUndo[] = [];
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
      const { languageProfile, removeLanguages = [] } = input.patch;
      const retiring = new Set(removeLanguages.map((row) => row.id));
      if (
        retiring.size !== removeLanguages.length ||
        (languageProfile && retiring.has(languageProfile.id))
      )
        throw Error('duplicate language target');
      if (languageProfile) {
        const { id } = languageProfile;
        const before = registrationSnapshot(db, 'language', id).after;
        updateProjectLanguage(db, languageProfile);
        profiles.push({ ...registrationSnapshot(db, 'language', id), before });
      }
      const prepared = prepareCreationLanguages(db, input.patch);
      for (const id of prepared.identities.values())
        registrations.push(registrationSnapshot(db, 'language', id));
      for (const id of prepared.orthographies.values())
        registrations.push(registrationSnapshot(db, 'orthography', id));
      const retained = [...prepared.objectLanguages, ...prepared.workingLanguages];
      for (const { id, expectedRevision } of removeLanguages) {
        const entry = registrationSnapshot(db, 'language', id);
        if (
          entry.after?.row.catalog_revision !== expectedRevision ||
          [...prepared.identities.values()].includes(id)
        )
          throw Error('language revision conflict');
        if (retained.some((row) => row.languageId === id))
          throw Error('metadata language is in use: ' + id);
        removals.push(entry);
      }
      const changeset = detachLanguageUses(db, removeLanguages);
      detached.push(...changeset.detached);
      const fields = { ...current.fieldValues, ...input.patch.fieldValues };
      for (const [id, value] of Object.entries(fields)) if (value === null) delete fields[id];
      if (input.patch.material) {
        if (changes.length !== 1 || current.kind !== 'manuscript')
          throw Error('invalid material target');
        material = writeRelations(db, { kind: 'manuscript', id: current.id }, input.patch.material);
      }
      const target = {
        ...current,
        ...(material ? { relations: material.after } : {}),
        description:
          input.patch.description === undefined ? current.description : input.patch.description,
        title: input.patch.title === undefined ? current.title : { und: input.patch.title },
        objectLanguages: prepared.objectLanguages,
        workingLanguages: prepared.workingLanguages,
        fieldValues: fields,
      };
      // Registration identity maps are private preparation data, never part of a snapshot.
      const saved =
        !languageProfile &&
        retiring.size === 0 &&
        editDigest('metadata', content(current)) === editDigest('metadata', content(target))
          ? current
          : writeMetadataSnapshot(db, target, current, retiring);
      for (const entry of removals) if (retiring.has(entry.id)) replayCatalog(db, entry, false);
      before.push(current);
      after.push(saved);
      for (const item of changeset.metadata) {
        const key = metadataScope(item.after);
        if (unique.has(key)) throw Error('metadata target is duplicated');
        unique.add(key);
        before.push(item.before);
        after.push(item.after);
      }
    }
    return {
      before,
      after,
      ...(material ? { material } : {}),
      ...(detached.length > 0 ? { detached } : {}),
      ...(profiles.length > 0 ? { profiles } : {}),
      ...(removals.length > 0 ? { removals } : {}),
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
      const result = undo.material
        ? { ...undo.after[0]!, materialReceipt: materialReceipt(undo.material) }
        : undo.after[0]!;
      if (undo.before[0]!.revision === undo.after[0]!.revision) return result;
      rememberHistoryFrame(sessionId, { kind: 'metadata', undo }, [
        ...undo.after.map(metadataScope),
        ...(undo.material ? materialScopes(db, undo.material) : []),
      ]);
      return result;
    },
  );
}

export function replayMetadata(
  db: SqliteDatabase,
  undo: MetadataUndo,
  forward: boolean,
  context?: ReplayContext,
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
    if (undo.shortCode) {
      const actual = current[0]!;
      const { before, after } = undo.shortCode;
      if (readNumberState(db).shortCode !== (forward ? before : after))
        throw Error('metadata undo is stale');
      const revision = writeProjectShortCode(
        db,
        actual.id,
        actual.revision,
        forward ? after : before,
      );
      undo.expectedRevisions = [revision];
      return [readMetadata(db, 'project', actual.id)];
    }
    if (undo.material) undo.material = replayMaterial(db, undo.material, forward, context);
    const restore = forward ? undo.registrations : undo.removals;
    const retire = forward ? undo.removals : undo.registrations;
    for (const entry of undo.profiles ?? []) replayCatalog(db, entry, forward);
    for (const entry of restore ?? []) replayCatalog(db, entry, true);
    const retiringRegistrations = new Set(
      retire?.filter((entry) => entry.target === 'language').map((entry) => entry.id),
    );
    // Remove layer memberships before manuscript roles and project roles. Undo in reverse.
    if (forward) replayLayerDetach(db, undo.detached ?? [], true);
    const saved: MetadataSnapshot[] = [];
    const order = [...target.keys()];
    if (forward && undo.removals !== undefined) order.reverse();
    for (const index of order)
      saved[index] = writeMetadataSnapshot(
        db,
        target[index]!,
        current[index]!,
        retiringRegistrations,
      );
    if (!forward) replayLayerDetach(db, undo.detached ?? [], false);
    for (const entry of [...(retire ?? [])].reverse()) replayCatalog(db, entry, false);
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
  for (const scope of touched)
    if (scope.startsWith('manuscript/'))
      retargetBatch(db, sessionId, { kind: 'manuscript', id: scope.slice(11) });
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
