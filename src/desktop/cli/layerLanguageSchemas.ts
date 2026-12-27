import { z } from 'zod';

const id = z.string().regex(/\S/);
const displayName = z.string().regex(/^(?!\s*(?:[a-zA-Z]:[\\/]|[\\/]|[fF][iI][lL][eE]:))/);
const label = z.record(z.string(), displayName);
const manuscript = z.strictObject({ manuscriptId: id });
const layer = manuscript.extend({ layerId: id });
const member = z.strictObject({
  languageId: id,
  languageName: label,
  sourceName: label.optional(),
});
const direction = member.extend({
  sourceId: id,
  sourceName: label,
  targetId: id,
  targetName: label,
  bridgeId: id,
  preferred: z.boolean(),
  normalization: z.string(),
  existingNames: z.array(displayName),
});
const range = z.strictObject({
  id,
  start: z.int().nonnegative(),
  end: z.int().positive(),
  state: z.enum(['confirmed', 'pending']),
  languageId: id.nullable(),
  reason: z.enum(['boundary', 'replacement', 'grapheme', 'unknown-edit', 'merge']).nullable(),
  evidence: z.array(z.strictObject({ languageId: id, wasExplicit: z.boolean() })),
});
export const layerLanguageSchemas = {
  'layers.listLinks': {
    input: manuscript,
    item: z.strictObject({
      layerId: id,
      hostLayerId: id,
      linkType: z.enum(['direct', 'free', 'literal', 'pedagogical']),
      isPreferred: z.boolean(),
      sortOrder: z.int(),
    }),
  },
  'layers.listLanguageMembers': {
    input: layer,
    item: z.strictObject({ languageId: id, orthographyId: id.nullable() }),
  },
  'layers.conversionOptions': {
    input: layer,
    item: layer.extend({
      inputName: label,
      hostName: label,
      updatedAt: z.string(),
      members: z.array(member),
      directions: z.array(direction),
    }),
  },
  'units.language.get': {
    input: layer.extend({ unitId: id }),
    item: manuscript.extend({
      unitLayerId: id,
      textLayerId: id,
      unitId: id,
      textId: id,
      revision: z.int().nonnegative(),
      defaultId: id,
      ranges: z.array(range),
    }),
  },
};
