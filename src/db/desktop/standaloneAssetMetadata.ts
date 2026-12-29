import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import type Database from 'better-sqlite3';
import { projectFileName } from '../../utils/projectFileName';
import { planAssetCapture } from './assetCapturePlan';
import { publicFileName, publicIdentifier, publicLabel } from './formalText';
import { termBasis, termResolver } from './materialRelationsTerms';
import type { MaterialRelations, MaterialEdit } from './materialTypes';
import { assertAssetRename } from './namingPresetImport';
import { participantRestricted } from './participantRead';
import { readProfile } from './speakers';
import { provisionRoles } from './participantWriteRelations';
import type { AssetPatch, AssetSnapshot } from './projectAssets';

type Db = InstanceType<typeof Database>;
const id = z.string().regex(publicIdentifier);
const rev = z.int().nonnegative();
const text = z.string().regex(/^[^\0\uD800-\uDFFF]*$/u);
const displayName = text.regex(publicFileName);
const date = z
  .strictObject({ value: z.string(), precision: z.enum(['year', 'month', 'day']) })
  .nullable();
const time = z.string().nullable();
const point = z.strictObject({ date, time });
const period = z
  .strictObject({ start: point, end: point.nullable(), estimated: z.boolean(), timeZone: time })
  .nullable();
const nonempty = (value: object) => Object.keys(value).length > 0;
const capturePeriod = z
  .strictObject({
    startDate: date,
    endDate: date,
    startTime: time,
    endTime: time,
    estimated: z.boolean().nullable(),
    timeZone: time,
    range: z.boolean(),
  })
  .partial()
  .refine(nonempty)
  .meta({ minProperties: 1 });
export const sharedPatch = z
  .strictObject({
    displayName,
    description: text.regex(publicLabel).nullable(),
    capturePeriod,
  })
  .partial()
  .refine(nonempty)
  .meta({ minProperties: 1 });
const roster = z.strictObject({
  people: z.array(z.strictObject({ personId: id, roles: z.array(id) })),
  genres: z.array(id),
  keywords: z.array(id),
});
export const rosterPatch = z.strictObject({
  material: roster.extend({
    termRevisions: z.preprocess(
      (value) =>
        value !== null && typeof value === 'object' && Object.hasOwn(value, '__proto__')
          ? null
          : value,
      z.record(id.regex(/^(?!__proto__$)/), rev),
    ),
  }),
});
const summary = z.strictObject({ displayName, capturePeriod: period, hasDescription: z.boolean() });
const counts = z.strictObject({
  people: rev,
  roles: rev,
  genres: rev,
  keywords: rev,
  uniquePeople: rev,
  uniqueRoles: rev,
});
export const assetMetadata = z.union([summary, counts]);

function visiblePeople(db: Db, relations: MaterialRelations) {
  return relations.people.every(({ personId }) => {
    const person = readProfile(db, personId);
    return (
      person !== null &&
      !participantRestricted(person) &&
      (person.consentStatus === null || person.consentStatus === 'granted')
    );
  });
}
function count(rows: MaterialRelations, other: MaterialRelations) {
  const peers = new Map(other.people.map((p) => [p.personId, new Set(p.roles)]));
  let uniquePeople = 0,
    uniqueRoles = 0,
    roles = 0;
  for (const person of rows.people) {
    const counterpart = peers.get(person.personId);
    if (!counterpart) uniquePeople++;
    roles += person.roles.length;
    uniqueRoles += person.roles.filter((role) => counterpart?.has(role) !== true).length;
  }
  return {
    people: rows.people.length,
    roles,
    genres: rows.genres.length,
    keywords: rows.keywords.length,
    uniquePeople,
    uniqueRoles,
  };
}

function ordered({ people, genres, keywords }: MaterialRelations) {
  return {
    people: people
      .map(({ personId, roles }) => ({ personId, roles: [...roles].sort() }))
      .sort((a, b) => Buffer.compare(Buffer.from(a.personId), Buffer.from(b.personId))),
    genres: [...genres].sort(),
    keywords: [...keywords].sort(),
  };
}
function rosterPlan(db: Db, row: AssetSnapshot, edit: MaterialEdit) {
  const before = roster.parse(row.relations);
  // Only validate the replacement revision set. Resolving built-ins writes rows.
  termResolver(db, edit, before);
  if (new Set(edit.people.map((p) => p.personId)).size !== edit.people.length) throw Error();
  if (!visiblePeople(db, before) || !visiblePeople(db, edit)) throw Error();
  for (const person of edit.people) provisionRoles(db, person.roles, []);
  const after = ordered(edit);
  termBasis(db, [{ ...after, people: [] }], []);
  return {
    before: count(before, after),
    after: count(after, before),
    changed: !isDeepStrictEqual(before, after),
  };
}
function sharedPlan(row: AssetSnapshot, patch: AssetPatch['patch']) {
  const { asset } = row;
  const before = summary.parse({
    displayName: asset.display_name,
    capturePeriod: row.capture?.capturePeriod ?? null,
    hasDescription: asset.description !== null,
  });
  const descriptionChanged =
    patch.description !== undefined && patch.description !== asset.description;
  const after = summary.parse({
    displayName:
      patch.displayName === undefined || patch.displayName === asset.display_name
        ? asset.display_name
        : projectFileName(patch.displayName),
    capturePeriod: planAssetCapture(row.capture ?? null, patch)?.capturePeriod ?? null,
    hasDescription:
      patch.description === undefined ? before.hasDescription : patch.description !== null,
  });
  return {
    before,
    after,
    descriptionChanged,
    changed: descriptionChanged || !isDeepStrictEqual(before, after),
  };
}
export function assetMetadataPlan(db: Db, row: AssetSnapshot, patch: AssetPatch['patch']) {
  if (patch.material) return rosterPlan(db, row, patch.material);
  const plan = sharedPlan(row, patch);
  assertAssetRename(db, plan.before.displayName, plan.after.displayName);
  return plan;
}
export function assetMetadataMatches(db: Db, row: AssetSnapshot, patch: AssetPatch['patch']) {
  return patch.material
    ? visiblePeople(db, patch.material) && isDeepStrictEqual(row.relations, ordered(patch.material))
    : !sharedPlan(row, patch).changed;
}
