import { z } from 'zod';

const ids = z.string().regex(/^[^,\s\x00]+(?:,[^,\s\x00]+)*$/);
const id = z.string().regex(/\S/);
const role = z.enum(['object', 'working']);
const location = { manuscriptId: id.optional(), layerId: id.optional() };
const use = z.strictObject({
  kind: z.enum([
    'manuscript',
    'layer',
    'text',
    'evidence',
    'child',
    'orthography',
    'place',
    'observation',
    'asset',
    'speaker',
    'field',
  ]),
  ...location,
  role: role.optional(),
  blocked: z.boolean(),
  reason: z.enum(['required', 'trash', 'implicit']).optional(),
  hasReplacement: z.boolean(),
});
export const languageUseSchemas = {
  'metadata.languageUses': {
    input: z.strictObject({ ids, role: role.optional(), manuscriptId: id.optional() }),
    item: z.strictObject({
      languageId: id,
      role,
      ...location,
      manuscriptCount: z.int().positive().optional(),
    }),
  },
  'metadata.languageRemoval': {
    input: z.strictObject({ ids }),
    item: z.strictObject({ id, uses: z.array(use) }),
  },
};
