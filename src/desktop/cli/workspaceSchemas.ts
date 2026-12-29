import { publicIdentifier } from '../../db/desktop/formalText';
import { z } from 'zod';
const id = z.string().regex(publicIdentifier);
const input = z.strictObject({ manuscriptId: id });
const time = z.number().nonnegative();
export const workspaceSchemas = {
  'layers.listLaneLocks': {
    input,
    item: z.strictObject({ layerId: id, speakerId: id, laneIndex: z.int().nonnegative() }),
  },
  'units.previewFrameEdges': {
    input: input.extend({ unitId: id, timeMs: z.string().regex(/^(0|[1-9]\d{0,14})$/) }),
    item: z.strictObject({ start: z.boolean(), end: z.boolean() }),
  },
  'manuscripts.readSourceAlignment': {
    input,
    item: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('alignment'),
        id,
        manuscriptId: id,
        originalAssetId: id.nullable(),
        targetAssetId: id,
        offsetMs: z.number(),
        revision: z.int().nonnegative(),
        durationMs: time.nullable(),
      }),
      z.strictObject({
        kind: z.literal('unit'),
        id,
        parentId: id.nullable(),
        startMs: time.nullable(),
        endMs: time.nullable(),
      }),
      z.strictObject({ kind: z.literal('point'), id, timeMs: time }),
    ]),
  },
};
