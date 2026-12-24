import { checkAnnotationImportFields } from './desktopInputChecks';
import type Database from 'better-sqlite3';
import { getProjectIdentity } from './projectIdentity';
import { readMetadata } from './metadataSnapshot';
import { prepareCreationLanguages } from './projectLanguages';

export interface AnnotationImportFields {
  title: Record<string, string>;
  objectLanguageId: string;
  workingLanguageId: string;
  fieldValues: Record<string, unknown>;
  layerFieldValues: Record<string, unknown>;
}
export function prepareAnnotationImport(db: InstanceType<typeof Database>, raw: unknown) {
  const fields = checkAnnotationImportFields(raw);
  const projectId = getProjectIdentity(db)?.id;
  if (projectId === undefined) throw new Error('project is missing');
  const project = readMetadata(db, 'project', projectId);
  const lists = prepareCreationLanguages(db, {
    objectLanguages: project.objectLanguages,
    workingLanguages: project.workingLanguages,
    newLanguages: [],
  });
  if (
    !lists.objectLanguages.some((member) => member.languageId === fields.objectLanguageId) ||
    !lists.workingLanguages.some((member) => member.languageId === fields.workingLanguageId)
  )
    throw new Error('annotation default language is not a project member');
  return { ...fields, ...lists };
}
export type PreparedAnnotationImport = ReturnType<typeof prepareAnnotationImport>;
