import { z } from 'zod';
import { publicIdentifier } from '../../db/desktop/formalText';
import { queryLabel } from './queryText';

const id = z.string().regex(publicIdentifier);
const index = z.int().nonnegative();
const spans = z.array(z.strictObject({ start: index, end: z.int().positive() }));
export const conversionSchema = {
  input: z.strictObject({
    manuscriptId: id,
    layerId: id,
    name: queryLabel.regex(/\S/),
    targets: z
      .string()
      .regex(/^\s*\[\s*\{[\s\S]*\}\s*\]\s*$/)
      .describe('JSON [{ "languageId": "...", "targetId": "..." }]'),
    fieldValues: z
      .string()
      .regex(/^\s*\{[\s\S]*\}\s*$/)
      .optional(),
  }),
  item: z.strictObject({
    unitId: id,
    startMs: z.number().nullable(),
    before: queryLabel,
    after: queryLabel,
    matched: spans,
    unmatched: spans,
    blocked: z.enum(['pending', 'empty', 'source']).optional(),
  }),
};
export const conversionSummary = z.strictObject({
  hostLayerId: id,
  directions: z.array(z.strictObject({ languageId: id, sourceId: id, targetId: id, bridgeId: id })),
  compatibility: z.boolean(),
  hits: index,
  unmatched: index,
  blocked: z.enum(['pending', 'noChange', 'name', 'empty', 'source']).nullable(),
  firstBlocked: z.strictObject({ index, unitId: id }).optional(),
  invalidFields: z.array(id),
});
