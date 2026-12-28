import { queryLabel } from './queryText';
import { z } from 'zod';

const id = z.string().regex(/\S/);
const layer = { manuscriptId: id, layerId: id };
const identity = { id, ...layer, createdAt: z.string(), updatedAt: z.string() };
export const noteSchemas = {
  'notes.list': {
    input: z.strictObject({ ...layer, unitId: id, kind: z.enum(['unit', 'body']).optional() }),
    item: z.strictObject({
      ...identity,
      unitId: id,
      unitTextId: id.nullable(),
      anchorKind: z.enum(['unit', 'unit_text']),
      view: z.enum(['waveform', 'timeline']).nullable(),
      category: z
        .enum(['comment', 'question', 'todo', 'linguistic', 'fieldwork', 'correction', 'topic'])
        .nullable(),
      content: z.record(z.string(), queryLabel),
    }),
  },
  'points.list': {
    input: z.strictObject({ manuscriptId: id, layerId: id.optional() }),
    item: z.strictObject({ ...identity, timeMs: z.int().nonnegative(), label: queryLabel }),
  },
};
