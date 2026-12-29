import { z } from 'zod';
import { publicIdentifier, publicLabel } from './formalText';

export const catalogId = z.string().regex(publicIdentifier);
const id = catalogId;
const revision = z.int().nonnegative();
const text = z
  .string()
  .regex(publicLabel)
  .regex(/^[^\0\uD800-\uDFFF]*$/u);
const label = text.regex(/\S/);
const field = label.nullable().optional();
const fields = z.strictObject({
  abbreviation: field,
  type: z.enum(['phonemic', 'phonetic', 'practical', 'historical', 'other']).nullable().optional(),
  direction: z.enum(['ltr', 'rtl', 'ttb', 'btt']).nullable().optional(),
  locale_tag: field,
  region_tag: field,
  variant_tag: field,
  characters: field,
  variantGroups: field,
  normalization: z.enum(['NFC', 'NFD', 'NFKC', 'NFKD', 'none']).nullable().optional(),
  collation: field,
  font: field,
  notes: field,
});
function map<T extends z.ZodType>(item: T) {
  return z.preprocess(
    (value) =>
      value !== null && typeof value === 'object' && Object.hasOwn(value, '__proto__')
        ? null
        : value,
    z.record(id.regex(/^(?!__proto__$)/), item),
  );
}
const name = map(label).refine((value) => Object.keys(value).length > 0);
const common = { projectId: id, operationId: id };
const update = { id, expectedRevision: revision };
const scheme = { ...common, scriptTag: label, fields: fields.optional() };
const fieldValues = map(z.unknown()).optional();
export const newScheme = z.strictObject({
  ...scheme,
  languageId: id,
  name,
  sourceType: z.literal('user-custom'),
  fieldValues,
});
export const changeScheme = z.strictObject({ ...scheme, ...update, name: name.optional() });
const rules = z.strictObject({
  mappings: z.array(z.strictObject({ from: text.min(1), to: text })).min(1),
});
const bridge = {
  ...common,
  sourceOrthographyId: id,
  targetOrthographyId: id,
  sourceRevision: revision,
  targetRevision: revision,
  status: z.literal('active'),
  engine: z.literal('table-map'),
  rules,
  sampleCases: z.array(z.strictObject({ input: text.min(1), expectedOutput: text })).optional(),
  fieldValues,
  definitionRevisions: z.array(z.strictObject({ definitionId: id, revision })).optional(),
};
export const newBridge = z.strictObject(bridge);
export const changeBridge = z.strictObject({ ...bridge, ...update });
const summary = { changed: z.boolean(), revision, fieldIds: z.array(id) };
const schemePreview = {
  ...summary,
  languageId: id,
  scriptTag: label,
  changedFields: z.array(id),
  changedLocales: z.array(id),
  names: z.record(id, label),
  references: z.array(id),
};
const bridgePreview = {
  ...summary,
  sourceOrthographyId: id,
  targetOrthographyId: id,
  referenced: z.boolean(),
  rules,
  sampleCount: revision,
  previousSampleCount: revision,
};
const profile = { name: { und: 'Alpha' }, scriptTag: 'Latn' };
const example = {
  sourceOrthographyId: 'scheme-a',
  targetOrthographyId: 'scheme-b',
  sourceRevision: 0,
  targetRevision: 0,
  status: 'active',
  engine: 'table-map',
  rules: { mappings: [{ from: 'a', to: 'b' }] },
};
export const catalogWrites = [
  {
    command: 'orthographies.create',
    id: 'cli.orthographyCreate',
    resultKey: 'orthographyId',
    schema: newScheme,
    preview: schemePreview,
    example: { ...profile, languageId: 'language-id', sourceType: 'user-custom' },
  },
  {
    command: 'orthographies.update',
    id: 'cli.orthographyUpdate',
    resultKey: 'orthographyId',
    schema: changeScheme,
    preview: { ...schemePreview, orthographyId: id },
    example: { ...profile, id: 'scheme-a', expectedRevision: 0 },
  },
  {
    command: 'bridges.create',
    id: 'cli.bridgeCreate',
    resultKey: 'bridgeId',
    schema: newBridge,
    preview: bridgePreview,
    example,
  },
  {
    command: 'bridges.update',
    id: 'cli.bridgeUpdate',
    resultKey: 'bridgeId',
    schema: changeBridge,
    preview: { ...bridgePreview, bridgeId: id },
    example: { ...example, id: 'bridge-id', expectedRevision: 0 },
  },
] as const;
