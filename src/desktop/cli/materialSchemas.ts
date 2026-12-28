import { z } from 'zod';
const id = z.string().regex(/\S/);
const revision = z.int().nonnegative();
const input = z.strictObject({ kind: z.enum(['asset', 'manuscript']), id });
const people = z.array(z.strictObject({ personId: id, roles: z.array(id) }));
const term = z.strictObject({
  id,
  kind: z.enum(['role', 'genre', 'keyword']),
  label: z.string().regex(/^(?!\s*(?:[a-zA-Z]:[\\/]|[\\/]|[fF][iI][lL][eE]:))/),
  revision,
  builtin: z.boolean(),
});
export const materialSchemas = {
  'material.options': {
    input,
    item: input.extend({
      revision,
      generation: revision,
      terms: z.array(term),
      timeline: people,
      source: z.strictObject({ assetId: id, revision, generation: revision, people }).nullable(),
      sourceError: z.literal(true).optional(),
    }),
  },
};
