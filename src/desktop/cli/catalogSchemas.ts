import { z } from 'zod';

const id = z.string().regex(/\S/);
const text = z.string().regex(/^(?!\s*(?:[a-zA-Z]:[\\/]|[\\/]|[fF][iI][lL][eE]:))/);
const optionalText = text.nullable();
const revision = z.int().nonnegative();
const name = z.record(z.string(), text);
const byLanguage = z.strictObject({ languageId: id });
const language = z.strictObject({
  id,
  parentId: id.nullable(),
  varietyKind: z.enum(['dialect', 'vernacular']).nullable(),
  revision,
  name,
  iso6393: optionalText,
  glottocode: optionalText,
  sourceType: text,
  names: z.array(z.strictObject({ locale: text, value: text, isPreferred: z.boolean() })),
});
const profile = z.strictObject({
  abbreviation: optionalText,
  family: optionalText,
  subfamily: optionalText,
  branch: optionalText,
  classificationPath: optionalText,
  autonym: optionalText,
  languageType: optionalText,
  scope: optionalText,
  modality: optionalText,
  macroarea: optionalText,
  canonicalTag: optionalText,
  languageCode: optionalText,
  iso6391: optionalText,
  iso6392b: optionalText,
  iso6392t: optionalText,
  wikidataId: optionalText,
  macrolanguage: optionalText,
});
const orthography = z.strictObject({
  id,
  languageId: id,
  name,
  revision,
  scriptTag: text,
  sourceType: text,
  fields: z.strictObject({
    abbreviation: optionalText,
    type: optionalText,
    direction: optionalText,
    localeTag: optionalText,
    regionTag: optionalText,
    variantTag: optionalText,
    characters: z.string().nullable(),
    variantGroups: z.string().nullable(),
    normalization: optionalText,
    collation: z.string().nullable(),
  }),
});
const bridge = z.strictObject({
  id,
  sourceOrthographyId: id,
  targetOrthographyId: id,
  revision,
  status: z.literal('active'),
  engine: z.literal('table-map'),
  rules: z.strictObject({
    mappings: z.array(z.strictObject({ from: z.string().min(1), to: z.string() })).min(1),
  }),
});
export const catalogSchemas = {
  'catalog.listLanguages': { input: z.strictObject({}), item: language },
  'catalog.getLanguage': { input: byLanguage, item: language.extend({ profile }) },
  'orthographies.list': { input: byLanguage, item: orthography },
  'bridges.list': { input: z.strictObject({}), item: bridge },
};
