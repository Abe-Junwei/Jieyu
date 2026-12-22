import type {
  BatchAction,
  BatchBasis,
  BatchInput,
  BatchKind,
  BatchSelection,
  BatchScalar,
} from './fieldworkBatchTypes';
import type { CaptureDate } from './capturePeriod';
import type { MaterialPerson, MaterialTarget } from './materialTypes';

export class BatchError extends Error {
  readonly code: string;
  readonly fieldPath: string;
  readonly target: MaterialTarget | undefined;

  constructor(code: string, fieldPath: string, target?: MaterialTarget) {
    super(JSON.stringify({ code, fieldPath, target }));
    this.code = code;
    this.fieldPath = fieldPath;
    this.target = target;
    this.name = 'BatchError';
  }
}
function at<T>(path: string, parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    if (error instanceof BatchError && error.fieldPath === 'input')
      throw new BatchError(error.code, path, error.target);
    throw error;
  }
}
function invalid(path = 'input'): never {
  throw new BatchError('INVALID_PATCH', path);
}
function record(value: unknown, keys?: readonly string[]): Record<string, unknown> {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) ||
    (keys && Object.keys(value).some((k) => !keys.includes(k)))
  )
    invalid();
  return value as Record<string, unknown>;
}
function id(value: unknown) {
  return typeof value === 'string' &&
    value.trim() !== '' &&
    value.trim() === value &&
    !value.includes('\0')
    ? value
    : invalid();
}
function kind(value: unknown): BatchKind {
  return value === 'asset' || value === 'manuscript' ? value : invalid();
}
function revision(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : invalid();
}
function array(value: unknown): unknown[] {
  if (!Array.isArray(value) || Object.keys(value).length !== value.length) invalid();
  return Array.from(value);
}
function ids(value: unknown) {
  return [...new Set(array(value).map(id))].sort();
}
export function checkBatchSelection(raw: unknown): BatchSelection {
  const input = record(raw, ['projectId', 'kind', 'ids']);
  const selected = at('ids', () => ids(input.ids));
  if (selected.length === 0) invalid('ids');
  return {
    projectId: at('projectId', () => id(input.projectId)),
    kind: at('kind', () => kind(input.kind)),
    ids: selected,
  };
}
function targets(raw: unknown) {
  const map = new Map<string, BatchBasis>();
  for (const value of array(raw)) {
    const item = record(value, ['id', 'expectedRevision', 'expectedGeneration']);
    const basis = {
      id: id(item.id),
      expectedRevision: revision(item.expectedRevision),
      expectedGeneration: revision(item.expectedGeneration),
    };
    const prev = map.get(basis.id);
    if (
      prev &&
      (prev.expectedRevision !== basis.expectedRevision ||
        prev.expectedGeneration !== basis.expectedGeneration)
    )
      invalid();
    map.set(basis.id, basis);
  }
  if (map.size === 0) invalid();
  return [...map.keys()].sort().map((key) => map.get(key)!);
}
function people(values: unknown[], replace: boolean): MaterialPerson[] {
  const merged = new Map<string, Set<string>>();
  for (const raw of values) {
    const item = record(raw, ['personId', 'roles']);
    const personId = id(item.personId);
    const roles = merged.get(personId) ?? new Set<string>();
    if (replace || Object.prototype.hasOwnProperty.call(item, 'roles'))
      for (const role of ids(item.roles)) roles.add(role);
    merged.set(personId, roles);
  }
  return [...merged.keys()]
    .sort()
    .map((personId) => ({ personId, roles: [...merged.get(personId)!].sort() }));
}
function action<T>(
  raw: unknown,
  parse: (values: unknown[], replace: boolean) => T[],
): BatchAction<T> | undefined {
  const row = record(raw, ['action', 'values']);
  if (row.action === 'keep' && !Object.prototype.hasOwnProperty.call(row, 'values'))
    return undefined;
  if (row.action !== 'add' && row.action !== 'replace') invalid();
  const values = parse(array(row.values), row.action === 'replace');
  if (values.length === 0) invalid();
  return { action: row.action, values };
}
function scalar<T>(raw: unknown, parse: (value: unknown) => T): BatchScalar<T> | undefined {
  const row = record(raw, ['action', 'value']);
  if (row.action === 'set') return { action: 'set', value: parse(row.value) };
  if (Object.prototype.hasOwnProperty.call(row, 'value')) invalid();
  if (row.action === 'keep') return undefined;
  if (row.action === 'clear') return { action: 'clear' };
  invalid();
}
function date(raw: unknown): CaptureDate {
  const { value, precision } = record(raw, ['value', 'precision']);
  if (
    typeof value !== 'string' ||
    (precision !== 'year' && precision !== 'month' && precision !== 'day')
  )
    invalid();
  return { value, precision };
}
function assetFields(fields: Record<string, unknown>, patch: BatchInput['patch']) {
  if ('languages' in fields) {
    const change = at('patch.languages', () => action(fields.languages, ids));
    if (change && change.action !== 'keep') {
      if (change.action !== 'add') invalid('patch.languages');
      patch.languages = { action: 'add', values: change.values };
    }
  }
  if ('locationText' in fields) {
    const change = at('patch.locationText', () =>
      scalar(fields.locationText, (v) =>
        typeof v === 'string' && v.trim() !== '' && !v.includes('\0') ? v : invalid(),
      ),
    );
    if (change) patch.locationText = change;
  }
  if ('coordinates' in fields) {
    const change = at('patch.coordinates', () =>
      scalar(fields.coordinates, (v) => {
        const { latitude, longitude } = record(v, ['latitude', 'longitude']);
        if (
          typeof latitude !== 'number' ||
          typeof longitude !== 'number' ||
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          Math.abs(latitude) > 90 ||
          Math.abs(longitude) > 180
        )
          invalid();
        return { latitude, longitude };
      }),
    );
    if (change) patch.coordinates = change;
  }
  if ('capturePeriod' in fields) {
    const input = at('patch.capturePeriod', () =>
      record(fields.capturePeriod, ['startDate', 'endDate', 'range']),
    );
    const period: NonNullable<BatchInput['patch']['capturePeriod']> = {};
    for (const key of ['startDate', 'endDate'] as const)
      if (key in input) {
        const change = at('patch.capturePeriod.' + key, () => scalar(input[key], date));
        if (change) period[key] = change;
      }
    if ('range' in input) {
      if (typeof input.range !== 'boolean') invalid('patch.capturePeriod.range');
      period.range = input.range;
    }
    if (Object.keys(period).length > 0) patch.capturePeriod = period;
  }
}
export function checkBatchInput(raw: unknown): BatchInput {
  const input = record(raw, [
    'projectId',
    'operationId',
    'targets',
    'kind',
    'termRevisions',
    'patch',
  ]);
  const patch: BatchInput['patch'] = {};
  const base = ['people', 'genres', 'keywords'];
  const asset = at('kind', () => kind(input.kind)) === 'asset';
  const fields = at('patch', () =>
    record(
      input.patch,
      asset ? [...base, 'languages', 'capturePeriod', 'coordinates', 'locationText'] : base,
    ),
  );
  if (asset) assetFields(fields, patch);
  const used = new Set<string>();
  if (Object.prototype.hasOwnProperty.call(fields, 'people')) {
    const change = at('patch.people', () => action(fields.people, people));
    if (change && change.action !== 'keep') {
      patch.people = change;
      for (const person of change.values) for (const role of person.roles) used.add(role);
    }
  }
  for (const key of ['genres', 'keywords'] as const) {
    if (!Object.prototype.hasOwnProperty.call(fields, key)) continue;
    const change = at('patch.' + key, () => action(fields[key], ids));
    if (change && change.action !== 'keep') {
      patch[key] = change;
      for (const term of change.values) used.add(term);
    }
  }
  const versions = at('termRevisions', () => record(input.termRevisions));
  if (Object.keys(versions).length !== used.size) invalid('termRevisions');
  const termRevisions = Object.fromEntries(
    [...used]
      .sort()
      .map((key) => [
        key,
        Object.prototype.hasOwnProperty.call(versions, key)
          ? at('termRevisions', () => revision(versions[key]))
          : invalid('termRevisions'),
      ]),
  );
  return {
    projectId: at('projectId', () => id(input.projectId)),
    kind: at('kind', () => kind(input.kind)),
    operationId: at('operationId', () => id(input.operationId)),
    targets: at('targets', () => targets(input.targets)),
    patch,
    termRevisions,
  };
}
