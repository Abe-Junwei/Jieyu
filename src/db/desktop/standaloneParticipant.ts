import type Database from 'better-sqlite3';
import {
  participantBirthAge,
  educationChoices,
  relationships,
  proficiency,
  frequency,
} from '../../desktop/participantProfileRules';
import { validateParticipantProfile } from './participantWriteRows';
import { provisionRoles } from './participantWriteRelations';
import { languageChoiceRows } from './languageChoices';
import { requiredDefinitionIds, requireDefinition, assertDefinitionValue } from './customFields';
import { z } from 'zod';
import { desktopOperations } from './operationContract';
import { participantBasis } from './participantRead';
import { saveParticipant } from './participantWrite';
import { withEditReceipt } from './editReceipts';
import { publicLabel, publicIdentifier } from './formalText';

const text = z
  .string()
  .regex(/\S/)
  .regex(/^[^\x00]*$/);
const value = text.nullable();
const years = z.number().min(0).max(Number.MAX_SAFE_INTEGER).nullable();
const label = text.regex(publicLabel);
const id = z.string().regex(publicIdentifier);
const ability = z.enum(proficiency).nullable().optional();
const language = z.strictObject({
  id,
  languageId: id.nullable(),
  externalLabel: label.nullable(),
  fromChildhood: z.boolean(),
  acquiredAge: years,
  relationship: z.enum(relationships).nullable().optional(),
  proficiency: ability,
  frequency: z.enum(frequency).nullable().optional(),
  contexts: value.optional(),
  listening: ability,
  speaking: ability,
  reading: ability,
  writing: ability,
});
// Explicit allowlist: new desktop fields never extend standalone authority automatically.
const fields = z
  .strictObject({
    code: label,
    name: label.nullable(),
    pseudonym: label.nullable(),
    gender: value,
    birthYear: z.int().min(1).max(9999).nullable(),
    birthDate: value,
    dialect: value,
    accent: value,
    origin: value,
    birthplace: value,
    raisedIn: value,
    residence: value,
    residenceYears: years,
    ethnicity: value,
    occupation: value,
    education: z.enum(educationChoices).nullable(),
    educationOther: value,
    schoolYears: years,
    communityRole: value,
    backgroundNote: value,
    institution: value,
    department: value,
    position: value,
    phone: value,
    email: value,
    otherContact: value,
    address: value,
    notes: z.record(text, text).nullable(),
  })
  .partial();
export const participantRequest = z.strictObject({
  projectId: text,
  operationId: text,
  fields,
  projectRoles: z.array(id).optional(),
  newRoles: z.array(label).optional(),
  languages: z.array(language).optional(),
  fieldValues: z.record(text, z.unknown()).optional(),
});
// Receipt lookup accepts the original input vocabulary. It never creates
// roles, allocates a code or passes a historical value to the writer.
const oldChoice = value.optional();
export const participantReceiptRequest = participantRequest.extend({
  fields: fields.extend({ code: text.optional(), name: oldChoice, pseudonym: oldChoice }),
  projectRoles: z.array(text).optional(),
  newRoles: z.array(text).optional(),
  languages: z
    .array(
      language.extend({
        id: text,
        languageId: value,
        externalLabel: value,
        relationship: oldChoice,
        proficiency: oldChoice,
        frequency: oldChoice,
        listening: oldChoice,
        speaking: oldChoice,
        reading: oldChoice,
        writing: oldChoice,
      }),
    )
    .optional(),
});
export type ParticipantRequest = z.infer<typeof participantReceiptRequest>;
type Db = InstanceType<typeof Database>;
export function checkedParticipant(raw: ParticipantRequest, verify: boolean) {
  const contract = desktopOperations['participants.save'].standaloneWrite;
  if (
    contract?.method !== 'participants.save' ||
    contract.branch !== 'create' ||
    contract.receipt !== 'participantSave' ||
    contract.preview !== 'required' ||
    contract.operationId !== 'required'
  )
    throw Error();
  const request = (verify ? participantReceiptRequest : participantRequest).parse(raw);
  function invalidText(value: unknown): boolean {
    if (typeof value === 'string') return /[\0\uD800-\uDFFF]/u.test(value);
    return (
      value !== null &&
      typeof value === 'object' &&
      Object.entries(value).some(([key, item]) => invalidText(key) || invalidText(item))
    );
  }
  if (invalidText(raw)) throw Error();
  return request;
}
function validatedInput(db: Db, request: ParticipantRequest) {
  const {
    operationId,
    fields,
    projectRoles = [],
    newRoles = [],
    languages = [],
    fieldValues = {},
  } = request;
  const input = desktopOperations['participants.save'].check({
    operationId,
    basis: participantBasis(db, null),
    id: null,
    action: 'save',
    data: {
      fields,
      projectRoles,
      newRoles,
      fieldValues,
      evidence: [],
      languages: languages.map((l) => ({
        relationship: null,
        proficiency: null,
        frequency: null,
        contexts: null,
        listening: null,
        speaking: null,
        reading: null,
        writing: null,
        ...l,
      })),
    },
  });
  if (input.action !== 'save') throw Error();
  const { birthDate, birthYear } = input.data.fields;
  if ((birthYear != null || birthDate != null) && participantBirthAge(input.data.fields) === null)
    throw Error();
  validateParticipantProfile(input.data.fields);
  const ids = new Set(languageChoiceRows(db).map((l) => l.id));
  const seen = new Set<string>(),
    rows = new Set<string>();
  for (const row of input.data.languages) {
    if (rows.has(row.id) || (row.languageId === null) === (row.externalLabel === null))
      throw Error();
    rows.add(row.id);
    if (row.languageId !== null) {
      if (!ids.has(row.languageId) || seen.has(row.languageId)) throw Error();
      seen.add(row.languageId);
    }
  }
  return input;
}
export function saveStandaloneParticipant(db: Db, request: ParticipantRequest) {
  const input = validatedInput(db, request);
  const { operationId } = request;
  // The desktop save basis is checked under the lease. Receipts bind the original
  // request, including newly created roles, not the post-commit catalog basis.
  return withEditReceipt(
    db,
    { operationId, kind: 'participantSave', payload: request, manuscriptId: () => null },
    () => saveParticipant(db, null, input, null),
  );
}
export function previewParticipant(db: Db, request: ParticipantRequest) {
  const { data } = validatedInput(db, request);
  provisionRoles(db, data.projectRoles, data.newRoles);
  for (const id of requiredDefinitionIds(db, 'speaker')) {
    if (!Object.hasOwn(data.fieldValues, id)) throw Error();
  }
  for (const [id, field] of Object.entries(data.fieldValues)) {
    const def = requireDefinition(db, id);
    if (def.targetType !== 'speaker') throw Error();
    assertDefinitionValue(
      db,
      def,
      def.options.map((o) => o.id),
      field,
    );
  }
}
