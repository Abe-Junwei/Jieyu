import { z } from 'zod';
const id = z.string().regex(/\S/);
const time = z.int().nonnegative();
const input = z.strictObject({ manuscriptId: id, layerId: id });
const scope = input.extend({ hostLayerId: id });
const destination = scope.extend({ sourceUnitId: id, textLayerId: id });
const plan = z.discriminatedUnion('action', [
  destination.extend({
    action: z.literal('write'),
    unitId: id,
    host: z.boolean(),
    hasBody: z.boolean(),
    longer: z.boolean(),
  }),
  destination.extend({
    action: z.literal('choose'),
    units: z.array(z.strictObject({ id, startMs: time, endMs: time, longer: z.boolean() })).min(2),
  }),
  destination.extend({
    action: z.literal('create'),
    startMs: time,
    endMs: time,
    speakerId: id.nullable(),
    empty: z.boolean(),
  }),
]);
const label = z.string().regex(/^(?!\s*(?:[a-zA-Z]:[\\/]|[\\/]|[fF][iI][lL][eE]:))/);
export const recordingSchemas = {
  'recordings.list': { input, item: scope.extend({ id, unitId: id }) },
  'recordings.listTargets': {
    input,
    item: scope.extend({
      id,
      name: z.record(z.string(), label),
      tierType: z.enum(['time-aligned', 'symbolic-association']),
      contentType: z.enum(['transcription', 'translation']),
      host: z.boolean(),
    }),
  },
  'recordings.planTranscription': {
    input: input.extend({ unitId: id, targetLayerId: id }),
    item: plan,
  },
};
