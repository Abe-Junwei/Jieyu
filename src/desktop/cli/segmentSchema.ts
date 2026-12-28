import { z } from 'zod';
const id = z.string().regex(/^[^\s,\x00/\\]+$/);
const ids = z
  .string()
  .regex(/^[^\s,\x00/\\]+(?:,[^\s,\x00/\\]+)*$/)
  .max(4096);
export const segmentCounts = { hitCount: z.int().nonnegative(), totalCount: z.int().nonnegative() };
export const segmentSchema = {
  input: z.strictObject({
    manuscriptId: id,
    layers: ids.optional(),
    query: z.string().max(512).optional(),
    speakers: ids.optional(),
    recipients: ids.optional(),
    certainty: z
      .string()
      .regex(
        /^(?:certain|uncertain|not_understood|unmarked)(?:,(?:certain|uncertain|not_understood|unmarked))*$/,
      )
      .max(128)
      .optional(),
    notes: z.enum(['present', 'absent']).optional(),
  }),
  item: z.strictObject({
    unitId: id,
    rootLayerId: id,
    trackLayerId: id,
    bodyLayerId: id,
    startMs: z.number().nullable(),
    endMs: z.number().nullable(),
    ...segmentCounts,
  }),
};
