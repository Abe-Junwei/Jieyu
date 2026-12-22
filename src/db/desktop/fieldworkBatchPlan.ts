import { CaptureDateError } from './capturePeriod';
import { BatchError } from './fieldworkBatchInput';
import type { BatchInput, BatchRead, BatchScalar, BatchAction } from './fieldworkBatchTypes';
import type { MaterialRelations } from './materialTypes';
import type { CapturePatch } from './assetCapture';
import { planAssetCapture } from './assetCapturePlan';
export function values<T>(change?: BatchAction<T>) {
  return change && change.action !== 'keep' ? change.values : [];
}
function union(left: string[], right: string[]) {
  return [...new Set([...left, ...right])].sort();
}
function plan(before: MaterialRelations, patch: BatchInput['patch']): MaterialRelations {
  const roles = new Map(before.people.map((p) => [p.personId, p.roles]));
  if (patch.people?.action === 'replace') roles.clear();
  for (const person of values(patch.people))
    roles.set(person.personId, union(roles.get(person.personId) ?? [], person.roles));
  const terms = (key: 'genres' | 'keywords') =>
    patch[key]?.action === 'replace'
      ? union([], patch[key].values)
      : union(before[key], values(patch[key]));
  return {
    people: [...roles.keys()].sort().map((personId) => ({ personId, roles: roles.get(personId)! })),
    genres: terms('genres'),
    keywords: terms('keywords'),
  };
}

function scalar<T>(change?: BatchScalar<T>) {
  if (change?.action === 'set') return change.value;
  return change?.action === 'clear' ? null : undefined;
}
function invalidEndpoint(period: CapturePatch['capturePeriod']) {
  if (period?.startDate && period.endDate !== undefined) {
    // Both endpoints changed. An invalid start takes precedence. Otherwise the end
    // either fails calendar validation or precedes the start.
    try {
      planAssetCapture(null, { capturePeriod: { startDate: period.startDate } });
    } catch (error) {
      if (!(error instanceof CaptureDateError)) throw error;
      return 'startDate';
    }
  }
  return period?.endDate !== undefined || period?.startDate === undefined ? 'endDate' : 'startDate';
}
export function planBatchTarget(row: BatchRead['targets'][number], patch: BatchInput['patch']) {
  const single: CapturePatch = {};
  const locationText = scalar(patch.locationText),
    coordinates = scalar(patch.coordinates);
  if (locationText !== undefined) single.locationText = locationText;
  if (coordinates !== undefined) single.coordinates = coordinates;
  const period = patch.capturePeriod;
  if (period) {
    const startDate = scalar(period.startDate),
      endDate = scalar(period.endDate);
    single.capturePeriod = {};
    if (startDate !== undefined) single.capturePeriod.startDate = startDate;
    if (endDate !== undefined) single.capturePeriod.endDate = endDate;
    if (period.range !== undefined) single.capturePeriod.range = period.range;
  }
  let capture: ReturnType<typeof planAssetCapture>;
  try {
    capture = planAssetCapture(row.capture ?? null, single);
  } catch (error) {
    if (!(error instanceof CaptureDateError)) throw error;
    throw new BatchError(
      'INVALID_PATCH',
      'patch.capturePeriod.' + invalidEndpoint(single.capturePeriod),
    );
  }
  const languages = [...(row.languages ?? [])];
  const known = new Set(languages.map((l) => l.languageId));
  for (const languageId of values(patch.languages)) {
    if (!known.has(languageId)) languages.push({ languageId, orthographyId: null });
    known.add(languageId);
  }
  languages.sort((a, b) =>
    a.languageId < b.languageId ? -1 : a.languageId > b.languageId ? 1 : 0,
  );
  const relations = plan(row.relations, patch);
  const changed =
    languages.length !== (row.languages?.length ?? 0) ||
    JSON.stringify(capture) !== JSON.stringify(row.capture ?? null) ||
    JSON.stringify(relations) !== JSON.stringify(row.relations);
  return { capture, languages, relations, changed };
}
