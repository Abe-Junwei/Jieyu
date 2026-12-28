import { publicIdentifier } from '../../db/desktop/formalText';
import { queryLabel as label } from './queryText';
import { z } from 'zod';

const id = z.string().regex(publicIdentifier);
const count = z.int().nonnegative();
const time = z.number().nonnegative();
const row = z.strictObject({
  id,
  code: label,
  name: label.nullable(),
  pseudonym: label.nullable(),
  restricted: z.boolean(),
  roles: z.array(
    z.strictObject({
      id,
      label,
      builtin: z.union([z.literal(0), z.literal(1)]),
      materialOnly: z.boolean(),
    }),
  ),
});
const profile = z.strictObject({
  consentStatus: z.literal('granted').nullable(),
  projectRoles: z.array(id),
  languages: z.array(
    z.strictObject({
      id,
      languageId: id.nullable(),
      externalLabel: label.nullable(),
      relationship: label.nullable(),
      fromChildhood: z.boolean(),
    }),
  ),
  evidence: z.array(z.strictObject({ startMs: time.nullable(), endMs: time.nullable() })),
  durationMs: time,
  materials: z.array(
    z.strictObject({
      id,
      kind: id,
      roleIds: z.array(id),
      spoken: count,
      addressed: count,
      durationMs: time,
      unknownTime: z.boolean(),
    }),
  ),
});
export const peopleSchemas = {
  'participants.directory': {
    input: z.strictObject({
      query: z.string().regex(/\S/).optional(),
      group: z
        .string()
        .regex(/^(?:all|materials|unassigned|role\/\S+)$/)
        .optional(),
    }),
    item: row,
  },
  'participants.detail': {
    input: z.strictObject({ participantId: id }),
    item: row.extend({ profile: profile.nullable() }),
  },
};
