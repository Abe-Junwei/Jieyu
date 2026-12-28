import { queryLabel } from './queryText';
import { z } from 'zod';

const id = z.string().regex(/\S/);
const rev = z.int().nonnegative();
const label = z.record(z.string(), queryLabel);
const host = z.enum([
  'project',
  'manuscript',
  'layer',
  'speaker',
  'language',
  'orthography',
  'orthography-bridge',
]);
const target = z.enum([...host.options, 'unit']);
const ref = z.strictObject({ targetType: target, targetId: id });
const point = z.strictObject({
  date: z
    .strictObject({ value: z.string(), precision: z.enum(['year', 'month', 'day']) })
    .nullable(),
  time: z.string().nullable(),
});
const capture = z.strictObject({
  hasLocationText: z.boolean(),
  hasCoordinates: z.boolean(),
  capturePeriod: z
    .strictObject({
      start: point,
      end: point.nullable(),
      estimated: z.boolean(),
      timeZone: z.string().nullable(),
    })
    .nullable(),
});
const kind = z.enum(['asset', 'manuscript']);
export const fieldSchemas = {
  'customFields.listDefinitions': {
    input: z.strictObject({}),
    item: z.strictObject({
      id,
      revision: rev,
      name: label,
      fieldType: z.enum(['text', 'number', 'boolean', 'select', 'multiselect', 'url', 'ref']),
      targetType: host,
      required: z.boolean(),
      sortOrder: z.number(),
      options: z.array(z.strictObject({ id, label, sortOrder: z.number() })),
      targetTypes: z.array(target),
      cardinality: z.enum(['one', 'many']).nullable(),
      minItems: rev.nullable(),
      maxItems: rev.nullable(),
      minValue: z.number().nullable(),
      maxValue: z.number().nullable(),
    }),
  },
  'customFields.searchReferences': {
    input: z.strictObject({ definitionId: id, query: z.string().max(256).optional() }),
    item: z.strictObject({ definitionRevision: rev, ref, label, context: label }),
  },
  'fieldwork.read': {
    input: z.strictObject({ kind, ids: z.string().regex(/^[^,\s]+(?:,[^,\s]+)*$/) }),
    item: z.strictObject({
      id,
      kind,
      revision: rev,
      lifecycleGeneration: rev,
      relations: z.strictObject({
        people: z.array(z.strictObject({ personId: id, roles: z.array(id) })),
        genres: z.array(id),
        keywords: z.array(id),
      }),
      languages: z.array(z.strictObject({ languageId: id, orthographyId: id.nullable() })),
      capture: capture.nullable(),
      fieldValues: z.array(
        z.strictObject({
          definitionId: id,
          definitionRevision: rev,
          value: z.union([z.number(), z.boolean(), id, z.array(id), ref, z.array(ref)]),
        }),
      ),
    }),
  },
};
