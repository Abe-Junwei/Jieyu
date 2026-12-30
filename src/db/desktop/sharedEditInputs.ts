// Reviewed intersection of desktop and CLI requests. Keep private fields, view guards,
// operation IDs and CLI target restrictions out of these reusable business inputs.
// Desktop keeps its own legacy normalization and relational checks. Only external
// requests require the stricter public identifier grammar.
import { z } from 'zod';
import { publicIdentifier, publicLabel } from './formalText';
import type { LayerLinkType } from './layers';
import type { UnitSelfCertainty } from './units';

const id = z.string().regex(publicIdentifier);
const unitIds = z
  .array(id)
  .min(1)
  .refine((ids) => new Set(ids).size === ids.length)
  .meta({ uniqueItems: true });
export const linkKinds = [
  'direct',
  'free',
  'literal',
  'pedagogical',
] as const satisfies readonly LayerLinkType[];
export const certaintyValues = [
  'not_understood',
  'uncertain',
  'certain',
] as const satisfies readonly UnitSelfCertainty[];

const label = z
  .string()
  .regex(publicLabel)
  .regex(/^[^\0\uD800-\uDFFF]*$/u);
const timeMs = z.int().nonnegative();
export const editInputs = {
  createPoint: z.strictObject({ layerId: id, timeMs, label: label.optional() }),
  movePoint: z.strictObject({ id, timeMs }),
  labelPoint: z.strictObject({ id, label }),
  setHosts: z.strictObject({
    layerId: id,
    hostLayerIds: z.array(id).min(1).meta({ uniqueItems: true }),
    preferredHostLayerId: id,
    linkType: z.enum(linkKinds),
    append: z.boolean().optional(),
  }),
  clearHosts: z.strictObject({ layerId: id, sortOrder: z.int().nonnegative() }),
  place: z.strictObject({ layerId: id, hostLayerId: id.optional(), beforeId: id.optional() }),
  skip: z.strictObject({ unitId: id, skip: z.boolean() }),
  skipMany: z.strictObject({ unitIds, skip: z.boolean() }),
  certainty: z.strictObject({
    unitIds,
    textLayerId: id,
    value: z.enum(certaintyValues).nullable(),
  }),
};
export type EditInput<K extends keyof typeof editInputs> = z.infer<(typeof editInputs)[K]>;
