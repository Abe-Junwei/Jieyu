import { declareFixtureRoles, openDesktopFixture } from './desktopLayerFixture';
import { ensureProjectIdentity } from '../db/desktop/projectIdentity';
import { ensureProjectLanguage } from '../db/desktop/catalog';
import { insertProjectLanguages, insertManuscriptLanguages } from '../db/desktop/projectLanguages';

export { declareFixtureRoles };

/** Complete public project/package fixture, with explicit synthetic roles at creation time. */
export function openConfiguredFixture(...args: Parameters<typeof openDesktopFixture>) {
  const project = openDesktopFixture(...args);
  const identity = ensureProjectIdentity(project.db, 'Synthetic public project');
  const language = ensureProjectLanguage(project.db, {
    id: 'synthetic-fixture-language',
    name: { und: 'Synthetic fixture language' },
    sourceType: 'user-custom',
  });
  const roles = {
    objectLanguages: [{ languageId: language.id, orthographyId: null }],
    workingLanguages: [{ languageId: language.id, orthographyId: null }],
  };
  if (
    project.db.prepare('SELECT 1 FROM project_languages WHERE project_id=?').get(identity.id) ===
    undefined
  )
    insertProjectLanguages(project.db, identity.id, roles);
  return {
    ...project,
    manuscripts: {
      ...project.manuscripts,
      create: (input: Parameters<typeof project.manuscripts.create>[0]) =>
        project.db.transaction(() => {
          const manuscript = project.manuscripts.create(input);
          insertManuscriptLanguages(project.db, manuscript.id, roles);
          return manuscript;
        })(),
    },
  };
}
