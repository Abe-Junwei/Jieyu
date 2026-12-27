import type Database from 'better-sqlite3';
import {
  getProjectLanguage,
  listProjectLanguages,
  listOrthographies,
  listBridges,
  type ProjectLanguage,
  type ProjectOrthography,
} from './catalog';
import { InvalidReadScope } from './formalRead';

type Db = InstanceType<typeof Database>;

function language(row: ProjectLanguage) {
  const { id, parentId, varietyKind, revision, name, iso6393, glottocode, sourceType, names } = row;
  return {
    id,
    parentId,
    varietyKind,
    revision,
    name,
    iso6393,
    glottocode,
    sourceType,
    names: names.map(({ locale, value, isPreferred }) => ({ locale, value, isPreferred })),
  };
}

function languageDetail(row: ProjectLanguage) {
  if (!row.profile) throw new InvalidReadScope();
  const { abbreviation, fields } = row.profile;
  // Only the project classification and codes. Distribution points, notes, observations
  // and custom fields have separate disclosure requirements.
  return {
    ...language(row),
    profile: {
      abbreviation,
      family: fields.family,
      subfamily: fields.subfamily,
      branch: fields.branch,
      classificationPath: fields.classification_path,
      autonym: fields.autonym,
      languageType: fields.language_type,
      scope: fields.scope,
      modality: fields.modality,
      macroarea: fields.macroarea,
      canonicalTag: fields.canonical_tag,
      languageCode: fields.language_code,
      iso6391: fields.iso6391,
      iso6392b: fields.iso6392b,
      iso6392t: fields.iso6392t,
      wikidataId: fields.wikidata_id,
      macrolanguage: fields.macrolanguage,
    },
  };
}

function orthography(row: ProjectOrthography) {
  const { id, languageId, revision, name, scriptTag, sourceType, fields } = row;
  if (!fields) throw new InvalidReadScope();
  return {
    id,
    languageId,
    revision,
    name,
    scriptTag,
    sourceType,
    fields: {
      abbreviation: fields.abbreviation,
      type: fields.type,
      direction: fields.direction,
      localeTag: fields.locale_tag,
      regionTag: fields.region_tag,
      variantTag: fields.variant_tag,
      characters: fields.characters ?? null,
      variantGroups: fields.variantGroups ?? null,
      normalization: fields.normalization ?? null,
      collation: fields.collation ?? null,
    },
  };
}

export function formalCatalog(db: Db, command: string, args: Record<string, string>) {
  const keys = Object.keys(args);
  if (command === 'catalog.listLanguages' && keys.length === 0)
    return listProjectLanguages(db).map(language);
  if (command === 'bridges.list' && keys.length === 0) {
    // getBridge validates and normalizes the active mapping table. Exclude incomplete
    // rules and sample research text even if the editor has saved them to the project.
    return listBridges(db)
      .filter(
        (row) =>
          row.engine === 'table-map' && row.status === 'active' && row.missingRequired.length === 0,
      )
      .map(({ id, sourceOrthographyId, targetOrthographyId, revision, status, engine, rules }) => ({
        id,
        sourceOrthographyId,
        targetOrthographyId,
        revision,
        status,
        engine,
        rules: { mappings: rules.mappings },
      }));
  }
  const { languageId } = args;
  if (
    (command !== 'catalog.getLanguage' && command !== 'orthographies.list') ||
    keys.length !== 1 ||
    keys[0] !== 'languageId' ||
    typeof languageId !== 'string' ||
    languageId.trim() === '' ||
    /[\0\uD800-\uDFFF]/u.test(languageId)
  )
    throw new InvalidReadScope();
  const row = getProjectLanguage(db, languageId);
  if (!row) throw new InvalidReadScope();
  return command === 'catalog.getLanguage'
    ? [languageDetail(row)]
    : listOrthographies(db, languageId).map(orthography);
}
