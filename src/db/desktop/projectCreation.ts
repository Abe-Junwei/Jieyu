import { manuscriptSource } from './manuscriptSource';
import type Database from 'better-sqlite3';
import { checkConfiguredProject, checkConfiguredManuscript } from './operationContract';
import { getProjectIdentity, type ProjectIdentity } from './projectIdentity';
import { writeRequiredFieldValues } from './customFields';
import { editDigest, withEditReceipt } from './editReceipts';
import { createManuscript, type Manuscript } from './manuscripts';
import {
  prepareCreationLanguages,
  assertFreshCreationLanguages,
  insertProjectLanguages,
  insertManuscriptLanguages,
  type CreationLanguages,
  type LanguageSelection,
} from './projectLanguages';

type SqliteDatabase = InstanceType<typeof Database>;
export interface ConfiguredProjectInput extends CreationLanguages {
  encodingVersion: 1;
  operationId: string;
  projectId: string;
  /** Already authorized/canonicalized by the host; hashed only, never stored in the project. */
  authorizedTarget: string;
  title: Record<string, string>;
  fieldValues: Record<string, unknown>;
}
export interface ConfiguredManuscriptInput extends CreationLanguages {
  encodingVersion: 1;
  operationId?: string;
  title: Record<string, string>;
  mode: 'text' | 'recording';
  assetId: string | null;
  /** Legacy starting-layer fields: still validated for old receipts, never used to create a layer. */
  layerName?: Record<string, string>;
  layerLanguages?: LanguageSelection[];
  defaultLanguageId?: string;
  fieldValues: Record<string, unknown>;
  layerFieldValues?: Record<string, unknown>;
}
export interface ConfiguredProjectResult {
  project: ProjectIdentity;
  metadataRevision: number;
  objectLanguages: LanguageSelection[];
  workingLanguages: LanguageSelection[];
}
export interface ConfiguredManuscriptResult {
  manuscript: Manuscript;
  mode: 'text' | 'recording';
  metadataRevision: number;
  objectLanguages: LanguageSelection[];
  workingLanguages: LanguageSelection[];
}

/** Shared with the host intent record; IDs and authorized target are preserved verbatim. */
export function configuredProjectDigest(raw: unknown): string {
  const { operationId: _ignored, ...request } = checkConfiguredProject(raw);
  return editDigest('projectCreate', { projectId: request.projectId, request });
}

/** Private staging DB only; filesystem authorization/publication belong to the creation host. */
export function createConfiguredProject(db: SqliteDatabase, raw: unknown): ConfiguredProjectResult {
  const input = checkConfiguredProject(raw);
  const { operationId, ...payload } = input;
  return db.transaction(() => {
    const existing = getProjectIdentity(db);
    if (existing === null) {
      const now = new Date().toISOString();
      db.prepare('INSERT INTO project (id,title_json,created_at,updated_at) VALUES (?,?,?,?)').run(
        input.projectId,
        JSON.stringify(input.title),
        now,
        now,
      );
    }
    return withEditReceipt(
      db,
      { operationId, kind: 'projectCreate', payload, manuscriptId: () => null },
      () => {
        if (existing !== null) throw new Error('project is already initialized');
        const project = getProjectIdentity(db);
        if (project === null || project.id !== input.projectId)
          throw new Error('project readback failed');
        writeRequiredFieldValues(db, 'project', project.id, input.fieldValues);
        assertFreshCreationLanguages(input);
        const lists = prepareCreationLanguages(db, {
          ...input,
          newLanguages: input.newLanguages.map(({ draftId, definition }) => ({
            draftId,
            definition,
          })),
        });
        insertProjectLanguages(db, project.id, lists);
        // Draft IDs only resolve after all nodes have been registered in this transaction.
        const setParent = db.prepare('UPDATE languages SET parent_id=? WHERE id=?');
        for (const { draftId, parentId } of input.newLanguages) {
          if (parentId === undefined) continue;
          const id = lists.identities.get(draftId);
          const parent = lists.identities.get(parentId);
          if (id === undefined || id.length === 0 || parent === undefined || parent.length === 0)
            throw new Error('project parent is missing');
          setParent.run(parent, id);
        }
        return {
          project,
          metadataRevision: revisionOf(db, 'project', project.id),
          objectLanguages: lists.objectLanguages,
          workingLanguages: lists.workingLanguages,
        };
      },
    );
  })();
}

/** A pre-published recording is referenced by id; this transaction never copies or deletes files. */
export function createConfiguredManuscript(
  db: SqliteDatabase,
  raw: unknown,
  onCreated?: (result: ConfiguredManuscriptResult) => void,
  folder?: string,
): ConfiguredManuscriptResult {
  const input = checkConfiguredManuscript(raw);
  const { operationId, ...payload } = input;
  if (operationId === undefined) throw new Error('creation operation id is required');
  return withEditReceipt(
    db,
    {
      operationId,
      kind: 'createConfigured',
      payload,
      manuscriptId: (value) => value.manuscript.id,
    },
    () => {
      if (input.assetId !== null) manuscriptSource(db, input.assetId, folder);
      const lists = prepareCreationLanguages(db, input, input.layerLanguages);
      const manuscript = createManuscript(db, {
        title: input.title,
        assetId: input.assetId,
        fieldValues: input.fieldValues,
      });
      insertManuscriptLanguages(db, manuscript.id, lists);
      const result = {
        manuscript,
        mode: input.mode,
        metadataRevision: revisionOf(db, 'manuscripts', manuscript.id),
        objectLanguages: lists.objectLanguages,
        workingLanguages: lists.workingLanguages,
      };
      onCreated?.(result);
      return result;
    },
  );
}
function revisionOf(db: SqliteDatabase, table: 'project' | 'manuscripts', id: string): number {
  const row = db.prepare(`SELECT metadata_revision FROM ${table} WHERE id=?`).get(id) as
    { metadata_revision: number } | undefined;
  if (row === undefined || !Number.isSafeInteger(row.metadata_revision))
    throw new Error('creation revision readback failed');
  return row.metadata_revision;
}
