import { queryFileName, queryLabel } from './queryText';
import { z } from 'zod';
const id = z
  .string()
  .min(1)
  .max(500)
  .regex(/^(?=[^\x00]*\S)[^\x00]*$/);
const revision = z.int().nonnegative();
const kind = z.enum(['audio', 'video', 'image', 'document', 'other']);
const identity = {
  id,
  displayName: queryFileName,
  revision,
  lifecycleGeneration: revision,
  createdAt: z.string(),
  updatedAt: z.string(),
};
const summary = z.strictObject({
  ...identity,
  kind,
  status: z.enum(['present', 'missing', 'unsafe', 'unresolved']),
  byteSize: z.int().nonnegative().nullable(),
  durationSec: z.number().nullable(),
});
const targetKind = z.enum(['project', 'manuscript', 'unit']);
const location = {
  kind: targetKind,
  id,
  manuscriptId: id.nullable(),
  layerId: id.nullable(),
  startMs: z.number().nullable(),
  endMs: z.number().nullable(),
};
const assetInput = z.strictObject({ assetId: id });
export const assetSchemas = {
  'assets.catalog': {
    input: z.strictObject({ kind: kind.optional(), query: id.optional() }),
    item: summary,
  },
  'assets.get': {
    input: assetInput,
    item: z.strictObject({
      ...identity,
      description: queryLabel.nullable(),
      license: queryLabel.nullable(),
      access: queryLabel.nullable(),
      sharingAllowed: z.boolean(),
      languages: z.array(z.strictObject({ languageId: id, orthographyId: id.nullable() })),
      relations: z.strictObject({
        people: z.array(z.strictObject({ personId: id, roles: z.array(id) })),
        genres: z.array(id),
        keywords: z.array(id),
      }),
    }),
  },
  'assets.manuscriptAttachments': {
    input: z.strictObject({ manuscriptId: id }),
    item: z.strictObject({
      linkId: id,
      manuscriptId: id,
      asset: summary,
      hasAdditionalRestriction: z.boolean(),
    }),
  },
  'assets.targets': {
    input: z.strictObject({ kind: targetKind, query: id.optional() }),
    item: z.strictObject({ ...location, label: queryLabel }),
  },
  'assets.uses': {
    input: assetInput,
    item: z.strictObject({
      id,
      origin: z.enum(['link', 'recording', 'source', 'unitAudio', 'unitText']),
      location: z.strictObject(location).nullable(),
      hasAdditionalRestriction: z.boolean(),
    }),
  },
  'assets.reminders': {
    input: z.strictObject({}),
    item: z.strictObject({
      id,
      retainUntil: z.string(),
      reminderShownAt: z.string().nullable(),
      revision: z.int().nonnegative(),
      generation: z.int().nonnegative(),
    }),
  },
};
