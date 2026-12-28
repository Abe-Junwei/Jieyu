import { queryLabel } from './queryText';
import { z } from 'zod';

const id = z.string().regex(/^(?=[^\x00]*\S)[^\x00]*$/);
const prefix = z.string().regex(/^[a-z0-9]{1,16}$/);
const filename = z.string().regex(/^(?!\.{1,2}$)(?=.*\S)[^\\/:*?"<>|\x00-\x1f\x7f]+$/);
export const namingSchemas = {
  'naming.list': {
    input: z.strictObject({}),
    item: z.strictObject({
      id,
      name: queryLabel.regex(/\S/),
      prefix,
      nextNumber: z.int().positive().max(1000000000),
      usedHigh: z.int().nonnegative().max(999999999),
      claimedPrefixes: z.array(prefix).optional(),
      active: z.boolean(),
      revision: z.int().positive(),
    }),
  },
  'naming.preview': {
    input: z.strictObject({
      presetId: id,
      filename,
      description: z
        .string()
        .regex(/^[^\x00]*$/)
        .optional(),
    }),
    item: z.strictObject({
      presetId: id,
      number: z.int().positive().max(999999999),
      expectedRevision: z.int().positive(),
      displayName: filename,
    }),
  },
  'naming.previewManuscript': {
    input: z
      .strictObject({ assetId: id.optional(), name: filename.max(2000).optional() })
      .describe('Supply assetId, name or both.'),
    item: z.strictObject({ name: filename, sourceName: filename.nullable() }),
  },
};
