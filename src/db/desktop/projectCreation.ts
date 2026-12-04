import type Database from 'better-sqlite3';
import { DESKTOP_PROJECT_USER_VERSION } from './schema';
import { checkConfiguredProject, checkConfiguredManuscript } from './operationContract';
import { getProjectIdentity, type ProjectIdentity } from './projectIdentity';
import { writeRequiredFieldValues } from './customFields';
import { editDigest, withEditReceipt } from './editReceipts';
import { createManuscript, type Manuscript } from './manuscripts';
import { createLayer, type Layer } from './layers';
import {
  prepareCreationLanguages,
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
  mediaId: string | null;
  layerName: Record<string, string>;
  layerLanguages?: LanguageSelection[];
  defaultLanguageId: string;
  fieldValues: Record<string, unknown>;
  layerFieldValues: Record<string, unknown>;
}
export interface ConfiguredProjectResult {
  project: ProjectIdentity;
  metadataRevision: number;
  objectLanguages: LanguageSelection[];
  workingLanguages: LanguageSelection[];
}
export interface ConfiguredManuscriptResult {
  manuscript: Manuscript;
  layer: Layer;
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
  requireConfiguredFormat();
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
        const lists = prepareCreationLanguages(db, input);
        insertProjectLanguages(db, project.id, lists);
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
): ConfiguredManuscriptResult {
  requireConfiguredFormat();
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
      const lists = prepareCreationLanguages(db, input, input.layerLanguages);
      const manuscript = createManuscript(db, {
        title: input.title,
        mediaId: input.mediaId,
        fieldValues: input.fieldValues,
      });
      insertManuscriptLanguages(db, manuscript.id, lists);
      const defaultLanguageId =
        lists.identities.get(input.defaultLanguageId) ?? input.defaultLanguageId;
      const layer = createLayer(db, {
        manuscriptId: manuscript.id,
        key: 'tx',
        name: input.layerName,
        tierType: 'time-aligned',
        contentType: 'transcription',
        languageId: defaultLanguageId,
        languages:
          input.layerLanguages === undefined
            ? lists.objectLanguages
            : lists.resolveMembers(input.layerLanguages),
        fieldValues: input.layerFieldValues,
      });
      const result = {
        manuscript,
        layer,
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
function requireConfiguredFormat(): void {
  if (DESKTOP_PROJECT_USER_VERSION < 37) throw new Error('configured creation requires format 37');
}
function revisionOf(db: SqliteDatabase, table: 'project' | 'manuscripts', id: string): number {
  const row = db.prepare(`SELECT metadata_revision FROM ${table} WHERE id=?`).get(id) as
    { metadata_revision: number } | undefined;
  if (row === undefined || !Number.isSafeInteger(row.metadata_revision))
    throw new Error('creation revision readback failed');
  return row.metadata_revision;
}
