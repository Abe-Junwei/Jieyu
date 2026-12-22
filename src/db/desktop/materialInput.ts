import type { MaterialEdit } from './materialTypes';
const invalid = (): never => {
  throw Error('invalid material edit');
};
function record(value: unknown, keys?: string[]): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    (keys && Object.keys(value).some((key) => !keys.includes(key)))
  )
    invalid();
  return value as Record<string, unknown>;
}
function personText(value: unknown) {
  return typeof value === 'string' && !value.includes('\0') ? value.trim() : invalid();
}
function id(value: unknown) {
  return typeof value === 'string' &&
    value.trim() !== '' &&
    value === value.trim() &&
    !value.includes('\0')
    ? value
    : invalid();
}
function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : invalid();
}
function ids(value: unknown) {
  const result = array(value).map(id);
  if (new Set(result).size !== result.length) invalid();
  return result;
}
export function checkMaterialEdit(value: unknown): MaterialEdit {
  const data = record(value, [
    'people',
    'genres',
    'keywords',
    'newPeople',
    'newTerms',
    'termRevisions',
  ]);
  return {
    people: array(data.people).map((raw) => {
      const row = record(raw, ['personId', 'roles']);
      return { personId: id(row.personId), roles: ids(row.roles) };
    }),
    genres: ids(data.genres),
    keywords: ids(data.keywords),
    newPeople: array(data.newPeople).map((raw) => {
      const row = record(raw, [
        'draftId',
        'name',
        'pseudonym',
        'fieldValues',
        'definitionRevisions',
      ]);
      return {
        draftId: id(row.draftId),
        ...(row.name === undefined ? {} : { name: personText(row.name) }),
        pseudonym: personText(row.pseudonym),
        fieldValues: record(row.fieldValues),
        definitionRevisions: revisions(row.definitionRevisions),
      };
    }),
    newTerms: array(data.newTerms).map((raw) => {
      const row = record(raw, ['draftId', 'kind', 'label']);
      return {
        draftId: id(row.draftId),
        kind:
          row.kind === 'role' || row.kind === 'genre' || row.kind === 'keyword'
            ? row.kind
            : invalid(),
        label: id(row.label),
      };
    }),
    termRevisions: revisions(data.termRevisions),
  };
}

function revisions(value: unknown) {
  return Object.fromEntries(
    Object.entries(record(value)).map(([key, n]) => [
      id(key),
      typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : invalid(),
    ]),
  );
}
