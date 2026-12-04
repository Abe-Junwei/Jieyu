import { existsSync } from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { importForeignFile } from '../db/desktop/foreignImport';
import { openProject } from '../db/desktop/openProject';
import { ensureProjectIdentity } from '../db/desktop/projectIdentity';
import { insertProjectLanguages } from '../db/desktop/projectLanguages';
import { ensureProjectLanguage } from '../db/desktop/catalog';
import type { AnnotationImportFields } from '../db/desktop/annotationImportConfiguration';

/** Fixture declarations, not production fallback: standard imports receive explicit creation metadata. */
export function annotationFixtureFields(
  db: InstanceType<typeof Database>,
  title: string,
): AnnotationImportFields {
  const project = ensureProjectIdentity(db, 'Synthetic import project');
  const language = ensureProjectLanguage(db, {
    id: 'synthetic-fixture-language',
    name: { und: 'Synthetic fixture language' },
    sourceType: 'user-custom',
  });
  if (
    db.prepare('SELECT 1 FROM project_languages WHERE project_id=?').get(project.id) === undefined
  )
    insertProjectLanguages(db, project.id, {
      objectLanguages: [{ languageId: language.id, orthographyId: null }],
      workingLanguages: [{ languageId: language.id, orthographyId: null }],
    });
  return {
    title: { und: title },
    objectLanguageId: language.id,
    workingLanguageId: language.id,
    fieldValues: {},
    layerFieldValues: {},
  };
}
export function importAnnotationFixture(input: Parameters<typeof importForeignFile>[0]) {
  if (
    !['.eaf', '.textgrid', '.toolbox', '.flextext'].includes(
      path.extname(input.file).toLowerCase(),
    ) ||
    input.configuration !== undefined ||
    !existsSync(path.join(input.folder, 'project.sqlite'))
  )
    return importForeignFile(input);
  const opened = input.db === undefined ? openProject(input.folder) : null;
  let configuration: AnnotationImportFields;
  try {
    configuration = annotationFixtureFields(
      input.db ?? opened!.db,
      path.basename(input.file, path.extname(input.file)),
    );
  } finally {
    opened?.close();
  }
  return importForeignFile({ ...input, configuration });
}
